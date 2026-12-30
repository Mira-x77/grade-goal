/* Renders the GoStudy business card artwork, mockup sheet, and print-ready PDFs. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RENDER = path.join(HERE, "render");
fs.mkdirSync(RENDER, { recursive: true });

const INDEX_URL = pathToFileURL(path.join(HERE, "index.html")).href;
const PORT = Number(process.env.CDP_PORT || 9333);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    path.join(os.homedir(), "AppData/Local/ms-playwright/chromium-1228/chrome-win64/chrome.exe"),
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("Chrome/Edge not found. Set CHROME_PATH.");
  return found;
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve);
      this.ws.addEventListener("error", reject);
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function newTarget(url = "about:blank") {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method: "PUT" });
  if (!res.ok) throw new Error(`new target failed: ${res.status}`);
  return res.json();
}

async function waitForChrome() {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return;
    } catch {}
    await sleep(150);
  }
  throw new Error("Chrome DevTools endpoint did not come up");
}

async function readyToCapture(cdp) {
  const evalJs = async (expression) => {
    const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || "eval failed");
    return r.result.value;
  };
  const start = Date.now();
  while (Date.now() - start < 20000) {
    try {
      const ready = await evalJs(`(async () => {
        if (document.readyState !== 'complete') return false;
        if (document.documentElement.dataset.ready !== '1') return false;
        await document.fonts.ready;
        await Promise.all([...document.images].map((img) => img.complete && img.naturalWidth > 0 ? true : new Promise((resolve) => {
          img.addEventListener('load', () => resolve(true), { once: true });
          img.addEventListener('error', () => resolve(false), { once: true });
        })));
        const fonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
        return JSON.stringify({
          fonts: [...new Set(fonts)],
          images: [...document.images].every((i) => i.complete && i.naturalWidth > 0),
          stage: (() => { const s = document.querySelector('.stage'); if (!s) return null; const r = s.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })(),
          doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
        });
      })()`);
      if (ready) return JSON.parse(ready);
    } catch {}
    await sleep(150);
  }
  throw new Error("Page did not become ready");
}

async function createPage() {
  const target = await newTarget("about:blank");
  const cdp = new Cdp(target.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  return { target, cdp };
}

async function captureScreenshot({ query, width, height, dsf, outFile, label }) {
  const { target, cdp } = await createPage();
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: dsf,
    mobile: false,
    screenWidth: width,
    screenHeight: height,
  });
  await cdp.send("Page.navigate", { url: `${INDEX_URL}?${query}` });
  const info = await readyToCapture(cdp);
  await sleep(200);
  const shot = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false });
  fs.writeFileSync(outFile, Buffer.from(shot.data, "base64"));
  console.log(label, JSON.stringify(info), "->", path.relative(HERE, outFile));
  cdp.close();
  await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`).catch(() => {});
}

async function capturePdf({ query, paperWidth, paperHeight, outFile, label }) {
  const { target, cdp } = await createPage();
  await cdp.send("Page.navigate", { url: `${INDEX_URL}?${query}` });
  const info = await readyToCapture(cdp);
  await sleep(200);
  const pdf = await cdp.send("Page.printToPDF", {
    landscape: false,
    displayHeaderFooter: false,
    printBackground: true,
    preferCSSPageSize: true,
    paperWidth,
    paperHeight,
    marginTop: 0,
    marginBottom: 0,
    marginLeft: 0,
    marginRight: 0,
    scale: 1,
  });
  fs.writeFileSync(outFile, Buffer.from(pdf.data, "base64"));
  console.log(label, JSON.stringify(info), "->", path.relative(HERE, outFile));
  cdp.close();
  await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`).catch(() => {});
}

async function main() {
  const chrome = findChrome();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gostudy-card-chrome-"));
  const proc = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      "--allow-file-access-from-files",
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  try {
    await waitForChrome();

    await captureScreenshot({
      query: "view=front",
      width: 1050,
      height: 600,
      dsf: 2,
      outFile: path.join(RENDER, "front.png"),
      label: "front",
    });
    await captureScreenshot({
      query: "view=back",
      width: 1050,
      height: 600,
      dsf: 2,
      outFile: path.join(RENDER, "back.png"),
      label: "back",
    });
    await captureScreenshot({
      query: "view=mockup",
      width: 1104,
      height: 1375,
      dsf: 2,
      outFile: path.join(RENDER, "mockup.png"),
      label: "mockup",
    });

    await capturePdf({
      query: "view=print",
      paperWidth: 3.5,
      paperHeight: 2,
      outFile: path.join(HERE, "GoStudy-business-card.pdf"),
      label: "pdf",
    });
    await capturePdf({
      query: "view=print&bleed=1",
      paperWidth: 3.75,
      paperHeight: 2.25,
      outFile: path.join(HERE, "GoStudy-business-card-bleed.pdf"),
      label: "pdf-bleed",
    });
  } finally {
    proc.kill();
    await sleep(400);
    try {
      fs.rmSync(profile, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
