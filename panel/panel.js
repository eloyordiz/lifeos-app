/* Panel de LifeOS: solo lectura. Todo el texto de datos entra con textContent (nunca innerHTML). */
"use strict";

// --- utilidades -------------------------------------------------------------------------

const SVGNS = "http://www.w3.org/2000/svg";
const DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function h(tag, attrs, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of hijos.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
function s(tag, attrs, ...hijos) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) el.setAttribute(k, v);
  for (const c of hijos.flat(Infinity)) if (c) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
const num = (x, d = 1) => x === null || x === undefined ? "—" :
  Number(x).toLocaleString("es-ES", { maximumFractionDigits: d, minimumFractionDigits: 0 });
const fecha = (iso) => iso ? new Date(iso.slice(0, 10) + "T12:00:00") : null;
const diaCorto = (iso) => { const f = fecha(iso); return f ? `${DIAS[(f.getDay() + 6) % 7]} ${f.getDate()}/${f.getMonth() + 1}` : "—"; };
const fechaLarga = (iso) => { const f = fecha(iso); return f ? `${f.getDate()} ${MESES[f.getMonth()]}` : "—"; };
const sumarDias = (iso, n) => { const f = fecha(iso); f.setDate(f.getDate() + n); return f.toISOString().slice(0, 10); };
const horaMin = (h) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
const momento = (iso) => iso ? `${diaCorto(iso)} ${iso.slice(11, 16)}` : "—";
const hoyISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function vacio(titulo, texto) { return h("div", { class: "vacio" }, h("b", {}, titulo), texto || ""); }
function tarjeta(clase, titulo, sub, ...contenido) {
  const t = h("section", { class: `tarjeta ${clase}` });
  if (titulo) t.append(typeof titulo === "string" ? h("h2", {}, titulo) : titulo);
  if (sub) t.append(h("p", { class: "sub" }, sub));
  t.append(...contenido.flat(Infinity).filter(Boolean));
  return t;
}
function titulo(texto, enlace) {
  return h("h2", {}, texto, enlace ? h("a", { class: "mas", href: `#${enlace}` }, "Ver módulo →") : null);
}
function cifra(valor, unidad, rotulo, nota) {
  return h("div", { class: "cifra" }, h("div", { class: "valor" }, valor, unidad ? h("small", {}, unidad) : null),
    h("div", { class: "rotulo" }, rotulo), nota ? h("div", { class: "nota" }, nota) : null);
}
function chip(texto, clase = "") { return h("span", { class: `chip ${clase}` }, texto); }
function tabla(columnas, filas, opciones = {}) {
  if (!filas.length) return vacio(opciones.vacio || "Sin datos todavía");
  return h("div", { class: "tabla-env" }, h("table", {},
    h("thead", {}, h("tr", {}, columnas.map(c => h("th", { class: c.num ? "num" : "" }, c.t)))),
    h("tbody", {}, filas.map(f => h("tr", {}, columnas.map(c => {
      const v = c.f(f);
      return h("td", { class: c.num ? "num" : "" }, v === null || v === undefined || v === "" ? "—" : v);
    }))))));
}
function datosEnTabla(columnas, filas, texto = "Ver los datos en tabla") {
  return h("details", { class: "datos" }, h("summary", {}, texto), tabla(columnas, filas));
}
function leyenda(series) {
  return h("div", { class: "leyenda" }, series.map(x => h("span", {}, h("i", { class: "punto", style: `background:${x.color}` }), x.nombre)));
}
const ESTADO_CHIP = {
  activo: "bien", activa: "bien", aceptada: "bien", hecha: "bien", hecho: "bien", aplicado: "bien", enviado: "info",
  propuesta: "info", pendiente: "aviso", pausado: "aviso", mejorando: "aviso", pendiente_propietario: "serio",
  rechazado: "critico", rechazada: "critico", descartada: "", cerrado: "", resuelta: "", caducado: "", cancelado: "",
};

// --- tooltip ----------------------------------------------------------------------------

function tooltip(contenedor) {
  const t = h("div", { class: "tooltip", role: "status" });
  contenedor.append(t);
  return {
    mostrar(x, y, filas) {
      t.replaceChildren(...filas.map(f => f instanceof Node ? f : typeof f === "string" ? h("div", {}, f) :
        h("div", { class: "t-fila" }, f.color ? h("i", { class: "punto", style: `background:${f.color}` }) : null,
          f.b ? h("b", {}, f.b) : null, f.t || "")));
      t.style.left = `${x}px`; t.style.top = `${y}px`; t.style.opacity = 1;
    },
    ocultar() { t.style.opacity = 0; },
  };
}

// Los gráficos se dibujan al ancho real de su tarjeta (el texto mantiene su tamaño) y se redibujan al cambiar.
function responsivo(construir) {
  const caja = h("div", { class: "grafico" });
  let ancho = 0;
  new ResizeObserver(() => {
    const w = Math.round(caja.clientWidth);
    if (w > 0 && Math.abs(w - ancho) > 2) { ancho = w; caja.replaceChildren(); construir(caja, w); }
  }).observe(caja);
  return caja;
}

// --- gráfico de líneas (un solo eje y) ---------------------------------------------------

