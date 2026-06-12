const MIN_AI_LENGTH = 20;
const PAD_ID = 0;

let session = null;
let vocab = null;
let clsToken = "[CLS]";
let sepToken = "[SEP]";
let unkToken = "[UNK]";
let modelAvailable = false;
let warmupDone = false;

ort.env.wasm.wasmPaths = chrome.runtime.getURL("");
ort.env.wasm.numThreads = 1;

async function loadVocab() {
  const url = chrome.runtime.getURL("model/vocab.txt");
  const text = await fetch(url).then((r) => r.text());
  const lines = text.split("\n");
  vocab = new Map(lines.map((token, i) => [token, i]));
  unkToken = lines[100];
  clsToken = lines[101];
  sepToken = lines[102];
}

function basicTokenize(text) {
  const cleaned = text.toLowerCase().trim();
  const tokens = [];
  let current = "";

  for (const ch of cleaned) {
    const isWhitespace = /\s/.test(ch);
    const isPunct =
      /[!-#%-*,.\/:;?@\[-`{-~]/.test(ch) ||
      ch === "$" ||
      ch === "^" ||
      ch === "(" ||
      ch === ")" ||
      ch === '"' ||
      ch === "'";

    if (isWhitespace) {
      if (current) {
        tokens.push(current);
        current = "";
      }
      continue;
    }

    if (isPunct) {
      if (current) {
        tokens.push(current);
        current = "";
      }
      tokens.push(ch);
      continue;
    }

    current += ch;
  }

  if (current) tokens.push(current);
  return tokens;
}

function wordPieceTokenize(word) {
  if (!vocab) return [word];
  if (vocab.has(word)) return [word];

  const pieces = [];
  let start = 0;

  while (start < word.length) {
    let end = word.length;
    let found = null;

    while (start < end) {
      const substr = start > 0 ? `##${word.slice(start, end)}` : word.slice(start, end);
      if (vocab.has(substr)) {
        found = substr;
        break;
      }
      end -= 1;
    }

    if (!found) {
      pieces.push(unkToken);
      break;
    }

    pieces.push(found);
    start = end;
  }

  return pieces;
}

function tokenize(text, maxLength = 128) {
  if (!vocab) return new Array(maxLength).fill(PAD_ID);

  const wordPieces = basicTokenize(text).flatMap(wordPieceTokenize);
  const ids = [vocab.get(clsToken) ?? 101];

  for (const piece of wordPieces) {
    ids.push(vocab.get(piece) ?? vocab.get(unkToken) ?? 100);
    if (ids.length >= maxLength - 1) break;
  }

  ids.push(vocab.get(sepToken) ?? 102);

  while (ids.length < maxLength) ids.push(PAD_ID);
  return ids.slice(0, maxLength);
}

async function loadModel() {
  const url = chrome.runtime.getURL("model/model.onnx");
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Model fetch failed (${response.status})`);
  }

  const buffer = await response.arrayBuffer();
  const sizeMb = (buffer.byteLength / (1024 * 1024)).toFixed(0);
  console.log(`CatShield: model file ready (${sizeMb} MB)`);

  let lastError = null;

  for (const simd of [true, false]) {
    try {
      ort.env.wasm.simd = simd;
      session = await ort.InferenceSession.create(buffer, {
        executionProviders: ["wasm"],
      });
      modelAvailable = true;
      console.log(`CatShield: AI model loaded (simd=${simd})`);
      return;
    } catch (e) {
      lastError = e;
      console.warn(`CatShield: model load failed (simd=${simd}):`, e.message || e);
    }
  }

  throw lastError ?? new Error("Model failed to load");
}

async function runInference(text) {
  const ids = tokenize(text);
  const mask = ids.map((id) => (id !== PAD_ID ? 1 : 0));

  const inputIds = new ort.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, 128]);
  const attentionMask = new ort.Tensor("int64", BigInt64Array.from(mask.map(BigInt)), [1, 128]);

  const output = await session.run({
    input_ids: inputIds,
    attention_mask: attentionMask,
  });

  const logits = output.logits.data;
  const expScores = Array.from(logits).map((x) => Math.exp(x));
  const sum = expScores.reduce((a, b) => a + b, 0);
  const probs = expScores.map((x) => x / sum);

  return probs[1] > 0.75;
}

async function warmup() {
  if (warmupDone) {
    return { available: modelAvailable };
  }

  try {
    await loadVocab();
    await loadModel();
  } catch (e) {
    console.warn(
      "CatShield: AI unavailable — keyword mode still works.",
      e.message || e
    );
    modelAvailable = false;
  }

  warmupDone = true;
  return { available: modelAvailable };
}

async function checkSpoiler(text) {
  await warmup();

  if (!modelAvailable || !session || text.length < MIN_AI_LENGTH) {
    return { isSpoiler: false };
  }

  try {
    const isSpoiler = await runInference(text);
    return { isSpoiler };
  } catch (e) {
    console.warn("CatShield: inference failed:", e.message || e);
    return { isSpoiler: false };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.target !== "offscreen") return;

  if (message.type === "AI_WARMUP") {
    warmup().then(sendResponse);
    return true;
  }

  if (message.type === "AI_CHECK") {
    checkSpoiler(message.text).then(sendResponse);
    return true;
  }
});
