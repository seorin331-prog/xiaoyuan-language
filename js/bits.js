import { annotate } from "./phonetics.js";
import { ui } from "./session.js";
import { esc, linkify } from "./util.js";

const linkStore = new Map();

export function rememberLinks(id, links) {
  linkStore.set(id, links);
}

export function linksFor(piece, line) {
  return linkStore.get(`${piece}:${line}`) || [];
}

export function page(eyebrow, title, body) {
  return `<div class="eyebrow">${esc(eyebrow)}</div><h1 class="page-title">${esc(title)}</h1>${body}`;
}

export function steps(labels, current, done, base) {
  return `<div class="steps ${labels.length === 3 ? "three" : labels.length === 4 ? "four" : ""}">${labels.map((label, index) => `<a class="${index === current ? "active" : ""} ${done.has(index) ? "done" : ""}" href="${base}/${index}"><b>0${index + 1} · ${esc(label)}</b>${done.has(index) ? "✓ 已完成" : ""}</a>`).join("")}</div>`;
}

export function bar(done, total) {
  const width = total ? Math.round((done / total) * 100) : 0;
  return `<div class="meter"><span style="width:${width}%"></span></div><p class="muted">${done} / ${total}</p>`;
}

export function playerHtml({ id, lines, lang, manuals = [], hideText = false, mediaKey = "", mediaKind = "", showLinks = false, collapseTools = false, base = 0, segPlay = false, detailMode = false, missed = null }) {
  ui.piece = id || "";
  const cap = hideText ? "off" : ui.cap;
  const media = mediaKey ? `<${mediaKind === "video" ? "video" : "audio"} id="media" class="media" controls data-media="${esc(mediaKey)}"></${mediaKind === "video" ? "video" : "audio"}>` : "";
  const missingZh = !hideText && (lines || []).some((line) => !(line.zh || "").trim() && (line.text || "").trim());
  // Diary step 2 blind listening and the listen flow: only the core
  // controls, and the lines area becomes a compact progress readout
  // instead of blank rows. The imported-material detail page never passes
  // collapseTools, so it keeps the full player.
  const blind = hideText && collapseTools;
  const total = (lines || []).length;
  // base:练习只播一段时,行号是整段里的第几句(0 起),进度也按段里算。
  const at = total ? Math.max(0, Math.min((ui.index || 0) - base, total - 1)) : 0;
  const tools = `<button type="button" class="secondary" data-act="edit-toggle">${ui.editing ? "完成编辑" : "编辑字幕"}</button>
      <button type="button" class="secondary" data-act="export-srt">导出 SRT</button>
      <button type="button" class="secondary" data-act="export-txt">导出 TXT</button>
      <button type="button" class="secondary" data-act="resegment">AI 重新分句</button>`;
  return `<section class="player" id="player" data-piece="${esc(id)}" data-lang="${lang}">
    <div class="bar player-controls">
      <button type="button" class="primary" data-act="${segPlay ? "play-seg" : "play-all"}">播放</button>
      <button type="button" class="secondary" data-act="pause">暂停</button>
      ${blind ? "" : `<button type="button" class="secondary" data-act="stop">停止</button>`}
      <label class="player-progress">进度<input id="player-progress" type="range" min="0" max="100" value="0" aria-label="播放进度"></label>
      <span id="player-status" class="sub"></span>
      <label>语速<select data-act="rate">${[0.75, 1, 1.25].map((rate) => `<option value="${rate}" ${Number(ui.rate) === rate ? "selected" : ""}>${rate}×</option>`).join("")}</select></label>
      ${blind ? "" : `<label>字幕<select data-act="cap" ${hideText ? "disabled" : ""}>
        <option value="off" ${cap === "off" ? "selected" : ""}>关闭</option>
        <option value="src" ${cap === "src" ? "selected" : ""}>原文</option>
        <option value="bi" ${cap === "bi" ? "selected" : ""}>双语</option>
      </select></label>`}
      <button type="button" class="${ui.loop ? "primary" : "secondary"}" data-act="loop">${ui.loop ? "循环中" : "循环本句"}</button>
      ${missingZh ? `<button type="button" class="secondary" data-act="fill-zh" data-id="${esc(id)}">补中文翻译</button>` : ""}
    </div>
    ${media}
    ${blind ? `<p class="listen-progress" id="listen-progress">正在听第 ${at + 1} 句，共 ${total} 句</p>` : `<div class="lines">${lines.map((line, index) => lineHtml(id, line, base + index, lang, manuals, cap, showLinks, detailMode, missed)).join("")}</div>`}
    <div class="bar">
      ${collapseTools ? `<button type="button" class="secondary" data-act="player-more">${ui.playerMore ? "收起" : "更多"}</button>${ui.playerMore ? tools : ""}` : tools}
      ${missingZh ? `<button type="button" class="secondary" data-act="fill-zh" data-id="${esc(id)}">补中文翻译</button>` : ""}
    </div>
    ${ui.editing ? editHtml(id, lines, base) : ""}
  </section>`;
}

