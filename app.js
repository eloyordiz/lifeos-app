// LifeOS móvil (P-38, docs/PLAN_APP_MOVIL.md). La app nunca escribe en los datos: deja entradas cifradas en el
// buzón (repositorio privado de GitHub) y el portátil las aplica con sus reglas. Sin Claude por medio.
import { importarClave, cifrar, descifrar, textoABase64 } from "./cripto.js";
import * as almacen from "./almacen.js";
import { crearRepaso } from "./repaso_ui.js";

const VERSION = "1.2.0";
const REPO_POR_DEFECTO = "eloyordiz/lifeos-buzon";
const API_POR_DEFECTO = "https://api.github.com";
const DIAS_HISTORIAL = 7;

const estado = { ajustes: null, clave: null, foto: null, cola: [], pestana: "hoy", formulario: null, red: "", sincronizando: false,
  borrador: null, // borrador del check-in: sobrevive a los repintados
  repaso: null }; // pantalla de repaso de vocabulario: se crea una vez y conserva la sesión entre repintados

// --- utilidades --------------------------------------------------------------------------------

function h(etiqueta, atributos = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "valor") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of hijos.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

const hoyISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const ahoraISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19);
const hora = (iso) => (iso ? iso.slice(11, 16) : "");
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function fechaLarga(iso) {
  const d = new Date(iso + "T12:00:00");
  return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
}
function haceCuanto(iso) {
  if (!iso) return "nunca";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  if (min < 48 * 60) return `hace ${Math.round(min / 60)} h`;
  return `hace ${Math.round(min / 1440)} días`;
}

let temporizadorToast;
function toast(texto) {
  document.querySelector(".toast")?.remove();
  const t = h("div", { class: "toast", role: "status" }, texto);
  document.body.append(t);
  clearTimeout(temporizadorToast);
  temporizadorToast = setTimeout(() => t.remove(), 2600);
}

function segmentos(opciones, valor, alCambiar) {
  const caja = h("div", { class: "segmentos", role: "group" });
  const pintar = (v) => caja.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === String(v))));
  for (const [v, texto] of opciones) {
    caja.append(h("button", { type: "button", "data-v": v, onclick: () => { pintar(v); alCambiar(v); } }, texto));
  }
  pintar(valor);
  return caja;
}

// --- GitHub ----------------------------------------------------------------------------------------