function lineas({ series, desde, hasta, yMin, yMax, pasos, ref, alto = 220, fmt = (v) => num(v), marcar, continua = false }) {
  return responsivo((caja, W) => {
  const H = alto, M = { l: 40, r: 14, t: 12, b: 26 };
  const dias = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  const n = Math.max(dias.length - 1, 1);
  const X = (i) => M.l + (W - M.l - M.r) * i / n;
  const Y = (v) => M.t + (H - M.t - M.b) * (1 - (v - yMin) / (yMax - yMin));
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  for (const v of pasos) {
    svg.append(s("line", { x1: M.l, x2: W - M.r, y1: Y(v), y2: Y(v), stroke: "var(--rejilla)", "stroke-width": 1 }));
    svg.append(s("text", { x: M.l - 8, y: Y(v) + 4, "text-anchor": "end" }, fmt(v)));
  }
  svg.append(s("line", { x1: M.l, x2: W - M.r, y1: H - M.b, y2: H - M.b, stroke: "var(--eje)" }));
  const cadaX = Math.max(1, Math.ceil(dias.length / Math.max(2, Math.floor((W - M.l) / 78))));
  dias.forEach((d, i) => {
    if (i % cadaX === 0) svg.append(s("text", { x: X(i), y: H - 8, "text-anchor": "middle" }, diaCorto(d)));
  });
  if (ref) {
    svg.append(s("line", { x1: M.l, x2: W - M.r, y1: Y(ref.y), y2: Y(ref.y), stroke: "var(--tinta-3)",
      "stroke-dasharray": "4 4", "stroke-width": 1 }));
    svg.append(s("text", { x: M.l + 6, y: Y(ref.y) - 5, "text-anchor": "start" }, ref.texto));
  }
  const indice = Object.fromEntries(dias.map((d, i) => [d, i]));
  for (const se of series) {
    let tramo = [];
    const tramos = [];
    for (const d of dias) {
      const p = se.datos.find(q => q.x === d);
      if (p && p.y !== null && p.y !== undefined) tramo.push([X(indice[d]), Y(p.y)]);
      else if (tramo.length && !continua) { tramos.push(tramo); tramo = []; }
    }
    if (tramo.length) tramos.push(tramo);
    for (const t of tramos) {
      if (t.length > 1) svg.append(s("path", { d: "M" + t.map(p => p.join(",")).join("L"), fill: "none",
        stroke: se.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    }
    for (const p of se.datos) {
      if (p.y === null || p.y === undefined || !(p.x in indice)) continue;
      const hueco = marcar && marcar(p);
      svg.append(s("circle", { cx: X(indice[p.x]), cy: Y(p.y), r: continua && se.datos.length > 40 ? 2 : 4, fill: hueco ? "var(--superficie)" : se.color,
        stroke: hueco ? se.color : "var(--superficie)", "stroke-width": 2 }));
    }
  }
  caja.append(svg);
  const tt = tooltip(caja);
  const guia = s("line", { y1: M.t, y2: H - M.b, stroke: "var(--tinta-3)", "stroke-width": 1, opacity: 0 });
  svg.append(guia);
  const capa = s("rect", { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, fill: "transparent" });
  const conDatos = [...new Set(series.flatMap(se => se.datos.filter(p => p.y !== null && p.y !== undefined && p.x in indice).map(p => indice[p.x])))].sort((a, b) => a - b);
  svg.append(capa);
  capa.addEventListener("mousemove", (e) => {
    const r = svg.getBoundingClientRect();
    const xv = (e.clientX - r.left) * W / r.width;
    let i = Math.max(0, Math.min(dias.length - 1, Math.round((xv - M.l) / (W - M.l - M.r) * n)));
    // Series con datos dispersos (valoraciones de la cartera): el cursor salta a la fecha con datos más cercana.
    if (continua && conDatos.length) i = conDatos.reduce((a, b) => Math.abs(b - i) < Math.abs(a - i) ? b : a);
    const d = dias[i];
    const filas = [h("div", {}, h("b", {}, diaCorto(d)))];
    for (const se of series) {
      const p = se.datos.find(q => q.x === d);
      if (continua && (!p || p.y === null)) continue;
      filas.push({ color: se.color, t: `${se.nombre}: ${p && p.y !== null ? fmt(p.y) : "sin dato"}${p && p.nota ? ` · ${p.nota}` : ""}` });
    }
    guia.setAttribute("x1", X(i)); guia.setAttribute("x2", X(i)); guia.setAttribute("opacity", 0.6);
    tt.mostrar(X(i) * r.width / W, M.t * r.height / H, filas);
  });
  capa.addEventListener("mouseleave", () => { tt.ocultar(); guia.setAttribute("opacity", 0); });
  });
}

// --- barras (apiladas por categoría, con marcador opcional) ------------------------------

function barras({ grupos, claves, alto = 200, fmt = (v) => num(v), marcador, etiqueta = (g) => g.x }) {
  return responsivo((caja, W) => {
  const H = alto, M = { l: 40, r: 10, t: 14, b: 26 };
  const total = (g) => claves.reduce((a, c) => a + (g.valores[c.k] || 0), 0);
  let maximo = Math.max(1, ...grupos.map(g => Math.max(total(g), marcador ? (g[marcador.k] || 0) : 0)));
  const paso = maximo <= 5 ? 1 : maximo <= 10 ? 2 : Math.ceil(maximo / 5 / 10) * 10 || 1;
  maximo = Math.ceil(maximo / paso) * paso;
  const Y = (v) => M.t + (H - M.t - M.b) * (1 - v / maximo);
  const ancho = (W - M.l - M.r) / grupos.length;
  const bw = Math.min(34, ancho * 0.56);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  for (let v = 0; v <= maximo; v += paso) {
    svg.append(s("line", { x1: M.l, x2: W - M.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? "var(--eje)" : "var(--rejilla)" }));
    svg.append(s("text", { x: M.l - 8, y: Y(v) + 4, "text-anchor": "end" }, fmt(v)));
  }
  caja.append(svg);
  const tt = tooltip(caja);
  const cadaE = Math.max(1, Math.ceil(grupos.length / Math.max(2, Math.floor((W - M.l) / 56))));
  grupos.forEach((g, i) => {
    const cx = M.l + ancho * (i + 0.5);
    let base = 0;
    const visibles = claves.filter(c => g.valores[c.k]);
    visibles.forEach((c, j) => {
      const v = g.valores[c.k];
      const y0 = Y(base), y1 = Y(base + v);
      const arriba = j === visibles.length - 1;
      const alto_ = Math.max(0, y0 - y1 - (arriba ? 0 : 2));
      const r = arriba ? Math.min(4, alto_ / 2) : 0;
      const x = cx - bw / 2;
      const d = `M${x},${y0} L${x},${y1 + r} Q${x},${y1} ${x + r},${y1} L${x + bw - r},${y1} Q${x + bw},${y1} ${x + bw},${y1 + r} L${x + bw},${y0} Z`;
      svg.append(s("path", { d: arriba ? d : `M${x},${y0} h${bw} v${-alto_} h${-bw} Z`, fill: c.color }));
      base += v;
    });
    if (marcador && g[marcador.k]) {
      svg.append(s("line", { x1: cx - bw / 2 - 4, x2: cx + bw / 2 + 4, y1: Y(g[marcador.k]), y2: Y(g[marcador.k]),
        stroke: "var(--tinta)", "stroke-width": 2, "stroke-linecap": "round" }));
    }
    if (i % cadaE === 0) svg.append(s("text", { x: cx, y: H - 8, "text-anchor": "middle" }, etiqueta(g)));
    const zona = s("rect", { x: M.l + ancho * i, y: M.t, width: ancho, height: H - M.t - M.b, fill: "transparent" });
    zona.addEventListener("mousemove", () => {
      const r = svg.getBoundingClientRect();
      const filas = [h("div", {}, h("b", {}, g.titulo || etiqueta(g)))];
      for (const c of claves) if (g.valores[c.k]) filas.push({ color: c.color, t: `${c.nombre}: ${fmt(g.valores[c.k])}` });
      if (!visibles.length) filas.push("Nada registrado");
      if (marcador && g[marcador.k] !== undefined) filas.push(`${marcador.nombre}: ${fmt(g[marcador.k])}`);
      for (const extra of g.extra || []) filas.push(extra);
      tt.mostrar(cx * r.width / W, Y(Math.max(total(g), g[marcador?.k] || 0)) * r.height / H, filas);
    });
    zona.addEventListener("mouseleave", () => tt.ocultar());
    svg.append(zona);
  });
  });
}

function progreso(nombre, hecho, objetivo, unidad, esperado, color = "var(--s1)") {
  const pct = objetivo ? Math.min(100, hecho / objetivo * 100) : 0;
  return h("div", { class: "progreso" },
    h("div", { class: "fila" }, h("span", {}, nombre), h("span", {}, `${num(hecho)} de ${num(objetivo)} ${unidad}`)),
    h("div", { class: "barra", title: esperado !== undefined ? `Esperado hasta ayer: ${num(esperado)} ${unidad}` : "" },
      h("i", { style: `width:${pct}%;background:${color}` }),
      esperado !== undefined && objetivo ? h("b", { style: `left:calc(${Math.min(100, esperado / objetivo * 100)}% - 1px)` }) : null));
}

// --- módulos ------------------------------------------------------------------------------

const ICONOS = {
  resumen: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  sueno: "M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5z",
  entreno: "M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12",
  salud: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  proyectos: "M4 6h16M4 12h10M4 18h7",
  habitos: "M5 12l4 4L19 6",
  agenda: "M4 6h16v14H4zM4 10h16M9 3v4M15 3v4",
  revision: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
  estudio: "M2 8l10-5 10 5-10 5zM6 10v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5",
  notas: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5",
  finanzas: "M3 7h18v12H3zM3 11h18M7 15h3M16 5V3M8 5V3",
  inversion: "M3 20h18M5 16l5-5 4 3 6-7M15 7h5v5",
  documentos: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4",
  hogar: "M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-5h4v5",
  social: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 3.5 6",
  idiomas: "M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c0 4-3 8-7 9M13 21l4-10 4 10M14.5 17h5",
  sistema: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a8 8 0 0 0 0-6l2-1.5-2-3.4-2.4 1a8 8 0 0 0-5-3L11.6 0h-4L7.2 2.1a8 8 0 0 0-5 3l-2.4-1",
};
const MODULOS = [
  { id: "resumen", nombre: "Resumen", desc: "Tu día y tu semana", color: "var(--acento)" },
  { id: "sueno", nombre: "Sueño y energía", desc: "Check-ins y tendencias", color: "var(--s7)" },
  { id: "entreno", nombre: "Entreno", desc: "Plan, historial y entrenador", color: "var(--s1)" },
  { id: "salud", nombre: "Salud", desc: "Molestias y restricciones", color: "var(--s8)" },
  { id: "proyectos", nombre: "Proyectos y tareas", desc: "Horas del mes y próximas acciones", color: "var(--s2)" },
  { id: "habitos", nombre: "Hábitos", desc: "Constancia semanal", color: "var(--s6)" },
  { id: "agenda", nombre: "Agenda", desc: "Semana, cambios y avisos", color: "var(--s3)" },
  { id: "estudio", nombre: "Estudio", desc: "Temario, fases, repasos y crédito", color: "var(--s4)" },
  { id: "idiomas", nombre: "Idiomas", desc: "Práctica diaria y vocabulario", color: "var(--s5)" },
  { id: "finanzas", nombre: "Finanzas", desc: "Cuentas, gastos y ahorro", color: "var(--s7)" },
  { id: "inversion", nombre: "Inversión", desc: "Cartera, rentabilidad y reparto", color: "var(--s1)" },
  { id: "documentos", nombre: "Documentos", desc: "Vencimientos y garantías", color: "var(--s4)" },
  { id: "hogar", nombre: "Hogar", desc: "Aparatos y mantenimiento", color: "var(--s6)" },
  { id: "social", nombre: "Vida social y ocio", desc: "Personas, cumpleaños y descanso", color: "var(--s5)" },
  { id: "notas", nombre: "Notas", desc: "Segundo cerebro", color: "var(--s3)" },
  { id: "revision", nombre: "Revisión semanal", desc: "Resumen, propuestas y decisiones", color: "var(--s5)" },
  { id: "sistema", nombre: "Sistema", desc: "Coordinador, copias y cupo", color: "var(--tinta-2)" },
];
function icono(id) {
  return s("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2,
    "stroke-linecap": "round", "stroke-linejoin": "round" }, s("path", { d: ICONOS[id] }));
}
const GRUPOS = [
  { k: "empuje", nombre: "Empuje", color: "var(--s1)" }, { k: "tiron", nombre: "Tirón", color: "var(--s2)" },
  { k: "pierna", nombre: "Pierna", color: "var(--s3)" }, { k: "otro", nombre: "Otro", color: "var(--s4)" },
];
const TIPOS_BLOQUE = {
  trabajo: { n: "Trabajo", c: "var(--s1)" }, pausa: { n: "Pausa", c: "var(--s4)", oscuro: true },
  entreno: { n: "Entreno", c: "var(--s2)" }, proyecto: { n: "Proyecto", c: "var(--s7)" },
  estudio: { n: "Estudio", c: "var(--s3)" }, hogar: { n: "Hogar", c: "var(--s6)" }, ocio: { n: "Ocio", c: "var(--s5)" },
  sueno: { n: "Sueño", c: "var(--tinta-3)" },
};

// --- secciones ---------------------------------------------------------------------------

function cabecera(t, sub, extra) {
  return h("div", { class: "cabecera" }, h("div", {}, h("h1", {}, t), sub ? h("p", {}, sub) : null),
    extra || h("span", { class: "etiqueta-ro" }, "🔒 Solo lectura"));
}

function graficoCheckins(checkins, dias, objetivo) {
  // Desde el primer dato (con un margen), sin pasar de ``dias`` ni bajar de 14.
  const hasta = hoyISO();
  const primero = checkins.length ? sumarDias(checkins[0].fecha, -2) : hasta;
  const desde = [sumarDias(hasta, -(dias - 1)), primero, sumarDias(hasta, -13)].sort()[1];
  const nota = (c) => !c.respondido ? "sin respuesta (día medio asumido)" : c.excepcional ? `excepcional: ${c.nota_excepcional}` : null;
  const marcar = (p) => p.hueco;
  const pt = (c, k) => ({ x: c.fecha, y: c[k], nota: nota(c), hueco: !c.respondido || c.excepcional });
  const sueno = lineas({ series: [{ nombre: "Sueño", color: "var(--s7)", datos: checkins.map(c => pt(c, "horas_sueno")) }],
    desde, hasta, yMin: 4, yMax: 10, pasos: [4, 5, 6, 7, 8, 9, 10], ref: { y: objetivo, texto: `objetivo ${objetivo} h` },
    fmt: (v) => `${num(v)} h`, marcar });
  const series = [{ nombre: "Energía", color: "var(--s1)", datos: checkins.map(c => pt(c, "energia")) },
    { nombre: "Ánimo", color: "var(--s2)", datos: checkins.map(c => pt(c, "animo")) }];
  const ea = lineas({ series, desde, hasta, yMin: 1, yMax: 5, pasos: [1, 2, 3, 4, 5], alto: 180, marcar });
  return { sueno, ea, leyendaEA: leyenda(series) };
}

function render_resumen(d) {
  const ci = d.checkin;
  const habCumplidos = d.habitos.filter(x => x.cumplida).length;
  const entrenos = d.entrenos_semana;
  const hechos = entrenos.filter(e => e.estado === "hecha").length;
  const saludo = new Date().getHours() < 14 ? "Buenos días" : new Date().getHours() < 21 ? "Buenas tardes" : "Buenas noches";
  const f = fecha(d.hoy);
  const cifras = tarjeta("c12", null, null, h("div", { class: "cifras" },
    cifra(ci && ci.respondido ? num(ci.horas_sueno) : "—", ci && ci.respondido ? "h" : "", "Sueño de anoche",
      ci ? (ci.respondido ? `energía ${ci.energia}/5 · ánimo ${ci.animo}/5` : "sin respuesta: día medio") : "check-in pendiente"),
    cifra(`${hechos}`, `/ ${entrenos.length}`, "Entrenos esta semana", d.mesociclo ? `${d.mesociclo.ref} · ${d.mesociclo.tipo}` : "sin mesociclo esta semana"),
    cifra(`${habCumplidos}`, `/ ${d.habitos.length}`, "Hábitos con la semana cumplida",
      `${d.habitos.filter(x => x.en_camino).length} en camino`),
    cifra(d.sueno.media_periodo_h !== null ? num(d.sueno.media_periodo_h) : "—", d.sueno.media_periodo_h !== null ? "h" : "",
      "Sueño medio (4 semanas)", d.sueno.tendencia_periodo ? `tendencia: ${d.sueno.tendencia_periodo}` : "aún pocos datos"),
    cifra(`${d.tareas_pendientes}`, "", "Tareas pendientes", `${d.bandeja} en la bandeja`),
  ));

  const plan = d.plan_dia;
  const planDia = tarjeta("c7", titulo("Plan de hoy", "agenda"),
    plan ? `Versión ${plan.version} · ${plan.estado}${plan.explicacion ? ` · ${plan.explicacion}` : ""}` : null,
    plan && plan.bloques.length ? h("ul", { class: "lista" }, plan.bloques.map(b => h("li", {},
      h("span", { class: "hora" }, `${b.inicio}–${b.fin}`),
      h("span", { class: "cuerpo" }, h("b", {}, b.titulo || b.tipo), b.razon ? h("small", {}, b.razon) : null),
      chip(b.estado, ESTADO_CHIP[b.estado] || "")))) :
      vacio("Sin cuadrante para hoy", "Se genera tras el check-in de la mañana."));

  const alertas = tarjeta("c5", "Atención", d.alertas.length ? "Lo que conviene tener en cuenta" : null,
    d.alertas.length ? d.alertas.map(a => h("div", { class: `alerta ${a.nivel}` },
      h("span", { class: "icono" }, a.nivel === "critico" ? "!" : a.nivel === "serio" ? "!" : "i"), h("span", {}, a.texto))) :
      h("div", { class: "alerta bien" }, h("span", { class: "icono" }, "✓"), h("span", {}, "Nada pendiente: sin alarmas, restricciones ni conflictos previstos.")));

  const g = graficoCheckins(d.checkins, 14, 7);
  const sueno = tarjeta("c7", titulo("Sueño, últimos 14 días", "sueno"), "Círculo hueco: día sin respuesta o excepcional (no cuenta en las tendencias).",
    d.checkins.length ? g.sueno : vacio("Aún no hay check-ins"));

  const habs = tarjeta("c5", titulo("Hábitos de la semana", "habitos"), null,
    d.habitos.length ? d.habitos.map(x => progreso(x.nombre, x.cumplidos, x.objetivo, "días", undefined,
      x.cumplida ? "var(--bien)" : "var(--s1)")) : vacio("Sin hábitos activos"));

  const ent = tarjeta("c6", titulo("Entrenos de la semana", "entreno"), null,
    entrenos.length ? h("ul", { class: "lista" }, entrenos.map(e => h("li", {},
      h("span", { class: "hora" }, diaCorto(e.fecha)),
      h("span", { class: "cuerpo" }, h("b", {}, `${e.grupo} · ${e.lugar || "—"}`), h("small", {}, `${e.inicio || ""}–${e.fin || ""} · ${e.intensidad || ""}`)),
      chip(e.estado, ESTADO_CHIP[e.estado] || "")))) :
      vacio("Sin entrenos planificados", d.mesociclo ? `Falta la semana ${d.mesociclo.ref} del entrenador.` : ""));

  const proy = tarjeta("c6", titulo("Proyectos este mes", "proyectos"), "La marca vertical es lo esperado hasta ayer.",
    d.proyectos.length ? d.proyectos.map(p => progreso(p.nombre, p.hecho_h, p.objetivo_h, "h", p.esperado_hasta_ayer_h)) :
      d.proyectos_activos.length ? h("ul", { class: "lista" }, d.proyectos_activos.map(p => h("li", {},
        h("span", { class: "cuerpo" }, h("b", {}, p.nombre), h("small", {}, `→ ${p.proxima_accion || "sin próxima acción"}`))))) :
        vacio("Sin proyectos activos"));

  const estudios = (d.estudio || []).map(e => tarjeta("c6", titulo(`Estudio · ${e.nombre}`, "estudio"),
    [e.fase ? `Fase: ${e.fase}` : null, e.dias_examen !== null && e.dias_examen >= 0 ? `examen en ${e.dias_examen} días` : null].filter(Boolean).join(" · ") || null,
    progreso("Teoría hecha", e.teoria_hecha, e.bloques, "bloques", undefined, "var(--s4)"),
    progreso("Dominados", e.dominados, e.bloques, "bloques", undefined, "var(--bien)"),
    h("p", { class: "sub" }, e.bloque_actual ? `Toca: ${e.bloque_actual}` : "Sin bloque pendiente",
      e.repasos_hoy ? ` · ${e.repasos_hoy} repasos para hoy` : "")));

  const idiomasHoy = (d.idiomas || []).length ? tarjeta("c6", titulo("Idiomas", "idiomas"), "Minutos de esta semana frente al objetivo.",
    d.idiomas.map(x => [progreso(`${x.nombre}${x.objetivo ? ` → ${x.objetivo}` : ""}`, x.semana.minutos, x.semana.objetivo_min, "min",
      x.semana.esperado_hasta_hoy_min, x.semana.cumplida ? "var(--bien)" : "var(--s5)"),
      h("small", { class: "nota-fila" }, x.toca_hoy ? (x.hoy_min >= x.minutos_dia ? `Hoy: hecho (${x.hoy_min} min)` : `Hoy: ${x.hoy_min} de ${x.minutos_dia} min`) : "Hoy no toca")])) : null;

  const modulos = tarjeta("c12", "Módulos", null, h("div", { class: "modulos" }, MODULOS.slice(1).map(m =>
    h("a", { class: "modulo", href: `#${m.id}` }, h("span", { class: "ic", style: `background:${m.color}` }, icono(m.id)),
      h("span", {}, h("b", {}, m.nombre), h("small", {}, m.desc))))));

  const recs = d.recordatorios.filter(r => r.estado === "pendiente");
  const avisos = tarjeta("c6", "Próximos avisos", "Avisos puntuales que pediste («recuérdame…»).",
    recs.length ? h("ul", { class: "lista" }, recs.map(r => h("li", {}, h("span", { class: "hora" }, momento(r.momento)),
      h("span", { class: "cuerpo" }, r.texto)))) : vacio("Ningún aviso pendiente"));
  const sis = tarjeta("c6", titulo("Sistema", "sistema"), null, estadoSistema(d));

  const largo = f.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return [cabecera(`${saludo}, ${d.nombre}`, largo.charAt(0).toUpperCase() + largo.slice(1)),
    h("div", { class: "rejilla" }, cifras, planDia, alertas, sueno, habs, ent, proy, ...estudios, idiomasHoy, avisos, sis, modulos)];
}

function estadoSistema(d) {
  const v = d.vigilancia || {};
  const copias = d.copias || {};
  const filas = [];
  filas.push(h("div", { class: `alerta ${v.incidencia ? "critico" : "bien"}` }, h("span", { class: "icono" }, v.incidencia ? "!" : "✓"),
    h("span", {}, v.incidencia ? `Coordinador con incidencia: ${v.incidencia}` : "Coordinador sin incidencias según el vigilante.")));
  const edad = copias.edad_h;
  filas.push(h("div", { class: `alerta ${edad === null || edad === undefined ? "aviso" : edad > 26 ? "critico" : "bien"}` },
    h("span", { class: "icono" }, edad !== null && edad !== undefined && edad <= 26 ? "✓" : "!"),
    h("span", {}, copias.ultima ? `Última copia cifrada: ${momento(copias.ultima)} (hace ${num(edad)} h), ${copias.numero} guardadas.` : "Aún no hay copias cifradas.")));
  const ventanas = (d.consumo || {}).ventanas || {};
  for (const [k, w] of Object.entries(ventanas)) {
    const nombre = k === "five_hour" ? "Cupo de 5 horas" : "Cupo semanal";
    const color = w.uso >= 95 ? "var(--critico)" : w.uso >= 80 ? "var(--serio)" : "var(--s1)";
    filas.push(h("div", { class: "medidor" }, h("div", { class: "fila" }, h("span", {}, nombre),
      h("span", {}, `${num(w.uso, 0)} % · se renueva ${momento(w.reinicio)}`)),
      h("div", { class: "barra" }, h("i", { style: `width:${Math.min(100, w.uso)}%;background:${color}` }))));
  }
  return filas;
}

function render_sueno(d) {
  const g = graficoCheckins(d.checkins, 90, d.objetivo_h);
  const t = d.tendencias.semanas;
  const cif = tarjeta("c12", null, null, h("div", { class: "cifras" },
    cifra(num(d.medias_7d.horas_sueno), "h", "Sueño medio, 7 días", `90 días: ${num(d.medias_90d.horas_sueno)} h`),
    cifra(num(d.medias_7d.energia), "/5", "Energía media, 7 días", `90 días: ${num(d.medias_90d.energia)}`),
    cifra(num(d.medias_7d.animo), "/5", "Ánimo medio, 7 días", `90 días: ${num(d.medias_90d.animo)}`),
    cifra(`${d.respondidos}`, "", "Check-ins respondidos", `${d.sin_respuesta} sin respuesta · ${d.excepcionales} excepcionales`),
    cifra(`${d.dolor_dias}`, "", "Días con dolor", "últimos 90 días"),
  ));
  const semanal = barras({
    grupos: t.map(w => ({ x: w.semana, titulo: `Semana del ${fechaLarga(w.semana)}`, valores: { media: w.media_h || 0 },
      extra: [`Mín ${num(w.min_h)} h · máx ${num(w.max_h)} h`, `${w.noches_cortas} noche(s) de menos de ${d.objetivo_h} h`,
        `${w.dias_con_dato} días con dato`, w.tendencia ? `Tendencia: ${w.tendencia}` : null].filter(Boolean) })),
    claves: [{ k: "media", nombre: "Media", color: "var(--s7)" }], fmt: (v) => `${num(v)} h`, etiqueta: (g) => fechaLarga(g.x),
  });
  return [cabecera("Sueño y energía", "Check-ins de los últimos 90 días. Los días excepcionales y sin respuesta se ven, pero no cuentan en las medias (RN-02)."),
    h("div", { class: "rejilla" }, cif,
      tarjeta("c12", "Horas de sueño", "Círculo hueco: sin respuesta o excepcional.", d.checkins.length ? g.sueno : vacio("Aún no hay check-ins")),
      tarjeta("c7", "Energía y ánimo", "Escala de 1 a 5.", d.checkins.length ? [g.leyendaEA, g.ea] : vacio("Aún no hay check-ins")),
      tarjeta("c5", "Media semanal de sueño", d.tendencias.nota, t.some(w => w.media_h) ? semanal : vacio("Aún no hay semanas con datos"),
        datosEnTabla([{ t: "Semana", f: w => fechaLarga(w.semana) }, { t: "Media", num: 1, f: w => w.media_h === null ? null : `${num(w.media_h)} h` },
          { t: "Cortas", num: 1, f: w => w.noches_cortas }, { t: "Tendencia", f: w => w.tendencia }], t)),
      tarjeta("c12", "Todos los check-ins", null, tabla([
        { t: "Día", f: c => diaCorto(c.fecha) }, { t: "Sueño", num: 1, f: c => c.horas_sueno === null ? null : `${num(c.horas_sueno)} h` },
        { t: "Energía", num: 1, f: c => c.energia }, { t: "Dolor", num: 1, f: c => c.dolor ? `${c.dolor}${c.dolor_zona ? ` (${c.dolor_zona})` : ""}` : "0" },
        { t: "Ánimo", num: 1, f: c => c.animo },
        { t: "Estado", f: c => !c.respondido ? chip("día medio asumido", "aviso") : c.excepcional ? chip(`excepcional: ${c.nota_excepcional}`, "info") : chip("respondido", "bien") },
      ], [...d.checkins].reverse(), { vacio: "Aún no hay check-ins" }))),
  ];
}

function render_entreno(d) {
  const semanas = d.por_semana.map(w => ({ x: w.semana, titulo: `Semana del ${fechaLarga(w.semana)}`, valores: w.por_grupo,
    previstas: w.previstas, extra: [`${w.minutos} min${w.rpe_medio !== null ? ` · RPE medio ${num(w.rpe_medio)}` : ""}`] }));
  const hechas = d.historial.filter(e => e.completada);
  const minutos = hechas.reduce((a, e) => a + (e.duracion_min || 0), 0);
  const rpes = hechas.filter(e => e.rpe_global !== null).map(e => e.rpe_global);
  const ms = d.mesociclo_semana;
  const meso = d.mesociclo || d.mesociclo_proximo;
  const sesion = (e) => h("li", {}, h("span", { class: "hora" }, diaCorto(e.fecha)),
    h("span", { class: "cuerpo" }, h("b", {}, `${e.grupo} · ${e.lugar || "—"}`),
      h("small", {}, [`${e.inicio || "?"}–${e.fin || "?"}`, e.intensidad, e.es_excepcion ? "fin de semana (excepción)" : null,
        e.descanso_relajado ? "descanso reducido aprobado" : null, e.razon].filter(Boolean).join(" · "))),
    chip(e.estado, ESTADO_CHIP[e.estado] || ""));
  const est = d.estado;
  const grupos = GRUPOS.map(g => {
    const bloq = est.grupos_bloqueados[g.k], adap = est.grupos_adaptar[g.k];
    return h("li", {}, h("span", { class: "cuerpo" }, h("b", {}, g.nombre), (bloq || adap) ? h("small", {}, (bloq || adap).join(" · ")) : null),
      chip(bloq ? "bloqueado" : adap ? "adaptar" : "libre", bloq ? "critico" : adap ? "aviso" : "bien"));
  });
  const conflictos = d.horizonte.detalle.flatMap(w => w.conflictos);
  return [cabecera("Entreno", `Semana del ${fechaLarga(d.semana)}${ms ? ` · ${ms.ref} (${ms.tipo}${ms.descarga ? ", descarga" : ""})` : ""}`),
    h("div", { class: "rejilla" },
      tarjeta("c12", null, null, h("div", { class: "cifras" },
        cifra(`${d.plan.filter(e => e.estado === "hecha").length}`, `/ ${d.plan.length}`, "Sesiones esta semana", ms ? `el mesociclo prevé ${ms.sesiones}` : null),
        cifra(`${hechas.length}`, "", "Sesiones en 90 días", `${num(minutos / 60)} h en total`),
        cifra(rpes.length ? num(rpes.reduce((a, b) => a + b, 0) / rpes.length) : "—", "", "RPE medio", "últimos 90 días"),
        cifra(`${conflictos.length}`, "", "Conflictos previstos", `próximas ${d.horizonte.semanas} semanas`),
        cifra(`${d.pendientes_buzon}`, "", "Mensajes sin procesar", "en el buzón del entrenador"))),
      tarjeta("c6", "Plan de esta semana", null, d.plan.length ? h("ul", { class: "lista" }, d.plan.map(sesion)) :
        vacio("Sin sesiones planificadas", ms ? `El entrenador aún no ha enviado ${ms.ref}.` : "Sin requisitos del entrenador.")),
      tarjeta("c6", "Grupos musculares hoy", "Lo que la salud permite planificar (RN-07, RN-22, RN-08).", h("ul", { class: "lista" }, grupos)),
      tarjeta("c8", "Sesiones por semana", "Apiladas por grupo; la raya negra es lo previsto por el entrenador.",
        leyenda(GRUPOS), barras({ grupos: semanas, claves: GRUPOS, marcador: { k: "previstas", nombre: "Previstas" }, etiqueta: (g) => fechaLarga(g.x) }),
        datosEnTabla([{ t: "Semana", f: w => fechaLarga(w.semana) }, { t: "Hechas", num: 1, f: w => w.sesiones },
          { t: "Previstas", num: 1, f: w => w.previstas }, { t: "Minutos", num: 1, f: w => w.minutos }, { t: "RPE", num: 1, f: w => num(w.rpe_medio) }], d.por_semana)),
      tarjeta("c4", "Próximas semanas", `Conflictos previstos (RF-63), ${d.horizonte.semanas} semanas vista.`,
        d.horizonte.detalle.map(w => h("div", { class: "progreso" },
          h("div", { class: "fila" }, h("span", {}, `Semana del ${fechaLarga(w.semana)}${w.demanda && w.demanda.ref ? ` · ${w.demanda.ref}` : ""}`),
            h("span", {}, w.demanda ? `${w.demanda.sesiones} sesiones · ${w.dias_con_hueco.length} días con hueco` : "sin datos del entrenador")),
          w.conflictos.length ? w.conflictos.map(c => h("div", { class: `alerta ${c.tipo === "salud" ? "serio" : "aviso"}` },
            h("span", { class: "icono" }, "!"), h("span", {}, c.texto, c.avisado.length ? " Ya avisado al entrenador." : ""))) :
            chip(w.demanda ? "cabe" : "pendiente", w.demanda ? "bien" : "")))),
      tarjeta("c6", d.mesociclo ? "Mesociclo" : "Próximo mesociclo", meso ? `${meso.descripcion} · del ${fechaLarga(meso.inicio)} al ${fechaLarga(meso.fin)}` : null, meso ? tabla([
        { t: "Semana", f: x => `S${x.sem} · ${fechaLarga(x.lunes)}` }, { t: "Tipo", f: x => x.tipo },
        { t: "Sesiones", num: 1, f: x => x.sesiones }, { t: "", f: x => x.descarga ? chip("descarga", "info") : (ms && ms.sem === x.sem ? chip("actual", "bien") : "") },
      ], meso.semanas) : vacio("Sin mesociclo vigente", "Llega del entrenador por el buzón.")),
      tarjeta("c6", "Siguiente semana", null, d.plan_siguiente.length ? h("ul", { class: "lista" }, d.plan_siguiente.map(sesion)) :
        vacio("Aún sin planificar", "Se planifica el lunes con los requisitos del entrenador.")),
      tarjeta("c12", "Historial (90 días)", null, tabla([
        { t: "Día", f: e => diaCorto(e.fecha) }, { t: "Grupo", f: e => e.grupo }, { t: "Lugar", f: e => e.lugar },
        { t: "Minutos", num: 1, f: e => e.duracion_min }, { t: "RPE", num: 1, f: e => e.rpe_global },
        { t: "Estado", f: e => chip(e.completada ? "hecho" : "no hecho", e.completada ? "bien" : "aviso") }, { t: "Notas", f: e => e.notas },
      ], d.historial, { vacio: "Aún no hay entrenos registrados" })),
      tarjeta("c12", "Mensajes con el entrenador", "Los 20 más recientes del buzón (RFI-04).", tabla([
        { t: "Registrado", f: m => momento(m.registrado) }, { t: "Dirección", f: m => `${m.de} → ${m.para}` },
        { t: "Tipo", f: m => m.tipo }, { t: "Estado", f: m => chip(m.estado, ESTADO_CHIP[m.estado] || "") }, { t: "Motivo", f: m => m.motivo },
      ], d.mensajes, { vacio: "Sin mensajes" }))),
  ];
}

function render_salud(d) {
  const e = d.estado;
  const triaje = Object.fromEntries(d.triaje.map(t => [t.molestia.id, t]));
  const nivelChip = { vigilar: "info", fisio: "aviso", insistir: "serio", urgente: "critico" };
  const molestias = d.molestias.map(m => {
    const t = triaje[m.id];
    const serie = [{ nombre: "Intensidad", color: "var(--s8)", datos: m.historial.map(x => ({ x: x.fecha.slice(0, 10), y: x.intensidad, nota: x.nota })) }];
    const desde = m.historial.length ? m.historial[0].fecha.slice(0, 10) : m.fecha_inicio;
    return tarjeta("c6", h("h2", {}, `${m.zona}${m.lado ? ` (${m.lado})` : ""}`, chip(m.estado, ESTADO_CHIP[m.estado] || "aviso"),
      t ? chip(t.nivel, nivelChip[t.nivel] || "") : null),
      `Desde el ${fechaLarga(m.fecha_inicio)} · ${m.intensidad}/10${m.causa ? ` · ${m.causa}` : ""} · afecta a ${m.grupos_afectados.join(", ")}`,
      t && t.mensaje ? h("div", { class: "alerta aviso" }, h("span", { class: "icono" }, "i"), h("span", {}, t.mensaje)) : null,
      m.historial.length > 1 ? lineas({ series: serie, desde, hasta: hoyISO() > desde ? hoyISO() : sumarDias(desde, 1), yMin: 0, yMax: 10,
        pasos: [0, 2, 4, 6, 8, 10], alto: 160, fmt: (v) => `${num(v)}/10` }) : null,
      datosEnTabla([{ t: "Fecha", f: x => diaCorto(x.fecha) }, { t: "Intensidad", num: 1, f: x => `${x.intensidad}/10` },
        { t: "Estado", f: x => x.estado }, { t: "Nota", f: x => x.nota }], m.historial, "Ver la evolución"));
  });
  const cruces = d.cruce.flatMap(c => (c.sesiones || []).map(sx => ({ ...sx, zona: c.molestia.zona })));
  return [cabecera("Salud", "Life OS orienta y deriva; no diagnostica."),
    h("div", { class: "rejilla" },
      tarjeta("c12", null, null, h("div", { class: "cifras" },
        cifra(e.entreno_permitido ? "Sí" : "No", "", "Entreno permitido hoy", e.suspensiones.length ? "alarma sin resolver" : null),
        cifra(`${e.molestias_activas.length}`, "", "Molestias activas"),
        cifra(`${e.restricciones_vigentes.length}`, "", "Restricciones vigentes"),
        cifra(`${Object.keys(e.grupos_bloqueados).length}`, "", "Grupos bloqueados", Object.keys(e.grupos_bloqueados).join(", ") || "ninguno"),
        cifra(`${Object.keys(e.grupos_adaptar).length}`, "", "Grupos a adaptar", Object.keys(e.grupos_adaptar).join(", ") || "ninguno"))),
      e.avisos.length ? tarjeta("c12", "Avisos", null, e.avisos.map(a => h("div", { class: "alerta aviso" }, h("span", { class: "icono" }, "i"), h("span", {}, a)))) : null,
      ...(molestias.length ? molestias : [tarjeta("c6", "Molestias", null, h("div", { class: "alerta bien" }, h("span", { class: "icono" }, "✓"), h("span", {}, "Sin molestias registradas.")))]),
      tarjeta("c6", "Restricciones médicas", "Duras hasta su fecha de fin; no se acortan (RN-22).", tabla([
        { t: "Zona", f: r => r.zona }, { t: "Desde", f: r => fechaLarga(r.inicio) }, { t: "Hasta", f: r => fechaLarga(r.fin) },
        { t: "Fuente", f: r => r.fuente }, { t: "Estado", f: r => chip(r.vigente ? "vigente" : r.estado, r.vigente ? "serio" : "") },
      ], d.restricciones, { vacio: "Sin restricciones" })),
      tarjeta("c6", "Cruce con entrenos previstos", "Qué hacer con cada sesión que carga una zona con molestia (RF-21).", tabla([
        { t: "Sesión", f: x => `${diaCorto(x.fecha)} · ${x.grupo}` }, { t: "Zona", f: x => x.zona },
        { t: "Acción", f: x => chip(x.accion, x.accion === "cancelar" ? "critico" : x.accion === "mover" ? "aviso" : "info") }, { t: "Motivo", f: x => x.motivo || x.razon },
      ], cruces, { vacio: "Ninguna sesión prevista carga una zona con molestia" })),
      tarjeta("c12", "Evaluaciones de alarma", "Las 8 señales fijas (RF-19).", tabla([
        { t: "Fecha", f: a => momento(a.fecha) }, { t: "Nivel", f: a => chip(a.nivel, a.nivel === "urgente" ? "critico" : a.nivel === "incompleto" ? "aviso" : "bien") },
        { t: "Señales", f: a => a.senales }, { t: "Resuelta", f: a => a.suspende_entreno ? (a.resuelta ? `sí: ${a.nota_resolucion}` : chip("no", "critico")) : "—" },
      ], d.alarmas, { vacio: "Sin evaluaciones" }))),
  ];
}

function render_proyectos(d) {
  const nombres = [...new Set(d.horas_semana.flatMap(w => Object.keys(w.minutos)))];
  const colores = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)"];
  const claves = nombres.slice(0, 4).map((n, i) => ({ k: n, nombre: n, color: colores[i] }));
  const pend = d.tareas.filter(t => t.estado === "pendiente");
  const activos = d.proyectos.filter(p => p.estado === "activo");
  return [cabecera("Proyectos y tareas", `Mes ${d.mes.mes} · máximo 3 proyectos activos (RN-04)`),
    h("div", { class: "rejilla" },
      tarjeta("c12", null, null, h("div", { class: "cifras" },
        cifra(`${activos.length}`, "/ 3", "Proyectos activos", `${d.proyectos.filter(p => p.estado === "pausado").length} en pausa`),
        cifra(num(d.mes.proyectos.reduce((a, p) => a + p.hecho_h, 0)), "h", "Horas de proyecto este mes",
          `objetivo ${num(d.mes.proyectos.reduce((a, p) => a + p.objetivo_h, 0))} h`),
        cifra(`${pend.length}`, "", "Tareas pendientes", `${pend.filter(t => t.fecha_limite).length} con fecha límite`),
        cifra(`${d.bandeja.length}`, "", "En la bandeja", "capturas sin clasificar"))),
      d.avisos.length ? tarjeta("c12", "Avisos", null, d.avisos.map(a => h("div", { class: "alerta aviso" }, h("span", { class: "icono" }, "i"), h("span", {}, a)))) : null,
      tarjeta("c6", "Horas del mes por proyecto", "La marca vertical es lo esperado hasta ayer (RF-58).",
        d.mes.proyectos.length ? d.mes.proyectos.map(p => [progreso(p.nombre, p.hecho_h, p.objetivo_h, "h", p.esperado_hasta_ayer_h),
          h("p", { class: "sub", style: "margin-top:-8px" }, p.minutos_por_dia ? `${p.minutos_por_dia} min por día laborable restante · arrastre ${num(p.arrastre_h)} h` : "Objetivo cumplido")]) :
          vacio("Sin objetivos de horas", "Se fijan con `proyecto editar --horas`.")),
      tarjeta("c6", "Horas por semana", "Bloques de proyecto marcados como hechos.",
        claves.length ? [leyenda(claves), barras({ grupos: d.horas_semana.map(w => ({ x: w.semana, titulo: `Semana del ${fechaLarga(w.semana)}`,
          valores: Object.fromEntries(Object.entries(w.minutos).map(([k, v]) => [k, v / 60])) })), claves, fmt: (v) => `${num(v)} h`, etiqueta: (g) => fechaLarga(g.x) })] :
          vacio("Aún no hay bloques de proyecto hechos")),
      tarjeta("c12", "Todos los proyectos", null, tabla([
        { t: "Proyecto", f: p => h("b", {}, p.nombre) }, { t: "Estado", f: p => chip(p.estado, ESTADO_CHIP[p.estado] || "") },
        { t: "Tipo", f: p => p.tipo }, { t: "Prioridad", num: 1, f: p => p.prioridad }, { t: "h/semana", num: 1, f: p => p.horas_semanales_objetivo },
        { t: "Próxima acción", f: p => p.proxima_accion },
      ], d.proyectos)),
      tarjeta("c7", "Tareas", null, tabla([
        { t: "Tarea", f: t => t.descripcion }, { t: "Proyecto", f: t => t.proyecto || "" },
        { t: "Min", num: 1, f: t => t.estimacion_min }, { t: "Energía", f: t => t.energia_requerida },
        { t: "Límite", f: t => t.fecha_limite ? fechaLarga(t.fecha_limite) : null }, { t: "Estado", f: t => chip(t.estado, ESTADO_CHIP[t.estado] || "") },
      ], d.tareas, { vacio: "Sin tareas" })),
      tarjeta("c5", "Bandeja de captura", "Se clasifica en la revisión del domingo (RF-02).",
        d.bandeja.length ? h("ul", { class: "lista" }, d.bandeja.map(c => h("li", {}, h("span", { class: "hora" }, diaCorto(c.creado)), h("span", { class: "cuerpo" }, c.texto)))) :
          vacio("Bandeja vacía")),
      tarjeta("c6", "Banco de ideas", "RF-32. Cuando hay hueco para otro proyecto activo, la revisión del domingo propone la de más interés.",
        tabla([{ t: "Idea", f: i => [i.titulo, h("div", { class: "sub" }, i.problema)] }, { t: "Coste", f: i => i.coste || "—" },
          { t: "Interés", num: true, f: i => `${i.interes}/5` }, { t: "Estado", f: i => i.estado === "idea" ? chip("idea", "info") : chip(i.estado, i.estado === "convertida" ? "bien" : "") }],
          d.ideas, { vacio: "Sin ideas todavía: «idea: …» al coordinador" })),
      tarjeta("c6", "Diario de decisiones", `RF-46. Se revisan a los 3 meses en la revisión del domingo. Salieron bien ${d.decisiones_resumen.bien}, regular ${d.decisiones_resumen.regular}, mal ${d.decisiones_resumen.mal}.`,
        tabla([{ t: "Fecha", f: x => diaCorto(x.fecha) }, { t: "Decisión", f: x => [x.titulo, h("div", { class: "sub" }, x.estado === "revisada" ? x.resultado : x.razonamiento)] },
          { t: "Revisión", f: x => x.estado === "revisada" ? chip(x.valoracion, { bien: "bien", regular: "aviso", mal: "critico" }[x.valoracion]) :
            x.toca_revisar ? chip("toca ya", "aviso") : diaCorto(x.revisar) }], d.decisiones, { vacio: "Sin decisiones todavía" }))),
  ];
}

function render_social(d) {
  const activas = d.personas.filter(p => p.estado === "activa");
  const proximos = activas.filter(p => p.dias_cumple !== null).sort((a, b) => a.dias_cumple - b.dias_cumple);
  const sinAtender = activas.filter(p => p.sin_atender);
  const o = d.ocio, semanaObj = 5 * o.laborable_min + 2 * o.libre_min;
  const estadoContacto = (p) => !p.contacto_dias ? chip("sin frecuencia") : p.sin_atender ? chip(`sin atender · ${p.dias_sin_contacto} d`, "aviso") :
    chip(`al día · ${p.dias_sin_contacto} d`, "bien");
  return [cabecera("Vida social y ocio", "Cumpleaños, contacto con las personas que importan (RF-39) y tiempo sin objetivos productivos en el cuadrante (RF-38). Nunca escribe a nadie por ti."),
    h("div", { class: "rejilla" },
      tarjeta("c12", null, null, h("div", { class: "cifras" },
        cifra(`${sinAtender.length}`, "", "Sin atender", "pasan de su «cada cuántos días»"),
        cifra(`${proximos.filter(p => p.dias_cumple <= 30).length}`, "", "Cumpleaños en 30 días", proximos[0] ? `próximo: ${proximos[0].nombre}, ${diaCorto(proximos[0].proximo_cumple)}` : null),
        cifra(`${d.planes.filter(x => x.estado === "previsto" && x.fecha >= hoyISO()).length}`, "", "Planes previstos"),
        cifra(`${o.laborable_min} / ${o.libre_min}`, "min", "Ocio protegido al día", `laborable / día libre, desde las ${o.inicio}`))),
      tarjeta("c7", "Personas", "Se añaden con el coordinador o `lifeos social nueva`.",
        tabla([{ t: "Nombre", f: p => p.notas ? [p.nombre, h("div", { class: "sub" }, p.notas)] : p.nombre }, { t: "Relación", f: p => p.relacion },
          { t: "Último contacto", f: p => p.ultimo_contacto ? diaCorto(p.ultimo_contacto) : "—" }, { t: "Contacto", f: estadoContacto },
          { t: "Cumpleaños", f: p => p.proximo_cumple ? `${diaCorto(p.proximo_cumple)}${p.cumple_anos ? ` (${p.cumple_anos})` : ""}` : "—" }],
          activas, { vacio: "Nadie todavía: «el cumpleaños de Ane es el 20/12» al coordinador" })),
      tarjeta("c5", "Próximos cumpleaños", "Aviso por Telegram 7 días antes y el mismo día.",
        proximos.length ? h("ul", { class: "lista" }, proximos.slice(0, 8).map(p => h("li", {}, h("span", { class: "hora" }, diaCorto(p.proximo_cumple)),
          h("span", { class: "cuerpo" }, p.nombre + (p.cumple_anos ? ` · ${p.cumple_anos} años` : "")), chip(p.dias_cumple === 0 ? "hoy" : `en ${p.dias_cumple} d`, p.dias_cumple <= 7 ? "aviso" : "")))) :
          vacio("Sin cumpleaños apuntados")),
      tarjeta("c7", "Ocio por semana", `Bloques de ocio hechos y planes; objetivo ${num(semanaObj / 60, 1)} h a la semana con los valores del perfil.`,
        barras({ grupos: o.semanas.map(w => ({ x: w.lunes, titulo: `Semana del ${fechaLarga(w.lunes)}`, valores: { m: w.minutos / 60 }, objetivo: semanaObj / 60 })),
          claves: [{ k: "m", nombre: "Ocio hecho", color: "var(--s5)" }], marcador: { k: "objetivo", nombre: "Objetivo" },
          fmt: v => `${num(v, 1)} h`, etiqueta: g => fechaLarga(g.x) })),
      tarjeta("c5", "Planes", "Cada plan es un bloque de ocio en la agenda que el cuadrante respeta.",
        tabla([{ t: "Día", f: x => `${diaCorto(x.fecha)} ${x.inicio}` }, { t: "Plan", f: x => x.personas.length ? [x.titulo, h("div", { class: "sub" }, x.personas.join(", "))] : x.titulo },
          { t: "", f: x => x.estado === "cancelado" ? chip("cancelado") : x.fecha < hoyISO() ? chip("hecho", "bien") : chip("previsto", "info") }],
          d.planes.slice().reverse(), { vacio: "Sin planes" })),
      tarjeta("c12", "Últimos contactos", null, tabla([{ t: "Fecha", f: c => diaCorto(c.fecha) }, { t: "Persona", f: c => c.nombre },
        { t: "Cómo", f: c => c.tipo }, { t: "Nota", f: c => c.nota || "" }], d.contactos, { vacio: "Nada registrado" })))];
}

// --- aparatos de casa (aires y termo) ---------------------------------------------------

const COLOR_AIRE = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)"];
const grados = (v) => v === null || v === undefined ? "—" : `${num(v, 1)} °C`;
const horaLectura = (iso) => iso ? `${diaCorto(iso.slice(0, 10))} ${iso.slice(11, 16)}` : "—";

