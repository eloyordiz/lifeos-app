// Panel web de LifeOS para otros ordenadores. El portátil publica todas las secciones del panel, cifradas
// (AES-256-GCM, id «panel») y comprimidas, en la rama «panel» del buzón privado (lifeos app sincronizar). Aquí se
// descargan con el token de GitHub, se descifran con la clave de la app y se pintan con el mismo panel.js del
// portátil. Nada se guarda descifrado: la clave (no exportable) y el token quedan en IndexedDB, como en la app.
import { importarClave, cifrar, descifrar, textoABase64 } from "../cripto.js";
import { crearRepaso } from "../repaso_ui.js";
import * as almacen from "../almacen.js";
import { buscarNotas } from "./buscar_notas.js";

const REPO = "eloyordiz/lifeos-buzon";
const API = "https://api.github.com";
const REFRESCO_MS = 60_000;

let ajustes = null, clave = null, foto = null, leida = 0;
const principal = document.getElementById("principal");

function el(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined) e.setAttribute(k, v);
  }
  for (const h of hijos.flat()) if (h !== null && h !== undefined) e.append(h);
  return e;
}

async function pedir(ruta, crudo = true) {
  return fetch(`${ajustes.api}/repos/${ajustes.repo}${ruta}`, {
    headers: { Authorization: `Bearer ${ajustes.token}`, Accept: crudo ? "application/vnd.github.raw+json" : "application/vnd.github+json" },
    cache: "no-store",
  });
}

async function bajar() {
  let r;
  try { r = await pedir("/contents/panel.json?ref=panel"); } catch { throw new Error("Sin conexión con GitHub."); }
  if (r.status === 401) throw new Error("GitHub no acepta el token: desempareja este navegador y vuelve a emparejarlo.");
  if (r.status === 404) throw new Error("Aún no hay datos del panel en el buzón: el portátil los publica en su próxima sincronización (cada pocos minutos, si está encendido).");
  if (!r.ok) throw new Error(`No se puede leer el buzón (${r.status}).`);
  foto = await descifrar(clave, "panel", await r.json());
  leida = Date.now();
}

// --- la fuente de datos para panel.js -------------------------------------------------------------------
window.LIFEOS_FUENTE = async (id, consulta) => {
  if (!foto || Date.now() - leida > REFRESCO_MS) {
    try { await bajar(); } catch (e) { if (!foto) throw e; } // sin red: se sigue viendo lo último descargado
  }
  const base = foto.secciones[id];
  if (!base) throw new Error(`Sección desconocida: ${id}`);
  const d = structuredClone(base);
  const p = new URLSearchParams(consulta || "");
  if (id === "finanzas" && p.get("cat") && /^\d{4}-\d{2}$/.test(p.get("mes") || "")) {
    d.detalle = foto.finanzas_detalle[`${p.get("cat")}|${p.get("mes")}`] || { categoria: p.get("cat"), mes: p.get("mes"), movimientos: [], total: 0 };
  }
  if (id === "notas" && (p.get("q") || "").trim()) d.busqueda = buscarNotas(foto.notas, foto.palabras_vacias, p.get("q").trim().slice(0, 200));
  return d;
};

// --- repaso de vocabulario: lee la instantánea de la app y deja las respuestas en el buzón, como el móvil ----
const local = (n = 19) => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, n);
let instantanea = null, leidaInstantanea = 0, repaso = null, cola = [];

async function traerInstantanea() {
  if (instantanea && Date.now() - leidaInstantanea < REFRESCO_MS) return;
  const r = await pedir("/contents/instantanea.json");
  if (!r.ok) throw new Error(r.status === 404 ? "El portátil aún no ha publicado la instantánea de la app." : `No se puede leer el buzón (${r.status}).`);
  instantanea = await descifrar(clave, "instantanea", await r.json());
  leidaInstantanea = Date.now();
}

