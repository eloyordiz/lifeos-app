// Panel web de LifeOS para otros ordenadores. El portátil publica todas las secciones del panel, cifradas
// (AES-256-GCM, id «panel») y comprimidas, en la rama «panel» del buzón privado (lifeos app sincronizar). Aquí se
// descargan con el token de GitHub, se descifran con la clave de la app y se pintan con el mismo panel.js del
// portátil. Nada se guarda descifrado: la clave (no exportable) y el token quedan en IndexedDB, como en la app.
import { importarClave, descifrar } from "../cripto.js";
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