function lineHtml(piece, line, index, lang, manuals, cap, showLinks = false, detailMode = false, missed = null) {
  const links = annotate(line.text || "", lang, manuals);
  rememberLinks(`${piece}:${index}`, links);
  // detailMode(精听):点一句打开详情底页,而不是直接读;没听懂的句标出来。
  return `<article class="line ${ui.index === index ? "on" : ""}" data-i="${index}" data-act="${detailMode ? "sentence-detail" : "play-line"}" title="${detailMode ? "点一下打开这句的详细讲解" : "点一下就读这句"}">
    <div class="who">${esc(line.speaker || "")}</div>
    <p class="src ${cap === "off" ? "hidden" : ""}">${linkify(line.text || "", lang, { sentence: line.text || "", zh: line.zh || "" })}</p>
    <p class="zh ${cap === "bi" ? "" : "hidden"}">${esc(line.zh || "")}</p>
    ${missed?.has(index) ? `<p class="missed-badge">⚠ 上次盲听没听懂</p>` : ""}
    ${!showLinks || cap === "off" ? "" : `<div class="link-pills">${links.map((link, mark) => `<button type="button" class="link-pill" data-act="link" data-piece="${esc(piece)}" data-line="${index}" data-n="${mark}">${esc(link.kind)}</button>`).join("")}</div>`}
    <div class="bar">
      ${detailMode || cap === "off" ? "" : `<button type="button" class="secondary" data-act="explain" data-i="${index}">✦ 讲解</button>${lang === "ko" ? `<a class="ghost" href="#/owl?text=${encodeURIComponent(line.text || "")}">解词屋</a>` : ""}`}
    </div>
  </article>`;
}

// base:练习只播一段时,编辑的行号也要是整段里的行号,不然合句拆句会改错行。
export function editHtml(id, lines, base = 0) {
  return `<div class="edit-list">${lines.map((line, index) => `<label class="edit-row" id="edit-row-${base + index}"><span>${base + index + 1}</span><input data-act="edit-src" data-i="${base + index}" value="${esc(line.text || "")}"><input data-act="edit-zh" data-i="${base + index}" value="${esc(line.zh || "")}"><button type="button" data-act="merge" data-i="${base + index}">与下一句合并</button><button type="button" data-act="split" data-i="${base + index}">拆句</button></label>`).join("")}</div>`;
}

export function sceneArt(day) {
  const tones = ["#d7e4d6", "#d9e2ef", "#f3e1cf", "#e7efd8", "#f6e7c8", "#f3d9cf", "#d9e7ea"];
  return `<svg class="art" viewBox="0 0 160 120" aria-hidden="true"><rect width="160" height="120" rx="18" fill="${tones[(day - 1) % tones.length]}"/><circle cx="118" cy="36" r="16" fill="#fffefa"/><path d="M28 78h70l10 16H38z" fill="#547663"/><path d="M46 70c10-16 24-16 34 0" fill="none" stroke="#202b27" stroke-width="3"/><rect x="96" y="62" width="28" height="18" rx="4" fill="#fffefa" stroke="#547663"/></svg>`;
}
