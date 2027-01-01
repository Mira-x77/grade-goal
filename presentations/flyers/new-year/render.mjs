/* Renders the Go Study New Year 2027 flyer (1080 and 2160 masters) from the local HTML file. */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const OUT = path.join(HERE, "render");
const PORT = Number(process.env.STATIC_PORT || 5198);
const CDP_PORT = Number(process.env.CDP_PORT || 9342);
const WIDTH = 1080;
const HEIGHT = 1080;
fs.mkdirSync(OUT, { recursive: true });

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

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

function startServer() {
  const server = http.createServer((req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      const file = path.resolve(ROOT, "." + urlPath);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      res.writeHead(500);
      res.end(String(e));
    }
  });
  return new Promise((resolve) => server.listen(PORT, "127.0.0.1", () => resolve(server)));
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
}

async function waitForChrome() {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
      if (res.ok) return;
    } catch {}
    await sleep(150);
  }
  throw new Error("Chrome DevTools endpoint did not come up");
}

async function main() {
  const server = await startServer();
  const chrome = findChrome();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gostudy-newyear-flyer-"));
  const proc = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      "--force-color-profile=srgb",
      "--font-render-hinting=none",
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  try {
    await waitForChrome();
    const target = await (
      await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" })
    ).json();
    const cdp = new Cdp(target.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    const evalJs = async (expression) => {
      const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };

    const url = `http://127.0.0.1:${PORT}/presentations/flyers/new-year/flyer-new-year.html`;

    for (const job of [
      { dsf: 1, name: "flyer-new-year-1080x1080.png" },
      { dsf: 2, name: "flyer-new-year-2160x2160.png" },
    ]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: WIDTH,
        height: HEIGHT,
        deviceScaleFactor: job.dsf,
        mobile: false,
        screenWidth: WIDTH,
        screenHeight: HEIGHT,
      });
      await cdp.send("Page.navigate", { url });
      const start = Date.now();
      let ready = false;
      while (Date.now() - start < 30000) {
        await sleep(200);
        try {
          ready = await evalJs(`(async () => {
            if (document.readyState !== "complete") return false;
            await document.fonts.ready;
            await Promise.all([...document.images].map((img) =>
              img.complete ? 0 : new Promise((r) => { img.onload = r; img.onerror = r; })
            ));
            return document.fonts.status === "loaded" && [...document.images].every((img) => img.complete && img.naturalWidth > 0);
          })()`);
          if (ready) break;
        } catch {}
      }
      if (!ready) throw new Error("Page did not finish loading assets");
      await sleep(700);

      const info = await evalJs(`({
        w: innerWidth, h: innerHeight,
        sw: document.documentElement.scrollWidth,
        sh: document.documentElement.scrollHeight,
        fonts: document.fonts.status,
        brokenImages: [...document.images].filter((i) => !i.complete || !i.naturalWidth).length,
        layout: {
          brand: (() => { const r = document.querySelector('.brand').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          hSmall: (() => { const r = document.querySelector('.h-small').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          hBig1: (() => { const r = document.querySelector('.h-big1').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          hBig2: (() => { const r = document.querySelector('.h-big2').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          dateBlock: (() => { const r = document.querySelector('.date-block').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          tealBar: (() => { const r = document.querySelector('.teal-bar').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          wishBlock: (() => { const r = document.querySelector('.wish-block').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          secTitle: (() => { const r = document.querySelector('.sec-title').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          wishList: (() => { const r = document.querySelector('.wish-list').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          contact: (() => { const r = document.querySelector('.contact').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          phone: (() => { const r = document.querySelector('.phone-wrap').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
          badge: (() => { const r = document.querySelector('.play-badge').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; })(),
        }
      })`);

      const png = await cdp.send("Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
        captureBeyondViewport: false,
      });
      const file = path.join(OUT, job.name);
      fs.writeFileSync(file, Buffer.from(png.data, "base64"));
      console.log(job.name, JSON.stringify(info), "->", file);
    }
  } finally {
    try { proc.kill(); } catch {}
    server.close();
    await sleep(300);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
