const EXPRESSIONS = {
  happy: "开心",
  think: "思考",
  cheer: "加油",
  celebrate: "完成庆祝",
};

function boat(x, y, scale = 1) {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M0 8l10 6L0 18-10 14z" fill="#F5C542"/><path d="M0 2l5 6-5 2-5-2z" fill="#fffdf8"/></g>`;
}

function head(expression) {
  // Cuter Xiaoyuan: chubbier round face, bigger eyes with highlights,
  // bigger softer blush, rounded scalloped bangs, a little ahoge curl,
  // and the paper boat kept as a hair clip on the right side.
  // Layering matters: back hair goes behind the face, bangs on top.
  const backHair = `<path d="M46 102C42 44 66 18 100 18c34 0 58 26 54 84-2 16-8 24-16 26l-76 0c-8-2-14-10-16-26z" fill="#46685A"/>
    <path d="M54 88c-6 20-4 36 6 44 4-14 4-30 2-44z" fill="#46685A"/>
    <path d="M146 88c6 20 4 36-6 44-4-14-4-30-2-44z" fill="#46685A"/>`;
  const bangs = `<path d="M52 82C50 50 70 30 100 30c30 0 50 20 48 52-6-14-14-18-22-10-6-10-18-12-26-4-8-8-20-6-26 4-8-8-16-4-22 10z" fill="#46685A"/>
    <path d="M62 44c10-8 22-12 34-10" fill="none" stroke="#7FA98E" stroke-width="4" stroke-linecap="round" opacity="0.65"/>
    <path d="M100 26c-2-8 2-14 10-15" fill="none" stroke="#46685A" stroke-width="3.5" stroke-linecap="round"/>
    ${boat(136, 42, 0.95)}<circle cx="128" cy="48" r="2.5" fill="#F9A8B8"/>`;
  const blush = `<ellipse cx="66" cy="100" rx="11" ry="6.5" fill="#F9A8B8" opacity="0.75"/><ellipse cx="134" cy="100" rx="11" ry="6.5" fill="#F9A8B8" opacity="0.75"/><ellipse cx="66" cy="98" rx="5" ry="3" fill="#FBC4D0" opacity="0.8"/><ellipse cx="134" cy="98" rx="5" ry="3" fill="#FBC4D0" opacity="0.8"/>`;
  const openEyes = `<ellipse cx="76" cy="86" rx="5.5" ry="7" fill="#3D5A48"/><ellipse cx="124" cy="86" rx="5.5" ry="7" fill="#3D5A48"/><circle cx="78" cy="83" r="2.2" fill="#fffdf8"/><circle cx="126" cy="83" r="2.2" fill="#fffdf8"/><circle cx="74" cy="88" r="1.2" fill="#fffdf8"/><circle cx="122" cy="88" r="1.2" fill="#fffdf8"/>`;
  const faces = {
    happy: `${blush}<path d="M64 88c5 9 15 9 20 0" fill="none" stroke="#3D5A48" stroke-width="3.4" stroke-linecap="round"/><path d="M116 88c5 9 15 9 20 0" fill="none" stroke="#3D5A48" stroke-width="3.4" stroke-linecap="round"/><path d="M82 106c8 11 28 11 36 0" fill="none" stroke="#3D5A48" stroke-width="3.4" stroke-linecap="round"/>`,
    think: `${blush}${openEyes}<path d="M92 108c6 4 10 4 16 0" fill="none" stroke="#3D5A48" stroke-width="3.2" stroke-linecap="round"/><circle cx="146" cy="112" r="9" fill="#FADCC0"/><circle cx="146" cy="112" r="9" fill="none" stroke="#E8B98F" stroke-width="1.5"/>`,
    cheer: `${blush}${openEyes}<ellipse cx="100" cy="110" rx="9" ry="7.5" fill="#C96A6A"/><ellipse cx="100" cy="113" rx="5" ry="3.5" fill="#F9A8B8"/>`,
    celebrate: `${blush}<path d="M64 86c5 9 15 9 20 0" fill="none" stroke="#3D5A48" stroke-width="3.4" stroke-linecap="round"/><path d="M116 86c5 9 15 9 20 0" fill="none" stroke="#3D5A48" stroke-width="3.4" stroke-linecap="round"/><ellipse cx="100" cy="108" rx="10" ry="8" fill="#C96A6A"/><ellipse cx="100" cy="111" rx="5.5" ry="3.5" fill="#F9A8B8"/>`,
  };
  const inner = `${backHair}<circle cx="100" cy="88" r="52" fill="#FADCC0"/>${bangs}${faces[expression] || faces.happy}`;
  // Think tilts her head a little, like she's puzzling something out.
  if (expression === "think") return `<g transform="rotate(-6 100 88)">${inner}</g>`;
  return inner;
}