// Lo no enviado se queda en la cola de IndexedDB (la misma que usa la app en este navegador) y se reintenta.
async function enviarCola() {
  cola = await almacen.cola();
  for (const e of cola.filter((x) => !x.enviada)) {
    const r = await fetch(`${ajustes.api}/repos/${ajustes.repo}/contents/entradas/${e.id}.json`, {
      method: "PUT", cache: "no-store",
      headers: { Authorization: `Bearer ${ajustes.token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      body: JSON.stringify({ message: `entrada ${e.tipo}`, content: textoABase64(JSON.stringify(e.sobre)) }),
    });
    if (![200, 201, 422].includes(r.status)) throw new Error(`GitHub rechaza el envío (${r.status}): revisa que el token pueda escribir en el buzón.`);
    e.enviada = local();
    await almacen.encolar(e);
  }
  cola = await almacen.cola();
}

async function enviarRepaso(lote) {
  const id = crypto.randomUUID();
  const entrada = { id, creada: local(), tipo: "idioma_repaso", datos: { fecha: local(10), respuestas: lote } };
  await almacen.encolar({ id, tipo: entrada.tipo, datos: entrada.datos, creada: entrada.creada, enviada: null,
    resumen: `${lote.length} repasos de vocabulario (${lote.filter((r) => r.acierto).length} bien)`, sobre: await cifrar(clave, id, entrada) });
  try { await enviarCola(); } catch (e) { alert(`${e.message || e}\nLas respuestas quedan guardadas en este navegador y se enviarán después.`); }
}

window.LIFEOS_REPASO = {
  async nodo() {
    try { await traerInstantanea(); } catch (e) { if (!instantanea) throw e; }
    try { await enviarCola(); } catch { /* sin red: se reintenta en el siguiente envío */ }
    if (!instantanea.vocabulario) throw new Error("El portátil aún no publica el vocabulario: necesita la versión nueva de LifeOS.");
    const aplicados = new Set((instantanea.resultados || []).map((r) => r.id));
    const fuente = () => ({
      tarjetas: instantanea.vocabulario, idiomas: instantanea.idiomas || [], hoy: local(10),
      hechas: new Set(cola.filter((e) => e.tipo === "idioma_repaso" && !aplicados.has(e.id))
        .flatMap((e) => e.datos.respuestas.map((r) => `${r.tarjeta_id}:${r.sentido}`))),
    });
    if (!repaso) repaso = crearRepaso({ fuente, enviar: enviarRepaso }); else repaso.refrescar();
    return repaso.nodo;
  },
};

// --- órdenes a los aparatos de casa (aires y termo): entradas cifradas en el buzón, como desde la app ----------
const RESUMEN_ORDEN = {
  aire: (d) => `${d.accion === "encender" ? "Encender" : "Apagar"} ${d.equipo}${d.modo ? ` en ${d.modo}` : ""}${d.temperatura ? ` a ${d.temperatura} °C` : ""}${d.momento ? ` el ${d.momento.replace("T", " a las ")}` : ""}`,
  termo: (d) => `Termo: ${d.orden.replace("_", " ")}${d.temperatura ? ` ${d.temperatura} °C` : ""}${d.hasta ? ` hasta el ${d.hasta.slice(0, 10)}` : ""}`,
};

window.LIFEOS_ORDEN = async (tipo, datos) => {
  if (!RESUMEN_ORDEN[tipo]) throw new Error(`Orden desconocida: ${tipo}`);
  const id = crypto.randomUUID();
  const entrada = { id, creada: local(), tipo, datos };
  await almacen.encolar({ id, tipo, datos, creada: entrada.creada, enviada: null, resumen: RESUMEN_ORDEN[tipo](datos),
    sobre: await cifrar(clave, id, entrada) });
  await enviarCola();
};

function arrancarPanel() {
  const olvidar = document.getElementById("olvidar");
  olvidar.hidden = false;
  olvidar.addEventListener("click", async () => {
    if (!confirm("¿Borrar de este navegador la clave y el token? (Si la app móvil está instalada en este mismo navegador, también se desempareja.)")) return;
    await almacen.borrarTodo();
    location.reload();
  });
  const s = document.createElement("script");
  s.src = "panel.js";
  document.body.append(s);
}

// --- emparejar ------------------------------------------------------------------------------------------
function pantallaEmparejar(error) {
  const campoClave = el("input", { type: "password", autocomplete: "off", placeholder: "la clave de `lifeos app clave`", required: "" });
  const campoToken = el("input", { type: "password", autocomplete: "off", placeholder: "github_pat_…", required: "" });
  const campoRepo = el("input", { type: "text", value: REPO, autocomplete: "off" });
  const campoApi = el("input", { type: "text", value: API, autocomplete: "off" });
  const aviso = el("p", { class: "error", role: "alert" }, error || "");
  const boton = el("button", { type: "submit", class: "boton-descarga" }, "Emparejar");
  const form = el("form", { class: "emparejar", onsubmit: async (e) => {
    e.preventDefault();
    boton.disabled = true;
    aviso.textContent = "";
    try {
      const k = await importarClave(campoClave.value);
      const nuevos = { token: campoToken.value.trim(), repo: campoRepo.value.trim(), api: campoApi.value.trim().replace(/\/$/, "") };
      ajustes = nuevos; clave = k;
      const r = await pedir("", false);
      if (r.status === 401) throw new Error("GitHub no acepta el token.");
      if (!r.ok) throw new Error(`No se puede leer el buzón (${r.status}): comprueba el repositorio y que el token tenga acceso a él.`);
      try { await bajar(); } catch (err) { if (!/Aún no hay datos/.test(err.message)) throw err; }
      await almacen.guardar("ajustes", nuevos);
      await almacen.guardar("clave", k);
      arrancarPanel();
    } catch (err) {
      ajustes = clave = foto = null;
      aviso.textContent = err.message || String(err);
      boton.disabled = false;
    }
  } },
  el("label", {}, "Clave de cifrado", campoClave),
  el("label", {}, "Token de GitHub (con lectura del buzón)", campoToken),
  el("details", {}, el("summary", {}, "Avanzado"), el("label", {}, "Repositorio", campoRepo), el("label", {}, "API", campoApi)),
  aviso, boton);
  principal.replaceChildren(el("section", { class: "tarjeta c12 emparejar-tarjeta" },
    el("h2", {}, "Emparejar este navegador"),
    el("p", { class: "sub" }, "Una sola vez por ordenador. La clave es la misma que la de la app móvil y descifra los datos aquí, en el navegador: nunca sale de él. El token puede ser el de la app o uno de solo lectura del repositorio del buzón."),
    form));
}

ajustes = (await almacen.leer("ajustes")) || null;
clave = (await almacen.leer("clave")) || null;
if (ajustes && clave) arrancarPanel(); else pantallaEmparejar();
