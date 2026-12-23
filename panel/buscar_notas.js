// Búsqueda de notas del panel web: los términos como notas.terminos del portátil (sin palabras vacías ni acentos,
// plural recortado, coincidencia por prefijo de palabra); sin FTS, se recorren las notas activas que trae el panel.
export const plano = (t) => (t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function terminos(pregunta, vacias) {
  const vistos = [];
  for (let p of plano(pregunta).match(/[\p{L}\p{N}_]+/gu) || []) {
    if (vacias.has(p) || (p.length < 3 && !/^\d+$/.test(p))) continue;
    if (p.length > 4 && p.endsWith("es") && !"aeiou".includes(p.at(-3))) p = p.slice(0, -2);
    else if (p.length > 3 && p.endsWith("s")) p = p.slice(0, -1);
    if (!vistos.includes(p)) vistos.push(p);
  }
  return vistos;
}

export function buscarNotas(notas, vacias, pregunta) {
  const ts = terminos(pregunta, new Set(vacias || []));
  const resultados = [];
  for (const n of ts.length ? notas : []) {
    const campos = { titulo: plano(n.titulo), etiquetas: plano((n.etiquetas || []).join(" ")), texto: plano(n.texto), origen: plano(n.origen) };
    const todo = Object.values(campos).join(" ");
    const coinciden = ts.filter((t) => new RegExp(`(^|[^\\p{L}\\p{N}])${t}`, "u").test(todo));
    if (!coinciden.length) continue;
    const peso = coinciden.reduce((s, t) => s + (campos.titulo.includes(t) ? 6 : 0) + (campos.etiquetas.includes(t) ? 4 : 0) + 1, 0);
    // fragmento alrededor del primer término encontrado en el texto (plano y texto tienen la misma longitud casi siempre)
    const i = Math.min(...coinciden.map((t) => campos.texto.indexOf(t)).filter((x) => x >= 0), Infinity);
    let fragmento = null;
    if (i !== Infinity) {
      const desde = Math.max(0, i - 80), hasta = Math.min(n.texto.length, i + 120);
      fragmento = (desde ? "…" : "") + n.texto.slice(desde, hasta) + (hasta < n.texto.length ? "…" : "");
    }
    resultados.push({ ...n, coinciden, fragmento, peso });
  }
  resultados.sort((a, b) => b.coinciden.length - a.coinciden.length || b.peso - a.peso);
  return { pregunta, terminos: ts, resultados: resultados.slice(0, 20) };
}