// Las órdenes solo se pueden dar desde el panel web (otros ordenadores): van cifradas al buzón, como desde la app.
function botonOrden(texto, tipo, datos, clase = "") {
  const b = h("button", { type: "button", class: `boton-orden ${clase}`, onclick: async () => {
    b.disabled = true;
    const estado = b.parentElement.querySelector(".orden-estado") || b.parentElement.appendChild(h("span", { class: "orden-estado sub" }));
    try {
      await window.LIFEOS_ORDEN(tipo, typeof datos === "function" ? datos() : datos);
      estado.textContent = "Enviado: el portátil lo aplica en un par de minutos y el resultado llega por Telegram.";
    } catch (e) { estado.textContent = String(e.message || e); }
    b.disabled = false;
  } }, texto);
  return b;
}

function accionesAire(a) {
  if (!window.LIFEOS_ORDEN) return null;
  const modo = h("select", { "aria-label": `Modo de ${a.nombre}` },
    ["calor", "frio", "auto", "seco", "ventilador"].map(m => h("option", { value: m, selected: a.estado && a.estado.modo === m ? "" : null }, m)));
  const temp = h("input", { type: "number", min: 16, max: 30, step: 0.5, value: (a.estado && a.estado.temperatura) || 21, "aria-label": `Temperatura de ${a.nombre}` });
  const cuando = h("input", { type: "datetime-local", "aria-label": `Cuándo (vacío: ahora)` });
  const datos = (accion) => () => ({ equipo: a.nombre, accion, ...(accion === "encender" ? { modo: modo.value, temperatura: Number(temp.value) } : {}),
    ...(cuando.value ? { momento: cuando.value } : {}) });
  return h("div", { class: "acciones" }, modo, temp, h("span", { class: "sub" }, "°C"), cuando,
    botonOrden("Encender", "aire", datos("encender")), botonOrden("Apagar", "aire", datos("apagar"), "secundario"));
}

