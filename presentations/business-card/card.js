/* GoStudy business card — artwork builders, layout, and doodle pattern. */
(function () {
  "use strict";

  const INK = "#161616";
  const PAPER = "#f7f0e4";

  /* ── Study-doodle library (each glyph designed in a 100 × 100 box) ── */
  const SHAPES = [
    // open book
    `<path d="M10 24c12-5 24-5 38 3v53c-15-7-27-7-38-3V24Z"/><path d="M50 27c11-5 24-5 40-3v53c-16-4-29-4-40 3"/><path d="M48 27v53"/><path d="M21 39c6-1 11-1 17 1M21 51c6-1 11-1 17 1M61 39c6-1 11-1 17 0M61 51c6-1 11-1 17 0"/>`,
    // pencil
    `<path d="M18 82l7-23 40-47 18 16-41 47-24 7Z"/><path d="M25 59l17 15M55 22l18 16M18 82l11-7M65 12l18 16"/>`,
    // graduation cap
    `<path d="M7 38L50 17l43 21-43 21L7 38Z"/><path d="M25 47v23c15 11 35 11 50 0V47"/><path d="M85 42v30"/><circle cx="85" cy="76" r="5"/>`,
    // calculator
    `<rect x="23" y="5" width="54" height="90" rx="9"/><rect x="33" y="15" width="34" height="18" rx="3"/><path d="M34 48h5M48 48h5M62 48h5M34 62h5M48 62h5M62 62h5M34 77h5M48 77h5M62 77h5"/>`,
    // atom
    `<ellipse cx="50" cy="50" rx="43" ry="16" transform="rotate(32 50 50)"/><ellipse cx="50" cy="50" rx="43" ry="16" transform="rotate(-32 50 50)"/><ellipse cx="50" cy="50" rx="43" ry="16" transform="rotate(90 50 50)"/><circle cx="50" cy="50" r="6"/>`,
    // lightbulb
    `<path d="M32 57c-10-10-11-26-1-36s27-10 37 0 10 26 0 36c-4 4-6 7-6 13H38c0-6-2-9-6-13Z"/><path d="M38 79h24M41 89h18M50 7V1M21 21l-5-5M79 21l5-5M12 47H5M88 47h7"/>`,
    // ruler
    `<g transform="rotate(-28 50 50)"><rect x="5" y="33" width="90" height="34" rx="5"/><path d="M20 33v14M33 33v8M46 33v14M59 33v8M72 33v14M85 33v8"/></g>`,
    // clock
    `<circle cx="50" cy="50" r="39"/><path d="M50 25v26l18 12"/><path d="M50 5v6M50 89v6M5 50h6M89 50h6"/>`,
    // backpack
    `<path d="M27 37v-9c0-15 10-25 23-25s23 10 23 25v9"/><rect x="18" y="37" width="64" height="56" rx="17"/><path d="M33 61h34v19H33z"/><path d="M25 50c-11 5-16 16-11 29M75 50c11 5 16 16 11 29"/>`,
    // spiral notebook
    `<rect x="22" y="11" width="60" height="79" rx="7"/><path d="M7 24h22M7 38h22M7 52h22M7 66h22M7 80h22"/><path d="M38 34h27M38 48h27M38 62h18"/>`,
    // paper plane
    `<path d="M5 46l88-36-29 79-19-30L5 46Z"/><path d="M45 59l48-49"/>`,
    // lab flask
    `<path d="M38 10h24M43 10v27L20 78c-5 8 0 15 9 15h42c9 0 14-7 9-15L57 37V10"/><path d="M29 66h42"/><circle cx="43" cy="77" r="3"/><circle cx="58" cy="81" r="2"/>`,
    // trophy
    `<path d="M30 12h40v27c0 15-9 25-20 25s-20-10-20-25V12Z"/><path d="M30 21H15c0 15 5 23 17 25M70 21h15c0 15-5 23-17 25"/><path d="M50 64v19M33 88h34M40 83h20"/>`,
    // target
    `<circle cx="50" cy="50" r="39"/><circle cx="50" cy="50" r="25"/><circle cx="50" cy="50" r="10"/><path d="M50 3v15M50 82v15M3 50h15M82 50h15"/>`,
    // globe
    `<circle cx="50" cy="50" r="41"/><ellipse cx="50" cy="50" rx="18" ry="41"/><path d="M10 35h80M10 65h80"/>`,
    // speech bubble
    `<path d="M15 14h70a9 9 0 019 9v37a9 9 0 01-9 9H45L24 89l4-20H15a9 9 0 01-9-9V23a8 8 0 019-9Z"/><path d="M28 35h44M28 50h28"/>`,
    // set square
    `<path d="M12 84L88 12v72H12Z"/><path d="M27 70L73 27"/><path d="M60 70l10-10M45 70l25-25M31 70l5-5"/>`,
    // stack of books
    `<rect x="14" y="17" width="68" height="17" rx="4"/><rect x="9" y="41" width="78" height="17" rx="4"/><rect x="17" y="65" width="66" height="17" rx="4"/><path d="M28 25h24M24 49h30M30 73h22"/>`,
    // hourglass
    `<path d="M26 9h48M26 91h48"/><path d="M33 9c0 20 11 28 17 41-6 13-17 21-17 41M67 9c0 20-11 28-17 41 6 13 17 21 17 41"/><path d="M38 78c4-8 8-12 12-13 4 1 8 5 12 13"/>`,
    // laptop
    `<rect x="21" y="17" width="58" height="43" rx="5"/><path d="M7 76h86c-2 7-8 10-14 10H21c-6 0-12-3-14-10Z"/><path d="M42 76h16"/>`,
    // star sparkle
    `<path d="M50 7c4 25 18 39 43 43-25 4-39 18-43 43-4-25-18-39-43-43 25-4 39-18 43-43Z"/>`,
    // squiggle arrow
    `<path d="M8 62c14-26 31-27 41-5s27 20 43-9"/><path d="M73 45l19 3-3 19"/>`,
    // medal
    `<circle cx="50" cy="35" r="24"/><path d="M50 23l4 8 9 1-7 6 2 9-8-4-8 4 2-9-7-6 9-1 4-8Z"/><path d="M36 56L26 92l19-10 19 10-10-36"/>`,
    // music notes
    `<path d="M38 72V26l37-8v46"/><ellipse cx="27" cy="76" rx="11" ry="8"/><ellipse cx="64" cy="68" rx="11" ry="8"/><path d="M38 40l37-8"/>`,
  ];

  const TEXTS = [
    "π",
    "∑",
    "√x",
    "x²",
    "40/60",
    "S1+S2",
    "A+",
    "14.5",
    "APC",
    "%",
    "÷",
    "×",
    "E=mc²",
    "∞",
    "f(x)",
    "α+β",
  ];

  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildPattern(svg) {
    const rnd = mulberry32(20261230);
    const W = 1125;
    const H = 675;
    const cols = 12;
    const rows = 8;
    const cellW = W / cols;
    const cellH = H / rows;

    let markup = "";
    let lastShape = -1;
    let lastText = -1;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const stagger = r % 2 === 0 ? 0 : cellW * 0.5;
        let cx = (c + 0.5) * cellW + stagger;
        if (cx > W + 20) cx -= W + 40;
        const jx = (rnd() - 0.5) * 46;
        const jy = (rnd() - 0.5) * 40;
        const x = cx + jx;
        const y = (r + 0.5) * cellH + jy;

        const wantsText = rnd() < 0.3;
        if (wantsText) {
          let ti = Math.floor(rnd() * TEXTS.length);
          if (ti === lastText) ti = (ti + 1) % TEXTS.length;
          lastText = ti;
          const text = TEXTS[ti];
          const size = 34 + rnd() * 16;
          const angles = [-38, -25, -13, 0, 13, 25, 38, 90];
          const angle = angles[Math.floor(rnd() * angles.length)];
          markup += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle})"><text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-family="'DM Sans', sans-serif" font-weight="800" font-size="${size.toFixed(1)}" letter-spacing="-0.02em" fill="currentColor" stroke="none">${text}</text></g>`;
        } else {
          let si = Math.floor(rnd() * SHAPES.length);
          if (si === lastShape) si = (si + 1) % SHAPES.length;
          lastShape = si;
          const scale = 0.72 + rnd() * 0.38;
          const angle = Math.floor(rnd() * 360);
          markup += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle}) scale(${scale.toFixed(3)}) translate(-50 -50)" fill="none" stroke="currentColor" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round">${SHAPES[si]}</g>`;
        }
      }
    }

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = markup;
  }

  /* ── Inline line icons for the back side contact rows ── */
  const ICON_PHONE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
  const ICON_MAIL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>`;
  const ICON_GLOBE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`;

  function frontHTML() {
    return `
      <div class="stage card-front">
        <svg class="pattern-svg" aria-hidden="true"></svg>
        <div class="trim">
          <div class="front-wordmark" aria-label="Go Study">
            <span class="wm-go">GO</span>
            <span class="wm-badge">STUDY!</span>
          </div>
        </div>
      </div>`;
  }

  function backHTML() {
    return `
      <div class="stage card-back">
        <div class="trim">
          <div class="back-grid">
            <div class="back-logo">
              <div class="lockup" aria-label="Go Study">
                <img class="lockup-mascot" src="./assets/mascot.png" alt="" />
                <div class="lockup-wordmark" aria-hidden="true">
                  <span class="lk-go">GO</span>
                  <span class="lk-study">STUDY<span class="lk-bang">!</span></span>
                </div>
              </div>
            </div>
            <div class="back-divider" aria-hidden="true"></div>
            <div class="back-info">
              <p class="back-name">Miracle Chidera</p>
              <p class="back-role">Fondateur &amp; PDG · SkyDrake</p>
              <div class="back-rule" aria-hidden="true"></div>
              <ul class="back-rows">
                <li class="back-row">${ICON_PHONE}<span>+228 93 33 03 35</span></li>
                <li class="back-row">${ICON_MAIL}<span>techmira77@gmail.com</span></li>
                <li class="back-row">${ICON_GLOBE}<span>gostudyapp.vercel.app</span></li>
              </ul>
            </div>
          </div>
        </div>
      </div>`;
  }

  function hydratePatterns(root) {
    root.querySelectorAll(".pattern-svg").forEach(buildPattern);
  }

  /* ── Page controllers ── */
  const params = new URLSearchParams(location.search);
  const view = params.get("view") || "mockup";
  const bleed = params.get("bleed") === "1";

  function setBleed(on) {
    const px = on ? 37.5 : 0;
    document.documentElement.style.setProperty("--bleed", px + "px");
  }

  function renderSingle(kind) {
    if (bleed) setBleed(true);
    document.body.className = "view-" + kind;
    const root = document.getElementById("app");
    root.innerHTML = kind === "front" ? frontHTML() : backHTML();
    hydratePatterns(root);
  }

  function renderMockup() {
    document.body.className = "view-mockup";
    const root = document.getElementById("app");
    root.innerHTML = `
      <main class="mockup">
        <div class="mockup-card mockup-front">${frontHTML()}</div>
        <div class="mockup-card mockup-back">${backHTML()}</div>
      </main>`;
    hydratePatterns(root);
  }

  function renderPrint() {
    const b = bleed ? 37.5 : 0;
    document.documentElement.style.setProperty("--bleed", b + "px");
    document.body.className = "view-print";
    const pw = bleed ? "3.75in" : "3.5in";
    const ph = bleed ? "2.25in" : "2in";
    const style = document.createElement("style");
    style.textContent = `@page { size: ${pw} ${ph}; margin: 0; } .print-page { width: ${pw}; height: ${ph}; }`;
    document.head.appendChild(style);
    const root = document.getElementById("app");
    root.innerHTML = `
      <div class="print-page">${frontHTML()}</div>
      <div class="print-page">${backHTML()}</div>`;
    hydratePatterns(root);
  }

  function init() {
    if (view === "front" || view === "back") renderSingle(view);
    else if (view === "print") renderPrint();
    else renderMockup();
    document.documentElement.dataset.ready = "1";
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