function body(expression) {
  // Cuter sweater: puffier rounded body, soft rounded collar,
  // a little pink heart on the chest and two round buttons.
  const sweater = `<path d="M44 140c6-20 28-32 56-32s50 12 56 32l6 66c0 6-4 10-10 10H48c-6 0-10-4-10-10z" fill="#A8D5BA"/>
    <path d="M44 140c6-20 28-32 56-32s50 12 56 32" fill="none" stroke="#8FBFA2" stroke-width="3" stroke-linecap="round" opacity="0.6"/>
    <ellipse cx="100" cy="140" rx="28" ry="10" fill="#FFFDF8"/>
    <path d="M100 174c-8-8-16-14-16-20 0-6 6-8 11-5 2 2 4 4 5 6 1-2 3-4 5-6 5-3 11-1 11 5 0 6-8 12-16 20z" fill="#F9A8B8"/>
    <circle cx="100" cy="192" r="3.5" fill="#FFFDF8"/><circle cx="100" cy="206" r="3.5" fill="#FFFDF8"/>`;
  const armDownLeft = `<path d="M48 142c-14 8-18 28-12 46 3 8 13 8 15 0 2-14 4-28 9-38z" fill="#A8D5BA"/><circle cx="40" cy="192" r="10" fill="#FADCC0"/>`;
  const armDownRight = `<path d="M152 142c14 8 18 28 12 46-3 8-13 8-15 0-2-14-4-28-9-38z" fill="#A8D5BA"/><circle cx="160" cy="192" r="10" fill="#FADCC0"/>`;
  const armUpLeft = `<path d="M48 140c-16-16-22-36-18-52 2-8 12-8 14 0 3 14 8 28 16 38z" fill="#A8D5BA"/><circle cx="32" cy="82" r="10" fill="#FADCC0"/>`;
  const armUpRight = `<path d="M152 140c16-16 22-36 18-52-2-8-12-8-14 0-3 14-8 28-16 38z" fill="#A8D5BA"/><circle cx="168" cy="82" r="10" fill="#FADCC0"/>`;
  if (expression === "cheer") {
    return `${sweater}${armDownLeft}${armUpRight}<path d="M176 52l3 6 6 1-5 4 2 6-6-3-6 3 2-6-5-4 6-1z" fill="#F5C542"/>`;
  }
  if (expression === "celebrate") {
    return `${sweater}${armUpLeft}${armUpRight}${boat(28, 36, 0.7)}${boat(176, 42, 0.6)}<path d="M24 78l4 8 8 2-6 5 2 8-8-4-8 4 2-8-6-5 8-2z" fill="#F5C542"/><path d="M176 86l3 6 6 1-5 4 2 6-6-3-6 3 2-6-5-4 6-1z" fill="#F9A8B8"/><circle cx="14" cy="60" r="3" fill="#F9A8B8"/><circle cx="188" cy="58" r="3" fill="#A8D5BA"/><circle cx="188" cy="110" r="3" fill="#F5C542"/>`;
  }
  return `${sweater}${armDownLeft}${armDownRight}`;
}

export function xiaoyuan(expression = "happy", label = "") {
  const name = EXPRESSIONS[expression] ? expression : "happy";
  const caption = label || `小源，${EXPRESSIONS[name]}`;
  return `<svg class="xiaoyuan xiaoyuan-${name}" viewBox="0 0 200 220" role="img" aria-label="${caption}">${body(name)}${head(name)}</svg>`;
}

function frame(inner, seed = 0) {
  const skies = ["#FFF6E3", "#FDE8EE", "#E7F6EE", "#FFF4CC"];
  return `<svg class="scene" viewBox="0 0 160 120" aria-hidden="true"><rect width="160" height="120" rx="18" fill="${skies[Math.abs(seed) % skies.length]}"/>${inner}</svg>`;
}