function accionesTermo(t) {
  if (!window.LIFEOS_ORDEN) return null;
  const e = t.estado;
  const temp = h("input", { type: "number", min: e.minima || 50, max: e.maxima || 70, step: 1, value: e.pedida || 60, "aria-label": "Temperatura del agua" });
  const hasta = h("input", { type: "date", "aria-label": "Ausencia hasta" });
  return [
    h("div", { class: "acciones" }, temp, h("span", { class: "sub" }, "°C"), botonOrden("Poner temperatura", "termo", () => ({ orden: "temperatura", temperatura: Number(temp.value) })),
      botonOrden(e.boost ? "Quitar boost" : "Boost", "termo", { orden: "boost", boost: !e.boost }, "secundario"),
      botonOrden(e.modo === "eco" ? "Modo manual" : "Modo eco", "termo", { orden: "modo", modo: e.modo === "eco" ? "manual" : "eco" }, "secundario")),
    h("div", { class: "acciones" }, h("span", { class: "sub" }, "Ausencia hasta"), hasta,
      botonOrden("Poner ausencia", "termo", () => ({ orden: "ausencia", hasta: `${hasta.value}T00:00` })),
      e.ausencia ? botonOrden("Quitar ausencia", "termo", { orden: "quitar_ausencia" }, "secundario") : null)];
}

function fichaAire(a, i) {
  const e = a.estado;
  const estado = !e ? chip("sin datos") : e.encendido ? chip(`encendido · ${e.modo} ${grados(e.temperatura)}`, "bien") : chip("apagado");
  return h("article", { class: "aparato" },
    h("header", {}, h("i", { class: "punto", style: `background:${COLOR_AIRE[i % COLOR_AIRE.length]}` }), h("b", {}, a.nombre), estado),
    h("div", { class: "cifras" }, cifra(e ? num(e.interior, 1) : "—", "°C", "Dentro"), cifra(e ? num(e.exterior, 1) : "—", "°C", "Fuera"),
      cifra(num(a.horas[hoyISO()] || 0, 1), "h", "Encendido hoy")),
    h("p", { class: "sub" }, e ? `Ventilador ${e.ventilador === "maximo" ? "máximo" : e.ventilador} · leído ${horaLectura(a.leido)}` : "Aún sin lectura"),
    accionesAire(a));
}

function fichaTermo(t) {
  const e = t.estado;
  const estado = !e.conectado ? chip("sin conexión", "critico") : e.ausencia ? chip("ausencia", "info") : e.boost ? chip("boost", "aviso")
    : chip(e.calentando ? "calentando" : `modo ${e.modo}`, e.calentando ? "aviso" : "bien");
  return h("article", { class: "aparato" },
    h("header", {}, h("i", { class: "punto", style: "background:var(--s5)" }), h("b", {}, `Termo (${t.nombre})`), estado),
    !e.conectado ? h("p", { class: "error" }, `Sin conexión con la nube desde el ${e.ultimo_dato ? horaLectura(e.ultimo_dato) : "?"}: los datos son de entonces. Hay que volver a conectarlo al wifi desde la app Cozytouch.`) : null,
    h("div", { class: "cifras" }, cifra(num(e.temperatura, 0), "°C", "Agua", `pedida ${grados(e.pedida)}`),
      cifra(num(e.litros, 0), "L", "Agua caliente", e.duchas !== null && e.duchas !== undefined ? `unas ${e.duchas} duchas` : null),
      cifra(num(e.consumo_kwh, 1), "kWh", "Consumo acumulado")),
    h("p", { class: "sub" }, `Leído ${horaLectura(t.leido)}`),
    e.conectado ? accionesTermo(t) : null);
}

function tarjetasAparatos(ap) {
  if (!ap || ap.error) return [tarjeta("c12", "Aparatos", null, vacio("No se han podido leer los aparatos", ap && ap.error))];
  if (!ap.aires.length && !ap.termo) return [tarjeta("c12", "Aparatos", "Aires y termo por sus nubes.", vacio("Aún sin lecturas", "Se guardan cada 30 minutos con `lifeos aparatos muestrear`."))];
  const hasta = ap.hasta;
  // Desde la primera lectura (como poco, la última semana), sin pasar de los días que da el servidor.
  const primeras = [...ap.aires.flatMap(a => Object.keys(a.interior)), ...(ap.termo ? Object.keys(ap.termo.temperatura) : [])].sort();
  const semana = sumarDias(hasta, -6);
  const desde = primeras.length && primeras[0] > semana ? semana : (primeras[0] && primeras[0] > ap.desde ? primeras[0] : (primeras.length ? ap.desde : semana));
  const serie = (obj) => Object.entries(obj || {}).map(([x, y]) => ({ x, y }));
  const interiores = ap.aires.map((a, i) => ({ nombre: a.nombre, color: COLOR_AIRE[i % COLOR_AIRE.length], datos: serie(a.interior) }));
  const temps = [...interiores, { nombre: "Fuera", color: "var(--tinta-3)", datos: serie(ap.exterior) }];
  const valores = temps.flatMap(x => x.datos.map(p => p.y));
  const yMin = valores.length ? Math.floor(Math.min(...valores) / 5) * 5 : 0, yMax = valores.length ? Math.ceil((Math.max(...valores) + 0.1) / 5) * 5 : 30;
  const pasos = []; for (let v = yMin; v <= yMax; v += 5) pasos.push(v);
  const dias = []; for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  const claves = ap.aires.map((a, i) => ({ k: a.id, nombre: a.nombre, color: COLOR_AIRE[i % COLOR_AIRE.length] }));
  const horas = dias.map(x => ({ x, valores: Object.fromEntries(ap.aires.map(a => [a.id, a.horas[x] || 0])) }));
  const t = ap.termo;
  const nota = window.LIFEOS_ORDEN ? "Las órdenes van cifradas al portátil, que las aplica en un par de minutos; el resultado llega por Telegram."
    : "Para encender, apagar o cambiar algo: desde el panel web (otros ordenadores), por Telegram o con `lifeos aire …` / `lifeos termo …`.";
  return [
    tarjeta("c12", "Aparatos", nota, h("div", { class: "aparatos" }, ap.aires.map(fichaAire), t ? fichaTermo(t) : null)),
    tarjeta("c8", "Temperatura dentro de cada habitación", "Media diaria de lo que mide cada aire, y la de fuera.",
      valores.length ? [leyenda(temps), lineas({ series: temps, desde, hasta, yMin, yMax, pasos, fmt: v => `${num(v, 0)}°`, continua: true })] : vacio("Aún sin lecturas")),
    tarjeta("c4", "Horas encendido", "Por día y aire, según las lecturas de cada 30 min.",
      ap.aires.some(a => Object.keys(a.horas).length) ? [leyenda(claves), barras({ grupos: horas, claves, fmt: v => `${num(v, 1)} h`, etiqueta: g => diaCorto(g.x) })] : vacio("Ninguno encendido estos días")),
    t ? tarjeta("c8", "Consumo del termo", "kWh por día, del contador del propio termo (solo con conexión).",
      Object.keys(t.consumo).length ? barras({ grupos: dias.map(x => ({ x, valores: { k: t.consumo[x] || 0 } })), claves: [{ k: "k", nombre: "kWh", color: "var(--s5)" }], fmt: v => `${num(v, 1)} kWh`, etiqueta: g => diaCorto(g.x) })
        : vacio(t.estado.conectado ? "Aún sin dos lecturas en un mismo día" : "Sin datos: el termo no está conectado")) : null,
    t ? tarjeta("c4", "Calentando", "Horas al día que el termo estuvo calentando.",
      Object.keys(t.horas).length ? barras({ grupos: dias.map(x => ({ x, valores: { k: t.horas[x] || 0 } })), claves: [{ k: "k", nombre: "Horas", color: "var(--s5)" }], fmt: v => `${num(v, 1)} h`, etiqueta: g => diaCorto(g.x) })
        : vacio(t.estado.conectado ? "Nada estos días" : "Sin datos: el termo no está conectado")) : null,
    ap.programas.length ? tarjeta("c12", "Órdenes programadas de los aires", "Las hace LifeOS a su hora y avisa del resultado por Telegram.",
      tabla([{ t: "Cuándo", f: p => horaLectura(p.momento) }, { t: "Aire", f: p => p.equipo },
        { t: "Orden", f: p => p.accion === "apagar" ? "apagar" : ["encender", p.modo, p.temperatura ? grados(p.temperatura) : null].filter(Boolean).join(" ") },
        { t: "", f: p => chip(p.estado, p.estado === "hecho" ? "bien" : p.estado === "pendiente" ? "info" : "critico") }], ap.programas)) : null,
  ];
}

function render_hogar(d) {
  const activas = d.tareas.filter(t => t.estado === "activa");
  const cuando = (t) => t.atrasada ? chip(`atrasada ${-t.dias} d`, "critico") : t.dias === 0 ? chip("hoy", "aviso") : t.dias <= 7 ? chip(`en ${t.dias} d`, "aviso") : chip(`en ${t.dias} d`, "bien");
  return [cabecera("Hogar", "Aparatos de casa por sus nubes y mantenimiento periódico (RF-42).", window.LIFEOS_ORDEN ? h("span", {}) : null),
    h("div", { class: "rejilla" }, ...tarjetasAparatos(d.aparatos),
      tarjeta("c12", null, null, h("div", { class: "cifras" },
        cifra(`${activas.filter(t => t.atrasada).length}`, "", "Atrasadas"),
        cifra(`${activas.filter(t => !t.atrasada && t.dias <= 7).length}`, "", "Esta semana"),
        cifra(`${activas.length}`, "", "Tareas activas"))),
      tarjeta("c8", "Tareas", "Se registran con el coordinador o `lifeos hogar nueva NOMBRE --cada \"3 meses\"`.",
        tabla([{ t: "Tarea", f: t => t.notas ? [t.nombre, h("div", { class: "sub" }, t.notas)] : t.nombre }, { t: "Cada", f: t => t.periodo.replace("cada ", "") },
          { t: "Última", f: t => t.ultima ? diaCorto(t.ultima) : "—" }, { t: "Próxima", f: t => diaCorto(t.proxima) },
          { t: "", f: t => t.estado === "activa" ? cuando(t) : chip(t.estado) }, { t: "Veces", num: true, f: t => t.veces }],
          d.tareas.filter(t => t.estado !== "archivada"), { vacio: "Ninguna todavía" })),
      tarjeta("c4", "Hecho últimamente", null, d.registros.length ? h("ul", { class: "lista" }, d.registros.map(r => h("li", {},
        h("span", { class: "hora" }, diaCorto(r.fecha)), h("span", { class: "cuerpo" }, r.nombre)))) : vacio("Nada registrado")))];
}

function render_habitos(d) {
  const hoy = hoyISO();
  const filas = d.habitos.map(x => {
    const c = x.constancia;
    const celdas = h("div", { class: "celdas", role: "img", "aria-label": `Registro de ${x.nombre} por semanas` },
      x.semanas.map(w => h("div", { class: "semana-celdas", title: `Semana del ${fechaLarga(w.semana)}: ${w.cumplidos}/${w.objetivo}` },
        w.dias.map(dd => h("div", { class: `celda ${dd.fecha > hoy || w.antes_de_crear || dd.fecha < x.creado.slice(0, 10) ? "fuera" : dd.valor === true ? "si" : dd.valor === false ? "no" : "vacia"}${dd.fecha === hoy ? " hoy" : ""}`,
          title: `${diaCorto(dd.fecha)}: ${dd.valor === true ? "hecho" : dd.valor === false ? "no hecho" : "sin registro"}` })))));
    return h("div", { class: "habito" },
      h("div", {}, h("h4", {}, x.nombre, " ", chip(x.estado, ESTADO_CHIP[x.estado] || "")), h("small", {}, `${x.frecuencia_semanal} días/semana${x.senal ? ` · ${x.senal}` : ""}`),
        x.aviso ? h("small", {}, `⏰ ${x.aviso}`) : null),
      celdas,
      h("div", {}, progreso("Esta semana", c.cumplidos, c.objetivo, "días", undefined, c.cumplida ? "var(--bien)" : "var(--s1)"),
        h("small", {}, c.cumplida ? "Cumplida" : c.en_camino ? "En camino" : "Ya no llega",
          c.tendencia !== null ? ` · tendencia ${num(c.tendencia * 100, 0)} %` : "")));
  });
  const activos = d.habitos.filter(x => x.estado === "activo");
  return [cabecera("Hábitos", "Constancia semanal, sin rachas (RF-37). Cada columna es una semana de lunes a domingo."),
    h("div", { class: "rejilla" },
      tarjeta("c12", null, null, h("div", { class: "cifras" },
        cifra(`${activos.filter(x => x.constancia.cumplida).length}`, `/ ${activos.length}`, "Cumplidos esta semana"),
        cifra(`${activos.filter(x => x.constancia.en_camino).length}`, "", "En camino"),
        cifra(`${activos.filter(x => x.hoy === true).length}`, "", "Hechos hoy"),
        cifra(`${d.habitos.filter(x => x.estado === "pausado").length}`, "", "En pausa"))),
      tarjeta("c12", "Últimas 12 semanas", null,
        h("div", { class: "leyenda" }, h("span", {}, h("i", { class: "celda si" }), "hecho"), h("span", {}, h("i", { class: "celda no" }), "no hecho"),
          h("span", {}, h("i", { class: "celda vacia" }), "sin registro"), h("span", {}, h("i", { class: "celda hoy vacia" }), "hoy")),
        filas.length ? filas : vacio("Sin hábitos", "Se crean con `habito nuevo`."))),
  ];
}

