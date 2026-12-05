export function popSticker(label) {
  if (typeof document === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelectorAll(".sticker-pop").forEach((node) => node.remove());
  const node = document.createElement("div");
  node.className = "sticker-pop";
  node.setAttribute("aria-hidden", "true");
  node.innerHTML = `<span class="star">✦</span><span class="star pink">✦</span><b></b>`;
  node.querySelector("b").textContent = label;
  document.body.appendChild(node);
  let timer = 0;
  const skip = () => {
    node.remove();
    document.removeEventListener("pointerdown", skip);
    document.removeEventListener("keydown", onKey);
    clearTimeout(timer);
  };
  const onKey = (event) => {
    if (event.key === "Escape") skip();
  };
  requestAnimationFrame(() => {
    if (!node.isConnected) return;
    document.addEventListener("pointerdown", skip);
    document.addEventListener("keydown", onKey);
  });
  timer = setTimeout(skip, 460);
}
