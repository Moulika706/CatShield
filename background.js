const OFFSCREEN_URL = "offscreen.html";

async function hasOffscreen() {
  if (!chrome.runtime.getContexts) return false;
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
  });
  return contexts.length > 0;
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ["WORKERS"],
    justification: "Run ONNX WASM inference outside page CSP (e.g. x.com)",
  });
}

function sendToOffscreen(message) {
  return chrome.runtime.sendMessage({ target: "offscreen", ...message });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.target !== "background") return;

  if (message.type === "AI_WARMUP") {
    ensureOffscreen()
      .then(() => sendToOffscreen({ type: "AI_WARMUP" }))
      .then(sendResponse)
      .catch((e) => sendResponse({ available: false, error: String(e) }));
    return true;
  }

  if (message.type === "AI_CHECK") {
    ensureOffscreen()
      .then(() => sendToOffscreen({ type: "AI_CHECK", text: message.text }))
      .then(sendResponse)
      .catch(() => sendResponse({ isSpoiler: false }));
    return true;
  }
});