function render_agenda(d) {
  const ini = 7 * 60, fin = 24 * 60, px = 1;
  const hoy = hoyISO();
  const horas = h("div", { class: "horas", style: `height:${(fin - ini) * px + 34}px` });
  for (let m = 8 * 60; m <= fin; m += 120) horas.append(h("span", { style: `top:${(m - ini) * px + 34}px` }, `${String(m / 60).padStart(2, "0")}:00`));
  const cols = d.dias.map(dia => {
    const col = h("div", { class: "col", style: `height:${(fin - ini) * px + 34}px` },
      h("div", { class: `dia-cab${dia.fecha === hoy ? " hoy" : ""}` }, DIAS[(fecha(dia.fecha).getDay() + 6) % 7], h("b", {}, fecha(dia.fecha).getDate())));
    for (let m = 8 * 60; m <= fin; m += 120) col.append(h("div", { class: "linea-h", style: `top:${(m - ini) * px + 34}px` }));
    for (const b of dia.bloques) {
      const a = Math.max(ini, horaMin(b.inicio)), z = Math.min(fin, b.fin === "24:00" ? fin : horaMin(b.fin));
      if (z <= a) continue;
      const tipo = TIPOS_BLOQUE[b.tipo] || { n: b.tipo, c: "var(--tinta-3)" };
      const anulado = b.estado === "anulado";
      col.append(h("div", { class: `bloque${anulado ? " anulado" : ""}${tipo.oscuro ? " oscuro" : ""}`,
        style: `top:${(a - ini) * px + 34}px;height:${(z - a) * px}px;background:${tipo.c}`,
        title: `${b.inicio}–${b.fin} · ${b.titulo || tipo.n}${b.razon ? `\n${b.razon}` : ""}${b.excepcion ? `\nCambio: ${b.excepcion.motivo || b.excepcion.accion}` : ""}${anulado ? "\nAnulado" : ""}` },
        b.titulo || tipo.n, (z - a) >= 40 ? h("small", {}, `${b.inicio}–${b.fin}`) : null));
    }
    return col;
  });
  return [cabecera("Agenda", `Semana del ${fechaLarga(d.semana)} · bloques fijos con sus cambios y bloques planificados`),
    h("div", { class: "rejilla" },
      tarjeta("c12", "Semana", "Pasa el ratón por un bloque para ver su motivo. Rayado: bloque fijo anulado ese día.",
        leyenda(Object.values(TIPOS_BLOQUE).filter(t => t.n !== "Sueño").map(t => ({ nombre: t.n, color: t.c }))),
        h("div", { class: "agenda" }, horas, cols)),
      tarjeta("c6", "Cambios en el horario fijo", "Festivos, vacaciones o cambios de hora (de hace 7 días a 60 días vista).", tabla([
        { t: "Día", f: x => diaCorto(x.fecha) }, { t: "Bloque", f: x => `${x.tipo || ""} ${x.inicio_original || ""}` },
        { t: "Cambio", f: x => x.accion === "anular" ? chip("anulado", "aviso") : `${x.inicio}–${x.fin}` }, { t: "Motivo", f: x => x.motivo },
      ], d.excepciones, { vacio: "Sin cambios en el horario fijo" })),
      tarjeta("c6", "Avisos puntuales", "Los que pediste por Telegram; salen a su hora sin pasar por Claude.", tabla([
        { t: "Cuándo", f: r => momento(r.momento) }, { t: "Texto", f: r => r.texto }, { t: "Estado", f: r => chip(r.estado, ESTADO_CHIP[r.estado] || "") },
      ], d.recordatorios, { vacio: "Sin avisos" }))),
  ];
}

const NIVELES = { normal: { n: "Normal", c: "var(--s1)" }, alto: { n: "Alto", c: "var(--s2)" }, maximo: { n: "Máximo", c: "var(--s7)" } };
const ESTADOS_BLOQUE = { pendiente: ["pendiente", ""], teoria: ["estudiando", "info"], practica: ["teoría hecha", "aviso"], dominado: ["dominado", "bien"] };

function lineaFases(r) {
  const fases = r.fases;
  if (!fases.length) return vacio("Sin fases");
  const ini = fases[0].desde, fin = r.examen && r.examen > fases[fases.length - 1].hasta ? r.examen : fases[fases.length - 1].hasta;
  const dias = (a, b) => Math.round((fecha(b) - fecha(a)) / 86400000);
  const total = dias(ini, fin) + 1;
  const hoy = hoyISO();
  const barra = h("div", { class: "fases-linea" }, fases.map(f => {
    const nv = NIVELES[f.nivel];
    return h("div", { class: `fase${f.desde <= hoy && hoy <= f.hasta ? " actual" : ""}`,
      style: `left:${dias(ini, f.desde) / total * 100}%;width:${(dias(f.desde, f.hasta) + 1) / total * 100}%;background:${nv.c}`,
      title: `${f.nombre}\n${fechaLarga(f.desde)} – ${fechaLarga(f.hasta)} · nivel ${nv.n.toLowerCase()}` +
        (f.horas_semana ? ` · ≈ ${num(f.horas_semana)} h/semana${f.supuesto.length ? " (minutos por defecto)" : ""}` : " · horas semanales del proyecto") },
      h("span", {}, f.nombre.split(":")[0].replace(/^Intensivo (\d+)/, "I$1")));
  }),
    hoy >= ini && hoy <= fin ? h("i", { class: "hoy", style: `left:${dias(ini, hoy) / total * 100}%`, title: "Hoy" }) : null,
    r.examen ? h("b", { class: "examen", style: `left:${Math.min(100, (dias(ini, r.examen) + 0.5) / total * 100)}%`, title: `Examen: ${fechaLarga(r.examen)}` }, "🎯") : null);
  return [leyenda(Object.values(NIVELES).map(x => ({ nombre: x.n, color: x.c }))), barra,
    h("div", { class: "fases-ejes" }, h("span", {}, fechaLarga(ini)), h("span", {}, r.examen ? `Examen ${fechaLarga(r.examen)}` : fechaLarga(fin))),
    tabla([
      { t: "Fase", f: f => f.nombre }, { t: "Fechas", f: f => `${fechaLarga(f.desde)} – ${fechaLarga(f.hasta)}` },
      { t: "Nivel", f: f => chip(NIVELES[f.nivel].n, f.nivel === "normal" ? "" : f.nivel === "alto" ? "info" : "aviso") },
      { t: "Dedicación", f: f => f.minutos_fijos ? `${f.min_laborable} min laborable · ${f.bloques_finde}×${f.min_finde} min sáb/dom${f.supuesto.length ? " (por defecto)" : ""}` : "horas semanales del proyecto" },
      { t: "Bloques", f: f => f.bloques.length ? f.bloques.join(", ") : "—" },
    ], fases)];
}

