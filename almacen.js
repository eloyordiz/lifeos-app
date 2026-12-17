// Almacén local (IndexedDB): ajustes (con la clave como CryptoKey no exportable), cola de entradas y última instantánea.
const NOMBRE = "lifeos-movil";

function abrir() {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(NOMBRE, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore("kv");
      db.createObjectStore("cola", { keyPath: "id" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}

async function op(almacen, modo, fn) {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const tx = db.transaction(almacen, modo);
    const r = fn(tx.objectStore(almacen));
    tx.oncomplete = () => ok(r && "result" in r ? r.result : undefined);
    tx.onerror = () => mal(tx.error);
  });
}

export const leer = (clave) => op("kv", "readonly", (s) => s.get(clave));
export const guardar = (clave, valor) => op("kv", "readwrite", (s) => s.put(valor, clave));
export const cola = () => op("cola", "readonly", (s) => s.getAll());
export const encolar = (e) => op("cola", "readwrite", (s) => s.put(e));
export const quitar = (id) => op("cola", "readwrite", (s) => s.delete(id));

export async function borrarTodo() {
  const db = await abrir();
  db.close();
  await new Promise((ok) => { const r = indexedDB.deleteDatabase(NOMBRE); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
}
