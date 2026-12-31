/* Captures real GoStudy podcast screens from the local dev server.
 * Requires `npm run dev` on http://127.0.0.1:5174.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "assets");
fs.mkdirSync(OUT, { recursive: true });

const APP = process.env.APP_URL || "http://127.0.0.1:5174";
const PORT = Number(process.env.CDP_PORT || 9337);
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gostudy-podcast-chrome-"));
  const proc = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      "--autoplay-policy=no-user-gesture-required",
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  try {
    await waitForChrome();
    const target = await (
      await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })
    ).json();
    const cdp = new Cdp(target.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    const evalJs = async (expression) => {
      const r = await cdp.send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };

    const navigate = async (url) => {
      await cdp.send("Page.navigate", { url });
      const start = Date.now();
      while (Date.now() - start < 30000) {
        await sleep(200);
        try {
          if (await evalJs("document.readyState === 'complete'")) break;
        } catch {}
      }
    };

    const shot = async (name, fullPage = false) => {
      const info = await evalJs(`({
        w: innerWidth, h: innerHeight,
        sw: document.documentElement.scrollWidth,
        sh: document.documentElement.scrollHeight,
        text: document.body.innerText.slice(0, 140)
      })`);
      const png = await cdp.send("Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
        captureBeyondViewport: false,
      });
      const file = path.join(OUT, name + ".png");
      fs.writeFileSync(file, Buffer.from(png.data, "base64"));
      console.log(name, JSON.stringify(info), "->", file);
    };

    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 3,
      mobile: true,
      screenWidth: 390,
      screenHeight: 844,
    });

    // Seed a returning guest so ProtectedRoute lets us straight into the library.
    await navigate(`${APP}/welcome`);
    await evalJs(`(() => {
      localStorage.setItem("guest_mode", "true");
      localStorage.setItem("gostudy_theme", "light");
      localStorage.setItem("gostudy_accent", "orange");
      localStorage.setItem("scoretarget_state", JSON.stringify({
        step: "marks",
        targetAverage: 16,
        targetMin: 16,
        subjects: [],
        studentName: "Amina",
        classLevel: "Tle",
        serie: "D",
        semester: "1er Semestre",
        settings: {
          weights: { interro: 1, dev: 1, compo: 2, locked: false },
          rounding: "standard",
          colorThresholds: { greenBelow: 0, yellowBelow: 2 },
          notifications: { targetUnreachable: true, subjectCritical: true, canSaveAverage: true },
          gradingSystem: "apc",
          apcWeightedSplit: false
        },
        onboarding_completed: true
      }));
      return true;
    })()`);

    // 1. Podcast library
    await navigate(`${APP}/library/podcasts`);
    const start = Date.now();
    while (Date.now() - start < 40000) {
      await sleep(300);
      const count = await evalJs(
        `document.querySelectorAll('h3').length`,
      );
      if (count >= 6) break;
    }
    await sleep(1500);
    await shot("podcasts-library");

    // 2. Player screen with audio actually playing
    await navigate(`${APP}/library/podcasts/hist-conference-berlin-partage-afrique`);
    const playStart = Date.now();
    while (Date.now() - playStart < 30000) {
      await sleep(300);
      const ready = await evalJs(`!!document.querySelector('button[aria-label="Lire"], button[aria-label="Play"]')`);
      if (ready) break;
    }
    await sleep(800);
    console.log("before play:", JSON.stringify(await evalJs(`({
      labels: [...document.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')).filter(Boolean).slice(0, 12),
      audio: [...document.querySelectorAll('audio')].map((a) => ({ paused: a.paused, src: a.currentSrc, readyState: a.readyState, t: a.currentTime })),
      text: document.body.innerText.slice(0, 220)
    })`)));
    await evalJs(`(() => {
      const btn = document.querySelector('button[aria-label="Lire"], button[aria-label="Play"]');
      if (btn) btn.click();
      return !!btn;
    })()`);
    await sleep(6000);
    console.log("after play:", JSON.stringify(await evalJs(`({
      labels: [...document.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')).filter(Boolean).slice(0, 12),
      audio: [...document.querySelectorAll('audio')].map((a) => ({ paused: a.paused, src: a.currentSrc, readyState: a.readyState, t: a.currentTime, err: a.error && a.error.code })),
      text: document.body.innerText.slice(0, 300)
    })`)));
    await shot("podcasts-player");

    await evalJs(`(() => {
      const btn = document.querySelector('button[aria-label="Masquer les détails"], button[aria-label="Hide details"]');
      if (btn) btn.click();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return true;
    })()`);
    await sleep(900);
    await shot("podcasts-player-compact");
  } finally {
    proc.kill();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