const SCENES = {
  cafe: (seed) => {
    const cups = ["#8eb7d8", "#F9A8B8", "#F5C542", "#A8D5BA"];
    return `<rect x="18" y="22" width="70" height="52" rx="8" fill="#fffdf8"/><path d="M28 22v-8M40 22v-8M52 22v-8" stroke="#F5C542" stroke-width="3"/><rect x="96" y="58" width="36" height="28" rx="6" fill="${cups[Math.abs(seed) % cups.length]}"/><rect x="124" y="64" width="10" height="14" rx="4" fill="none" stroke="#3D5A48" stroke-width="3"/><path d="M20 96h120" stroke="#3D5A48" stroke-width="4" stroke-linecap="round"/>${boat(112, 46, 0.55)}`;
  },
  radio: () => `<rect x="36" y="28" width="88" height="64" rx="16" fill="#3D5A48"/><circle cx="64" cy="58" r="14" fill="#FFF6E3"/><circle cx="64" cy="58" r="5" fill="#F5C542"/><rect x="86" y="46" width="24" height="6" rx="3" fill="#A8D5BA"/><rect x="86" y="58" width="18" height="6" rx="3" fill="#F9A8B8"/><path d="M112 24c10 8 10 20 0 28" fill="none" stroke="#F5C542" stroke-width="3" stroke-linecap="round"/>`,
  hangul: () => `<rect x="38" y="18" width="84" height="84" rx="16" fill="#fffdf8"/><text x="80" y="74" text-anchor="middle" font-size="36" font-family="Noto Sans KR, sans-serif" fill="#3D5A48">가</text>`,
  vocab: () => `<path d="M34 24h40c8 0 12 6 12 14v62H46c-8 0-12-4-12-12z" fill="#A8D5BA"/><path d="M126 24H86c-8 0-12 6-12 14v62h40c8 0 12-4 12-12z" fill="#F9A8B8"/><path d="M80 28v72" stroke="#3D5A48" stroke-width="3"/>${boat(108, 36, 0.5)}`,
  diary: () => `<rect x="40" y="20" width="80" height="82" rx="10" fill="#fffdf8"/><path d="M40 20h16v82H40z" fill="#F9A8B8"/><path d="M68 42h36M68 56h28M68 70h32" stroke="#A8D5BA" stroke-width="4" stroke-linecap="round"/>${boat(112, 28, 0.55)}`,
  review: () => `<rect x="28" y="30" width="52" height="68" rx="10" fill="#A8D5BA" transform="rotate(-8 54 64)"/><rect x="78" y="26" width="52" height="68" rx="10" fill="#fffdf8"/><path d="M92 58h24M92 70h16" stroke="#F9A8B8" stroke-width="4" stroke-linecap="round"/>`,
  shop: () => `<path d="M28 48h104l-8-20H36z" fill="#F9A8B8"/><rect x="40" y="48" width="80" height="46" rx="6" fill="#fffdf8"/><rect x="70" y="62" width="20" height="32" fill="#A8D5BA"/><circle cx="58" cy="66" r="6" fill="#F5C542"/>`,
  grammar: () => `<rect x="24" y="28" width="70" height="36" rx="16" fill="#fffdf8"/><rect x="66" y="58" width="70" height="36" rx="16" fill="#A8D5BA"/><circle cx="40" cy="46" r="4" fill="#F9A8B8"/><circle cx="54" cy="46" r="4" fill="#F5C542"/>`,
  owl: () => `<circle cx="80" cy="58" r="28" fill="#3D5A48"/><circle cx="68" cy="54" r="8" fill="#FFF6E3"/><circle cx="92" cy="54" r="8" fill="#FFF6E3"/><circle cx="68" cy="54" r="3" fill="#3D5A48"/><circle cx="92" cy="54" r="3" fill="#3D5A48"/><path d="M80 62l6 8h-12z" fill="#F5C542"/><rect x="52" y="86" width="56" height="12" rx="4" fill="#F9A8B8"/>`,
  story: () => `<rect x="36" y="22" width="88" height="76" rx="10" fill="#fffdf8"/><path d="M52 44h56M52 58h40M52 72h48" stroke="#A8D5BA" stroke-width="4" stroke-linecap="round"/><path d="M108 78l16 16" stroke="#F5C542" stroke-width="6" stroke-linecap="round"/>`,
  reading: () => `<rect x="30" y="70" width="100" height="8" rx="3" fill="#3D5A48"/><rect x="40" y="36" width="16" height="34" fill="#F9A8B8"/><rect x="60" y="28" width="16" height="42" fill="#A8D5BA"/><rect x="80" y="40" width="16" height="30" fill="#F5C542"/><rect x="100" y="32" width="16" height="38" fill="#8eb7d8"/>`,
  practice: () => `<rect x="48" y="18" width="16" height="70" rx="6" fill="#F5C542" transform="rotate(20 56 53)"/><rect x="70" y="48" width="58" height="40" rx="8" fill="#fffdf8"/><path d="M82 64h34M82 74h22" stroke="#A8D5BA" stroke-width="4" stroke-linecap="round"/>`,
  library: () => `<circle cx="62" cy="62" r="22" fill="none" stroke="#3D5A48" stroke-width="8"/><circle cx="98" cy="62" r="22" fill="none" stroke="#3D5A48" stroke-width="8"/><path d="M80 78v16" stroke="#F9A8B8" stroke-width="6" stroke-linecap="round"/><rect x="46" y="92" width="68" height="8" rx="4" fill="#A8D5BA"/>`,
  import: () => `<path d="M40 40h28l10 12h42v40H40z" fill="#fffdf8"/><path d="M80 62v24M70 76l10 10 10-10" fill="none" stroke="#A8D5BA" stroke-width="4" stroke-linecap="round"/>`,
  drama: () => `<rect x="28" y="36" width="104" height="52" rx="8" fill="#3D5A48"/><path d="M28 36l16-16h72l16 16" fill="#F9A8B8"/><circle cx="80" cy="62" r="10" fill="#F5C542"/>`,
  podcast: () => `<rect x="68" y="24" width="24" height="40" rx="12" fill="#F9A8B8"/><path d="M52 52c0 20 12 32 28 32s28-12 28-32" fill="none" stroke="#3D5A48" stroke-width="4"/><path d="M80 84v14" stroke="#3D5A48" stroke-width="4"/>`,
  passive: () => `<circle cx="58" cy="50" r="18" fill="#F5C542"/><path d="M96 46h10v28h-10z" fill="#A8D5BA"/><path d="M112 40c8 8 8 24 0 32" fill="none" stroke="#F9A8B8" stroke-width="4" stroke-linecap="round"/>`,
  cup: () => `<rect x="58" y="36" width="40" height="36" rx="6" fill="#8eb7d8"/><path d="M98 44h10a10 10 0 010 20H98" fill="none" stroke="#3D5A48" stroke-width="3"/><path d="M40 88h80" stroke="#3D5A48" stroke-width="4" stroke-linecap="round"/>${boat(46, 28, 0.5)}`,
  bridge: () => `<path d="M16 78c28-28 100-28 128 0" fill="none" stroke="#3D5A48" stroke-width="4"/><path d="M20 78h120" stroke="#A8D5BA" stroke-width="6"/><circle cx="118" cy="40" r="10" fill="#F5C542"/>${boat(70, 86, 0.7)}`,
};

