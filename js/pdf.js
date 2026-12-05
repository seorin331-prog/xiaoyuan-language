function canvasPage() {
  const canvas = document.createElement("canvas");
  canvas.width = 1190;
  canvas.height = 1684;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fffefa";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#202b27";
  return { canvas, ctx };
}

function wrap(ctx, text, maxWidth) {
  const source = String(text || "");
  const lines = [];
  let current = "";
  for (const char of source) {
    const next = current + char;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = char;
    } else current = next;
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

export async function buildVocabPdf(words, title) {
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (document.fonts?.ready) await document.fonts.ready;
  const font = "'Noto Sans SC','Noto Sans KR','DM Sans',sans-serif";
  const pages = [];
  let page = canvasPage();
  let y = 90;
  const drawHeader = () => {
    page.ctx.fillStyle = "#547663";
    page.ctx.font = `700 36px ${font}`;
    page.ctx.fillText(title, 72, 90);
    page.ctx.fillStyle = "#202b27";
    y = 150;
  };
  drawHeader();
  for (const word of words) {
    page.ctx.font = `600 28px ${font}`;
    const head = wrap(page.ctx, `${word.word}  ${word.meaning || ""}`, 1040);
    page.ctx.font = `400 22px ${font}`;
    const detail = wrap(page.ctx, [word.example, word.exampleZh].filter(Boolean).join("  "), 1040);
    const block = head.length * 40 + detail.length * 32 + 28;
    if (y + block > 1600) {
      pages.push(page.canvas);
      page = canvasPage();
      drawHeader();
    }
    page.ctx.font = `600 28px ${font}`;
    page.ctx.fillStyle = "#202b27";
    for (const line of head) {
      page.ctx.fillText(line, 72, y);
      y += 40;
    }
    page.ctx.font = `400 22px ${font}`;
    page.ctx.fillStyle = "#5d675f";
    for (const line of detail) {
      page.ctx.fillText(line, 72, y);
      y += 32;
    }
    y += 24;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  pages.push(page.canvas);
  const images = [];
  for (const canvas of pages) {
    const blob = await new Promise((resolve, reject) => canvas.toBlob((file) => file ? resolve(file) : reject(new Error("这一页没有画出来")), "image/jpeg", 0.86));
    images.push({ bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height });
  }
  return encodePdf(images);
}

function encodePdf(images) {
  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };
  const pageIds = [];
  images.forEach((image) => {
    const imageId = add({ head: `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>\nstream\n`, binary: image.bytes, tail: "\nendstream" });
    const content = "q 595 0 0 842 0 0 cm /Im0 Do Q";
    const contentId = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const pageId = add(`<< /Type /Page /Parent PAGES /MediaBox [0 0 595 842] /Contents ${contentId} 0 R /Resources << /XObject << /Im0 ${imageId} 0 R >> >> >>`);
    pageIds.push(pageId);
  });
  const pagesId = add(`<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`);
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  const encoder = new TextEncoder();
  const parts = [encoder.encode("%PDF-1.3\n")];
  let length = parts[0].length;
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(length);
    const text = typeof object === "string" ? object.replace("Parent PAGES", `Parent ${pagesId} 0 R`) : object.head;
    const head = encoder.encode(`${index + 1} 0 obj\n${text}`);
    parts.push(head);
    length += head.length;
    if (typeof object !== "string") {
      parts.push(object.binary);
      length += object.binary.length;
      const tail = encoder.encode(`${object.tail}\nendobj\n`);
      parts.push(tail);
      length += tail.length;
    } else {
      const tail = encoder.encode("\nendobj\n");
      parts.push(tail);
      length += tail.length;
    }
  });
  const xref = length;
  let trailer = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index < offsets.length; index++) trailer += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  trailer += `trailer << /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  parts.push(encoder.encode(trailer));
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const pdf = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) { pdf.set(part, cursor); cursor += part.length; }
  return pdf;
}
