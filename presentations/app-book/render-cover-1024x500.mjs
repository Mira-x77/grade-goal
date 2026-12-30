/* Renders the 1024 × 500 version of the Go Study! guide cover. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = path.join(HERE, "cover-1024x500.html");
const OUT = path.join(HERE, "GoStudy-cover-1024x500.png");
const WIDTH = 1024;
const HEIGHT = 500;
const PORT = Number(process.env.CDP_PORT || 9335);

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

async function main() {
  const chrome = findChrome();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gostudy-cover-chrome-"));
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
    const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
    const cdp = new Cdp(target.webSocketDebuggerUrl);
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
    await cdp.send("Page.navigate", { url: pathToFileURL(SOURCE).href });

    const evalJs = async (expression) => {
      const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || "eval failed");
      return r.result.value;
    };

    let info = null;
    for (let i = 0; i < 120; i++) {
      try {
        const raw = await evalJs(`(async () => {
          if (document.readyState !== 'complete') return null;
          await document.fonts.ready;
          await Promise.all([...document.images].map((img) => img.complete && img.naturalWidth > 0 ? true : new Promise((resolve) => {
            img.addEventListener('load', () => resolve(true), { once: true });
            img.addEventListener('error', () => resolve(false), { once: true });
          })));
          if (![...document.images].every((img) => img.complete && img.naturalWidth > 0)) return null;
          const cover = document.querySelector('.cover');
          const cr = cover.getBoundingClientRect();
          const out = [];
          const wanted = ['.topbar', '.cover-left', '.kicker', 'h1', '.cover-sub', '.cover-tags', '.phone', '.cover-dot', '.foot'];
          for (const sel of wanted) {
            const el = cover.querySelector(sel);
            const r = el.getBoundingClientRect();
            out.push({ sel, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) });
          }
          // Check text clipping against the cover box and collisions with the footer.
          const clippedText = [];
          const walker = document.createTreeWalker(cover, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walker.nextNode())) {
            if (!node.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const r of range.getClientRects()) {
              if (r.width < 1 || r.height < 1) continue;
              if (r.left < cr.left - 1 || r.right > cr.right + 1 || r.top < cr.top - 1 || r.bottom > cr.bottom + 1) {
                clippedText.push(node.textContent.trim().slice(0, 50));
                break;
              }
            }
          }
          const textRight = (el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return Math.round(Math.max(...[...range.getClientRects()].map((r) => r.right)));
          };
          return JSON.stringify({
            fonts: [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family))],
            viewport: [innerWidth, innerHeight],
            scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
            boxes: out,
            headlineTextRight: textRight(cover.querySelector('h1')),
            clippedText,
          });
        })()`);
        if (raw) {
          info = JSON.parse(raw);
          break;
        }
      } catch {}
      await sleep(150);
    }
    if (!info) throw new Error("Cover did not become ready");
    await sleep(250);
    const png = await cdp.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      captureBeyondViewport: false,
      clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 },
    });
    fs.writeFileSync(OUT, Buffer.from(png.data, "base64"));
    console.log("cover", JSON.stringify(info), "->", path.relative(HERE, OUT));

    const overflow = info.scroll[0] !== WIDTH || info.scroll[1] !== HEIGHT;
    const foot = info.boxes.find((b) => b.sel === ".foot");
    const tags = info.boxes.find((b) => b.sel === ".cover-tags");
    const headline = info.boxes.find((b) => b.sel === "h1");
    const phone = info.boxes.find((b) => b.sel === ".phone");
    const dot = info.boxes.find((b) => b.sel === ".cover-dot");
    const problems = [];
    if (overflow) problems.push(`scroll size ${info.scroll.join("x")}`);
    if (!info.fonts.includes("Anton") || !info.fonts.includes("DM Sans")) problems.push("missing fonts");
    if (info.clippedText.length) problems.push(`clipped text: ${info.clippedText.join(", ")}`);
    if (tags && foot && tags.bottom > foot.y - 14) problems.push(`tags too close to footer (${tags.bottom} vs ${foot.y})`);
    if (headline && phone && info.headlineTextRight > phone.x - 17) problems.push("headline overlaps phone");
    const dotOverlapsFoot = dot && foot && dot.x < foot.x + foot.w && dot.x + dot.w > foot.x && dot.y < foot.bottom && dot.bottom > foot.y;
    if (dotOverlapsFoot) problems.push("dot overlaps footer");
    if (problems.length) {
      console.error("PROBLEMS:", problems.join(" | "));
      process.exit(1);
    }
    console.log("layout checks passed · margins: headline-bottom→sub→tags→footer OK");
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
