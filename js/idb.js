function openDb() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("这个浏览器不能在本地保存音视频。"));
      return;
    }
    const request = indexedDB.open("xy-media", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("本地媒体库打不开。"));
  });
}

export async function idbPut(id, blob) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("files", "readwrite");
    tx.objectStore("files").put(blob, id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error("文件没有保存下来。"));
  });
  db.close();
}

export async function idbGet(id) {
  const db = await openDb();
  const value = await new Promise((resolve, reject) => {
    const tx = db.transaction("files", "readonly");
    const request = tx.objectStore("files").get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("文件读取失败。"));
  });
  db.close();
  return value;
}
