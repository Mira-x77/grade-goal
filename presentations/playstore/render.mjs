import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FR = process.argv.includes("--fr") || process.env.SET === "fr";
const OUT = path.join(HERE, "screenshots", ...(FR ? ["fr"] : []));
const PREVIEW = path.join(HERE, "preview");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(PREVIEW, { recursive: true });

const CDP = process.env.CDP_URL || "http://127.0.0.1:9225";
const WIDTH = 1080;
const HEIGHT = 1920;
const SLIDES = FR
  ? [
      { id: "fr1", name: "01-notes" },
      { id: "fr2", name: "02-simulateur" },
      { id: "fr3", name: "03-cible" },
      { id: "fr4", name: "04-bibliotheque" },
      { id: "fr5", name: "05-podcasts" },
    ]
  : [
      { id: 1, name: "01-grades" },
      { id: 2, name: "02-simulator" },
      { id: 3, name: "03-target" },
      { id: 4, name: "04-library" },
      { id: 5, name: "05-podcasts" },
    ];
const SHEET_NAME = FR ? "contact-sheet-fr.png" : "contact-sheet.png";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    ws.addEventListener("open", () => resolve(new Cdp(ws)));
    ws.addEventListener("error", reject);
  });
}

async function newTarget(url = "about:blank") {
  const res = await fetch(`${CDP}/json/new?${encodeURIComponent(url)}`, { method: "PUT" });
  if (!res.ok) throw new Error(`new target failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function main() {
  const target = await newTarget("about:blank");
  const cdp = await connect(target.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: false,
    screenWidth: WIDTH,
    screenHeight: HEIGHT,
  });

  const evalJs = async (expression) => {
    const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };

  for (const slide of SLIDES) {
    const url = pathToFileURL(path.join(HERE, "slide.html")).href + `?id=${slide.id}`;
    await cdp.send("Page.navigate", { url });
    for (let i = 0; i < 120; i++) {
      await sleep(100);
      try {
        if (await evalJs("document.readyState === 'complete' && window.__ready ? window.__ready.then(() => true) : false")) break;
      } catch {}
    }
    await sleep(350);
    const info = await evalJs(`(() => {
      const slide = document.getElementById('slide');
      const title = document.getElementById('title');
      const sub = document.getElementById('sub');
      const chip = document.getElementById('chip');
      const brand = document.querySelector('.brand');
      const phone = document.querySelector('.phone');
      const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
      return {
        fonts: document.fonts.status,
        titleFont: getComputedStyle(title).fontFamily,
        titleSize: getComputedStyle(title).fontSize,
        subSize: getComputedStyle(sub).fontSize,
        brand: r(brand),
        chip: r(chip),
        title: r(title),
        sub: r(sub),
        phone: r(phone),
        overflowX: slide.scrollWidth - ${WIDTH},
        overflowY: slide.scrollHeight - ${HEIGHT},
        imgs: [...document.images].filter(i => !i.complete || !i.naturalWidth).length,
      };
    })()`);
    const png = await cdp.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      captureBeyondViewport: false,
      clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 },
    });
    const file = path.join(OUT, slide.name + ".png");
    fs.writeFileSync(file, Buffer.from(png.data, "base64"));
    console.log(slide.name, JSON.stringify(info), "->", file);
  }

  // Contact sheet preview (all slides in a row)
  const sheetPath = path.join(PREVIEW, "contact-sheet.html");
  const sheetWidth = 80 + SLIDES.length * 564 + (SLIDES.length - 1) * 32;
  const imgs = SLIDES.map(
    (s) => `<figure><img src="../screenshots/${FR ? "fr/" : ""}${s.name}.png" alt="" /><figcaption>${s.name}</figcaption></figure>`
  ).join("\n");
  fs.writeFileSync(
    sheetPath,
    `<!doctype html><html><head><meta charset="utf-8"><style>
      @page { margin: 0; }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      html, body { width: ${sheetWidth}px; height: 1160px; overflow: hidden; background: #141414; font-family: sans-serif; }
      .row { display: flex; gap: 32px; padding: 40px; align-items: flex-start; }
      figure { width: 564px; }
      img { display: block; width: 100%; aspect-ratio: 1080 / 1920; border-radius: 12px; }
      figcaption { margin-top: 14px; color: #f4efe7; font-size: 22px; text-align: center; letter-spacing: 0.04em; }
    </style></head><body><div class="row">${imgs}</div></body></html>`
  );
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: sheetWidth,
    height: 1160,
    deviceScaleFactor: 1,
    mobile: false,
    screenWidth: sheetWidth,
    screenHeight: 1160,
  });
  await cdp.send("Page.navigate", { url: pathToFileURL(sheetPath).href });
  for (let i = 0; i < 120; i++) {
    await sleep(100);
    try {
      const ok = await evalJs("document.readyState === 'complete' && [...document.images].every(i => i.complete && i.naturalWidth > 0)");
      if (ok) break;
    } catch {}
  }
  await sleep(250);
  const sheetPng = await cdp.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: false,
    clip: { x: 0, y: 0, width: sheetWidth, height: 1160, scale: 1 },
  });
  fs.writeFileSync(path.join(PREVIEW, SHEET_NAME), Buffer.from(sheetPng.data, "base64"));
  fs.rmSync(sheetPath, { force: true });
  console.log("contact sheet ->", path.join(PREVIEW, SHEET_NAME));
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