export function scene(kind, seed = 0) {
  const draw = SCENES[kind] || SCENES.bridge;
  return frame(draw(seed), seed);
}

/* ---- Per-day story scenes (2026-12-06) ----
   Diary step 0 used to render the same flat "bridge" picture for every
   day, stretched to full card width (a huge empty pink box). dayScene(n)
   returns a wide 320x96 banner whose sky, ground and key object match
   that day's story. Days 1-7 get hand-drawn scenes from content/diary.js;
   days 8-90 only have titles (content/more.js laterDays), so each title
   maps to a motif with its own palette + object. No lesson text changes. */

const DS_GROUND = ["#A8D5BA", "#8FBFA2", "#CDEAD8"];
const dsStar = (x, y, s = 1) => `<path d="M${x} ${y - 4 * s}l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2z" fill="#F5C542"/>`;
const dsCloud = (x, y, s = 1, fill = "#fffdf8") => `<g fill="${fill}" opacity="0.95"><ellipse cx="${x}" cy="${y}" rx="${14 * s}" ry="${6 * s}"/><ellipse cx="${x + 10 * s}" cy="${y - 3 * s}" rx="${10 * s}" ry="${5 * s}"/><ellipse cx="${x - 10 * s}" cy="${y - 2 * s}" rx="${9 * s}" ry="${4.5 * s}"/></g>`;
const dsMoon = (x, y, r = 9) => `<circle cx="${x}" cy="${y}" r="${r + 5}" fill="#F5C542" opacity="0.25"/><circle cx="${x}" cy="${y}" r="${r}" fill="#F5C542"/>`;
const dsGround = (fill) => `<path d="M0 80 Q 80 72 160 80 T 320 80 V96 H0 Z" fill="${fill}"/>`;

