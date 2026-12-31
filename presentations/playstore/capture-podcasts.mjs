/* Captures GoStudy Podcasts screens (FR + EN) for the Play Store assets.
 * Requires the local dev server on http://127.0.0.1:5174.
 * Output: assets/screens-fr/podcasts-{library,player}.jpg and assets/screens/podcasts-{library,player}.jpg (780x1688).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = process.env.APP_URL || "http://127.0.0.1:5174";
const PORT = Number(process.env.CDP_PORT || 9343);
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gostudy-playstore-podcasts-"));
  const proc = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      "--autoplay-policy=no-user-gesture-required",
      "--force-color-profile=srgb",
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
      const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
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

    const capture = async (file) => {
      const shot = await cdp.send("Page.captureScreenshot", {
        format: "jpeg",
        quality: 92,
        fromSurface: true,
        captureBeyondViewport: false,
      });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
      console.log("saved", file, fs.statSync(file).size, "bytes");
    };

    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
      screenWidth: 390,
      screenHeight: 844,
    });

    for (const lang of ["en", "fr"]) {
      const outDir = path.join(HERE, "assets", lang === "fr" ? "screens-fr" : "screens");
      const labels = lang === "fr"
        ? { play: "Lire", collapse: "Masquer les détails" }
        : { play: "Play", collapse: "Hide details" };

      // Seed a returning guest in the requested language with a light theme, then reload.
      await navigate(`${APP}/welcome`);
      await evalJs(`(() => {
        localStorage.setItem("guest_mode", "true");
        localStorage.setItem("scoretarget_language", ${JSON.stringify(lang)});
        localStorage.setItem("gostudy_theme", "light");
        localStorage.setItem("gostudy_accent", "orange");
        localStorage.removeItem("gostudy_podcast_progress_v1");
        localStorage.removeItem("gostudy_podcast_speed");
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
      const libStart = Date.now();
      while (Date.now() - libStart < 40000) {
        await sleep(300);
        const info = await evalJs(`({
          cards: document.querySelectorAll('h3').length,
          lang: document.documentElement.lang,
          title: document.body.innerText.slice(0, 120)
        })`);
        if (info.cards >= 6 && info.lang === lang) break;
      }
      await sleep(1500);
      console.log(lang, "library", JSON.stringify(await evalJs(`document.body.innerText.slice(0, 180)`)));
      await capture(path.join(outDir, "podcasts-library.jpg"));

      // 2. Episode player (playing, compact header)
      await navigate(`${APP}/library/podcasts/hist-conference-berlin-partage-afrique`);
      const playStart = Date.now();
      while (Date.now() - playStart < 30000) {
        await sleep(300);
        const ready = await evalJs(`!!document.querySelector('button[aria-label=${JSON.stringify(labels.play)}]')`);
        if (ready) break;
      }
      await sleep(700);
      await evalJs(`(() => {
        const btn = document.querySelector('button[aria-label=${JSON.stringify(labels.play)}]');
        if (btn) btn.click();
        return !!btn;
      })()`);
      const timeStart = Date.now();
      let elapsed = false;
      while (Date.now() - timeStart < 25000) {
        await sleep(400);
        elapsed = await evalJs(`/\\b0:0[3-9]\\b|\\b0:[1-5]\\d\\b/.test(document.body.innerText)`);
        if (elapsed) break;
      }
      if (!elapsed) console.warn(lang, "warning: playback time did not pass 0:03 before capture");
      console.log(lang, "player", JSON.stringify(await evalJs(`({
        labels: [...document.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')).filter(Boolean).slice(0, 10),
        text: document.body.innerText.slice(0, 240)
      })`)));
      await evalJs(`(() => {
        const btn = document.querySelector('button[aria-label=${JSON.stringify(labels.collapse)}]');
        if (btn) btn.click();
        window.scrollTo({ top: 0, behavior: 'instant' });
        return true;
      })()`);
      await sleep(900);
      await capture(path.join(outDir, "podcasts-player.jpg"));
    }
  } finally {
    try { proc.kill(); } catch {}
    await sleep(250);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
