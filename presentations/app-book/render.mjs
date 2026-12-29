import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "slides");
const PREVIEW = path.join(HERE, "preview");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(PREVIEW, { recursive: true });

const CDP = process.env.CDP_URL || "http://127.0.0.1:9225";
const WIDTH = 1920;
const HEIGHT = 1080;
const BOOK = path.join(HERE, "book.html");
const PDF = path.join(HERE, "GoStudy-guide-fr.pdf");
const PDF_PAGE_COUNT_EXPECTED = 15;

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

async function main() {
  const res = await fetch(`${CDP}/json/new?${encodeURIComponent("about:blank")}`, { method: "PUT" });
  if (!res.ok) throw new Error(`new target failed: ${res.status} ${await res.text()}`);
  const target = await res.json();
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
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
    return r.result.value;
  };

  await cdp.send("Page.navigate", { url: pathToFileURL(BOOK).href });
  await evalJs(`(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((img) =>
      img.complete && img.naturalWidth > 0 ? true : new Promise((resolve) => {
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
      })
    ));
    return true;
  })()`);
  await sleep(350);

  const slides = await evalJs(`[...document.querySelectorAll('.slide')].map((s, i) => ({ i, name: s.dataset.name || String(i + 1), top: Math.round(s.getBoundingClientRect().top + window.scrollY) }))`);
  console.log("slides:", slides.map((s) => `${s.top}:${s.name}`).join(" | "));
  if (slides.length !== PDF_PAGE_COUNT_EXPECTED) {
    console.warn(`warning: expected ${PDF_PAGE_COUNT_EXPECTED} slides, found ${slides.length}`);
  }
  const findings = [];

  for (const s of slides) {
    const info = await evalJs(`(() => {
      const slide = document.querySelectorAll('.slide')[${s.i}];
      const sr = slide.getBoundingClientRect();
      const textOverflow = [];
      const walker = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = node.textContent.trim();
        if (!text) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) {
          if (r.width < 1 || r.height < 1) continue;
          if (r.left < sr.left - 1 || r.right > sr.right + 1 || r.top < sr.top - 1 || r.bottom > sr.bottom + 1) {
            textOverflow.push(text.slice(0, 70));
            break;
          }
        }
      }
      const badImgs = [...slide.querySelectorAll('img')].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src'));
      const elementOverflow = [];
      for (const el of slide.querySelectorAll('*')) {
        if (el.closest('.phone') || el.closest('.strokes') || el.closest('.deco1') || el.closest('.deco2')) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        if (r.left < sr.left - 1 || r.right > sr.right + 1 || r.top < sr.top - 1 || r.bottom > sr.bottom + 1) {
          elementOverflow.push((el.className || el.tagName) + ':' + (el.textContent || '').trim().slice(0, 40));
        }
      }
      const phone = slide.querySelector('.phone');
      const phoneCrop = phone ? Math.max(0, Math.round(phone.getBoundingClientRect().bottom - sr.bottom)) : 0;
      return {
        name: '${s.name}',
        fonts: document.fonts.status,
        overflowX: slide.scrollWidth - ${WIDTH},
        overflowY: slide.scrollHeight - ${HEIGHT},
        phoneCrop,
        badImgs,
        textOverflow,
        elementOverflow,
      };
    })()`);
    findings.push(info);

    const png = await cdp.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      captureBeyondViewport: true,
      clip: { x: 0, y: s.top, width: WIDTH, height: HEIGHT, scale: 1 },
    });
    const file = path.join(OUT, `${s.name}.png`);
    fs.writeFileSync(file, Buffer.from(png.data, "base64"));
    console.log(`${s.name}  top=${s.top} overflowX=${info.overflowX} phoneCrop=${info.phoneCrop} badImgs=${info.badImgs.length} textOverflow=${info.textOverflow.length} elOverflow=${info.elementOverflow.length}`);
  }

  // Print-ready PDF (15 pages, 20in x 11.25in). Print the rendered slide PNGs
  // rather than the live DOM: Chrome's print layout drops the phone screenshots
  // inside overflow-hidden pseudo-bezels, while raster pages are exact.
  const printPath = path.join(HERE, "_print.html");
  const pagesHtml = slides
    .map((s) => `<div class="page"><img src="./slides/${s.name}.png" alt="" /></div>`)
    .join("\n");
  fs.writeFileSync(
    printPath,
    `<!doctype html><html><head><meta charset="utf-8"><style>
      @page { size: 20in 11.25in; margin: 0; }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      html, body { width: 1920px; background: #161616; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .page { width: 1920px; height: 1080px; overflow: hidden; break-after: page; page-break-after: always; }
      .page:last-child { break-after: auto; page-break-after: auto; }
      img { display: block; width: 1920px; height: 1080px; }
    </style></head><body>${pagesHtml}</body></html>`
  );
  await cdp.send("Page.navigate", { url: pathToFileURL(printPath).href });
  await evalJs(`(async () => {
    await Promise.all([...document.images].map((img) =>
      img.complete && img.naturalWidth > 0 ? true : new Promise((resolve) => {
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
      })
    ));
    return [...document.images].every((img) => img.complete && img.naturalWidth > 0);
  })()`);
  await sleep(300);
  await cdp.send("Emulation.setEmulatedMedia", { media: "print" });
  await sleep(250);
  const pdf = await cdp.send("Page.printToPDF", {
    printBackground: true,
    preferCSSPageSize: true,
    paperWidth: 20,
    paperHeight: 11.25,
    marginTop: 0,
    marginBottom: 0,
    marginLeft: 0,
    marginRight: 0,
    scale: 1,
    transferMode: "ReturnAsBase64",
  });
  fs.writeFileSync(PDF, Buffer.from(pdf.data, "base64"));
  fs.rmSync(printPath, { force: true });
  console.log(`PDF -> ${PDF} (${(fs.statSync(PDF).size / 1024).toFixed(0)} KB)`);
  await cdp.send("Emulation.setEmulatedMedia", { media: "" });

  // Contact sheet preview (4 columns)
  const sheetPath = path.join(PREVIEW, "contact-sheet.html");
  const cells = slides
    .map(
      (s) => `<figure><img src="../slides/${s.name}.png" alt="" /><figcaption><b>${s.name.split("-")[0]}</b> ${s.name.split("-").slice(1).join(" ").replace(/-/g, " ")}</figcaption></figure>`
    )
    .join("\n");
  fs.writeFileSync(
    sheetPath,
    `<!doctype html><html><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      html, body { width: 1958px; height: 1272px; overflow: hidden; background: #141414; font-family: 'Segoe UI', sans-serif; }
      .grid { display: grid; grid-template-columns: repeat(4, 456px); gap: 20px 22px; padding: 34px; }
      figure { width: 456px; }
      img { display: block; width: 456px; height: 256px; object-fit: cover; border-radius: 8px; background: #222; }
      figcaption { margin-top: 8px; color: #f4efe7; font-size: 17px; letter-spacing: 0.02em; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      figcaption b { color: #f5c842; }
    </style></head><body><div class="grid">${cells}</div></body></html>`
  );
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1958,
    height: 1272,
    deviceScaleFactor: 1,
    mobile: false,
    screenWidth: 1958,
    screenHeight: 1272,
  });
  await cdp.send("Page.navigate", { url: pathToFileURL(sheetPath).href });
  for (let i = 0; i < 100; i++) {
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
    clip: { x: 0, y: 0, width: 1958, height: 1272, scale: 1 },
  });
  fs.writeFileSync(path.join(PREVIEW, "contact-sheet.png"), Buffer.from(sheetPng.data, "base64"));
  fs.rmSync(sheetPath, { force: true });
  console.log("contact sheet ->", path.join(PREVIEW, "contact-sheet.png"));

  const problems = findings.filter((f) => f.fonts !== "loaded" || f.overflowX > 0 || f.badImgs.length || f.textOverflow.length || f.elementOverflow.length);
  console.log("fonts:", [...new Set(findings.map((f) => f.fonts))].join(","));
  if (problems.length) {
    console.log("PROBLEMS:", JSON.stringify(problems, null, 2));
    process.exit(1);
  }
  console.log("layout checks passed:", findings.length, "slides");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