// Days 1-7: full scenes drawn from the diary story of that day.
const DAY_SCENES = {
  1: { sky: ["#2F4A3E", "#F6C9D4"], draw: () => `${dsStar(90, 10)}${dsStar(252, 8, 0.8)}${dsStar(306, 26, 0.7)}
    <rect x="16" y="12" width="62" height="54" rx="10" fill="#FFFDF8"/><rect x="21" y="17" width="52" height="44" rx="7" fill="#33503F"/><circle cx="58" cy="30" r="5" fill="#F5C542"/><path d="M30 38h34M47 17v44" stroke="#FFFDF8" stroke-width="2.5"/>
    <rect x="104" y="14" width="52" height="58" rx="26" fill="#FFFDF8" stroke="#F9A8B8" stroke-width="3"/><circle cx="130" cy="38" r="14" fill="#FADCC0"/><path d="M118 34c2-8 8-12 12-12s10 4 12 12c-4-4-8-5-12-5s-8 1-12 5z" fill="#46685A"/><circle cx="125" cy="38" r="1.6" fill="#3D5A48"/><circle cx="135" cy="38" r="1.6" fill="#3D5A48"/><path d="M126 48c3 3 5 3 8 0" fill="none" stroke="#3D5A48" stroke-width="1.6" stroke-linecap="round"/>
    <rect x="176" y="66" width="118" height="8" rx="4" fill="#8FBFA2"/><rect x="186" y="74" width="6" height="10" fill="#8FBFA2"/><rect x="278" y="74" width="6" height="10" fill="#8FBFA2"/>
    <path d="M198 66V52c6-3 12-3 18 0v14z" fill="#fffdf8"/><path d="M216 66V52c6-3 12-3 18 0v14z" fill="#DCEBF5"/><path d="M202 57h10M202 61h10M220 57h10M220 61h10" stroke="#8FBFA2" stroke-width="1.5"/>
    ${boat(244, 56, 0.55)}<circle cx="288" cy="40" r="12" fill="#F5C542" opacity="0.3"/><path d="M288 52v12" stroke="#3D5A48" stroke-width="2.5"/><path d="M280 40h16l-3-10h-10z" fill="#F5C542"/>` },
  2: { sky: ["#DCEBF5", "#FFF6E3"], draw: () => `${dsCloud(28, 18, 0.9)}${dsCloud(150, 10, 0.7)}${dsCloud(268, 20, 0.8)}<circle cx="302" cy="12" r="6" fill="#F5C542"/>
    <clipPath id="win2"><circle cx="86" cy="46" r="23"/></clipPath><circle cx="86" cy="46" r="30" fill="#FFFDF8" stroke="#8FBFA2" stroke-width="4"/><circle cx="86" cy="46" r="23" fill="#DCEBF5"/><g clip-path="url(#win2)">${dsCloud(86, 52, 0.9)}</g>
    <path d="M140 70 L300 84 L300 92 L150 80 Z" fill="#A8D5BA" opacity="0.9"/>
    <rect x="176" y="64" width="104" height="7" rx="3" fill="#8FBFA2"/><rect x="204" y="46" width="22" height="20" rx="4" fill="#8eb7d8"/><path d="M226 50h8a7 7 0 010 14h-8" fill="none" stroke="#3D5A48" stroke-width="2.5"/><path d="M216 46l4-8" stroke="#F9A8B8" stroke-width="2.5" stroke-linecap="round"/>${boat(252, 54, 0.6)}` },
  3: { sky: ["#E7F6EE", "#FFF6E3"], draw: () => `<circle cx="30" cy="16" r="8" fill="#F5C542"/>${dsCloud(120, 12, 0.7)}<path d="M40 30c10-4 18 2 26-2M250 22c10-4 18 2 26-2" fill="none" stroke="#8FBFA2" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M16 80 Q160 30 304 80" fill="none" stroke="#3D5A48" stroke-width="5"/><path d="M16 80 H304" stroke="#A8D5BA" stroke-width="6"/><path d="M80 62v16M160 52v26M240 62v16" stroke="#3D5A48" stroke-width="3"/>
    <path d="M20 88c8-3 16 3 24 0s16 3 24 0M120 90c8-3 16 3 24 0s16 3 24 0M220 88c8-3 16 3 24 0s16 3 24 0" fill="none" stroke="#8eb7d8" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M272 44v34" stroke="#3D5A48" stroke-width="3"/><rect x="258" y="36" width="30" height="12" rx="6" fill="#F5C542"/>${boat(140, 82, 0.8)}` },
  4: { sky: ["#FFF6E3", "#FDE8EE"], draw: () => `<circle cx="286" cy="16" r="8" fill="#F5C542"/>${dsCloud(40, 16, 0.8)}${dsCloud(250, 12, 0.6)}
    <path d="M104 40 L160 16 L216 40 Z" fill="#F9A8B8"/><rect x="112" y="40" width="96" height="40" fill="#A8D5BA"/><rect x="148" y="54" width="24" height="26" rx="4" fill="#FFFDF8" stroke="#3D5A48" stroke-width="2"/><circle cx="130" cy="54" r="7" fill="#FFFDF8" stroke="#3D5A48" stroke-width="2"/><circle cx="190" cy="54" r="7" fill="#FFFDF8" stroke="#3D5A48" stroke-width="2"/>
    <path d="M182 58v10" stroke="#3D5A48" stroke-width="1.5"/><circle cx="182" cy="72" r="4" fill="none" stroke="#8eb7d8" stroke-width="2.5"/><path d="M182 76v8M182 79h5" stroke="#8eb7d8" stroke-width="2.5"/>
    <rect x="142" y="80" width="36" height="5" rx="2" fill="#F5C542"/><rect x="92" y="68" width="14" height="12" rx="3" fill="#F9A8B8"/><path d="M99 68c-2-8-6-10-8-12M99 68c2-8 6-10 8-12" stroke="#3D5A48" stroke-width="2" fill="none"/>${boat(216, 70, 0.5)}` },
  5: { sky: ["#FFF4CC", "#FFF6E3"], draw: () => `${dsStar(270, 14)}<rect x="140" y="8" width="40" height="10" rx="5" fill="#A8D5BA"/>
    <rect x="88" y="24" width="144" height="56" rx="8" fill="#FFFDF8" stroke="#F3E6C8" stroke-width="2"/><path d="M88 24h144v12H88z" fill="#F9A8B8"/><path d="M112 24v12M136 24v12M160 24v12M184 24v12M208 24v12" stroke="#FFFDF8" stroke-width="8"/>
    <rect x="100" y="44" width="26" height="36" rx="4" fill="#A8D5BA"/><rect x="136" y="44" width="84" height="36" rx="4" fill="#E7F6EE"/>
    <rect x="146" y="58" width="5" height="18" rx="2" fill="#8eb7d8"/><rect x="143" y="52" width="11" height="7" rx="2" fill="#8eb7d8"/>
    <path d="M168 76c-4-10-4-16 0-20h14c4 4 4 10 0 20z" fill="#FFFDF8" stroke="#E8B98F" stroke-width="1.5"/><path d="M172 56h10" stroke="#F5C542" stroke-width="3"/>
    <circle cx="206" cy="52" r="8" fill="#F9A8B8"/><circle cx="206" cy="52" r="2.5" fill="#FFFDF8"/>` },
  6: { sky: ["#FDEBD9", "#FFF6E3"], draw: () => `<circle cx="282" cy="24" r="10" fill="#F9A8B8"/><path d="M282 14v-6" stroke="#3D5A48" stroke-width="2"/>
    <rect x="36" y="68" width="248" height="8" rx="4" fill="#8FBFA2"/><rect x="52" y="76" width="6" height="10" fill="#8FBFA2"/><rect x="262" y="76" width="6" height="10" fill="#8FBFA2"/>
    <rect x="126" y="56" width="48" height="6" rx="3" fill="#FFFDF8"/><path d="M128 58h44l-5 14a8 8 0 01-8 6h-18a8 8 0 01-8-6z" fill="#A8D5BA"/><path d="M140 50c-3-4 3-6 0-10M156 50c-3-4 3-6 0-10" fill="none" stroke="#8FBFA2" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M186 52l16-8M184 60l16-6" stroke="#3D5A48" stroke-width="2.5" stroke-linecap="round"/><rect x="216" y="44" width="26" height="22" rx="4" fill="#FFFDF8" stroke="#F9A8B8" stroke-width="2"/><path d="M222 52h14M222 58h10" stroke="#A8D5BA" stroke-width="2"/>${boat(70, 58, 0.6)}` },
  7: { sky: ["#2F4A3E", "#7FA98E"], draw: () => `${dsMoon(282, 16, 8)}${dsStar(30, 12)}${dsStar(60, 22, 0.8)}${dsStar(240, 10, 0.7)}
    <rect x="88" y="28" width="144" height="48" rx="14" fill="#F5C542"/><rect x="100" y="38" width="34" height="20" rx="5" fill="#FFF6E3"/><rect x="142" y="38" width="34" height="20" rx="5" fill="#FFF6E3"/><rect x="184" y="38" width="34" height="20" rx="5" fill="#FFF6E3"/><circle cx="118" cy="76" r="8" fill="#3D5A48"/><circle cx="202" cy="76" r="8" fill="#3D5A48"/><circle cx="228" cy="66" r="5" fill="#FFFDF8"/>
    <rect x="36" y="56" width="20" height="28" rx="4" fill="#3D5A48"/><rect x="40" y="60" width="12" height="4" rx="2" fill="#F9A8B8"/><rect x="40" y="68" width="12" height="10" rx="2" fill="#FFFDF8"/>${boat(250, 70, 0.6)}` },
};

