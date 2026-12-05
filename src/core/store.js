// LUMEN — armazenamento local da cadeia no IndexedDB (cabe muito mais que o localStorage).
// Nada sai do aparelho.

export function indexedDbChainStore(name) {
  let dbp = null;
  const open = () => {
    if (!dbp) {
      dbp = new Promise((resolve, reject) => {
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => req.result.createObjectStore('blocks', { keyPath: 'hex' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbp;
  };
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction('blocks', mode);
      const out = fn(t.objectStore('blocks'));
      t.oncomplete = () => resolve(out?.result ?? out);
      t.onerror = () => reject(t.error);
    });
  };
  return {
    async loadBlocks() {
      const all = await tx('readonly', (s) => s.getAll());
      return all.sort((a, b) => a.height - b.height).map((r) => new Uint8Array(r.bytes));
    },
    async saveBlock(hex, bytes, height) { await tx('readwrite', (s) => s.put({ hex, bytes, height })); },
    async clear() { await tx('readwrite', (s) => s.clear()); },
  };
}