async function github(metodo, ruta, cuerpo, crudo = false) {
  const { api, repo, token } = estado.ajustes;
  const r = await fetch(`${api}/repos/${repo}/${ruta}`, {
    method: metodo, cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, Accept: crudo ? "application/vnd.github.raw+json" : "application/vnd.github+json",
      ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return r;
}

async function enviarPendientes() {
  for (const e of estado.cola.filter((x) => !x.enviada)) {
    const r = await github("PUT", `contents/entradas/${e.id}.json`, { message: `entrada ${e.tipo}`, content: textoABase64(JSON.stringify(e.sobre)) });
    if (r.status === 201 || r.status === 200 || r.status === 422) { // 422: ya estaba (reenvío tras un corte)
      e.enviada = ahoraISO();
      await almacen.encolar(e);
    } else if (r.status === 401 || r.status === 403 || r.status === 404) {
      throw new Error(`GitHub rechaza el envío (${r.status}): revisa el token en Ajustes.`);
    } else {
      throw new Error(`GitHub respondió ${r.status}`);
    }
  }
}

async function traerInstantanea() {
  const r = await github("GET", "contents/instantanea.json", null, true);
  if (r.status === 404) return;
  if (!r.ok) throw new Error(`GitHub respondió ${r.status} al leer la instantánea`);
  const foto = await descifrar(estado.clave, "instantanea", await r.json());
  estado.foto = foto;
  await almacen.guardar("foto", foto);
}

async function sincronizar(manual = false) {
  if (!estado.ajustes || estado.sincronizando) return;
  estado.sincronizando = true;
  estado.red = "Sincronizando…";
  pintarCabecera();
  try {
    await enviarPendientes();
    await traerInstantanea();
    await limpiarCola();
    estado.red = "";
    await almacen.guardar("sincronizada", new Date().toISOString());
    if (manual) toast("Al día");
  } catch (e) {
    // fetch falla con TypeError cuando no hay red (o GitHub no responde): no es un error del usuario.
    estado.red = navigator.onLine === false || e instanceof TypeError ? "Sin conexión: se enviará después" : e.message;
  } finally {
    estado.sincronizando = false;
    estado.cola = await almacen.cola();
    // Nunca repintar un formulario a medias ni un repaso en curso: solo la cabecera.
    if ((estado.pestana === "anadir" && estado.formulario) || (estado.pestana === "repasar" && estado.repaso?.enCurso())) pintarCabecera();
    else pintar();
  }
}

function resultados() {
  return Object.fromEntries((estado.foto?.resultados || []).map((r) => [r.id, r]));
}

async function limpiarCola() {
  const res = resultados();
  const limite = Date.now() - DIAS_HISTORIAL * 86400000;
  for (const e of await almacen.cola()) {
    if (res[e.id] && new Date(e.creada).getTime() < limite) await almacen.quitar(e.id);
  }
  estado.cola = await almacen.cola();
}

async function nuevaEntrada(tipo, datos, resumen) {
  const id = crypto.randomUUID();
  const entrada = { id, creada: ahoraISO(), tipo, datos };
  const sobre = await cifrar(estado.clave, id, entrada);
  await almacen.encolar({ id, tipo, datos, resumen, creada: entrada.creada, sobre, enviada: null });
  estado.cola = await almacen.cola();
  toast("Guardado: se envía al portátil");
  pintar();
  sincronizar();
}

// Entradas aún sin resultado del portátil: se muestran ya aplicadas (optimista).
function pendientesDeAplicar(tipo) {
  const res = resultados();
  return estado.cola.filter((e) => e.tipo === tipo && !res[e.id]).sort((a, b) => a.creada.localeCompare(b.creada));
}

// --- pantallas -------------------------------------------------------------------------------------

function pantallaRepasar() {
  if (!estado.repaso) {
    estado.repaso = crearRepaso({
      fuente: () => ({
        tarjetas: estado.foto?.vocabulario || [], idiomas: estado.foto?.idiomas || [], hoy: hoyISO(),
        // lo respondido que el portátil aún no ha aplicado no vuelve a salir
        hechas: new Set(pendientesDeAplicar("idioma_repaso").flatMap((e) => e.datos.respuestas.map((r) => `${r.tarjeta_id}:${r.sentido}`))),
      }),
      enviar: (lote) => nuevaEntrada("idioma_repaso", { fecha: hoyISO(), respuestas: lote },
        `${lote.length} repasos de vocabulario (${lote.filter((r) => r.acierto).length} bien)`),
    });
  } else estado.repaso.refrescar();
  if (!estado.foto?.vocabulario) return [tarjeta("Repasar vocabulario", "Aún no hay tarjetas: sincroniza con el portátil (necesita la versión nueva de LifeOS).")];
  return [h("section", { class: "tarjeta" }, estado.repaso.nodo)];
}

function tarjeta(titulo, sub, ...contenido) {
  return h("section", { class: "tarjeta" }, titulo ? h("h2", {}, titulo) : null, sub ? h("p", { class: "sub" }, sub) : null, ...contenido);
}

function pantallaHoy() {
  const f = estado.foto;
  if (!f) return [tarjeta("Esperando al portátil", "Aún no hay datos. Cuando el portátil sincronice (cada 2 minutos si está encendido) aparecerá aquí el día.")];
  const salida = [];
  if (f.fecha !== hoyISO()) salida.push(h("div", { class: "aviso-caja" }, `Los datos son del ${fechaLarga(f.fecha)}: el portátil no ha sincronizado hoy. Lo que registres se aplicará cuando lo haga.`));
  salida.push(tarjetaCheckin(f), tarjetaPlan(f), tarjetaHabitos(f), tarjetaCasa(f));
  return salida;
}

function tarjetaCheckin(f) {
  const pendiente = pendientesDeAplicar("checkin").find((e) => e.datos.fecha === hoyISO());
  const hecho = f.fecha === hoyISO() ? f.checkin : null;
  if (hecho || pendiente) {
    const c = hecho || pendiente.datos;
    const dolor = { 0: "sin dolor", 1: "dolor leve", 2: "dolor fuerte", ninguno: "sin dolor", leve: "dolor leve", fuerte: "dolor fuerte" }[c.dolor] || `dolor ${c.dolor}`;
    return tarjeta("Check-in", hecho ? "Registrado." : "Enviado: el portátil lo registrará y generará el plan del día.",
      h("p", {}, `${c.horas_sueno} h de sueño · energía ${c.energia}/5 · ${dolor} · ánimo ${c.animo}/5`));
  }
  if (!estado.borrador || estado.borrador.fecha !== hoyISO()) estado.borrador = { fecha: hoyISO(), horas_sueno: 7, energia: null, dolor: 0, dolor_zona: "", animo: null };
  const d = estado.borrador;
  const zona = h("div", { hidden: d.dolor === 0 }, h("label", { for: "zona" }, "¿Dónde?"),
    h("input", { id: "zona", placeholder: "rodilla, lumbar, hombro…", valor: d.dolor_zona, oninput: (e) => { d.dolor_zona = e.target.value; } }));
  const boton = h("button", { class: "primario", type: "button", disabled: true, onclick: () => {
    const datos = { fecha: hoyISO(), horas_sueno: Number(d.horas_sueno), energia: d.energia, dolor: d.dolor, animo: d.animo };
    if (d.dolor && d.dolor_zona.trim()) datos.dolor_zona = d.dolor_zona.trim();
    estado.borrador = null;
    nuevaEntrada("checkin", datos, `Check-in: ${datos.horas_sueno} h, energía ${datos.energia}, ánimo ${datos.animo}`);
  } }, "Enviar check-in");
  function listo() { boton.disabled = !(d.energia && d.animo && d.horas_sueno !== "" && Number(d.horas_sueno) >= 0 && Number(d.horas_sueno) <= 24); }
  const escala = (k) => segmentos([1, 2, 3, 4, 5].map((n) => [n, n]), d[k], (v) => { d[k] = Number(v); listo(); });
  const t = tarjeta("Check-in de hoy", "Al enviarlo, el portátil genera el plan del día.",
    h("label", { for: "horas" }, "Horas de sueño"),
    h("input", { id: "horas", type: "number", inputmode: "decimal", min: 0, max: 24, step: 0.25, valor: d.horas_sueno, oninput: (e) => { d.horas_sueno = e.target.value; listo(); } }),
    h("label", {}, "Energía (1 muy baja · 5 muy alta)"), escala("energia"),
    h("label", {}, "Dolor"), segmentos([[0, "Nada"], [1, "Leve"], [2, "Fuerte"]], d.dolor, (v) => { d.dolor = Number(v); zona.hidden = d.dolor === 0; }),
    zona,
    h("label", {}, "Ánimo (1 muy bajo · 5 muy alto)"), escala("animo"),
    boton);
  listo();
  return t;
}

const TIPO_BLOQUE = { entreno: "Entreno", proyecto: "Proyecto", estudio: "Estudio", hogar: "Hogar", ocio: "Ocio" };

function tarjetaPlan(f) {
  if (!f.plan || f.fecha !== hoyISO()) return tarjeta("Plan del día", null, h("p", { class: "vacio" }, "Todavía no hay plan para hoy."));
  const cambios = Object.fromEntries(pendientesDeAplicar("bloque").map((e) => [e.datos.bloque_id, e.datos.estado]));
  const filas = f.plan.bloques.map((b) => {
    const est = cambios[b.id] || b.estado;
    const marcar = (nuevo) => nuevaEntrada("bloque", { bloque_id: b.id, estado: est === nuevo ? "previsto" : nuevo },
      `${b.titulo}: ${est === nuevo ? "vuelve a previsto" : nuevo}`);
    return h("div", { class: "fila" },
      h("span", { class: "hora" }, b.inicio),
      h("div", { class: "cuerpo" }, h("div", { class: "titulo" }, b.titulo),
        h("div", { class: "detalle" }, `hasta las ${b.fin} · ${b.razon || TIPO_BLOQUE[b.tipo] || b.tipo}`)),
      h("div", { class: "acciones" },
        h("button", { class: "si", "aria-pressed": String(est === "hecho"), "aria-label": `Hecho: ${b.titulo}`, onclick: () => marcar("hecho") }, "✓"),
        h("button", { class: "no", "aria-pressed": String(est === "descartado"), "aria-label": `Descartado: ${b.titulo}`, onclick: () => marcar("descartado") }, "✕")));
  });
  return tarjeta("Plan del día", `Versión ${f.plan.version}${f.plan.estado === "aceptado" ? " · aceptado" : ""}. Marca lo que hagas.`,
    filas.length ? filas : h("p", { class: "vacio" }, "Sin bloques flexibles hoy."));
}

function tarjetaHabitos(f) {
  if (!f.habitos.length) return null;
  const cambios = Object.fromEntries(pendientesDeAplicar("habito").filter((e) => e.datos.fecha === hoyISO()).map((e) => [e.datos.habito_id, e.datos.cumplido]));
  const filas = f.habitos.map((x) => {
    const hoy = x.id in cambios ? cambios[x.id] : (f.fecha === hoyISO() ? x.hoy : null);
    const registrar = (cumplido) => nuevaEntrada("habito", { habito_id: x.id, fecha: hoyISO(), cumplido }, `${x.nombre}: ${cumplido ? "sí" : "no"}`);
    return h("div", { class: "fila" },
      h("div", { class: "cuerpo" }, h("div", { class: "titulo" }, x.nombre),
        h("div", { class: "detalle" }, x.semana ? `${x.semana.hechos}/${x.semana.objetivo} esta semana` : (x.senal || ""))),
      h("div", { class: "acciones" },
        h("button", { class: "si", "aria-pressed": String(hoy === true), onclick: () => registrar(true) }, "Sí"),
        h("button", { class: "no", "aria-pressed": String(hoy === false), onclick: () => registrar(false) }, "No")));
  });
  return tarjeta("Hábitos", "Lo de hoy.", filas);
}

// --- Casa: aires y termo (último estado de las lecturas cada 30 min) ---------------------------------

const grados = (v) => v === null || v === undefined ? "—" : `${String(v).replace(".", ",")} °C`;

function tarjetaCasa(f) {
  const ap = f.aparatos;
  if (!ap || (!ap.aires.length && !ap.termo)) return null;
  const ir = (formulario) => { estado.pestana = "anadir"; estado.formulario = formulario; pintar(); window.scrollTo(0, 0); };
  const filas = ap.aires.map((a) => {
    const e = a.estado;
    return h("div", { class: "fila" },
      h("div", { class: "cuerpo" }, h("div", { class: "titulo" }, a.nombre),
        h("div", { class: "detalle" }, e ? `Dentro ${grados(e.interior)} · fuera ${grados(e.exterior)}` : "Sin lectura")),
      e?.encendido ? h("span", { class: "chip bien" }, `${e.modo} ${grados(e.temperatura)}`) : h("span", { class: "chip" }, e ? "apagado" : "?"));
  });
  const t = ap.termo;
  if (t) {
    filas.push(h("div", { class: "fila" },
      h("div", { class: "cuerpo" }, h("div", { class: "titulo" }, "Termo"),
        h("div", { class: "detalle" }, t.conectado ? `Agua a ${grados(t.temperatura)} · quedan ${t.litros ?? "?"} L` : `Sin conexión desde el ${t.ultimo_dato ? fechaLarga(t.ultimo_dato.slice(0, 10)) : "?"}`)),
      !t.conectado ? h("span", { class: "chip critico" }, "sin conexión") : t.ausencia ? h("span", { class: "chip" }, "ausencia")
        : t.boost ? h("span", { class: "chip aviso" }, "boost") : h("span", { class: "chip bien" }, `pedida ${grados(t.pedida)}`)));
  }
  return tarjeta("Casa", "Último estado leído (cada 30 minutos).", filas,
    h("div", { class: "dos" }, ap.aires.length ? h("button", { class: "secundario", type: "button", onclick: () => ir("aire") }, "Aires") : null,
      t ? h("button", { class: "secundario", type: "button", onclick: () => ir("termo") }, "Termo") : null));
}

// --- Añadir ---------------------------------------------------------------------------------------

const FORMULARIOS = [
  ["captura", "Captura rápida", "A la bandeja"],
  ["tarea", "Tarea", "Nueva o hecha"],
  ["nota", "Nota", "Segundo cerebro"],
  ["idioma", "Idioma", "Minutos de práctica"],
  ["hogar", "Hogar", "Tarea hecha"],
  ["contacto", "Contacto", "He hablado con…"],
  ["recordatorio", "Recordatorio", "Aviso por Telegram"],
  ["aportacion", "Aportación", "A un fondo"],
  ["aire", "Aire acondicionado", "Encender o apagar"],
  ["termo", "Termo", "Temperatura, boost, ausencia"],
];

function pantallaAnadir() {
  if (!estado.formulario) {
    return [h("div", { class: "rejilla-botones" }, FORMULARIOS.map(([id, nombre, desc]) =>
      h("button", { type: "button", onclick: () => { estado.formulario = id; pintar(); } }, nombre, h("span", {}, desc))))];
  }
  const nombre = FORMULARIOS.find((x) => x[0] === estado.formulario)[1];
  const volver = h("button", { class: "volver", type: "button", onclick: () => { estado.formulario = null; pintar(); } }, "‹ Añadir");
  return [volver, tarjeta(nombre, null, ...(CONSTRUIR[estado.formulario]() || []))];
}

function campo(etiqueta, el) {
  const id = `c${Math.random().toString(36).slice(2, 8)}`;
  el.id = id;
  return [h("label", { for: id }, etiqueta), el];
}

function enviar(texto, accion) {
  return h("button", { class: "primario", type: "button", onclick: async (e) => {
    try {
      const r = accion();
      if (!r) return;
      e.target.disabled = true;
      await nuevaEntrada(...r);
      estado.formulario = null;
      pintar();
    } catch (err) { toast(err.message); }
  } }, texto);
}

const opciones = (lista, texto, vacio) => [vacio ? h("option", { value: "" }, vacio) : null, ...lista.map((x) => h("option", { value: x.id ?? x.valor }, texto(x)))];
const lista = (k) => estado.foto?.[k] || [];
function falta(mensaje) { toast(mensaje); return null; }

const CONSTRUIR = {
  captura() {
    const t = h("textarea", { placeholder: "Lo que sea: se clasifica en la revisión del domingo." });
    return [t, enviar("Guardar", () => t.value.trim() ? ["captura", { texto: t.value.trim() }, `Captura: ${t.value.trim().slice(0, 60)}`] : falta("Escribe algo"))];
  },
  tarea() {
    const desc = h("input", { placeholder: "Llamar al notario" });
    let minutos = 30, energia = "baja";
    const proyecto = h("select", {}, opciones(lista("proyectos"), (p) => p.nombre, "Sin proyecto"));
    const limite = h("input", { type: "date" });
    const hecha = h("select", {}, opciones(lista("tareas"), (t) => `${t.descripcion}${t.proyecto ? ` · ${t.proyecto}` : ""}`, "Elige una tarea"));
    return [
      ...campo("Qué hay que hacer", desc),
      h("label", {}, "Minutos"), segmentos([[15, "15"], [30, "30"], [60, "60"], [90, "90"]], 30, (v) => { minutos = Number(v); }),
      h("label", {}, "Energía que pide"), segmentos([["baja", "Baja"], ["alta", "Alta"]], "baja", (v) => { energia = v; }),
      ...campo("Proyecto", proyecto), ...campo("Fecha límite (opcional)", limite),
      enviar("Crear tarea", () => {
        if (!desc.value.trim()) return falta("Describe la tarea");
        const d = { descripcion: desc.value.trim(), minutos, energia };
        if (proyecto.value) d.proyecto_id = Number(proyecto.value);
        if (limite.value) d.fecha_limite = limite.value;
        return ["tarea_nueva", d, `Tarea nueva: ${d.descripcion}`];
      }),
      h("h2", { class: "separado" }, "Marcar una tarea como hecha"),
      hecha,
      enviar("Hecha", () => {
        if (!hecha.value) return falta("Elige la tarea");
        const t = lista("tareas").find((x) => String(x.id) === hecha.value);
        return ["tarea_hecha", { tarea_id: t.id, fecha: hoyISO() }, `Tarea hecha: ${t.descripcion}`];
      }),
    ];
  },
  nota() {
    const titulo = h("input", { placeholder: "Opcional" });
    const texto = h("textarea", { placeholder: "Tal cual lo quieres guardar" });
    const tipo = h("select", {}, opciones(["nota", "idea", "recurso", "cita", "aprendizaje"].map((v) => ({ valor: v })), (x) => x.valor));
    const url = h("input", { type: "url", placeholder: "https://… (opcional)" });
    const etiquetas = h("input", { placeholder: "terrenos, ideas (separadas por comas)" });
    return [...campo("Título", titulo), ...campo("Texto", texto), ...campo("Tipo", tipo), ...campo("Enlace", url), ...campo("Etiquetas", etiquetas),
      enviar("Guardar nota", () => {
        if (!texto.value.trim()) return falta("Escribe la nota");
        const d = { texto: texto.value.trim(), tipo: tipo.value };
        if (titulo.value.trim()) d.titulo = titulo.value.trim();
        if (url.value.trim()) d.url = url.value.trim();
        const e = etiquetas.value.split(",").map((x) => x.trim()).filter(Boolean);
        if (e.length) d.etiquetas = e;
        return ["nota", d, `Nota: ${d.titulo || d.texto.slice(0, 50)}`];
      })];
  },
  idioma() {
    if (!lista("idiomas").length) return [h("p", { class: "vacio" }, "No hay idiomas activos.")];
    const idioma = h("select", {}, opciones(lista("idiomas"), (i) => i.nombre));
    const minutos = h("input", { type: "number", inputmode: "numeric", min: 1, max: 600, valor: lista("idiomas")[0].minutos_dia });
    idioma.addEventListener("change", () => { minutos.value = lista("idiomas").find((i) => String(i.id) === idioma.value).minutos_dia; });
    const tipo = h("select", {}, opciones(["", "app", "escucha", "lectura", "conversacion", "escritura", "vocabulario"].map((v) => ({ valor: v })), (x) => x.valor || "Sin indicar"));
    const fecha = h("input", { type: "date", valor: hoyISO(), max: hoyISO() });
    return [...campo("Idioma", idioma), ...campo("Minutos", minutos), ...campo("Qué has hecho", tipo), ...campo("Día", fecha),
      h("p", { class: "sub" }, "Si lo has marcado como hecho en el plan del día ya cuenta: no lo registres dos veces."),
      enviar("Registrar", () => {
        const i = lista("idiomas").find((x) => String(x.id) === idioma.value);
        const d = { idioma_id: i.id, minutos: Number(minutos.value), fecha: fecha.value };
        if (!(d.minutos >= 1)) return falta("Minutos no válidos");
        if (tipo.value) d.tipo = tipo.value;
        return ["idioma_practica", d, `${i.nombre}: ${d.minutos} min`];
      })];
  },
  hogar() {
    if (!lista("hogar").length) return [h("p", { class: "vacio" }, "No hay tareas del hogar. Díselas al coordinador.")];
    const t = h("select", {}, opciones(lista("hogar"), (x) => `${x.nombre}${x.atrasada ? " (atrasada)" : ` · toca el ${x.proxima}`}`));
    const fecha = h("input", { type: "date", valor: hoyISO(), max: hoyISO() });
    return [...campo("Tarea", t), ...campo("Hecha el", fecha), enviar("Hecha", () => {
      const x = lista("hogar").find((y) => String(y.id) === t.value);
      return ["hogar_hecha", { tarea_hogar_id: x.id, fecha: fecha.value }, `Hogar: ${x.nombre}`];
    })];
  },
  contacto() {
    if (!lista("personas").length) return [h("p", { class: "vacio" }, "No hay personas apuntadas. Díselas al coordinador.")];
    const p = h("select", {}, opciones(lista("personas"), (x) => `${x.nombre}${x.sin_atender ? " (sin atender)" : ""}`));
    let tipo = "mensaje";
    const fecha = h("input", { type: "date", valor: hoyISO(), max: hoyISO() });
    const nota = h("input", { placeholder: "Opcional" });
    return [...campo("Con quién", p), h("label", {}, "Cómo"),
      segmentos([["mensaje", "Mensaje"], ["llamada", "Llamada"], ["quedada", "En persona"], ["videollamada", "Vídeo"]], "mensaje", (v) => { tipo = v; }),
      ...campo("Día", fecha), ...campo("Nota", nota), enviar("Registrar", () => {
        const x = lista("personas").find((y) => String(y.id) === p.value);
        const d = { persona_id: x.id, fecha: fecha.value, tipo };
        if (nota.value.trim()) d.nota = nota.value.trim();
        return ["social_contacto", d, `Contacto con ${x.nombre}`];
      })];
  },
  recordatorio() {
    const manana = new Date(Date.now() + 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const dia = h("input", { type: "date", valor: manana, min: hoyISO() });
    const horaC = h("input", { type: "time", valor: "09:00" });
    const texto = h("textarea", { placeholder: "Escríbelo para que se entienda solo, p. ej. «Reunión a las 12:50»" });
    return [h("div", { class: "dos" }, h("div", {}, ...campo("Día", dia)), h("div", {}, ...campo("Hora", horaC))), ...campo("Texto", texto),
      enviar("Programar", () => {
        if (!texto.value.trim() || !dia.value || !horaC.value) return falta("Falta el día, la hora o el texto");
        return ["recordatorio", { momento: `${dia.value}T${horaC.value}:00`, texto: texto.value.trim() }, `Recordatorio ${dia.value} ${horaC.value}`];
      })];
  },
  aire() {
    const aires = estado.foto?.aparatos?.aires || [];
    if (!aires.length) return [h("p", { class: "vacio" }, "El portátil aún no ha leído los aires.")];
    const d = { accion: "encender" };
    const equipo = h("select", {}, [...aires.map((a) => h("option", { value: a.nombre }, a.nombre)), h("option", { value: "todos" }, "Todos")]);
    const modo = h("select", {}, ["calor", "frio", "auto", "seco", "ventilador"].map((m) => h("option", { value: m }, m)));
    const temp = h("input", { type: "number", inputmode: "decimal", min: 16, max: 30, step: 0.5, valor: "21" });
    const dia = h("input", { type: "date", min: hoyISO() });
    const horaC = h("input", { type: "time" });
    const ajustar = () => { const a = aires.find((x) => x.nombre === equipo.value); if (a?.estado) { modo.value = a.estado.modo; temp.value = a.estado.temperatura; } };
    equipo.addEventListener("change", ajustar); ajustar();
    const extra = h("div", {}, ...campo("Modo", modo), ...campo("Temperatura (°C)", temp));
    return [...campo("Aire", equipo),
      segmentos([["encender", "Encender"], ["apagar", "Apagar"]], d.accion, (v) => { d.accion = v; extra.hidden = v === "apagar"; }),
      extra,
      h("div", { class: "dos" }, h("div", {}, ...campo("Día (vacío: ahora)", dia)), h("div", {}, ...campo("Hora", horaC))),
      h("p", { class: "sub" }, "El portátil lo hace en un par de minutos (o a la hora que pongas) y el resultado te llega por Telegram."),
      enviar("Enviar orden", () => {
        const datos = { equipo: equipo.value, accion: d.accion };
        if (d.accion === "encender") {
          const g = Number(String(temp.value).replace(",", "."));
          if (!(g >= 16 && g <= 30) || (g * 2) % 1) return falta("Temperatura de 16 a 30, en pasos de 0,5");
          Object.assign(datos, { modo: modo.value, temperatura: g });
        }
        if (dia.value || horaC.value) {
          if (!dia.value || !horaC.value) return falta("Pon el día y la hora, o deja los dos vacíos");
          datos.momento = `${dia.value}T${horaC.value}:00`;
        }
        const nombre = equipo.value === "todos" ? "todos los aires" : equipo.value;
        return ["aire", datos, `${d.accion === "encender" ? `Encender ${nombre} en ${datos.modo} a ${datos.temperatura} °C` : `Apagar ${nombre}`}${datos.momento ? ` el ${datos.momento.slice(0, 16).replace("T", " a las ")}` : ""}`];
      })];
  },
  termo() {
    const t = estado.foto?.aparatos?.termo;
    if (!t) return [h("p", { class: "vacio" }, "El portátil aún no ha leído el termo.")];
    const temp = h("input", { type: "number", inputmode: "numeric", min: t.minima || 50, max: t.maxima || 70, step: 1, valor: String(t.pedida || 60) });
    const hasta = h("input", { type: "date", min: hoyISO() });
    const boton = (texto, datos, resumen, clase = "secundario") => h("button", { class: clase, type: "button", onclick: async (e) => {
      const r = typeof datos === "function" ? datos() : ["termo", datos, resumen];
      if (!r) return;
      e.target.disabled = true;
      await nuevaEntrada(...r);
      estado.formulario = null;
      pintar();
    } }, texto);
    return [
      !t.conectado ? h("div", { class: "aviso-caja" }, `El termo no está conectado a la nube desde el ${t.ultimo_dato ? fechaLarga(t.ultimo_dato.slice(0, 10)) : "?"}: las órdenes se rechazarán hasta que vuelva a tener wifi (app Cozytouch).`) : null,
      h("p", { class: "sub" }, `Agua a ${grados(t.temperatura)}, pedida ${grados(t.pedida)} · modo ${t.modo}${t.boost ? " · boost" : ""}${t.ausencia ? " · en ausencia" : ""}`),
      ...campo(`Temperatura del agua (${t.minima || 50}–${t.maxima || 70} °C)`, temp),
      boton("Poner temperatura", () => {
        const g = Number(temp.value);
        if (!(g >= (t.minima || 50) && g <= (t.maxima || 70))) return falta("Temperatura fuera del rango del termo");
        return ["termo", { orden: "temperatura", temperatura: g }, `Termo a ${g} °C`];
      }, null, "primario"),
      h("div", { class: "dos" },
        boton(t.boost ? "Quitar boost" : "Boost", { orden: "boost", boost: !t.boost }, t.boost ? "Termo: quitar boost" : "Termo: boost"),
        boton(t.modo === "eco" ? "Modo manual" : "Modo eco", { orden: "modo", modo: t.modo === "eco" ? "manual" : "eco" }, `Termo: modo ${t.modo === "eco" ? "manual" : "eco"}`)),
      ...campo("Ausencia hasta (vuelve a calentar ese día)", hasta),
      h("div", { class: "dos" },
        boton("Poner ausencia", () => hasta.value ? ["termo", { orden: "ausencia", hasta: `${hasta.value}T00:00:00` }, `Termo: ausencia hasta el ${hasta.value}`] : falta("Elige el día de vuelta")),
        t.ausencia ? boton("Quitar ausencia", { orden: "quitar_ausencia" }, "Termo: quitar ausencia") : null)];
  },
  aportacion() {
    if (!lista("fondos").length) return [h("p", { class: "vacio" }, "No hay fondos en la cartera.")];
    const fondos = lista("fondos").map((x, i) => ({ ...x, valor: i }));
    const f = h("select", {}, opciones(fondos, (x) => `${x.nombre || x.isin} · ${x.cuenta}`));
    const importe = h("input", { type: "number", inputmode: "decimal", min: 0.01, step: 0.01, placeholder: "€" });
    const fecha = h("input", { type: "date", valor: hoyISO(), max: hoyISO() });
    return [...campo("Fondo y cuenta", f), ...campo("Importe (€)", importe), ...campo("Día", fecha),
      h("p", { class: "sub" }, "Queda como estimada hasta que confirmes el valor liquidativo con el coordinador."),
      enviar("Registrar aportación", () => {
        const x = fondos[Number(f.value)];
        const eur = Number(String(importe.value).replace(",", "."));
        if (!(eur > 0)) return falta("Importe no válido");
        return ["aportacion", { isin: x.isin, cuenta_id: x.cuenta_id, importe: eur, fecha: fecha.value }, `Aportación ${eur} € a ${x.nombre || x.isin}`];
      })];
  },
};

// --- Actividad y ajustes ---------------------------------------------------------------------------

function pantallaActividad() {
  const res = resultados();
  const filas = [...estado.cola].sort((a, b) => b.creada.localeCompare(a.creada)).map((e) => {
    const r = res[e.id];
    const chipEstado = r ? (r.estado === "aplicada" ? h("span", { class: "chip bien" }, "aplicada") : h("span", { class: "chip critico" }, "rechazada"))
      : e.enviada ? h("span", { class: "chip aviso" }, "en el buzón") : h("span", { class: "chip" }, "sin enviar");
    const detalle = r ? (r.resultado?.motivo || r.resultado?.texto || "") : e.enviada ? "Esperando a que el portátil la recoja." : "Se enviará en cuanto haya conexión.";
    return h("div", { class: "fila" }, h("span", { class: "hora" }, hora(e.creada)),
      h("div", { class: "cuerpo" }, h("div", { class: "titulo" }, e.resumen), h("div", { class: "detalle" }, detalle),
        r?.resultado?.aviso ? h("div", { class: "aviso-caja arriba" }, r.resultado.aviso) : null), chipEstado);
  });
  return [tarjeta("Actividad", `Lo enviado los últimos ${DIAS_HISTORIAL} días y lo que respondió el portátil.`,
    filas.length ? filas : h("p", { class: "vacio" }, "Nada todavía."))];
}

function pantallaAjustes() {
  const a = estado.ajustes;
  return [tarjeta("Conexión", null,
    h("p", {}, "Buzón: ", h("span", { class: "mono" }, a.repo)),
    h("p", {}, `Datos del portátil: ${estado.foto?.generada ? haceCuanto(estado.foto.generada) : "aún ninguno"}.`),
    h("button", { class: "primario", type: "button", onclick: () => sincronizar(true) }, "Sincronizar ahora")),
  tarjeta("Desemparejar", "Borra de este móvil la clave, el token y la cola (lo no enviado se pierde). Para volver a usarla hay que emparejar de nuevo.",
    h("button", { class: "secundario", type: "button", onclick: async () => {
      if (!confirm("¿Borrar la clave, el token y los datos de este móvil?")) return;
      await almacen.borrarTodo();
      location.reload();
    } }, "Desemparejar este móvil")),
  h("p", { class: "sub centrado" }, `LifeOS móvil ${VERSION}`)];
}

// --- emparejar --------------------------------------------------------------------------------------

function pantallaEmparejar() {
  const clave = h("textarea", { placeholder: "La clave que muestra `lifeos app clave` en el portátil", autocomplete: "off", spellcheck: "false", class: "mono" });
  const token = h("input", { type: "password", autocomplete: "off", placeholder: "github_pat_…" });
  const repo = h("input", { valor: REPO_POR_DEFECTO, autocapitalize: "off" });
  const api = h("input", { valor: API_POR_DEFECTO, autocapitalize: "off" });
  const error = h("div", { class: "error-caja", hidden: true });
  const boton = h("button", { class: "primario", type: "button", onclick: async () => {
    error.hidden = true;
    boton.disabled = true;
    try {
      const k = await importarClave(clave.value);
      const ajustes = { token: token.value.trim(), repo: repo.value.trim(), api: api.value.trim().replace(/\/$/, "") };
      if (!ajustes.token) throw new Error("Falta el token de GitHub.");
      estado.ajustes = ajustes;
      const r = await github("GET", "contents/README.md");
      if (r.status === 401) throw new Error("GitHub no acepta el token.");
      if (!r.ok) throw new Error(`No se puede leer el buzón (${r.status}): comprueba el repositorio y que el token tenga acceso a él.`);
      estado.clave = k;
      try { await traerInstantanea(); } catch (e) { throw new Error(e.message.includes("descifrar") ? "La clave no es la del portátil." : e.message); }
      await almacen.guardar("ajustes", ajustes);
      await almacen.guardar("clave", k);
      toast("Emparejado");
      pintar();
    } catch (e) {
      estado.ajustes = null;
      estado.clave = null;
      error.textContent = e.message;
      error.hidden = false;
    } finally { boton.disabled = false; }
  } }, "Emparejar");
  return [tarjeta("Emparejar con el portátil", "Una sola vez. La clave cifra todo lo que sale del móvil; el token solo deja escribir en el buzón.",
    ...campo("Clave de cifrado", clave), ...campo("Token de GitHub", token),
    h("details", {}, h("summary", {}, "Avanzado"), ...campo("Repositorio del buzón", repo), ...campo("API", api)),
    error, boton)];
}

// --- armazón ----------------------------------------------------------------------------------------

const ICONOS = {
  hoy: "M4 5h16v15H4zM4 9h16M9 3v4M15 3v4",
  anadir: "M12 5v14M5 12h14",
  actividad: "M4 12h4l3-7 4 14 3-7h2",
  repasar: "M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h6M8 11h6",
  ajustes: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
};

function icono(d) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor");
  s.setAttribute("stroke-width", "1.8"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", d);
  s.append(p);
  return s;
}

function pintarCabecera() {
  const e = document.querySelector(".estado");
  if (!e) return;
  const sinEnviar = estado.cola.filter((x) => !x.enviada).length;
  e.className = "estado" + (estado.red && !estado.sincronizando ? " mal" : "");
  e.textContent = estado.red || (estado.foto?.generada ? `Portátil: ${haceCuanto(estado.foto.generada)}` : "") + (sinEnviar ? ` · ${sinEnviar} sin enviar` : "");
}

function pintar() {
  const raiz = document.getElementById("app");
  const emparejado = estado.ajustes && estado.clave;
  const titulo = !emparejado ? "LifeOS" : { hoy: estado.foto ? fechaLarga(hoyISO()) : "Hoy", anadir: "Añadir", repasar: "Repasar", actividad: "Actividad", ajustes: "Ajustes" }[estado.pestana];
  const cabecera = h("header", { class: "barra" }, h("div", { class: "logo", "aria-hidden": "true" }, "LO"), h("h1", {}, titulo), h("div", { class: "estado", "aria-live": "polite" }));
  const contenido = !emparejado ? pantallaEmparejar() : { hoy: pantallaHoy, anadir: pantallaAnadir, repasar: pantallaRepasar, actividad: pantallaActividad, ajustes: pantallaAjustes }[estado.pestana]();
  const res = resultados();
  const sinRespuesta = estado.cola.filter((e) => !res[e.id]).length;
  const nav = emparejado ? h("nav", { class: "pestanas" }, [["hoy", "Hoy"], ["anadir", "Añadir"], ["repasar", "Repasar"], ["actividad", "Actividad"], ["ajustes", "Ajustes"]].map(([id, nombre]) =>
    h("button", { type: "button", "aria-current": estado.pestana === id ? "page" : null, onclick: () => { estado.pestana = id; estado.formulario = null; pintar(); window.scrollTo(0, 0); } },
      icono(ICONOS[id]), nombre, id === "actividad" && sinRespuesta ? h("span", { class: "insignia" }, sinRespuesta) : null))) : null;
  raiz.replaceChildren(cabecera, h("main", {}, contenido.filter(Boolean)), nav || "");
  pintarCabecera();
}

async function iniciar() {
  estado.ajustes = (await almacen.leer("ajustes")) || null;
  estado.clave = (await almacen.leer("clave")) || null;
  estado.foto = (await almacen.leer("foto")) || null;
  estado.cola = await almacen.cola();
  pintar();
  if (estado.ajustes && estado.clave) sincronizar();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sincronizar(); });
  window.addEventListener("online", () => sincronizar());
  setInterval(() => { if (document.visibilityState === "visible") sincronizar(); }, 60000);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
}

iniciar();
