// Pantalla de repaso de vocabulario, común a la app móvil y al panel web. Construye su propio DOM dentro de un nodo
// que el llamador conserva entre repintados (así una sesión a medias no se pierde). No escribe datos: entrega las
// respuestas a `enviar(lote)`, que las deja como entrada `idioma_repaso` en el buzón; el portátil aplica las cajas.
import { pregunta, corregir, opciones, tocan, todas } from "./vocabulario.js";

const LOTE = 10; // las respuestas se envían cada 10 y al terminar

function el(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const h of hijos.flat(Infinity)) if (h !== null && h !== undefined && h !== false) e.append(h instanceof Node ? h : String(h));
  return e;
}

// fuente(): {tarjetas, idiomas: [{id, nombre}], hoy: "AAAA-MM-DD", hechas: Set("id:sentido")} — se pide al empezar.
export function crearRepaso({ fuente, enviar }) {
  const raiz = el("div", { class: "repaso" });
  const s = { idioma: null, modo: "escribir", items: [], i: 0, libre: false, lote: [], bien: 0, mal: 0, fallos: [], fase: "inicio",
    resultado: null, ops: null, todasTarjetas: [] };

  async function vaciarLote() {
    if (!s.lote.length) return;
    const lote = s.lote;
    s.lote = [];
    await enviar(lote);
  }

  function boton(texto, accion, clase = "") {
    return el("button", { type: "button", class: `repaso-boton ${clase}`, onclick: accion }, texto);
  }

  function segmentos(opcionesSeg, valor, alCambiar) {
    return el("div", { class: "repaso-segmentos", role: "group" }, opcionesSeg.map(([v, t]) =>
      el("button", { type: "button", "aria-pressed": String(v === valor), onclick: () => alCambiar(v) }, t)));
  }

  function inicio() {
    const f = fuente();
    if (!f.idiomas.length) return [el("p", { class: "repaso-sub" }, "No hay idiomas activos.")];
    if (s.idioma === null || !f.idiomas.some((i) => i.id === s.idioma)) s.idioma = f.idiomas[0].id;
    const cuantas = (id) => tocan(f.tarjetas, f.hoy, id, f.hechas).length;
    const n = cuantas(s.idioma);
    const totalIdioma = f.tarjetas.filter((t) => t.idioma_id === s.idioma).length;
    return [
      el("h2", {}, "Repasar vocabulario"),
      el("p", { class: "repaso-sub" }, "Cada palabra en los dos sentidos, con su propio repaso espaciado. Eligiendo entre 4, un acierto sube como mucho a la caja 2."),
      el("div", { class: "repaso-etiqueta" }, "Idioma"),
      segmentos(f.idiomas.map((i) => [i.id, `${i.nombre} (${cuantas(i.id)})`]), s.idioma, (v) => { s.idioma = v; pintar(); }),
      el("div", { class: "repaso-etiqueta" }, "Modo"),
      segmentos([["escribir", "Escribir"], ["elegir", "Elegir entre 4"]], s.modo, (v) => { s.modo = v; pintar(); }),
      n ? boton(`Empezar: ${n} para hoy`, () => empezar(false), "primario")
        : el("p", { class: "repaso-sub repaso-centro" }, totalIdioma ? "Nada para hoy en este idioma. 🎉" : "Este idioma aún no tiene tarjetas."),
      totalIdioma ? boton("Práctica libre (no cuenta para el repaso)", () => empezar(true), "secundario") : null,
    ];
  }

  function empezar(libre) {
    const f = fuente();
    s.todasTarjetas = f.tarjetas;
    s.items = libre ? todas(f.tarjetas, s.idioma) : tocan(f.tarjetas, f.hoy, s.idioma, f.hechas);
    s.hoy = f.hoy;
    Object.assign(s, { i: 0, libre, bien: 0, mal: 0, fallos: [], fase: "pregunta", resultado: null, ops: null });
    pintar();
  }

  async function responder(acierto, respuesta) {
    const { tarjeta, sentido } = s.items[s.i];
    if (acierto) s.bien++; else { s.mal++; s.fallos.push({ pregunta: pregunta(tarjeta, sentido), respuesta: corregir("", tarjeta, sentido).esperado }); }
    if (!s.libre) s.lote.push({ tarjeta_id: tarjeta.id, sentido, modo: s.modo, acierto, respuesta: (respuesta || "").slice(0, 200) || null });
    s.i++;
    s.resultado = null; s.ops = null;
    s.fase = s.i >= s.items.length ? "fin" : "pregunta";
    pintar();
    if (s.lote.length >= LOTE || s.fase === "fin") await vaciarLote();
  }

  async function terminar() {
    s.fase = "fin";
    pintar();
    await vaciarLote();
  }

  function cabeceraPregunta(tarjeta, sentido) {
    const nombre = fuente().idiomas.find((i) => i.id === tarjeta.idioma_id)?.nombre || "Idioma";
    return [
      el("div", { class: "repaso-progreso" }, `${s.i + 1} de ${s.items.length}${s.libre ? " · práctica libre" : ""}`,
        el("span", {}, sentido === "directo" ? `${nombre} → español` : `español → ${nombre}`)),
      el("div", { class: "repaso-palabra", lang: sentido === "directo" ? "" : "es" }, pregunta(tarjeta, sentido)),
    ];
  }

  function preguntaEscribir() {
    const { tarjeta, sentido } = s.items[s.i];
    if (s.resultado) {
      const r = s.resultado;
      const titulo = r.acierto ? (r.errata ? "Casi: una errata" : "Correcto") : "No era eso";
      const dar = (v) => responder(v, r.escrito);
      return [
        ...cabeceraPregunta(tarjeta, sentido),
        el("div", { class: `repaso-veredicto ${r.acierto ? "bien" : "mal"}`, role: "status" }, el("b", {}, titulo),
          r.escrito ? el("div", {}, "Tu respuesta: ", el("i", {}, r.escrito)) : el("div", {}, "Sin respuesta"),
          el("div", {}, "Respuesta: ", el("b", {}, r.esperado)), r.nota ? el("div", { class: "repaso-nota" }, r.nota) : null),
        el("div", { class: "repaso-par" },
          boton("La di por buena", () => dar(true), r.acierto ? "primario" : "secundario"),
          boton("La fallé", () => dar(false), r.acierto ? "secundario" : "primario")),
      ];
    }
    const campo = el("input", { type: "text", class: "repaso-campo", autocomplete: "off", autocapitalize: "off", spellcheck: "false",
      "aria-label": "Tu respuesta", enterkeyhint: "done" });
    const comprobar = () => { s.resultado = { ...corregir(campo.value, tarjeta, sentido), escrito: campo.value.trim() }; pintar(); };
    const form = el("form", { class: "repaso-form", onsubmit: (e) => { e.preventDefault(); comprobar(); } }, campo,
      el("div", { class: "repaso-par" }, boton("No lo sé", () => { campo.value = ""; comprobar(); }, "secundario"),
        el("button", { type: "submit", class: "repaso-boton primario" }, "Comprobar")));
    requestAnimationFrame(() => campo.focus());
    return [...cabeceraPregunta(tarjeta, sentido), form];
  }

  function preguntaElegir() {
    const { tarjeta, sentido } = s.items[s.i];
    s.ops = s.ops || opciones(tarjeta, sentido, s.todasTarjetas);
    const elegida = s.resultado?.elegida;
    return [
      ...cabeceraPregunta(tarjeta, sentido),
      el("div", { class: "repaso-opciones" }, s.ops.map((o, k) => el("button", {
        type: "button", disabled: elegida !== undefined,
        class: elegida === undefined ? "" : o.correcta ? "bien" : k === elegida ? "mal" : "",
        onclick: () => { s.resultado = { elegida: k }; pintar(); },
      }, o.texto))),
      elegida !== undefined ? boton("Siguiente", () => responder(s.ops[elegida].correcta, s.ops[elegida].texto), "primario") : null,
    ];
  }

  function fin() {
    const total = s.bien + s.mal;
    return [
      el("h2", {}, s.libre ? "Práctica terminada" : "Repaso terminado"),
      el("p", { class: "repaso-sub" }, total ? `${s.bien} bien y ${s.mal} mal de ${total}.` : "No has respondido ninguna.",
        s.libre ? " La práctica libre no cambia las cajas." : total ? " Se envía al portátil; lo fallado vuelve mañana." : ""),
      s.fallos.length ? el("ul", { class: "repaso-fallos" }, s.fallos.map((f) => el("li", {}, el("b", {}, f.pregunta), " → ", f.respuesta))) : null,
      boton("Volver", () => { s.fase = "inicio"; pintar(); }, "primario"),
    ];
  }

  function pintar() {
    let contenido;
    if (s.fase === "inicio") contenido = inicio();
    else if (s.fase === "fin") contenido = fin();
    else contenido = [...(s.modo === "elegir" ? preguntaElegir() : preguntaEscribir()),
      boton("Terminar aquí", terminar, "enlace")];
    raiz.replaceChildren(...contenido.filter(Boolean));
  }

  pintar();
  return {
    nodo: raiz,
    // Repinta la pantalla de inicio con datos nuevos (no interrumpe una sesión en curso).
    refrescar: () => { if (s.fase === "inicio") pintar(); },
    enCurso: () => s.fase === "pregunta",
  };
}
