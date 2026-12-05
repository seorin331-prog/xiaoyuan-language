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
  const blush = `<ellipse cx="68" cy="96" rx="8" ry="4.5" fill="#F9A8B8"/><ellipse cx="132" cy="96" rx="8" ry="4.5" fill="#F9A8B8"/>`;
  const hair = `<path d="M52 86c2-46 30-66 48-66s46 20 48 66c-10-22-26-32-48-32s-38 10-48 32z" fill="#3D5A48"/>
    <path d="M50 84c-4 30 8 48 18 54 2-22 4-40-2-54z" fill="#3D5A48"/>
    <path d="M150 84c4 30-8 48-18 54-2-22-4-40 2-54z" fill="#3D5A48"/>
    <path d="M64 74c10-10 20-8 26 2 8-12 20-14 32-2 6-18-14-30-30-30s-36 8-28 30z" fill="#3D5A48"/>
    ${boat(132, 46, 0.85)}`;
  const faces = {
    happy: `${blush}<path d="M72 82c4 7 14 7 18 0" fill="none" stroke="#3D5A48" stroke-width="3.2" stroke-linecap="round"/><path d="M110 82c4 7 14 7 18 0" fill="none" stroke="#3D5A48" stroke-width="3.2" stroke-linecap="round"/><path d="M84 104c8 10 24 10 32 0" fill="none" stroke="#3D5A48" stroke-width="3.2" stroke-linecap="round"/>`,
    think: `${blush}<circle cx="78" cy="80" r="3.2" fill="#3D5A48"/><circle cx="122" cy="76" r="3.2" fill="#3D5A48"/><path d="M90 106h18" stroke="#3D5A48" stroke-width="3.2" stroke-linecap="round"/><circle cx="146" cy="112" r="8" fill="#F6D3B8"/>`,
    cheer: `${blush}<circle cx="78" cy="82" r="3.4" fill="#3D5A48"/><circle cx="122" cy="82" r="3.4" fill="#3D5A48"/><path d="M84 102c8 12 24 12 32 0" fill="none" stroke="#3D5A48" stroke-width="3.2" stroke-linecap="round"/>`,
    celebrate: `${blush}<path d="M70 80c5 8 16 8 20 0" fill="none" stroke="#3D5A48" stroke-width="3.2" stroke-linecap="round"/><path d="M110 80c5 8 16 8 20 0" fill="none" stroke="#3D5A48" stroke-width="3.2" stroke-linecap="round"/><path d="M80 100c10 16 30 16 40 0" fill="none" stroke="#3D5A48" stroke-width="3.4" stroke-linecap="round"/>`,
  };
  return `<circle cx="100" cy="84" r="48" fill="#F6D3B8"/>${hair}${faces[expression] || faces.happy}`;
}

function body(expression) {
  const sweater = `<path d="M46 132c10-20 26-30 54-30s44 10 54 30l14 78H32z" fill="#A8D5BA"/><path d="M78 108h44c10 12 10 26 0 40H78c-10-14-10-28 0-40z" fill="#fffdf8"/>`;
  if (expression === "cheer") {
    return `${sweater}<path d="M48 146c-18 10-24 32-16 50 10 2 18-8 20-22 3-16 2-24-4-28z" fill="#F6D3B8"/><path d="M150 128c18-28 36-30 40-14 4 14-8 28-24 30-14 2-22-4-16-16z" fill="#F6D3B8"/>`;
  }
  if (expression === "celebrate") {
    return `${sweater}<path d="M42 120c-20-24-36-18-34-4 4 16 18 22 32 12 8-6 8-8 2-8z" fill="#F6D3B8"/><path d="M158 120c20-24 36-18 34-4-4 16-18 22-32 12-8-6-8-8-2-8z" fill="#F6D3B8"/>${boat(28, 36, 0.7)}${boat(176, 42, 0.6)}<path d="M24 78l4 8 8 2-6 5 2 8-8-4-8 4 2-8-6-5 8-2z" fill="#F5C542"/><path d="M176 86l3 6 6 1-5 4 2 6-6-3-6 3 2-6-5-4 6-1z" fill="#F9A8B8"/>`;
  }
  return `${sweater}<path d="M44 146c-16 8-20 30-12 46 10 2 16-8 18-20 2-14 2-22-6-26z" fill="#F6D3B8"/><path d="M156 146c16 8 20 30 12 46-10 2-16-8-18-20-2-14-2-22 6-26z" fill="#F6D3B8"/>`;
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
