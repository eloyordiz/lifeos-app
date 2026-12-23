// Repaso de vocabulario (RF-34/RF-35): reglas fijas, sin pantalla. Las usan la app móvil y el panel web
// (repaso_ui.js) y se prueban en app_movil/pruebas/vocabulario.test.mjs.
//
// Una tarjeta tiene frente (en el idioma) y reverso (en español). Sentido «directo»: se ve el frente y se responde
// el reverso; «inverso»: al revés. Cada sentido tiene su caja Leitner en el portátil (idiomas.repasar).
// En el texto de una cara, lo que va entre paréntesis es una nota: no se pide ni se enseña en la pregunta, y se
// muestra al corregir. «/», «,» y «;» separan respuestas válidas.

const ARTICULOS = new Set(["el", "la", "los", "las", "lo", "un", "una", "unos", "unas",
  "der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem", "einer", "eines"]);
export const ERRATA_DESDE = 6; // con 6 letras o más se acepta una errata (una letra de más, de menos o cambiada)

const sinAcentos = (t) => (t || "").normalize("NFKD").replace(/[̀-ͯ]/g, "");

// Minúsculas, sin acentos, sin signos y sin artículos delante.
export function normalizar(texto) {
  const palabras = sinAcentos(texto).toLowerCase().replace(/ß/g, "ss").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);
  while (palabras.length > 1 && ARTICULOS.has(palabras[0])) palabras.shift();
  return palabras.join(" ");
}

export const sinNota = (texto) => (texto || "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").replace(/\s+([,;/])/g, "$1").trim().replace(/[,;/]\s*$/, "");
export const nota = (texto) => [...(texto || "").matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim()).filter(Boolean).join("; ") || null;
export const alternativas = (texto) => sinNota(texto).split(/[\/,;]/).map((x) => x.trim()).filter(Boolean);

export function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let previa = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    for (let j = 1; j <= b.length; j++) fila[j] = Math.min(previa[j] + 1, fila[j - 1] + 1, previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    previa = fila;
  }
  return previa[b.length];
}

export const pregunta = (t, sentido) => sinNota(sentido === "directo" ? t.frente : t.reverso);
const caraRespuesta = (t, sentido) => (sentido === "directo" ? t.reverso : t.frente);

// Propuesta de corrección de lo escrito. La última palabra es del propietario («La di por buena» / «La fallé»).
export function corregir(escrito, t, sentido) {
  const cara = caraRespuesta(t, sentido);
  const base = { esperado: sinNota(cara), nota: nota(cara) };
  const e = normalizar(escrito), compacto = e.replace(/ /g, "");
  if (!compacto) return { ...base, acierto: false, errata: false };
  let errata = false;
  for (const alt of alternativas(cara)) {
    const a = normalizar(alt).replace(/ /g, "");
    if (!a) continue;
    if (a === compacto) return { ...base, acierto: true, errata: false };
    if (a.length >= ERRATA_DESDE && distancia(a, compacto) <= 1) errata = true;
  }
  return { ...base, acierto: errata, errata };
}

export function barajar(lista, azar = Math.random) {
  const l = [...lista];
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

// 4 opciones (o las que haya): la buena y 3 de otras tarjetas del mismo idioma, en el mismo sentido y sin repetir.
export function opciones(t, sentido, todas, azar = Math.random) {
  const buena = sinNota(caraRespuesta(t, sentido));
  const vistas = new Set([normalizar(buena)]);
  const falsas = [];
  for (const o of barajar(todas.filter((x) => x.idioma_id === t.idioma_id && x.id !== t.id), azar)) {
    const texto = sinNota(caraRespuesta(o, sentido)), clave = normalizar(texto);
    if (!clave || vistas.has(clave)) continue;
    vistas.add(clave);
    falsas.push({ texto, correcta: false });
    if (falsas.length === 3) break;
  }
  return barajar([{ texto: buena, correcta: true }, ...falsas], azar);
}

// Lo que toca hoy de un idioma: cada tarjeta una vez por sentido cuyo próximo repaso ya llegó, salvo lo ya
// respondido y aún no aplicado en el portátil (`hechas`: «id:sentido»). Mezclado.
export function tocan(tarjetas, hoy, idiomaId, hechas = new Set(), azar = Math.random) {
  const lista = [];
  for (const t of tarjetas.filter((x) => x.idioma_id === idiomaId)) {
    if (t.proximo <= hoy && !hechas.has(`${t.id}:directo`)) lista.push({ tarjeta: t, sentido: "directo" });
    if ((t.proximo_inv || hoy) <= hoy && !hechas.has(`${t.id}:inverso`)) lista.push({ tarjeta: t, sentido: "inverso" });
  }
  return barajar(lista, azar);
}

// Práctica libre: todas las tarjetas del idioma en los dos sentidos; no se envía ni mueve cajas.
export const todas = (tarjetas, idiomaId, azar = Math.random) =>
  barajar(tarjetas.filter((x) => x.idioma_id === idiomaId).flatMap((t) => [{ tarjeta: t, sentido: "directo" }, { tarjeta: t, sentido: "inverso" }]), azar);
