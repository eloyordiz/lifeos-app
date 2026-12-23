// Cifrado de extremo a extremo con el portátil (src/lifeos/cifrado.py): AES-256-GCM, id como dato autenticado.
// Sobre: {v: 1, iv: base64, ct: base64}. Funciona igual en el navegador y en Node (pruebas).
const sutil = globalThis.crypto.subtle;
const cod = new TextEncoder();
const dec = new TextDecoder();

export function aBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function deBase64(texto) {
  const t = texto.replace(/-/g, "+").replace(/_/g, "/").replace(/\s/g, "");
  const b = atob(t + "=".repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

// La clave tal como la muestra `lifeos app clave` (base64url, 32 bytes). No exportable una vez importada.
export async function importarClave(texto) {
  let crudo;
  try { crudo = deBase64(texto.trim()); } catch { crudo = new Uint8Array(0); }
  if (crudo.length !== 32) throw new Error("La clave debe tener 32 bytes: cópiala entera de `lifeos app clave`.");
  return sutil.importKey("raw", crudo, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function cifrar(clave, id, datos) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await sutil.encrypt({ name: "AES-GCM", iv, additionalData: cod.encode(id) }, clave, cod.encode(JSON.stringify(datos)));
  return { v: 1, iv: aBase64(iv), ct: aBase64(new Uint8Array(ct)) };
}

export async function descifrar(clave, id, sobre) {
  if (!sobre || sobre.v !== 1) throw new Error("Sobre con un formato desconocido.");
  let claro;
  try {
    claro = await sutil.decrypt({ name: "AES-GCM", iv: deBase64(sobre.iv), additionalData: cod.encode(id) }, clave, deBase64(sobre.ct));
  } catch (e) {
    throw new Error("No se puede descifrar: ¿la clave es la del portátil?");
  }
  // El panel llega comprimido (gzip) antes de cifrar: {z: "gzip"}.
  if (sobre.z === "gzip") claro = await new Response(new Blob([claro]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return JSON.parse(dec.decode(claro));
}

// Texto (UTF-8) ↔ base64, para el campo `content` de la API de GitHub.
export const textoABase64 = (t) => aBase64(cod.encode(t));
export const base64ATexto = (b) => dec.decode(deBase64(b));
