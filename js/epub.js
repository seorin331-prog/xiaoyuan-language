function textOf(bytes) {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

async function inflate(bytes) {
  if (typeof DecompressionStream === "undefined") throw new Error("这个浏览器不能解压 EPUB，请改上传 TXT。");
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

function findEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = [];
  let offset = 0;
  while (offset + 30 < bytes.length) {
    if (view.getUint32(offset, true) !== 0x04034b50) {
      offset += 1;
      continue;
    }
    const method = view.getUint16(offset + 8, true);
    const compressed = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = textOf(bytes.slice(nameStart, nameStart + nameLength));
    entries.push({ name, method, dataStart, compressed });
    offset = dataStart + compressed;
  }
  return entries;
}

export async function epubText(buffer) {
  const bytes = new Uint8Array(buffer);
  const entries = findEntries(bytes).filter((entry) => /\.(x?html|htm|txt)$/i.test(entry.name) && !entry.name.startsWith("__MACOSX"));
  if (!entries.length) throw new Error("这个 EPUB 里没有找到可阅读的章节。");
  const parts = [];
  for (const entry of entries.slice(0, 30)) {
    const slice = bytes.slice(entry.dataStart, entry.dataStart + entry.compressed);
    const raw = entry.method === 0 ? slice : await inflate(slice);
    const text = textOf(raw).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (text) parts.push(text);
  }
  const joined = parts.join("\n").trim();
  if (!joined) throw new Error("章节是空的。");
  return joined.slice(0, 20000);
}
