// LUMEN — armazenamento local da cadeia no IndexedDB (cabe muito mais que o localStorage).
// Nada sai do aparelho.

export function indexedDbChainStore(name) {
  let dbp = null;
  const open = () => {
    if (!dbp) {
      dbp = new Promise((resolve, reject) => {
        const req = indexedDB.open(name, 2);
        req.onupgradeneeded = () => { if(!req.result.objectStoreNames.contains('blocks'))req.result.createObjectStore('blocks',{keyPath:'hex'});if(!req.result.objectStoreNames.contains('pending'))req.result.createObjectStore('pending',{keyPath:'hex'}); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbp;
  };
  const tx = async (mode, fn, name='blocks') => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(name, mode);
      const out = fn(t.objectStore(name));
      t.oncomplete = () => resolve(out?.result ?? out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error||Error('Armazenamento interrompido'));
    });
  };
  return {
    async loadBlocks() {
      const all = await tx('readonly', (s) => s.getAll());
      return all.sort((a, b) => a.height - b.height).map((r) => new Uint8Array(r.bytes));
    },
    async saveBlock(hex, bytes, height) { await tx('readwrite', (s) => s.put({ hex, bytes, height })); },
    async loadPending(){return (await tx('readonly',s=>s.getAll(),'pending')).map(r=>new Uint8Array(r.bytes));},
    async savePending(hex,bytes){await tx('readwrite',s=>s.put({hex,bytes}),'pending');},
    async deletePending(hex){await tx('readwrite',s=>s.delete(hex),'pending');},
    async clear() { await tx('readwrite', (s) => s.clear()); await tx('readwrite',s=>s.clear(),'pending'); },
  };
}