function render_estudio(d) {
  if (!d.planes.length) return [cabecera("Estudio"), h("div", { class: "rejilla" }, tarjeta("c12", null, null,
    vacio("Sin plan de estudio", "Se carga con `lifeos estudio cargar ARCHIVO -p PROYECTO`.")))];
  return d.planes.flatMap(r => {
    const g = r.progreso, rp = r.repasos, cr = r.credito;
    const cifras = tarjeta("c12", null, null, h("div", { class: "cifras" },
      cifra(`${g.teoria_hecha}`, `/ ${g.bloques}`, "Bloques con la teoría hecha", `${num(g.horas_teoria)} h de teoría previstas`),
      cifra(`${g.dominados}`, `/ ${g.bloques}`, "Bloques dominados", `${g.laboratorios_pendientes} laboratorios pendientes`),
      cifra(`${rp.pendientes_hoy}`, "", "Repasos para hoy", `${rp.tarjetas} tarjetas${rp.acierto_30d_pct !== null ? ` · ${rp.acierto_30d_pct} % de acierto` : ""}`),
      cifra(r.dias_examen !== null ? `${Math.max(0, r.dias_examen)}` : "—", r.dias_examen !== null ? "días" : "", "Hasta el examen", r.examen ? fechaLarga(r.examen) : "sin fecha"),
      cifra(cr ? `${cr.dias_restantes}` : "—", cr ? "días" : "", "Crédito de la nube",
        cr ? `del ${fechaLarga(cr.inicio)} al ${fechaLarga(cr.caduca)}` : `sin empezar (${r.credito_dias} días desde el alta)`)));
    const avisos = tarjeta("c5", "Avisos", null, r.avisos.length ? r.avisos.map(a => h("div", { class: "alerta aviso" },
      h("span", { class: "icono" }, "i"), h("span", {}, a.replace(`${r.proyecto.nombre}: `, "")))) :
      h("div", { class: "alerta bien" }, h("span", { class: "icono" }, "✓"), h("span", {}, "Todo en orden.")));
    const b = r.bloque_actual;
    const ahora = tarjeta("c7", "Ahora toca", r.fase ? `Fase «${r.fase.nombre}» · nivel ${NIVELES[r.fase.nivel].n.toLowerCase()} hasta el ${fechaLarga(r.fase.hasta)}` : "Fuera de las fases del plan",
      b ? [h("p", { class: "destacado" }, `Bloque ${b.orden} · ${b.nombre}`),
        h("p", { class: "sub" }, `${b.area} (${b.peso || "—"}) · ${num(b.horas_teoria)} h de teoría y ${num(b.horas_practica)} h de práctica`),
        b.recursos.length ? h("ul", { class: "enlaces" }, b.recursos.map(x => h("li", {}, x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener noreferrer" }, x.titulo) : x.titulo))) : null,
        b.laboratorios.length ? h("ul", { class: "labs" }, b.laboratorios.map(x => h("li", { class: x.hecho ? "hecho" : "" }, `${x.hecho ? "☑" : "☐"} ${x.texto}`))) : null] :
        vacio("Nada pendiente en esta fase", r.fase && !r.fase.bloques.length ? r.fase.notas || "" : ""));
    const fases = tarjeta("c12", "Plan por fases", "Cada fase pone en el cuadrante su dedicación; la marca vertical es hoy.", lineaFases(r));
    const areas = tarjeta("c6", "Avance por área del examen", "Teoría hecha (barra) sobre los bloques de cada área, con su peso en el examen.",
      r.areas.map(a => progreso(`${a.area} · ${a.peso || ""}`, a.practica + a.dominado, a.bloques, "bloques", undefined,
        a.dominado === a.bloques ? "var(--bien)" : "var(--s4)")));
    const semanas = tarjeta("c6", "Horas de estudio por semana", "Barras: horas hechas (bloques marcados). Raya: lo previsto por la fase.",
      r.semanas.length ? [barras({ grupos: r.semanas.map(w => ({ x: w.semana, titulo: `Semana del ${fechaLarga(w.semana)}${w.fase ? ` · ${w.fase}` : ""}`,
        valores: { hecho: w.hecho_h }, previsto: w.previsto_h })), claves: [{ k: "hecho", nombre: "Hechas", color: "var(--s4)" }],
        marcador: { k: "previsto", nombre: "Previstas" }, fmt: (v) => `${num(v)} h`, etiqueta: (g) => fechaLarga(g.x) }),
        datosEnTabla([{ t: "Semana", f: w => fechaLarga(w.semana) }, { t: "Fase", f: w => w.fase }, { t: "Previstas", num: true, f: w => num(w.previsto_h) },
          { t: "Hechas", num: true, f: w => num(w.hecho_h) }], r.semanas)] : vacio("Sin fases"));
    const temario = tarjeta("c12", "Temario", "Estados: pendiente → estudiando → teoría hecha → dominado. «Para» = semana en que el plan espera la teoría hecha.", tabla([
      { t: "#", num: true, f: x => x.orden }, { t: "Bloque", f: x => x.nombre }, { t: "Área", f: x => x.area },
      { t: "Teoría", num: true, f: x => `${num(x.horas_teoria)} h` }, { t: "Práctica", num: true, f: x => `${num(x.horas_practica)} h` },
      { t: "Para", f: x => x.semana ? fechaLarga(x.semana) : "—" },
      { t: "Estado", f: x => chip(ESTADOS_BLOQUE[x.estado][0], r.atrasados.includes(x.orden) ? "serio" : ESTADOS_BLOQUE[x.estado][1]) },
      { t: "Labs", num: true, f: x => x.laboratorios.length ? `${x.laboratorios.length - x.laboratorios_pendientes}/${x.laboratorios.length}` : "—" },
    ], r.bloques));
    const cajas = [1, 2, 3, 4, 5].map(c => ({ x: `Caja ${c}`, titulo: `Caja ${c}: repaso cada ${[1, 3, 7, 14, 30][c - 1]} días`, valores: { n: rp.por_caja[c] || 0 } }));
    const repasos = tarjeta("c6", "Repasos espaciados", "Acierto: la tarjeta sube de caja y se repasa más tarde; fallo: vuelve a la caja 1.",
      rp.tarjetas ? [barras({ grupos: cajas, claves: [{ k: "n", nombre: "Tarjetas", color: "var(--s4)" }], alto: 170, fmt: (v) => num(v, 0) }),
        tabla([{ t: "Próximo", f: t => diaCorto(t.proximo) }, { t: "Caja", num: true, f: t => t.caja }, { t: "Bloque", num: true, f: t => t.bloque || "—" }, { t: "Pregunta", f: t => t.pregunta }],
          r.proximos_repasos)] :
        vacio("Aún no hay tarjetas", "Se crean al estudiar cada bloque: `lifeos estudio tarjeta nueva \"pregunta\" \"respuesta\" -b N`, o pídeselas al coordinador."));
    const recursos = tarjeta("c6", "Recursos", r.notas, h("ul", { class: "enlaces" }, r.recursos.map(x => h("li", {},
      x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener noreferrer" }, x.titulo) : x.titulo,
      x.tipo ? " " : null, x.tipo ? chip(x.tipo) : null, x.nota ? h("small", {}, x.nota) : null))));
    const nube = tarjeta("c12", "Recursos de pago en la nube", "Anótalos al crearlos para que LifeOS avise hasta que consten como borrados.", tabla([
      { t: "#", num: true, f: x => x.id }, { t: "Recurso", f: x => x.nombre }, { t: "Servicio", f: x => x.servicio }, { t: "Creado", f: x => diaCorto(x.creado) },
      { t: "Estado", f: x => x.borrado ? chip(`borrado ${diaCorto(x.borrado)}`, "") : chip("sin borrar", "serio") },
    ], r.recursos_nube, { vacio: "Ninguno todavía (se usan en el intensivo)" }));
    return [cabecera(`Estudio · ${r.proyecto.nombre}`, "Teoría sin gastar crédito y un intensivo práctico en los días del crédito gratuito (RF-33, RF-35)."),
      h("div", { class: "rejilla" }, cifras, ahora, avisos, fases, areas, semanas, temario, repasos, recursos, nube)];
  });
}

function render_idiomas(d) {
  if (!d.idiomas.length) return [cabecera("Idiomas"), h("div", { class: "rejilla" }, tarjeta("c12", null, null,
    vacio("Sin idiomas", "Se crean con `lifeos idioma nuevo NOMBRE --nivel … -o … --hasta …`.")))];
  // Un idioma cada vez: #idiomas?ID (por defecto, el primero activo).
  const pedido = Number((location.hash.split("?")[1] || "").replace(/\D/g, ""));
  const elegido = d.idiomas.find(x => x.id === pedido) || d.idiomas.find(x => x.estado === "activo") || d.idiomas[0];
  const selector = h("nav", { class: "segmentos", "aria-label": "Idioma" }, d.idiomas.map(x =>
    h("a", { href: `#idiomas?${x.id}`, ...(x.id === elegido.id ? { "aria-current": "true" } : {}) },
      x.nombre, x.estado !== "activo" ? ` (${x.estado})` : "")));
  const e = elegido;
  const cifras = tarjeta("c12", null, null, h("div", { class: "cifras" },
    cifra(`${e.semana.minutos}`, `/ ${e.semana.objetivo_min} min`, "Práctica esta semana", `${e.semana.dias} de ${e.semana.dias_objetivo} días`),
    cifra(e.toca_hoy ? `${e.hoy_min}` : "—", e.toca_hoy ? `/ ${e.minutos_dia} min` : "", "Hoy", e.toca_hoy ? "" : "hoy no toca"),
    cifra(`${e.vocabulario.pendientes_hoy}`, "", "Repasos de vocabulario hoy", `${e.vocabulario.tarjetas} tarjetas`),
    cifra(num(e.total_min / 60), "h", "Práctica acumulada", `${e.dias_practicados} días`)));
  const tarjetas = [elegido].flatMap((x) => {
    const color = [`var(--s5)`, `var(--s3)`, `var(--s1)`, `var(--s7)`][d.idiomas.indexOf(x) % 4];
    const p = x.plazo, s = x.semana, v = x.vocabulario;
    const ficha = tarjeta("c6", h("h2", {}, x.nombre, " ", chip(x.estado, ESTADO_CHIP[x.estado] || "")),
      `${x.nivel_actual || "?"} → ${x.objetivo || "?"} · ${x.minutos_dia} min ${x.dias === "diario" ? "cada día" : "los laborables"}`,
      p ? progreso(`Tiempo del plazo (hasta el ${fechaLarga(p.objetivo)})`, p.dias_pasados, p.dias_total, "días", undefined, "var(--tinta-3)") : null,
      progreso("Esta semana", s.minutos, s.objetivo_min, "min", s.esperado_hasta_hoy_min, s.cumplida ? "var(--bien)" : color),
      h("p", { class: "sub" }, `${s.dias} de ${s.dias_objetivo} días practicados esta semana`,
        s.tendencia !== null ? ` · tendencia 4 semanas ${num(s.tendencia * 100, 0)} %` : "",
        ` · ${x.toca_hoy ? (x.hoy_min >= x.minutos_dia ? "hoy hecho" : `hoy ${x.hoy_min}/${x.minutos_dia} min`) : "hoy no toca"}`),
      x.recursos.length ? [h("h3", {}, "Recursos"), h("ul", { class: "enlaces" }, x.recursos.map(r => h("li", {}, r)))] :
        h("p", { class: "sub" }, "Sin recursos anotados: `lifeos idioma editar … -r \"app o curso\"`."));
    const semanas = tarjeta("c6", `${x.nombre}: minutos por semana`, "Barras: minutos practicados. Raya: objetivo de la semana.",
      barras({ grupos: x.historial.map(w => ({ x: w.semana, titulo: `Semana del ${fechaLarga(w.semana)} · ${w.dias} días`,
        valores: { min: w.minutos }, objetivo: w.objetivo_min })), claves: [{ k: "min", nombre: "Practicados", color }],
        marcador: { k: "objetivo", nombre: "Objetivo" }, fmt: (z) => `${num(z, 0)} min`, etiqueta: (g) => fechaLarga(g.x), alto: 180 }),
      datosEnTabla([{ t: "Semana", f: w => fechaLarga(w.semana) }, { t: "Minutos", num: true, f: w => w.minutos },
        { t: "Objetivo", num: true, f: w => w.objetivo_min }, { t: "Días", num: true, f: w => w.dias }], x.historial));
    const vocab = tarjeta("c6", `${x.nombre}: vocabulario`, v.tarjetas ? `${v.tarjetas} tarjetas · ${v.pendientes_hoy} para hoy${v.acierto_30d_pct !== null ? ` · ${v.acierto_30d_pct} % de acierto en 30 días` : ""}` : null,
      v.tarjetas ? [barras({ grupos: [1, 2, 3, 4, 5].map(c => ({ x: `Caja ${c}`, titulo: `Caja ${c}: repaso cada ${[1, 3, 7, 14, 30][c - 1]} días`, valores: { n: v.por_caja[c] || 0 } })),
        claves: [{ k: "n", nombre: "Tarjetas", color }], alto: 150, fmt: (z) => num(z, 0) }),
        tabla([{ t: "Próximo", f: t => diaCorto(t.proximo) }, { t: "Caja", num: true, f: t => t.caja }, { t: "Palabra o frase", f: t => t.frente },
          { t: "Significado", f: t => t.reverso }], x.proximas_tarjetas)] :
        vacio("Aún no hay vocabulario", `Se añade con \`lifeos idioma tarjeta nueva ${x.nombre} "palabra" "significado"\` o pidiéndoselo al coordinador.`));
    const sesiones = tarjeta("c6", `${x.nombre}: últimas sesiones`, null, tabla([
      { t: "Día", f: z => diaCorto(z.fecha) }, { t: "Minutos", num: true, f: z => z.minutos }, { t: "Tipo", f: z => z.tipo }, { t: "Nota", f: z => z.nota },
    ], x.sesiones, { vacio: "Sin práctica registrada todavía" }));
    const pl = x.plan, fa = pl.fase_actual;
    const DIAS = [["lun", "Lunes"], ["mar", "Martes"], ["mie", "Miércoles"], ["jue", "Jueves"], ["vie", "Viernes"], ["sab", "Sábado"], ["dom", "Domingo"]];
    const hoyDia = DIAS[(new Date().getDay() + 6) % 7][0];
    const plan = !pl.fases.length ? tarjeta("c12", `${x.nombre}: plan`, null, vacio("Sin plan cargado",
      `Se carga con \`lifeos idioma plan cargar ${x.nombre} ARCHIVO.json\`.`)) :
      tarjeta("c12", `${x.nombre}: plan`, `Hitos conseguidos: ${pl.hitos_hechos} de ${pl.hitos_total}`,
        pl.actividad_hoy ? h("p", { class: "destacado" }, `Hoy: ${pl.actividad_hoy}`) : null,
        h("ol", { class: "fases-idioma" }, pl.fases.map(f => h("li", fa && f.id === fa.id ? { class: "actual" } : {},
          h("strong", {}, f.nombre), h("span", { class: "sub" }, ` · ${diaCorto(f.desde)} → ${diaCorto(f.hasta)}`),
          f.meta ? h("div", { class: "sub" }, f.meta) : null,
          f.hitos.length ? h("ul", { class: "labs" }, f.hitos.map(t => h("li", t.hecho ? { class: "hecho" } : {}, `${t.hecho ? "✓" : "○"} ${t.texto}`))) : null))),
        fa ? [h("h3", {}, `Rutina de la fase «${fa.nombre}»`), tabla([{ t: "Día", f: r => r[1] }, { t: "Qué hacer en el bloque", f: r => fa.rutina[r[0]] || "—" }],
          DIAS.map(r => r[0] === hoyDia ? [r[0], `${r[1]} (hoy)`] : r))] : null);
    return [plan, ficha, semanas, vocab, sesiones];
  });
  // En el panel web (otros ordenadores) se puede repasar el vocabulario: las respuestas van al buzón como en la app.
  return [cabecera("Idiomas", "Práctica diaria en el cuadrante y vocabulario con repaso espaciado (RF-34, RF-35). Sin rachas: constancia semanal.",
    window.LIFEOS_REPASO ? h("a", { class: "boton-descarga", href: "#repasar" }, "Repasar vocabulario") : null),
    selector, h("div", { class: "rejilla" }, cifras, ...tarjetas)];
}

const TIPO_NOTA = { nota: "", idea: "info", recurso: "bien", cita: "aviso", aprendizaje: "info" };

function fichaNota(n) {
  return h("article", { class: "nota" },
    h("header", {}, h("b", {}, `#${n.id} `, n.titulo || ""), " ", chip(n.tipo, TIPO_NOTA[n.tipo] || ""),
      n.coinciden ? h("small", { class: "sub" }, ` · coincide: ${n.coinciden.join(", ")}`) : null),
    h("p", {}, n.fragmento || (n.texto.length > 280 ? n.texto.slice(0, 280) + "…" : n.texto)),
    h("footer", { class: "sub" }, [n.origen || "sin origen", diaCorto(n.creado.slice(0, 10)), n.proyecto ? `proyecto ${n.proyecto}` : null,
      ...n.etiquetas.map(e => `#${e}`)].filter(Boolean).join(" · "),
      n.url ? [" · ", h("a", { href: n.url, target: "_blank", rel: "noopener noreferrer" }, "enlace")] : null));
}

const eur = (c) => c === null || c === undefined ? "—" : `${(c / 100).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const eur0 = (c) => c === null || c === undefined ? "—" : `${Math.round(c / 100).toLocaleString("es-ES")} €`;

function render_finanzas(d) {
  const r = d.resumen, m = r.mes;
  if (!r.cuentas.length) return [cabecera("Finanzas"), h("div", { class: "rejilla" }, tarjeta("c12", null, null,
    vacio("Sin cuentas", "Se crean con `lifeos finanzas cuenta nueva ALIAS -e ING` y se cargan con `lifeos finanzas importar ARCHIVO`.")))];
  const cifras = tarjeta("c12", null, null, h("div", { class: "cifras" },
    cifra(eur0(r.saldo_total), "", "Saldo en cuentas", `${r.cuentas.length} cuentas`),
    cifra(eur0(m.ingresos), "", `Ingresos de ${m.mes}`, m.media.ingresos !== null ? `media ${eur0(m.media.ingresos)}` : ""),
    cifra(eur0(m.gastos), "", "Gastos del mes", m.media.gastos !== null ? `media ${eur0(m.media.gastos)}` : ""),
    cifra(m.tasa_ahorro !== null ? num(m.tasa_ahorro, 1) : "—", m.tasa_ahorro !== null ? "%" : "", "Tasa de ahorro", `ahorro ${eur0(m.ahorro)}`)));
  const meses = tarjeta("c8", "Gasto e ingresos por mes", "Barras: gasto fijo y variable. Raya: ingresos.",
    barras({ grupos: d.historial.map(x => ({ x: x.mes, titulo: `${x.mes} · ahorro ${eur0(x.ahorro)}${x.tasa_ahorro !== null ? ` (${num(x.tasa_ahorro, 1)} %)` : ""}`,
      valores: { fijo: x.fijo / 100, variable: x.variable / 100 }, ingresos: x.ingresos / 100 })),
      claves: [{ k: "fijo", nombre: "Fijo", color: "var(--s7)" }, { k: "variable", nombre: "Variable", color: "var(--s3)" }],
      marcador: { k: "ingresos", nombre: "Ingresos" }, fmt: (z) => `${num(z, 0)} €`, etiqueta: (g) => g.x.slice(5), alto: 220 }),
    datosEnTabla([{ t: "Mes", f: x => x.mes }, { t: "Ingresos", num: true, f: x => eur0(x.ingresos) }, { t: "Gastos", num: true, f: x => eur0(x.gastos) },
      { t: "Ahorro", num: true, f: x => eur0(x.ahorro) }, { t: "Tasa", num: true, f: x => x.tasa_ahorro === null ? "—" : `${num(x.tasa_ahorro, 1)} %` }], d.historial));
  const conex = (d.conexiones || []).length ? h("p", { class: "sub" }, d.conexiones.map(x =>
    `${x.banco}: ${x.estado === "activa" ? `permiso ${x.dias_restantes} días` : "caducado"}${x.renovar ? " ⚠ renovar" : ""}${x.ultimo_error ? " · error" : ""}`).join(" · ")) : null;
  const cuentas = tarjeta("c4", "Cuentas", null, conex, tabla([{ t: "Cuenta", f: c => `${c.alias}${c.ultimos4 ? ` …${c.ultimos4}` : ""}` },
    { t: "Saldo", num: true, f: c => eur(c.saldo) }, { t: "Al día", f: c => c.saldo_fecha ? diaCorto(c.saldo_fecha) : "—" }], r.cuentas));
  const cats = tarjeta("c6", `Gasto por categoría (${m.mes})`, m.meses_media ? `Comparado con la media de ${m.meses_media} meses; ⚠ = más de un 25 % y 30 € por encima.` : "Aún no hay meses anteriores para comparar.",
    tabla([{ t: "Categoría", f: c => { const sub = (c.subcategorias || []).length ? h("div", { class: "sub" }, c.subcategorias.map(x => `${x.categoria} ${eur0(x.importe)}`).join(" · ")) : null;
      return c.alerta ? [chip("⚠", "aviso"), " ", c.categoria, sub] : [c.categoria, sub]; } }, { t: "Este mes", num: true, f: c => eur0(c.importe) },
      { t: "Media", num: true, f: c => eur0(c.media) }, { t: "Diferencia", num: true, f: c => c.desvio === null ? "—" : `${c.desvio > 0 ? "+" : ""}${eur0(c.desvio)}` }],
      m.categorias.filter(c => c.importe || c.media), { vacio: "Sin gastos este mes" }),
    h("p", { class: "sub" }, `Fijo ${eur0(m.fijo)} · variable ${eur0(m.variable)}`));
  const subs = tarjeta("c6", "Suscripciones y cargos periódicos", r.suscripciones.length ? `${eur0(r.suscripciones.reduce((a, x) => a + x.coste_mensual, 0))} al mes en total` : null,
    tabla([{ t: "Qué", f: x => x.subida_pct ? [x.nombre, " ", chip(`+${x.subida_pct} %`, "aviso")] : x.nombre }, { t: "Cada", f: x => x.periodicidad },
      { t: "Importe", num: true, f: x => eur(x.ultimo_importe) }, { t: "Próximo", f: x => diaCorto(x.proximo) }], r.suscripciones, { vacio: "Ninguna detectada todavía" }));
  const pend = tarjeta("c6", "Sin categoría", r.pendientes ? `${r.pendientes} por confirmar: díselo al coordinador o \`lifeos finanzas categorizar ID CATEGORÍA\`` : null,
    tabla([{ t: "#", num: true, f: x => x.id }, { t: "Día", f: x => diaCorto(x.fecha) }, { t: "Concepto", f: x => x.concepto }, { t: "Importe", num: true, f: x => eur(x.importe) }],
      d.pendientes, { vacio: "Todo categorizado" }));
  const ult = tarjeta("c6", "Últimos movimientos", null, tabla([{ t: "Día", f: x => diaCorto(x.fecha) }, { t: "Concepto", f: x => x.concepto },
    { t: "Categoría", f: x => x.categoria || "—" }, { t: "Importe", num: true, f: x => eur(x.importe) }], d.ultimos));
  const [matriz, detalle] = gastoMesAMes(d.por_categoria, d.detalle);
  if (detalle) requestAnimationFrame(() => detalle.scrollIntoView({ block: "start" }));
  return [cabecera("Finanzas", "Cuentas, gasto por categoría, ahorro y suscripciones (RF-47 a RF-49). Solo los 4 últimos dígitos de cada cuenta. La cartera está en «Inversión»."),
    h("div", { class: "rejilla" }, cifras, meses, cuentas, cats, matriz, detalle, subs, pend, ult)];
}

// Gasto de cada categoría por mes: celdas con intensidad según el importe (una sola tonalidad, magnitud);
// pulsar una celda muestra sus movimientos debajo.
function gastoMesAMes(pc, det) {
  if (!pc || !pc.meses.length) return [null, null];
  const max = Math.max(1, ...pc.categorias.flatMap(c => c.importes));
  const enlace = (cat, mes) => `#finanzas?cat=${encodeURIComponent(cat)}&mes=${mes}`;
  const celda = (v, cat, mes, sub) => {
    const activa = det && det.categoria === cat && det.mes === mes;
    const a = 6 + 70 * Math.sqrt(v / max);
    return h("td", { class: `num celda-gasto${activa ? " activa" : ""}`, style: v && !sub ? `background:color-mix(in srgb, var(--s7) ${a}%, transparent)` : "" },
      v ? (sub ? eur0(v) : h("a", { href: enlace(cat, mes), title: `Ver los movimientos de ${cat} en ${mesCorto(mes)}` }, eur0(v))) : "—");
  };
  const filas = [];
  for (const c of pc.categorias) {
    filas.push(h("tr", {}, h("th", { scope: "row" }, c.categoria), c.importes.map((v, i) => celda(v, c.categoria, pc.meses[i])),
      h("td", { class: "num" }, eur0(c.media))));
    for (const x of c.subcategorias) filas.push(h("tr", { class: "subfila" }, h("th", { scope: "row" }, `↳ ${x.categoria.replace(`${c.categoria} (sin detalle)`, "sin detalle")}`),
      x.importes.map((v, i) => celda(v, c.categoria, pc.meses[i], true)), h("td", {}, "")));
  }
  filas.push(h("tr", { class: "total" }, h("th", { scope: "row" }, "Total"), pc.totales.map(v => h("td", { class: "num" }, eur0(v))),
    h("td", { class: "num" }, eur0(pc.totales.reduce((a, v) => a + v, 0) / pc.totales.length))));
  const matriz = tarjeta("c12", "Gasto por categoría, mes a mes", "Más intenso = más gasto. Pulsa un importe para ver sus movimientos.",
    h("div", { class: "tabla-env" }, h("table", { class: "matriz-gasto" },
      h("thead", {}, h("tr", {}, h("th", {}, "Categoría"), pc.meses.map(m => h("th", { class: "num" }, mesCorto(m))), h("th", { class: "num" }, "Media"))),
      h("tbody", {}, filas))));
  let detalle = null;
  if (det && !det.error) detalle = tarjeta("c12", h("h2", {}, `${det.categoria} · ${mesCorto(det.mes)} · ${eur(det.total)}`, " ",
      h("a", { class: "mas", href: "#finanzas" }, "Cerrar ✕")), `${det.movimientos.length} movimientos`,
    tabla([{ t: "Día", f: x => diaCorto(x.fecha) }, { t: "Concepto", f: x => x.concepto }, { t: "Subcategoría", f: x => x.categoria || "—" },
      { t: "Cuenta", f: x => x.cuenta }, { t: "Importe", num: true, f: x => eur(x.importe) }], det.movimientos, { vacio: "Sin movimientos" }));
  else if (det && det.error) detalle = tarjeta("c12", "Detalle", null, vacio("No se pudo cargar", det.error));
  return [matriz, detalle];
}

// --- inversión ------------------------------------------------------------------------------
// «Todo» muestra cada cuenta entera; «Solo lo mío» multiplica cada cuenta por su porcentaje propio;
// «Solo lo compartido» muestra enteras solo las cuentas compartidas (propiedad < 100 %).

function escala(min, max, ceroDentro = true) {
  if (ceroDentro) { min = Math.min(0, min); max = Math.max(0, max); }
  if (min === max) max = min + 1;
  const bruto = (max - min) / 4, mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const paso = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= bruto);
  const yMin = Math.floor(min / paso) * paso, yMax = Math.ceil(max / paso) * paso;
  const pasos = [];
  for (let v = yMin; v <= yMax + paso / 2; v += paso) pasos.push(Math.round(v * 1e6) / 1e6);
  return { yMin, yMax, pasos };
}

// Barras verticales con signo (rentabilidad mensual, aportaciones): positivas arriba, negativas abajo.
function barrasSigno({ datos, fmt, etiqueta = (d) => d.x, alto = 200, pos = "var(--s1)", neg = "var(--s2)" }) {
  return responsivo((caja, W) => {
    const H = alto, M = { l: 52, r: 10, t: 12, b: 26 };
    const { yMin, yMax, pasos } = escala(Math.min(...datos.map(d => d.y)), Math.max(...datos.map(d => d.y)));
    const Y = (v) => M.t + (H - M.t - M.b) * (1 - (v - yMin) / (yMax - yMin));
    const ancho = (W - M.l - M.r) / datos.length, bw = Math.min(30, ancho * 0.6);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
    for (const v of pasos) {
      svg.append(s("line", { x1: M.l, x2: W - M.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? "var(--eje)" : "var(--rejilla)" }));
      svg.append(s("text", { x: M.l - 8, y: Y(v) + 4, "text-anchor": "end" }, fmt(v)));
    }
    caja.append(svg);
    const tt = tooltip(caja);
    const cadaE = Math.max(1, Math.ceil(datos.length / Math.max(2, Math.floor((W - M.l) / 48))));
    datos.forEach((d, i) => {
      const cx = M.l + ancho * (i + 0.5), x = cx - bw / 2;
      const y0 = Y(0), y1 = Y(d.y), alto_ = Math.abs(y0 - y1), r = Math.min(4, alto_ / 2);
      const path = d.y >= 0
        ? `M${x},${y0} L${x},${y1 + r} Q${x},${y1} ${x + r},${y1} L${x + bw - r},${y1} Q${x + bw},${y1} ${x + bw},${y1 + r} L${x + bw},${y0} Z`
        : `M${x},${y0} L${x},${y1 - r} Q${x},${y1} ${x + r},${y1} L${x + bw - r},${y1} Q${x + bw},${y1} ${x + bw},${y1 - r} L${x + bw},${y0} Z`;
      if (alto_ > 0.5) svg.append(s("path", { d: path, fill: d.y >= 0 ? pos : neg }));
      if (i % cadaE === 0) svg.append(s("text", { x: cx, y: H - 8, "text-anchor": "middle" }, etiqueta(d)));
      const zona = s("rect", { x: M.l + ancho * i, y: M.t, width: ancho, height: H - M.t - M.b, fill: "transparent" });
      zona.addEventListener("mousemove", () => {
        const rc = svg.getBoundingClientRect();
        tt.mostrar(cx * rc.width / W, Math.min(y0, y1) * rc.height / H, [h("div", {}, h("b", {}, d.titulo || etiqueta(d))),
          { color: d.y >= 0 ? pos : neg, t: fmt(d.y) }]);
      });
      zona.addEventListener("mouseleave", () => tt.ocultar());
      svg.append(zona);
    });
  });
}

