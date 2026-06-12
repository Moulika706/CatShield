const CAT_URL = "https://cataas.com/cat";
const KEYWORDS = ["spoiler", "Spoiler", "SPOILER", "dies", "killed", "twist"];
const MASKED_ATTR = "data-catshield-masked";
const MIN_AI_LENGTH = 20;

let scanning = false;
let scanQueued = false;

function sendToBackground(message) {
  return chrome.runtime.sendMessage({ target: "background", ...message });
}

async function isSpoilerAI(text) {
  if (text.length < MIN_AI_LENGTH) return false;

  try {
    const result = await sendToBackground({ type: "AI_CHECK", text });
    return result?.isSpoiler === true;
  } catch {
    return false;
  }
}

async function isSpoiler(text) {
  if (KEYWORDS.some((kw) => text.includes(kw))) return true;
  return isSpoilerAI(text);
}

function maskElement(el, text) {
  if (el.hasAttribute(MASKED_ATTR)) return;
  el.setAttribute(MASKED_ATTR, "true");

  const wrapper = document.createElement("div");
  wrapper.className = "catshield-mask";

  const img = document.createElement("img");
  img.src = `${CAT_URL}?${Math.random()}`;
  img.alt = "Spoiler hidden by CatShield";
  img.title = "Click to reveal spoiler";
  img.style.cssText =
    "width:100%;max-width:400px;border-radius:12px;display:block;cursor:pointer;";

  const fallback = document.createElement("div");
  fallback.textContent = "🐱 Spoiler hidden — click to reveal";
  fallback.style.cssText =
    "display:none;padding:16px;background:#f0f0f0;border-radius:12px;cursor:pointer;text-align:center;font-size:14px;";

  const reveal = document.createElement("span");
  reveal.textContent = text;
  reveal.style.display = "none";

  img.addEventListener("error", () => {
    img.style.display = "none";
    fallback.style.display = "block";
  });

  const revealContent = () => {
    img.style.display = "none";
    fallback.style.display = "none";
    reveal.style.display = "block";
  };

  img.addEventListener("click", revealContent);
  fallback.addEventListener("click", revealContent);

  wrapper.append(img, fallback, reveal);
  el.replaceChildren(wrapper);
}

function* walkRoots(root) {
  yield root;
  for (const el of root.querySelectorAll("*")) {
    if (el.shadowRoot) yield* walkRoots(el.shadowRoot);
  }
}

function isAlreadyMasked(el) {
  return el.closest(`[${MASKED_ATTR}]`) !== null;
}

function collectTextElements(root) {
  const candidates = [];
  const seen = new Set();

  for (const docRoot of walkRoots(root)) {
    for (const el of docRoot.querySelectorAll("p, div, span, li, article, blockquote")) {
      if (!(el instanceof HTMLElement)) continue;
      if (isAlreadyMasked(el)) continue;
      if (el.hasAttribute(MASKED_ATTR)) continue;
      if (el.querySelector(`[${MASKED_ATTR}]`)) continue;

      const text = el.innerText?.trim();
      if (!text) continue;

      const parent = el.parentElement;
      if (parent && parent.innerText?.trim() === text) continue;

      if (seen.has(text)) continue;
      seen.add(text);

      candidates.push({ el, text });
    }
  }

  return candidates;
}

async function maskSpoilers(node) {
  const targets =
    node === document ? collectTextElements(document.body) : collectTextElements(node);

  for (const { el, text } of targets) {
    if (isAlreadyMasked(el) || el.hasAttribute(MASKED_ATTR)) continue;
    if (await isSpoiler(text)) {
      maskElement(el, text);
    }
  }
}

async function runScan(root) {
  if (scanning) {
    scanQueued = true;
    return;
  }

  scanning = true;
  try {
    await maskSpoilers(root ?? document);
  } finally {
    scanning = false;
    if (scanQueued) {
      scanQueued = false;
      runScan(document);
    }
  }
}

let debounceTimer = null;

function scheduleScan() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => runScan(document), 300);
}

const observer = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE && !node.closest?.(`[${MASKED_ATTR}]`)) {
        scheduleScan();
        return;
      }
    }
  }
});

function startObserver() {
  runScan(document);
  observer.observe(document.body, { childList: true, subtree: true });
}

function init() {
  console.log("CatShield active on", location.hostname);

  if (document.body) {
    startObserver();
  } else {
    document.addEventListener("DOMContentLoaded", startObserver);
  }

  sendToBackground({ type: "AI_WARMUP" })
    .then((status) => {
      if (status?.available) {
        console.log("CatShield: AI ready");
      } else {
        console.log("CatShield: keyword mode (AI model did not load)");
      }
    })
    .catch(() => {
      console.log("CatShield: keyword mode only");
    });
}

init();
