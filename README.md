# CatShield

AI-powered spoiler protection for social feeds — hides spoilers behind cats.

Works on X (Twitter), Reddit, Facebook, YouTube, and Instagram.

## Features

- **Keyword detection** — masks posts containing words like `spoiler`, `dies`, `twist`
- **AI detection** — optional ONNX model inference (runs in an offscreen extension page)
- **Click to reveal** — tap the cat to show the original text
- **Dynamic feeds** — watches for newly loaded content

## Load in Chrome (developer mode)

1. Clone this repo
2. Place your trained `model.onnx` in the `model/` folder (not included — see below)
3. Open `chrome://extensions`
4. Enable **Developer mode**
5. Click **Load unpacked** and select this folder
6. Visit a supported site (e.g. [x.com](https://x.com)) and refresh the tab

## Model file

`model/model.onnx` is **not in the repo** because it exceeds GitHub’s 100 MB file limit (~256 MB).

After cloning, copy your local `model.onnx` into `model/`. Keyword mode works without it; AI mode needs the file.

`model/vocab.txt` (BERT vocab) is included.

## Project layout

```
catshield/
├── manifest.json      # Extension config
├── content.js         # DOM scanning on web pages
├── background.js      # Message router
├── offscreen.html/js  # ONNX + WASM inference (CSP-safe)
├── ort.min.js         # ONNX Runtime Web
├── ort-wasm*.wasm     # WASM backends
└── model/
    ├── vocab.txt
    └── model.onnx     # local only (gitignored)
```

## Development loop

```
Edit code → Reload extension on chrome://extensions → Refresh the website tab
```

## License

MIT