// Reparto: una barra horizontal por elemento con su peso sobre el total (un solo color: es magnitud, no identidad).
function repartoBarras(filas, color = "var(--s1)") {
  const total = filas.reduce((a, f) => a + f.v, 0) || 1;
  return h("div", { class: "reparto" }, filas.filter(f => f.v).map(f => {
    const pct = 100 * f.v / total;
    return h("div", { class: "progreso" },
      h("div", { class: "fila" }, h("span", {}, f.nombre), h("span", {}, `${num(pct, 1)} % · ${eur0(f.v)}`)),
      h("div", { class: "barra" }, h("i", { style: `width:${pct}%;background:${color}` })));
  }));
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const mesCorto = (m) => `${MESES_CORTOS[+m.slice(5, 7) - 1]} ${m.slice(2, 4)}`;
const pct2 = (v) => v === null || v === undefined ? "—" : `${v > 0 ? "+" : ""}${num(v, 2)} %`;


// Proyección: se calcula en el navegador con la misma fórmula que patrimonio.proyectar (nada se guarda).
function proyectarJS(valor, tasa, aportacion, anos) {
  const r = Math.pow(1 + tasa / 100, 1 / 12), out = [];
  let v = valor;
  for (let m = 1; m <= anos * 12; m++) { v = v * r + aportacion; if (m % 12 === 0) out.push(v); }
  return out;
}

function lineasNum({ series, etiquetas, fmt, alto = 240 }) {
  return responsivo((caja, W) => {
    const H = alto, M = { l: 64, r: 14, t: 12, b: 26 }, n = etiquetas.length;
    const todos = series.flatMap(x => x.datos);
    const { yMin, yMax, pasos } = escala(0, Math.max(...todos));
    const X = (i) => M.l + (W - M.l - M.r) * (n > 1 ? i / (n - 1) : 0.5);
    const Y = (v) => M.t + (H - M.t - M.b) * (1 - (v - yMin) / (yMax - yMin));
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
    for (const v of pasos) {
      svg.append(s("line", { x1: M.l, x2: W - M.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? "var(--eje)" : "var(--rejilla)" }));
      svg.append(s("text", { x: M.l - 8, y: Y(v) + 4, "text-anchor": "end" }, fmt(v)));
    }
    const cada = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - M.l) / 50))));
    etiquetas.forEach((e, i) => { if (i % cada === 0 || i === n - 1) svg.append(s("text", { x: X(i), y: H - 8, "text-anchor": "middle" }, e)); });
    for (const se of series) svg.append(s("path", { d: "M" + se.datos.map((v, i) => `${X(i)},${Y(v)}`).join("L"), fill: "none", stroke: se.color,
      "stroke-width": 2, "stroke-dasharray": se.guiones ? "5 4" : null, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    caja.append(svg);
    const tt = tooltip(caja);
    const guia = s("line", { y1: M.t, y2: H - M.b, stroke: "var(--tinta-3)", opacity: 0 });
    const capa = s("rect", { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, fill: "transparent" });
    svg.append(guia, capa);
    capa.addEventListener("mousemove", (ev) => {
      const rc = svg.getBoundingClientRect(), xv = (ev.clientX - rc.left) * W / rc.width;
      const i = Math.max(0, Math.min(n - 1, Math.round((xv - M.l) / (W - M.l - M.r) * (n - 1))));
      guia.setAttribute("x1", X(i)); guia.setAttribute("x2", X(i)); guia.setAttribute("opacity", 0.6);
      tt.mostrar(X(i) * rc.width / W, M.t * rc.height / H, [h("div", {}, h("b", {}, etiquetas[i])),
        ...series.map(se => ({ color: se.color, t: `${se.nombre}: ${fmt(se.datos[i])}` }))]);
    });
    capa.addEventListener("mouseleave", () => { tt.ocultar(); guia.setAttribute("opacity", 0); });
  });
}

let proyeccionAjustes = {};
function tarjetaProyeccion(base, modo) {
  const b = base.modos[modo];
  if (!b || !b.valor || b.central === null) return null;
  const aj = proyeccionAjustes[modo] || (proyeccionAjustes[modo] = { aportacion: Math.round(b.aportacion / 100), anos: 10 });
  const cuerpo = h("div");
  const campoA = h("input", { type: "number", min: 0, step: 50, value: aj.aportacion, class: "campo-num", "aria-label": "Aportación mensual en euros" });
  const campoN = h("input", { type: "range", min: 1, max: 30, value: aj.anos, "aria-label": "Años" });
  const rotN = h("b", {}, `${aj.anos} años`);
  const pintar = () => {
    aj.aportacion = Math.max(0, +campoA.value || 0); aj.anos = +campoN.value; rotN.textContent = `${aj.anos} años`;
    const v0 = b.valor / 100, a = aj.aportacion, n = aj.anos, m = base.margen;
    const t = { conservador: Math.max(0, b.central - m), central: b.central, optimista: b.central + m };
    const series = [
      { nombre: `Optimista (${num(t.optimista, 1)} %)`, color: "var(--s3)", datos: proyectarJS(v0, t.optimista, a, n) },
      { nombre: `Central (${num(t.central, 1)} %)`, color: "var(--s1)", datos: proyectarJS(v0, t.central, a, n) },
      { nombre: `Conservador (${num(t.conservador, 1)} %)`, color: "var(--s2)", datos: proyectarJS(v0, t.conservador, a, n) },
      { nombre: "Solo lo aportado", color: "var(--tinta-3)", guiones: true, datos: Array.from({ length: n }, (_, i) => v0 + a * 12 * (i + 1)) }];
    const anoActual = new Date().getFullYear();
    const hitos = [1, 3, 5, 10, 15, 20, 30].filter(x => x <= n);
    cuerpo.replaceChildren(
      lineasNum({ series, etiquetas: Array.from({ length: n }, (_, i) => `${anoActual + i + 1}`), fmt: (z) => `${num(z, 0)} €` }), leyenda(series),
      tabla([{ t: "Dentro de", f: x => `${x} año${x > 1 ? "s" : ""}` }, ...series.map(se => ({ t: se.nombre.split(" (")[0], num: true, f: x => `${num(se.datos[x - 1], 0)} €` }))], hitos));
  };
  campoA.addEventListener("input", pintar); campoN.addEventListener("input", pintar);
  pintar();
  return tarjeta("c12", "Proyección", `Parte de ${eur0(b.valor)} hoy. Central: la media de tus rentabilidades asumidas y de la TAE de los depósitos, ponderada por valor; conservador y optimista, ${num(base.margen, 1)} puntos por debajo y por encima. La aportación propuesta es la mediana de los últimos ${base.meses_aportacion} meses: cámbiala aquí (no se guarda). No es una predicción: los mercados no siguen una rentabilidad fija.`,
    h("div", { class: "controles" }, h("label", {}, "Aportación al mes ", campoA, " €"), h("label", {}, "Plazo ", campoN, " ", rotN)), cuerpo);
}

let inversionModo = null;
const MODOS_INV = { todo: "", mio: "_propio", compartido: "_compartido" };
function render_inversion(d) {
  const r = d.resumen, c = r.cartera;
  if (!c.posiciones.length && !c.depositos.length) return [cabecera("Inversión"), h("div", { class: "rejilla" }, tarjeta("c12", null, null,
    vacio("Sin cartera", "Las posiciones se dan de alta con `lifeos finanzas inversion operacion ISIN compra PART IMPORTE -c CUENTA`.")))];
  const pagina = h("div", { class: "rejilla" });
  const pintar = (modo) => {
    inversionModo = modo;
    const mio = modo === "mio", sf = MODOS_INV[modo];
    const entra = (pct) => modo !== "compartido" || pct < 100;
    const f = (x, pct) => x === null || x === undefined ? null : Math.round(x * (mio ? pct : 100) / 100);
    const ev = r.evolucion.filter(x => x.valor !== null);
    const ultimo = ev[ev.length - 1];
    const cuentas = c.cuentas.filter(k => entra(k.propiedad_pct)).map(k => ({ ...k, v: f(k.valor, k.propiedad_pct), co: f(k.coste, k.propiedad_pct), te: f(k.teorico, k.propiedad_pct) }));
    const tv = cuentas.reduce((a, k) => a + k.v, 0), tc = cuentas.reduce((a, k) => a + k.co, 0);
    const pos = c.posiciones.filter(p => entra(p.propiedad_pct)).map(p => ({ ...p, v: f(p.valor, p.propiedad_pct), co: f(p.coste, p.propiedad_pct),
      te: p.teorico ? f(p.teorico.teorico, p.propiedad_pct) : null, pa: p.participaciones * (mio ? p.propiedad_pct : 100) / 100 }));
    const deps = c.depositos.filter(x => entra(x.propiedad_pct));
    const tt = pos.reduce((a, p) => a + (p.te ?? p.v ?? 0), 0) + deps.reduce((a, x) => a + f(x.valor, x.propiedad_pct), 0);
    const caidaMax = ev.length ? Math.min(...ev.map(x => x["caida" + sf])) : null;

    const boton = (m, texto) => h("button", { type: "button", "aria-current": modo === m ? "true" : null, onclick: () => pintar(m) }, texto);
    const toggle = c.compartida ? h("div", { class: "segmentos" }, boton("todo", "Todo"), boton("mio", "Solo lo mío"), boton("compartido", "Solo lo compartido")) : null;
    const cifras = tarjeta("c12", null, null, toggle, h("div", { class: "cifras" },
      cifra(eur0(tv), "", mio ? "Tu parte" : modo === "compartido" ? "Cuentas compartidas" : "Valor de la cartera",
        pos.some(p => p.estimada) ? `≈ ${pos.filter(p => p.estimada).length} fondo(s) con aportación sin confirmar` : `${pos.length} fondos${deps.length ? ` y ${deps.length} depósito(s)` : ""}`),
      cifra(eur0(tc), "", "Invertido", "lo aportado, con el coste de los traspasos"),
      cifra(`${tv - tc >= 0 ? "+" : ""}${eur0(tv - tc)}`, "", "Ganancia", tc ? `${pct2(100 * (tv - tc) / tc)} sobre lo invertido` : ""),
      ultimo ? cifra(pct2(ultimo["twr" + sf]), "", "Rentabilidad ponderada por tiempo", `desde ${diaCorto(ev[0].fecha)}, sin el efecto de las aportaciones`) : null,
      caidaMax !== null ? cifra(pct2(caidaMax), "", "Mayor caída desde un máximo", ultimo && ultimo["caida" + sf] < 0 ? `ahora ${pct2(ultimo["caida" + sf])}` : "ahora en máximos") : null,
      cifra(`${tv - tt >= 0 ? "+" : ""}${eur0(tv - tt)}`, "", "Frente al teórico", `teórico ${eur0(tt)}`)));

    const tarjetas = [cifras];
    if (ev.length >= 2) {
      const serie = (k) => ev.filter(x => x[k + sf] !== null && x[k + sf] !== undefined).map(x => ({ x: x.fecha, y: x[k + sf] / 100 }));
      const v = serie("valor"), co = serie("coste"), te = serie("teorico");
      const e1 = escala(0, Math.max(...[...v, ...co, ...te].map(p => p.y)));
      const series = [{ nombre: "Valor", color: "var(--s1)", datos: v }, { nombre: "Invertido", color: "var(--s4)", datos: co }, { nombre: "Teórico", color: "var(--s7)", datos: te }];
      tarjetas.push(tarjeta("c12", "Valor, invertido y teórico", "La distancia entre valor e invertido es lo que ha ganado (o perdido) el mercado; la subida de «invertido» son tus aportaciones. Teórico: tus rentabilidades asumidas.",
        lineas({ series, desde: ev[0].fecha, hasta: ultimo.fecha, ...e1, continua: true, fmt: (z) => `${num(z, 0)} €` }), leyenda(series),
        datosEnTabla([{ t: "Fecha", f: x => diaCorto(x.fecha) }, { t: "Valor", num: true, f: x => eur0(x["valor" + sf]) }, { t: "Invertido", num: true, f: x => eur0(x["coste" + sf]) },
          { t: "Teórico", num: true, f: x => x["teorico" + sf] === null ? "—" : eur0(x["teorico" + sf]) }, { t: "Rentab.", num: true, f: x => pct2(x["rentabilidad" + sf]) }], ev)));
      const twr = ev.map(x => ({ x: x.fecha, y: x["twr" + sf] })), simple = ev.map(x => ({ x: x.fecha, y: x["rentabilidad" + sf] }));
      const e2 = escala(Math.min(...[...twr, ...simple].map(p => p.y)), Math.max(...[...twr, ...simple].map(p => p.y)));
      const s2 = [{ nombre: "Ponderada por tiempo", color: "var(--s1)", datos: twr }, { nombre: "Sobre lo invertido", color: "var(--s2)", datos: simple }];
      tarjetas.push(tarjeta("c6", "Rentabilidad acumulada", "Ponderada por tiempo: cómo lo han hecho tus fondos, como si no hubieras aportado nada (la que se compara con un índice). Sobre lo invertido: ganancia ÷ invertido hoy.",
        lineas({ series: s2, desde: ev[0].fecha, hasta: ultimo.fecha, ...e2, continua: true, ref: { y: 0, texto: "" }, fmt: (z) => `${num(z, 1)} %` }), leyenda(s2)));
      const caida = ev.map(x => ({ x: x.fecha, y: x["caida" + sf] }));
      const e3 = escala(Math.min(-1, ...caida.map(p => p.y)), 0);
      tarjetas.push(tarjeta("c6", "Caída desde el máximo", "Cuánto está la cartera por debajo de su mejor momento (rentabilidad ponderada por tiempo). 0 % = en máximos.",
        lineas({ series: [{ nombre: "Caída", color: "var(--s2)", datos: caida }], desde: ev[0].fecha, hasta: ultimo.fecha, ...e3, continua: true, fmt: (z) => `${num(z, 1)} %` })));
    }
    const mensual = r["mensual" + sf];
    if (mensual.length) tarjetas.push(tarjeta("c6", "Rentabilidad de cada mes", "Ponderada por tiempo. Entre valoraciones de la hoja se reparte el periodo en el mes de la valoración.",
      barrasSigno({ datos: mensual.map(x => ({ x: x.mes, y: x.pct, titulo: mesCorto(x.mes) })), fmt: (z) => `${num(z, 1)} %`, etiqueta: (x) => mesCorto(x.x) })));
    if (r.aportaciones.length) tarjetas.push(tarjeta("c6", "Aportado cada mes", "Cambio de lo invertido: aportaciones menos ventas (los traspasos no cuentan). Hasta el 15/12, deducido de la hoja.",
      barrasSigno({ datos: r.aportaciones.map(x => ({ x: x.mes, y: x["aportado" + sf] / 100, titulo: mesCorto(x.mes) })), fmt: (z) => `${num(z, 0)} €`, etiqueta: (x) => mesCorto(x.x) })));

    const rep = (clave) => r.reparto[clave].map(g => ({ nombre: g.nombre, v: mio ? g.propio : modo === "compartido" ? g.compartido : g.valor }));
    tarjetas.push(tarjeta("c4", "Por tipo de activo", r.clases_sin_definir.length ? `Sin tipo: ${r.clases_sin_definir.join(", ")} (lifeos finanzas inversion clase ISIN TIPO)` : null, repartoBarras(rep("clase"), "var(--s7)")));
    tarjetas.push(tarjeta("c4", "Por fondo", null, repartoBarras(rep("fondo"), "var(--s1)")));
    tarjetas.push(tarjeta("c4", "Por cuenta", null, repartoBarras(rep("cuenta"), "var(--s3)")));

    for (const o of r.objetivo.filter(o => entra(o.propiedad_pct))) {
      const k = mio ? o.propiedad_pct / 100 : 1;
      tarjetas.push(tarjeta("c6", `Reparto objetivo · ${o.cuenta}`,
        `Desviación máxima ${num(o.desviacion_max_pp, 1)} puntos. Para volver al objetivo sin vender habría que aportar ${eur0(o.aportar_total * k)}${mio && k < 1 ? " (tu parte)" : ""}. Solo datos: no es una recomendación.`,
        h("div", { class: "reparto" }, o.fondos.map(x => h("div", { class: "progreso" },
          h("div", { class: "fila" }, h("span", {}, x.nombre),
            h("span", {}, `${num(x.real_pct, 1)} % · objetivo ${num(x.objetivo_pct, 1)} %`, " ",
              Math.abs(x.diferencia_pp) >= 5 ? chip(`${x.diferencia_pp > 0 ? "+" : ""}${num(x.diferencia_pp, 1)} pp`, "aviso") : h("small", { class: "sub" }, `${x.diferencia_pp > 0 ? "+" : ""}${num(x.diferencia_pp, 1)} pp`))),
          h("div", { class: "barra", title: `Objetivo ${num(x.objetivo_pct, 1)} %` },
            h("i", { style: `width:${Math.min(100, x.real_pct)}%;background:var(--s1)` }),
            x.objetivo_pct ? h("b", { style: `left:calc(${x.objetivo_pct}% - 1px)` }) : null)))),
        datosEnTabla([{ t: "Fondo", f: x => x.nombre }, { t: "Real", num: true, f: x => `${num(x.real_pct, 2)} %` },
          { t: "Objetivo", num: true, f: x => `${num(x.objetivo_pct, 2)} %` }, { t: "Diferencia", num: true, f: x => `${x.diferencia > 0 ? "+" : ""}${eur0(x.diferencia * k)}` },
          { t: "Aportar para equilibrar", num: true, f: x => x.aportar ? eur0(x.aportar * k) : "—" }], o.fondos, "Ver en euros")));
    }
    tarjetas.push(tarjetaProyeccion(r.proyeccion, modo));
    tarjetas.push(tarjeta("c12", "Fondos", "Valor con el último precio (Financial Times, cada noche). Teórico: tu rentabilidad anual asumida, mes a mes, más cada aportación. Solo datos: LifeOS no recomienda comprar ni vender.",
      tabla([{ t: "Fondo", f: p => p.estimada ? [p.nombre || p.isin, " ", chip("≈", "aviso")] : p.nombre || p.isin }, { t: "Cuenta", f: p => p.cuenta || "—" },
        { t: "Participaciones", num: true, f: p => num(p.pa, 4) }, { t: "Invertido", num: true, f: p => eur(p.co) }, { t: "Valor", num: true, f: p => eur(p.v) },
        { t: "Rentab.", num: true, f: p => pct2(p.rentabilidad_pct) },
        { t: "Teórico", num: true, f: p => p.te === null ? "—" : [eur(p.te), h("div", { class: "sub" }, `${num(p.teorico.rentabilidad_anual, 1)} %/año`)] },
        { t: "Real − teórico", num: true, f: p => p.te === null || p.v === null ? "—" : `${p.v - p.te >= 0 ? "+" : ""}${eur(p.v - p.te)}` },
        { t: "Precio del", f: p => p.precio_fecha ? [diaCorto(p.precio_fecha), p.precio_antiguo ? " " : "", p.precio_antiguo ? chip("antiguo", "aviso") : null] : "—" }], pos),
      tabla([{ t: "Cuenta", f: k => k.propiedad_pct < 100 ? `${k.cuenta} (tuya al ${k.propiedad_pct} %)` : k.cuenta },
        { t: "Invertido", num: true, f: k => eur(k.co) }, { t: "Valor", num: true, f: k => eur(k.v) }, { t: "Rentab.", num: true, f: k => pct2(k.rentabilidad_pct) }], cuentas)));
    if (deps.length) tarjetas.push(tarjeta("c12", "Depósitos", "Intereses devengados de forma lineal: orientativo, se cobran al vencimiento.",
      deps.map(x => {
        const total = (new Date(x.fin) - new Date(x.inicio)) / 864e5, pasados = total - x.dias_restantes;
        return progreso(`${x.nombre} (${x.cuenta}) · ${num(x.tae, 2)} % · vence el ${diaCorto(x.fin)}`, Math.round(pasados), Math.round(total), "días");
      }),
      tabla([{ t: "Depósito", f: x => x.nombre }, { t: "Importe", num: true, f: x => eur(f(x.importe, x.propiedad_pct)) }, { t: "Devengado", num: true, f: x => eur(f(x.devengado, x.propiedad_pct)) },
        { t: "Al vencimiento", num: true, f: x => eur(f(x.importe + x.interes, x.propiedad_pct)) }], deps)));
    pagina.replaceChildren(...tarjetas.filter(Boolean));
  };
  pintar(c.compartida ? (inversionModo ?? "todo") : "todo");
  return [cabecera("Inversión", "Fondos, depósitos y su evolución (RF-50). Solo datos: no es asesoramiento financiero.",
    window.LIFEOS_FUENTE ? h("span", { class: "sub" }, "El informe Excel se descarga desde el panel del portátil")
      : h("a", { class: "boton-descarga", href: "/descargas/informe_inversion.xlsx", download: "" }, "⬇ Descargar informe (Excel)")), pagina];
}