// Days 8-90: one motif per title, each with its own sky palette + object.
const MOTIF_SKY = {
  kitchen: ["#FFF4CC", "#FDE8EE"], bus: ["#DCEBF5", "#FFF6E3"], pharmacy: ["#E7F6EE", "#fffdf8"],
  night: ["#2F4A3E", "#F6C9D4"], home: ["#FFF6E3", "#FDE8EE"], search: ["#FFF6E3", "#DCEBF5"],
  market: ["#FFF4CC", "#FDE8EE"], money: ["#FFF4CC", "#E7F6EE"], phone: ["#E7F6EE", "#FDE8EE"],
  laundry: ["#DCEBF5", "#FFF6E3"], books: ["#FDE8EE", "#FFF6E3"], school: ["#FFF4CC", "#E7F6EE"],
  salon: ["#FDE8EE", "#FFF4CC"], rain: ["#DCEBF5", "#E7F6EE"], cafe: ["#FDEBD9", "#FFF6E3"],
  parcel: ["#FFF4CC", "#FDE8EE"], sick: ["#FDE8EE", "#FFF6E3"], chat: ["#FDE8EE", "#FFF6E3"],
  travel: ["#DCEBF5", "#FFF6E3"], museum: ["#FDE8EE", "#FFF4CC"], work: ["#E7F6EE", "#FDE8EE"],
  park: ["#E7F6EE", "#FFF4CC"],
};
const DAY_BITS = {
  kitchen: () => `<rect x="132" y="52" width="56" height="24" rx="8" fill="#A8D5BA"/><rect x="126" y="48" width="68" height="8" rx="4" fill="#8FBFA2"/><path d="M150 42c-3-4 3-6 0-10M168 42c-3-4 3-6 0-10" stroke="#8FBFA2" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M110 80h100" stroke="#8FBFA2" stroke-width="4" stroke-linecap="round"/>`,
  bus: () => `<path d="M96 34v46" stroke="#3D5A48" stroke-width="3"/><circle cx="96" cy="28" r="10" fill="#8eb7d8"/><path d="M92 28h8M96 24v8" stroke="#fffdf8" stroke-width="2.5"/><rect x="140" y="42" width="72" height="38" rx="10" fill="#F5C542"/><rect x="148" y="50" width="24" height="14" rx="3" fill="#FFF6E3"/><rect x="178" y="50" width="24" height="14" rx="3" fill="#FFF6E3"/><circle cx="158" cy="80" r="6" fill="#3D5A48"/><circle cx="196" cy="80" r="6" fill="#3D5A48"/>`,
  pharmacy: () => `<circle cx="160" cy="44" r="20" fill="#A8D5BA"/><path d="M160 34v20M150 44h20" stroke="#FFFDF8" stroke-width="6" stroke-linecap="round"/><rect x="196" y="56" width="20" height="24" rx="5" fill="#FFFDF8" stroke="#8FBFA2" stroke-width="2"/><rect x="201" y="50" width="10" height="7" rx="2" fill="#F9A8B8"/>`,
  night: () => `<rect x="120" y="22" width="80" height="56" rx="10" fill="#33503F" stroke="#FFFDF8" stroke-width="3"/>${dsMoon(160, 44, 9)}${dsStar(140, 32)}${dsStar(180, 30, 0.8)}${boat(232, 60, 0.6)}`,
  home: () => `<path d="M124 52 L160 30 L196 52 Z" fill="#F9A8B8"/><rect x="130" y="52" width="60" height="28" fill="#A8D5BA"/><rect x="152" y="60" width="16" height="20" rx="3" fill="#FFFDF8" stroke="#3D5A48" stroke-width="2"/><rect x="104" y="68" width="14" height="12" rx="3" fill="#F9A8B8"/><path d="M111 68c-2-8-6-10-8-12M111 68c2-8 6-10 8-12" stroke="#3D5A48" stroke-width="2" fill="none"/>`,
  search: () => `<circle cx="156" cy="50" r="18" fill="#DCEBF5" stroke="#3D5A48" stroke-width="3" opacity="0.9"/><path d="M170 64l16 14" stroke="#3D5A48" stroke-width="4" stroke-linecap="round"/>${boat(206, 62, 0.8)}`,
  market: () => `<rect x="120" y="30" width="80" height="12" rx="6" fill="#F9A8B8"/><path d="M140 30v12M160 30v12M180 30v12" stroke="#FFFDF8" stroke-width="6"/><rect x="126" y="42" width="68" height="34" rx="6" fill="#FFFDF8"/><circle cx="160" cy="62" r="9" fill="#F9A8B8"/><path d="M154 54l6-4 6 4" stroke="#3D5A48" stroke-width="2" fill="none"/><ellipse cx="182" cy="64" rx="10" ry="7" fill="#F5C542"/>`,
  money: () => `<ellipse cx="150" cy="72" rx="14" ry="5" fill="#F5C542"/><ellipse cx="150" cy="66" rx="14" ry="5" fill="#F5C542"/><ellipse cx="150" cy="60" rx="14" ry="5" fill="#FDE8A0"/><rect x="182" y="52" width="44" height="26" rx="6" fill="#A8D5BA"/><circle cx="214" cy="65" r="4" fill="#F9A8B8"/>`,
  phone: () => `<rect x="140" y="26" width="40" height="56" rx="8" fill="#3D5A48"/><rect x="146" y="34" width="28" height="36" rx="4" fill="#DCEBF5"/><circle cx="160" cy="76" r="3" fill="#FFFDF8"/><rect x="196" y="30" width="52" height="22" rx="10" fill="#FFFDF8"/><path d="M206 52l-4 8 10-8" fill="#FFFDF8"/><circle cx="210" cy="41" r="2" fill="#F9A8B8"/><circle cx="220" cy="41" r="2" fill="#A8D5BA"/><circle cx="230" cy="41" r="2" fill="#F5C542"/>`,
  laundry: () => `<rect x="132" y="30" width="56" height="50" rx="10" fill="#FFFDF8" stroke="#8FBFA2" stroke-width="2"/><circle cx="160" cy="56" r="16" fill="#DCEBF5" stroke="#8FBFA2" stroke-width="2"/><circle cx="160" cy="56" r="7" fill="#8eb7d8"/><circle cx="176" cy="38" r="2.5" fill="#F9A8B8"/>`,
  books: () => `<rect x="128" y="64" width="64" height="10" rx="3" fill="#F9A8B8"/><rect x="132" y="54" width="56" height="10" rx="3" fill="#A8D5BA"/><rect x="136" y="44" width="48" height="10" rx="3" fill="#F5C542"/><rect x="140" y="34" width="40" height="10" rx="3" fill="#8eb7d8"/>${boat(222, 60, 0.6)}`,
  school: () => `<g transform="rotate(35 160 56)"><rect x="152" y="30" width="16" height="52" rx="4" fill="#F5C542"/><path d="M152 82l8 10 8-10z" fill="#FADCC0"/><rect x="152" y="30" width="16" height="8" rx="4" fill="#F9A8B8"/></g><rect x="196" y="44" width="34" height="38" rx="4" fill="#FFFDF8"/><path d="M202 54h22M202 62h16" stroke="#A8D5BA" stroke-width="2"/>`,
  salon: () => `<circle cx="146" cy="58" r="5" fill="none" stroke="#3D5A48" stroke-width="2.5"/><circle cx="146" cy="72" r="5" fill="none" stroke="#3D5A48" stroke-width="2.5"/><path d="M150 60l30-22M150 70l30 14" stroke="#3D5A48" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="210" cy="48" rx="16" ry="22" fill="#DCEBF5" stroke="#F9A8B8" stroke-width="3"/><path d="M210 70v10" stroke="#3D5A48" stroke-width="3"/>`,
  rain: () => `<path d="M118 56c0-22 18-36 42-36s42 14 42 36c-14-6-28-6-42 0s-28 6-42 0z" fill="#F9A8B8"/><path d="M160 56v22" stroke="#3D5A48" stroke-width="3"/><path d="M160 78a6 6 0 006 0" fill="none" stroke="#3D5A48" stroke-width="2.5"/><path d="M110 66l-2 6M210 62l-2 6M230 70l-2 6" stroke="#8eb7d8" stroke-width="2.5" stroke-linecap="round"/>`,
  cafe: () => `<path d="M140 48h48l-5 26a8 8 0 01-8 6h-22a8 8 0 01-8-6z" fill="#FFFDF8" stroke="#8FBFA2" stroke-width="2"/><path d="M188 52h8a7 7 0 010 14h-8" fill="none" stroke="#3D5A48" stroke-width="2.5"/><path d="M168 48l4-10" stroke="#F9A8B8" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="164" cy="84" rx="24" ry="3" fill="#F5C542" opacity="0.6"/>`,
  parcel: () => `<rect x="132" y="48" width="56" height="32" rx="4" fill="#F5C542"/><path d="M160 48v32M132 64h56" stroke="#E8B98F" stroke-width="3"/><rect x="146" y="58" width="24" height="10" rx="2" fill="#FFFDF8"/>`,
  sick: () => `<rect x="150" y="30" width="10" height="38" rx="5" fill="#FFFDF8" stroke="#8FBFA2" stroke-width="2"/><circle cx="155" cy="72" r="7" fill="#F9A8B8"/><rect x="153" y="48" width="4" height="16" fill="#F9A8B8"/>${dsMoon(210, 40, 8)}<rect x="196" y="60" width="18" height="16" rx="3" fill="#8eb7d8"/>`,
  chat: () => `<rect x="112" y="34" width="58" height="26" rx="12" fill="#FFFDF8"/><rect x="150" y="56" width="58" height="26" rx="12" fill="#A8D5BA"/><circle cx="128" cy="47" r="2.5" fill="#F9A8B8"/><circle cx="140" cy="47" r="2.5" fill="#F5C542"/><circle cx="152" cy="47" r="2.5" fill="#8FBFA2"/><path d="M166 69h28M176 76h18" stroke="#3D5A48" stroke-width="2" stroke-linecap="round"/>`,
  travel: () => `<g fill="#8eb7d8"><path d="M128 52 L196 44 L188 54 L224 58 L188 62 L196 70 L128 62 Z"/></g><rect x="196" y="34" width="56" height="26" rx="5" fill="#FFFDF8" stroke="#F9A8B8" stroke-width="2"/><path d="M210 47h28" stroke="#A8D5BA" stroke-width="2" stroke-dasharray="4 3"/>${dsCloud(60, 18, 0.7)}`,
  museum: () => `<rect x="128" y="30" width="64" height="44" rx="6" fill="#FFFDF8" stroke="#F5C542" stroke-width="3"/><circle cx="160" cy="52" r="10" fill="#F9A8B8"/><path d="M136 74l12-12 10 8 12-12" fill="none" stroke="#A8D5BA" stroke-width="3"/><rect x="206" y="56" width="30" height="20" rx="5" fill="#3D5A48"/><circle cx="221" cy="66" r="6" fill="#DCEBF5"/>`,
  work: () => `<rect x="132" y="48" width="56" height="30" rx="6" fill="#A8D5BA"/><path d="M148 48v-6a6 6 0 0112 0v6" fill="none" stroke="#3D5A48" stroke-width="3"/><path d="M132 62h56" stroke="#8FBFA2" stroke-width="3"/>${dsStar(210, 44, 1.4)}${dsStar(226, 58, 0.9)}`,
  park: () => `<circle cx="150" cy="44" r="18" fill="#A8D5BA"/><circle cx="132" cy="54" r="12" fill="#8FBFA2"/><path d="M150 62v16" stroke="#3D5A48" stroke-width="4"/><rect x="182" y="60" width="48" height="6" rx="3" fill="#F5C542"/><rect x="186" y="66" width="4" height="12" fill="#3D5A48"/><rect x="222" y="66" width="4" height="12" fill="#3D5A48"/>`,
};
// Motif for days 8-90, in day order, matched to each title in laterDays.
const DAY_MOTIF = ["kitchen", "bus", "pharmacy", "night", "home", "search", "market", "money", "phone", "laundry",
  "market", "books", "school", "salon", "rain", "books", "cafe", "parcel", "sick", "school",
  "chat", "travel", "money", "parcel", "money", "rain", "home", "chat", "chat", "chat",
  "market", "kitchen", "parcel", "home", "museum", "work", "pharmacy", "museum", "rain", "books",
  "market", "work", "books", "bus", "home", "chat", "kitchen", "pharmacy", "books", "rain",
  "travel", "school", "books", "chat", "cafe", "phone", "market", "school", "school", "phone",
  "school", "park", "school", "bus", "chat", "park", "travel", "home", "rain", "chat",
  "parcel", "home", "rain", "chat", "parcel", "home", "cafe", "chat", "bus", "travel", "travel", "travel", "night"];

export function dayScene(dayNo) {
  const n = Math.max(1, Math.min(90, Number(dayNo) || 1));
  const special = DAY_SCENES[n];
  const motif = special ? null : DAY_MOTIF[n - 8];
  const sky = special ? special.sky : MOTIF_SKY[motif];
  const ground = DS_GROUND[n % 3];
  const bits = special ? special.draw() : `${dsCloud(36, 16, 0.7)}${boat(288, 16, 0.5)}${DAY_BITS[motif]()}`;
  return `<svg class="scene day-scene" viewBox="0 0 320 96" role="img" aria-label="第 ${n} 天的场景"><defs><linearGradient id="ds${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs><rect width="320" height="96" fill="url(#ds${n})"/>${dsGround(ground)}${bits}</svg>`;
}
