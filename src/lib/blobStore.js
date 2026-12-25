// blobStore.js — photos and videos the visitor adds, kept as files in the browser's IndexedDB.
// localStorage holds about 5MB of text; IndexedDB holds the files themselves and usually has room
// for hundreds of photos. Every call rejects when the browser has no usable storage.
const DB = "vg3d-files", STORE = "files";
let opening = null;

function open() {
  opening ||= new Promise((resolve, reject) => {
    const r = window.indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }).catch(e => { opening = null; throw e; });
  return opening;
}
async function run(mode, act) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode), req = act(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error("storage"));
  });
}

// Kept as bytes and a type: some versions of Safari lose Blobs that were stored as they are.
export async function putFile(key, blob) {
  const bytes = await blob.arrayBuffer();
  return run("readwrite", s => s.put({ bytes, type: blob.type }, key));
}
export async function getFile(key) {
  const f = await run("readonly", s => s.get(key));
  return f ? new Blob([f.bytes], { type: f.type }) : null;
}
export const deleteFile = key => run("readwrite", s => s.delete(key));
export const clearFiles = () => run("readwrite", s => s.clear());