function render_notas(d) {
  const r = d.resumen, q = new URLSearchParams(location.hash.split("?")[1] || "").get("q") || "";
  const campo = h("input", { type: "search", class: "buscador", placeholder: "Pregunta o palabras: ¿qué apunté sobre los terrenos?", value: q, "aria-label": "Buscar en las notas" });
  const formulario = h("form", { class: "buscar", onsubmit: (e) => { e.preventDefault(); location.hash = `notas?q=${encodeURIComponent(campo.value.trim())}`; } },
    campo, h("button", { type: "submit" }, "Buscar"));
  const cifras = tarjeta("c12", null, null, h("div", { class: "cifras" },
    cifra(`${r.total}`, "", "Notas activas", r.archivadas ? `${r.archivadas} archivadas` : ""),
    ...Object.entries(r.por_tipo).filter(([, v]) => v).map(([k, v]) => cifra(`${v}`, "", k[0].toUpperCase() + k.slice(1) + "s"))));
  const resultados = d.busqueda ? tarjeta("c12", `Resultados para «${d.busqueda.pregunta}»`,
    d.busqueda.terminos.length ? `Términos buscados: ${d.busqueda.terminos.join(", ")}` : "La pregunta no tiene términos buscables",
    d.busqueda.resultados.length ? h("div", { class: "notas" }, d.busqueda.resultados.map(fichaNota)) : vacio("Nada encontrado", "Prueba con otras palabras.")) : null;
  const etiquetas = r.etiquetas.length ? tarjeta("c4", "Etiquetas", null, h("div", { class: "nube" },
    r.etiquetas.map(e => h("a", { href: `#notas?q=${encodeURIComponent(e.etiqueta)}` }, chip(`#${e.etiqueta} · ${e.notas}`))))) : null;
  const recientes = tarjeta(etiquetas ? "c8" : "c12", "Últimas notas", null,
    d.recientes.length ? h("div", { class: "notas" }, d.recientes.map(fichaNota)) :
      vacio("Aún no hay notas", "Se guardan diciéndoselo al coordinador («apunta que…», «guarda este enlace») o con `lifeos nota nueva`."));
  setTimeout(() => campo.focus(), 0);
  return [cabecera("Notas", "Segundo cerebro (RF-36): notas, ideas y recursos con su origen. La búsqueda no usa IA: índice de texto completo."),
    formulario, h("div", { class: "rejilla" }, cifras, resultados, recientes, etiquetas)];
}

function tarjetaRetrospectiva(r) {
  if (!r || r.error) return null;
  return tarjeta("c6", `Retrospectiva de ${r.nombre}`, "RF-53. Se envía y se guarda en notas con la revisión del primer domingo de cada mes.",
    h("pre", { class: "mensaje" }, r.texto_mensaje));
}

function tarjetaTrimestral(t, hechas) {
  if (!t || t.error) return null;
  const ultima = hechas.length ? hechas[hechas.length - 1] : null;
  const medido = tabla([{ t: "Área", f: a => a.nombre }, { t: "Horas", num: true, f: a => a.horas === null ? "—" : num(a.horas, 1) },
    { t: "Medido", f: a => a.detalle }, { t: "Antes", num: true, f: a => a.anterior ? `${a.anterior}/10` : "—" }], t.areas);
  const hecha = t.hecha;
  return tarjeta("c6", `Revisión de vida ${t.trimestre}`, hecha ? `Hecha el ${diaCorto(hecha.fecha)}.` :
      "Pendiente: puntúa cada área de 1 a 10 con el coordinador y termina con 2 o 3 decisiones (RF-54).",
    hecha ? [h("div", { class: "reparto" }, hecha.areas.map(a => progreso(a.nombre, a.puntuacion, 10, "", undefined, "var(--s5)"))),
      h("h3", {}, "Decisiones"), h("ol", {}, hecha.decisiones.map(x => h("li", {}, x)))] : medido,
    !hecha && ultima ? [h("h3", {}, `Decisiones de ${ultima.trimestre}`), h("ol", {}, ultima.decisiones.map(x => h("li", {}, x)))] : null,
    hecha ? datosEnTabla([{ t: "Área", f: a => a.nombre }, { t: "Horas medidas", num: true, f: a => a.horas === null ? "—" : num(a.horas, 1) }], hecha.areas, "Ver el tiempo medido") : null);
}

function render_documentos(d) {
  const docs = d.documentos.filter(x => x.estado === "activo");
  const chipSit = (x) => x.situacion === "vencido" ? chip(`vencido hace ${-x.dias_restantes} d`, "critico") :
    x.situacion === "pronto" ? chip(`en ${x.dias_restantes} días`, "aviso") : chip(`en ${x.dias_restantes} días`, "bien");
  const cifras = tarjeta("c12", null, null, h("div", { class: "cifras" },
    cifra(`${docs.filter(x => x.situacion === "vencido").length}`, "", "Vencidos"),
    cifra(`${docs.filter(x => x.situacion === "pronto").length}`, "", "Vencen pronto", "dentro de su aviso"),
    cifra(`${docs.filter(x => x.tipo !== "garantia").length}`, "", "Documentos y trámites"),
    cifra(`${docs.filter(x => x.tipo === "garantia").length}`, "", "Garantías")));
  const papeles = tarjeta("c12", "Documentos y trámites", "Aviso por Telegram a los días indicados y otro una semana antes. Se registran con el coordinador o `lifeos documento nuevo`.",
    tabla([{ t: "Nombre", f: x => x.detalle ? [x.nombre, h("div", { class: "sub" }, x.detalle)] : x.nombre }, { t: "Tipo", f: x => x.tipo === "tramite" ? "trámite" : "documento" },
      { t: "Vence", f: x => diaCorto(x.vence) }, { t: "", f: chipSit }, { t: "Aviso", num: true, f: x => `${x.aviso_dias} d antes` }],
      docs.filter(x => x.tipo !== "garantia"), { vacio: "Nada registrado" }));
  const garantias = tarjeta("c12", "Garantías", "3 años por defecto para productos nuevos (`lifeos documento garantia`).",
    tabla([{ t: "Producto", f: x => x.nombre }, { t: "Tienda", f: x => x.tienda || "—" }, { t: "Compra", f: x => x.compra ? diaCorto(x.compra) : "—" },
      { t: "Importe", num: true, f: x => x.importe ? eur(x.importe) : "—" }, { t: "Fin de garantía", f: x => diaCorto(x.vence) }, { t: "", f: chipSit }],
      docs.filter(x => x.tipo === "garantia"), { vacio: "Ninguna registrada" }));
  const archivados = d.documentos.filter(x => x.estado !== "activo");
  return [cabecera("Documentos", "Documentos, trámites y garantías con vencimiento (RF-44, RF-45). Nunca el número completo de un documento."),
    h("div", { class: "rejilla" }, cifras, papeles, garantias,
      archivados.length ? tarjeta("c12", "Archivados", null, tabla([{ t: "Nombre", f: x => x.nombre }, { t: "Venció", f: x => diaCorto(x.vence) }], archivados)) : null)];
}

function render_revision(d) {
  const a = d.actual, prev = d.anterior;
  const propuestas = (r) => r.propuestas.length ? h("ol", {}, r.propuestas.map(p => h("li", {}, p.texto))) : vacio("Sin propuestas", "Los umbrales fijos no han saltado.");
  return [cabecera("Revisión semanal", "Lo que se enviaría el domingo, calculado ahora (no se registra nada)."),
    h("div", { class: "rejilla" },
      tarjeta("c6", `Semana en curso (desde el ${fechaLarga(a.semana)})`, "Así va la revisión de esta semana.", h("pre", { class: "mensaje" }, a.texto_mensaje)),
      tarjeta("c6", `Semana pasada (desde el ${fechaLarga(prev.semana)})`, null, h("pre", { class: "mensaje" }, prev.texto_mensaje)),
      tarjeta("c6", "Propuestas de esta semana", "Nunca se aplican solas.", propuestas(a)),
      tarjeta("c6", "Umbrales fijos", "Definidos en el código (revision.py).", h("ul", { class: "lista" },
        h("li", {}, h("span", { class: "cuerpo" }, "Proyecto sin avance"), chip(`${a.umbrales.sin_avance_dias} días`)),
        h("li", {}, h("span", { class: "cuerpo" }, "Tarea pendiente demasiado tiempo"), chip(`${a.umbrales.tarea_vieja_dias} días`)),
        h("li", {}, h("span", { class: "cuerpo" }, "Misma causa de imprevisto"), chip(`${a.umbrales.imprevisto_repetido} veces en 4 semanas`)),
        h("li", {}, h("span", { class: "cuerpo" }, "Check-ins para cerrar la fase 1"), chip(`${a.umbrales.checkins_objetivo} de 7`)))),
      tarjetaRetrospectiva(d.retrospectiva), tarjetaTrimestral(d.trimestre, d.trimestrales),
      tarjeta("c12", "Recomendaciones de los últimos 30 días", "Cada una con su razón y los datos usados (RNF-13).", tabla([
        { t: "Fecha", f: r => momento(r.fecha) }, { t: "Módulo", f: r => r.modulo }, { t: "Recomendación", f: r => r.texto },
        { t: "Razón", f: r => r.razon }, { t: "Respuesta", f: r => r.respuesta_usuario ? chip(r.respuesta_usuario, ESTADO_CHIP[r.respuesta_usuario] || "") : chip("sin respuesta") },
      ], d.recomendaciones, { vacio: "Sin recomendaciones" })),
      tarjeta("c12", "Jerarquía de prioridades", "Orden fijo cuando hay conflicto (RF-09).", h("div", { class: "cifras" },
        d.jerarquia.map((n, i) => cifra(`${i + 1}`, "", n))))),
  ];
}

function render_sistema(d) {
  const v = d.vigilancia;
  const conteos = Object.entries(d.conteos).sort((a, b) => b[1] - a[1]);
  return [cabecera("Sistema", "Coordinador, disparos, copias, cupo del plan y datos guardados."),
    h("div", { class: "rejilla" },
      tarjeta("c6", "Estado", null, estadoSistema(d)),
      tarjeta("c6", "Coordinador", null, h("ul", { class: "lista" },
        h("li", {}, h("span", { class: "cuerpo" }, "Último disparo inyectado"), h("span", {}, momento(v.ultimo_disparo))),
        h("li", {}, h("span", { class: "cuerpo" }, "Último latido de la sesión"), h("span", {}, momento(v.latido))),
        h("li", {}, h("span", { class: "cuerpo" }, "Versión de la base de datos"), h("span", {}, `${d.version_bd}`)),
        h("li", {}, h("span", { class: "cuerpo" }, "Horas silenciosas"), h("span", {}, `${d.perfil.silencio_inicio}–${d.perfil.silencio_fin}`)),
        h("li", {}, h("span", { class: "cuerpo" }, "Mensajes proactivos al día"), h("span", {}, `${d.perfil.notificaciones_max_dia} como máximo`)),
        h("li", {}, h("span", { class: "cuerpo" }, "Check-in / revisión"), h("span", {}, `${d.perfil.hora_checkin} · domingo ${d.perfil.hora_revision}`)))),
      tarjeta("c6", "Últimos disparos", "Del registro del disparador: OK, OMITIDO (RF-11), DEGRADADO (sin coordinador) o ERROR.",
        v.disparos.length ? h("ul", { class: "lista" }, v.disparos.map(l => {
          const tipo = l.includes(" DEGRADADO ") ? "aviso" : l.includes(" ERROR ") ? "critico" : l.includes(" OMITIDO ") ? "" : "bien";
          const resto = l.slice(l.indexOf(" ") + 1);
          return h("li", {}, h("span", { class: "hora" }, momento(l.slice(0, 16))),
            h("span", { class: "cuerpo" }, resto.slice(resto.indexOf(" ") + 1)), chip(resto.split(" ")[0], tipo));
        })) : vacio("Sin registro de disparos")),
      tarjeta("c6", "Mensajes proactivos (7 días)", "Notificaciones registradas con su resultado (RF-11).", tabla([
        { t: "Día", f: n => diaCorto(n.fecha) }, { t: "Hora", f: n => n.hora }, { t: "Tipo", f: n => n.tipo },
        { t: "Estado", f: n => chip(n.estado, n.estado === "enviada" ? "bien" : "aviso") },
      ], d.notificaciones, { vacio: "Sin mensajes proactivos" })),
      tarjeta("c6", "Datos guardados", "Filas por tabla.", tabla([{ t: "Tabla", f: x => x[0] }, { t: "Filas", num: 1, f: x => x[1] }], conteos)),
      tarjeta("c6", "Auditoría", "Los 40 eventos más recientes (RNF-12).", tabla([
        { t: "#", num: 1, f: e => e.id }, { t: "Momento", f: e => momento(e.fecha) }, { t: "Evento", f: e => e.tipo },
      ], d.auditoria))),
  ];
}

// --- navegación y carga --------------------------------------------------------------------

const principal = document.getElementById("principal");
const nav = document.getElementById("nav");
nav.append(h("div", { class: "nav-titulo" }, "General"));
MODULOS.forEach((m, i) => {
  if (i === 1) nav.append(h("div", { class: "nav-titulo" }, "Módulos"));
  nav.append(h("a", { href: `#${m.id}`, "data-id": m.id }, icono(m.id), m.nombre));
});

async function cargar() {
  const id = (location.hash.slice(1) || "resumen").split("?")[0];
  if (id === "repasar" && window.LIFEOS_REPASO) { // solo en el panel web: la pantalla de repaso conserva su sesión
    for (const a of nav.querySelectorAll("a")) if (a.dataset.id === "idiomas") a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    document.title = "LifeOS · Repasar vocabulario";
    try {
      const nodo = await window.LIFEOS_REPASO.nodo();
      principal.replaceChildren(cabecera("Repasar vocabulario", "Las respuestas se envían cifradas al portátil, que mueve las cajas.",
        h("a", { class: "boton-descarga", href: "#idiomas" }, "← Idiomas")), h("div", { class: "rejilla" }, h("section", { class: "tarjeta c12 repaso-panel" }, nodo)));
    } catch (e) {
      principal.replaceChildren(cabecera("Repasar vocabulario"), tarjeta("c12", "No se ha podido cargar", null, h("p", { class: "error" }, String(e.message || e))));
    }
    return;
  }
  const modulo = MODULOS.find(m => m.id === id) || MODULOS[0];
  for (const a of nav.querySelectorAll("a")) {
    if (a.dataset.id === modulo.id) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  document.title = `LifeOS · ${modulo.nombre}`;
  principal.replaceChildren(h("div", { class: "cargando" }, `Cargando ${modulo.nombre.toLowerCase()}…`));
  try {
    // notas (búsqueda) y finanzas (detalle de una categoría y mes) pasan su consulta al servidor
    const consulta = ["notas", "finanzas"].includes(modulo.id) ? (location.hash.split("?")[1] || "") : "";
    // En el panel web (otros ordenadores) los datos llegan cifrados del buzón: los da window.LIFEOS_FUENTE.
    const d = window.LIFEOS_FUENTE ? await window.LIFEOS_FUENTE(modulo.id, consulta) : await (async () => {
      const r = await fetch(`/api/${modulo.id}${consulta ? `?${consulta}` : ""}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.statusText);
      return j;
    })();
    principal.replaceChildren(...window[`render_${modulo.id}`](d).flat().filter(Boolean));
    document.getElementById("actualizado").textContent = window.LIFEOS_FUENTE
      ? `Datos del ${d.generado.slice(8, 10)}/${d.generado.slice(5, 7)} a las ${d.generado.slice(11, 16)}` : `Datos de las ${d.generado.slice(11, 16)}`;
  } catch (e) {
    principal.replaceChildren(cabecera(modulo.nombre), tarjeta("c12", "No se ha podido cargar", null, h("p", { class: "error" }, String(e.message || e))));
  }
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", cargar);
document.addEventListener("visibilitychange", () => { if (!document.hidden) cargar(); });

const TEMAS = ["auto", "claro", "oscuro"];
const botonTema = document.getElementById("tema");
function aplicarTema(t) {
  if (t === "auto") document.documentElement.removeAttribute("data-tema"); else document.documentElement.dataset.tema = t;
  botonTema.textContent = `Tema: ${t === "auto" ? "automático" : t}`;
  localStorage.setItem("lifeos-tema", t);
}
botonTema.addEventListener("click", () => aplicarTema(TEMAS[(TEMAS.indexOf(localStorage.getItem("lifeos-tema") || "auto") + 1) % 3]));
aplicarTema(localStorage.getItem("lifeos-tema") || "auto");
cargar();
