#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const args = process.argv.slice(2);
function flag(name, fallback) {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
}

const port = Number(flag("--port", "8080"));
const outDir = flag("--out", "/tmp/soccer-verify");
const base = `http://127.0.0.1:${port}`;
const chromeBin = "/usr/bin/google-chrome-stable";
const warmup = "/#/drill/warmup-juggling";
const reps = "/#/drill/day1-open-hips-different-change-of-direction-move";
const blankVideo = "/#/drill/day3-choose-2-other-turns-touches-to-repeat-or-test-your-high-score";
const viewports = [
  { name: "phone", width: 390, height: 844 },
  { name: "phone-land", width: 844, height: 390 },
  { name: "ipad", width: 820, height: 1180 },
  { name: "ipad-land", width: 1180, height: 820 },
  { name: "desktop", width: 1440, height: 900 },
];

mkdirSync(outDir, { recursive: true });

const profile = mkdtempSync(path.join(tmpdir(), "soccer-chrome-"));
const debugPort = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(chromeBin, [
  "--headless=new",
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--disable-gpu",
  "--no-first-run",
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${profile}`,
  "about:blank",
], { stdio: "ignore" });

let failed = false;
const report = [];

function note(row) {
  report.push(row);
  if (!row.pass) {
    failed = true;
    console.log(JSON.stringify(row, null, 2));
  }
  console.log(`${row.pass ? "PASS" : "FAIL"} ${row.name}`);
}

async function debugReady() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (response.ok) {
        const pages = await response.json();
        const page = pages.find((item) => item.type === "page" && item.webSocketDebuggerUrl);
        if (page) return page;
      }
    } catch {
    }
    await delay(100);
  }
  throw new Error("Chrome debug port did not open");
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const pending = new Map();
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error("Chrome socket failed")));
  });
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error)));
    else resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  return { ws, opened, send };
}

async function evaluate(send, expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || "evaluate failed");
  }
  return result.result.value;
}

async function waitFor(send, expression, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await evaluate(send, `Boolean(${expression})`);
    if (value) return;
    await delay(100);
  }
  throw new Error(`timed out waiting for ${expression}`);
}

async function shot(send, file) {
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(file, Buffer.from(data, "base64"));
  return file;
}

function inside(rect, vw, vh) {
  return rect.top >= -1 && rect.left >= -1 && rect.bottom <= vh + 1 && rect.right <= vw + 1 && rect.height >= 40 && rect.width > 8;
}

function overlaps(a, b) {
  if (!a || !b || b.height < 1) return false;
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

const measureExpression = `(() => {
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { text: (el.textContent || "").trim().slice(0, 40), top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
  };
  const video = document.querySelector(".video-frame");
  return {
    vw: innerWidth,
    vh: innerHeight,
    hash: location.hash,
    text: document.body.innerText,
    controls: [...document.querySelectorAll(".dock .action-dock > *")].map(box),
    tabs: [...document.querySelectorAll(".app-tab")].map(box),
    video: video ? box(video) : null,
    play: document.querySelectorAll(".video-frame .play").length,
  };
})()`;

async function openHash(send, hash) {
  const started = Date.now();
  await send("Page.navigate", { url: `${base}${hash}` });
  await waitFor(send, `document.querySelector(".hero, .drill-screen, .me-view, .day-view, .progress-view")`, 30000);
  return Date.now() - started;
}

async function clearBoard(send) {
  await evaluate(send, `localStorage.clear()`);
}

try {
  const page = await debugReady();
  const client = connect(page.webSocketDebuggerUrl);
  await client.opened;
  const { send } = client;
  await send("Page.enable");
  await send("Runtime.enable");

  await send("Emulation.setDeviceMetricsOverride", {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
  });
  await openHash(send, "/#/");
  await clearBoard(send);
  await openHash(send, "/#/");
  let view = await evaluate(send, measureExpression);
  const tabTops = new Set(view.tabs.map((tab) => Math.round(tab.top)));
  note({
    name: "train-tabs-390",
    pass: view.tabs.length === 3 && tabTops.size === 1 && view.tabs.every((tab) => tab.height >= 44 && tab.right <= view.vw) && /next up/i.test(view.text) && !view.text.includes("DEMO Video"),
    file: await shot(send, path.join(outDir, "train-phone.png")),
  });

  for (const hash of ["/#/account", "/#/team", "/#/leaderboard"]) {
    await openHash(send, hash);
    await waitFor(send, `location.hash === "#/me"`);
    view = await evaluate(send, measureExpression);
    note({
      name: `legacy-${hash}`,
      pass: view.hash === "#/me" && view.tabs.map((tab) => tab.text).join(",") === "Train,Progress,Me" && view.text.includes("Me"),
    });
  }
  await shot(send, path.join(outDir, "legacy-me.png"));

  for (const viewport of viewports) {
    await send("Emulation.setDeviceMetricsOverride", {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: viewport.width < 900,
    });
    await clearBoard(send);
    const loadMs = await openHash(send, warmup);
    await waitFor(send, `document.querySelector("[data-score-input]")`);
    await evaluate(send, `document.querySelector("[data-score-input]").value = "17"`);
    await evaluate(send, `[...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "SAVE SCORE").click()`);
    await waitFor(send, `document.body.innerText.includes("17 juggles")`);
    await shot(send, path.join(outDir, `save-${viewport.name}.png`));
    await send("Page.reload", { ignoreCache: true });
    await waitFor(send, `document.body.innerText.includes("17 juggles")`);
    view = await evaluate(send, measureExpression);
    const stored = await evaluate(send, `(() => {
      const raw = JSON.parse(localStorage.getItem("soccer-training-v1") || "{}");
      return (raw["warmup-juggling"] || []).some((entry) => entry.score === 17);
    })()`);
    const controlsFit = view.controls.length >= 2 && view.controls.every((rect) => inside(rect, view.vw, view.vh) && !overlaps(rect, view.video));
    note({
      name: `save-reload-${viewport.name}`,
      pass: stored && view.text.includes("17 juggles") && controlsFit && view.vw === viewport.width && view.vh === viewport.height,
      loadMs,
      vw: view.vw,
      vh: view.vh,
      controls: view.controls,
      video: view.video,
      file: await shot(send, path.join(outDir, `reload-${viewport.name}.png`)),
    });

    const repsMs = await openHash(send, reps);
    await waitFor(send, `[...document.querySelectorAll("button")].some((button) => button.textContent.includes("SAVE SCORE"))`);
    view = await evaluate(send, measureExpression);
    const repsFit = view.controls.length >= 2 && view.controls.every((rect) => inside(rect, view.vw, view.vh) && !overlaps(rect, view.video));
    const absent = !view.text.includes("Do it now") && !view.text.includes("Mode");
    note({
      name: `reps-layout-${viewport.name}`,
      pass: repsFit && absent,
      repsMs,
      controls: view.controls,
      video: view.video,
      file: await shot(send, path.join(outDir, `drill-${viewport.name}.png`)),
    });
  }

  await send("Emulation.setDeviceMetricsOverride", {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
  });
  await openHash(send, warmup);
  await evaluate(send, `[...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "See all scores").click()`);
  await waitFor(send, `location.hash.startsWith("#/progress/")`);
  view = await evaluate(send, measureExpression);
  note({
    name: "see-all-scores",
    pass: view.hash === "#/progress/warmup-juggling" && view.text.includes("17 juggles"),
    file: await shot(send, path.join(outDir, "drill-progress.png")),
  });

  await openHash(send, blankVideo);
  view = await evaluate(send, measureExpression);
  note({
    name: "null-video",
    pass: view.play === 0 && view.text.includes("Video coming soon") && !view.text.includes("DEMO Video"),
    file: await shot(send, path.join(outDir, "no-dead-rows.png")),
  });

  await openHash(send, "/#/day/day1");
  view = await evaluate(send, measureExpression);
  note({
    name: "session-list",
    pass: !view.text.includes("DEMO Video") && !view.text.includes("Beginner Video"),
  });

  const countEntries = async () => evaluate(send, `(() => {
    const raw = JSON.parse(localStorage.getItem("soccer-training-v1") || "{}");
    return Object.values(raw).reduce((sum, entries) => sum + (Array.isArray(entries) ? entries.length : 0), 0);
  })()`);
  const clickText = async (label) => evaluate(send, `(() => {
    const button = [...document.querySelectorAll("button")].find((node) => node.textContent.trim() === ${JSON.stringify(label)});
    if (!button) return false;
    button.click();
    return true;
  })()`);

  await clearBoard(send);
  await openHash(send, warmup);
  await waitFor(send, `document.querySelector("[data-score-input]")`);
  const beforeLeave = await countEntries();
  await clickText("START TIMER");
  await clickText("Train");
  await waitFor(send, `document.querySelector(".hero")`);
  await evaluate(send, `location.hash = "#/drill/warmup-juggling"`);
  await waitFor(send, `document.querySelector("[data-score-input]")`);
  view = await evaluate(send, measureExpression);
  const startLabel = await evaluate(send, `[...document.querySelectorAll("button")].some((node) => node.textContent.trim() === "START TIMER") && ![...document.querySelectorAll("button")].some((node) => node.textContent.trim() === "PAUSE TIMER")`);
  note({
    name: "timer-leave",
    pass: startLabel && await countEntries() === beforeLeave,
    file: await shot(send, path.join(outDir, "timer-leave.png")),
  });

  await evaluate(send, `document.querySelector("[data-score-input]").value = "12"`);
  await clickText("START TIMER");
  const draft = await evaluate(send, `document.querySelector("[data-score-input]").value`);
  note({
    name: "draft-score",
    pass: draft === "12",
    file: await shot(send, path.join(outDir, "draft-score.png")),
  });

  await evaluate(send, `document.querySelector("[data-score-input]").value = ""`);
  const oneRow = `(() => {
    const panel = document.querySelector(".timer-panel");
    const dock = document.querySelector(".dock");
    if (!panel || !dock || panel.querySelector(".is-alert")) return { pass: false };
    const shown = (el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return style.display !== "none" && rect.width > 0 && rect.height > 0;
    };
    const boxes = (nodes) => [...nodes].filter(shown).map((el) => el.getBoundingClientRect());
    const row = (rects) => {
      if (rects.length < 2) return false;
      const top = Math.min(...rects.map((rect) => rect.top));
      const bottom = Math.max(...rects.map((rect) => rect.bottom));
      const tallest = Math.max(...rects.map((rect) => rect.height));
      return bottom - top <= tallest + 2;
    };
    const panelBoxes = boxes(panel.children);
    const dockBoxes = boxes(dock.children);
    return { pass: row(panelBoxes) && row(dockBoxes), panel: panelBoxes.length, dock: dockBoxes.length };
  })()`;
  for (const viewport of [
    { name: "390x844", width: 390, height: 844 },
    { name: "390x664", width: 390, height: 664 },
  ]) {
    await send("Emulation.setDeviceMetricsOverride", {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await evaluate(send, `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    const dockRow = await evaluate(send, oneRow);
    note({
      name: `dock-row-${viewport.name}`,
      pass: dockRow.pass === true,
      panel: dockRow.panel,
      dock: dockRow.dock,
      file: await shot(send, path.join(outDir, `dock-row-${viewport.name}.png`)),
    });
  }
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
  });
  const beforeEmpty = await countEntries();
  await clickText("SAVE SCORE");
  view = await evaluate(send, measureExpression);
  note({
    name: "empty-save",
    pass: view.text.includes("Enter a score to save.") && await countEntries() === beforeEmpty,
    file: await shot(send, path.join(outDir, "empty-save.png")),
  });

  const alertVisible = `(() => {
    const alert = document.querySelector(".timer-panel .sub.is-alert");
    const panel = document.querySelector(".timer-panel");
    if (!alert || !panel) return { pass: false };
    const text = (alert.textContent || "").trim();
    const clip = panel.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(alert);
    const rects = [...range.getClientRects()].map((rect) => ({
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    }));
    const pass = text === "Enter a score to save." && rects.length > 0 && rects.every((rect) => (
      rect.width > 0
      && rect.height > 0
      && rect.left >= clip.left - 1
      && rect.right <= clip.right + 1
      && rect.top >= clip.top - 1
      && rect.bottom <= clip.bottom + 1
      && rect.right <= innerWidth + 1
      && rect.bottom <= innerHeight + 1
    ));
    return { pass, text, rects };
  })()`;
  for (const viewport of [
    { name: "390x844", width: 390, height: 844 },
    { name: "390x664", width: 390, height: 664 },
  ]) {
    await send("Emulation.setDeviceMetricsOverride", {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await evaluate(send, `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    const fit = await evaluate(send, alertVisible);
    note({
      name: `score-alert-${viewport.name}`,
      pass: fit.pass === true,
      text: fit.text,
      file: await shot(send, path.join(outDir, `alert-${viewport.name}.png`)),
    });
  }
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
  });

  await evaluate(send, `document.querySelector("[data-score-input]").value = "0"`);
  await clickText("SAVE SCORE");
  await evaluate(send, `document.querySelector("[data-score-input]").value = "-3"`);
  await clickText("SAVE SCORE");
  view = await evaluate(send, measureExpression);
  note({
    name: "reject-score",
    pass: view.text.includes("Enter a score to save.") && await countEntries() === beforeEmpty && !view.text.includes("0 juggles"),
    file: await shot(send, path.join(outDir, "reject-score.png")),
  });

  await send("Page.reload", { ignoreCache: true });
  await waitFor(send, `document.querySelector("[data-score-input]")`);
  await evaluate(send, `localStorage.clear()`);
  await send("Page.reload", { ignoreCache: true });
  await waitFor(send, `document.querySelector("[data-score-input]")`);
  const beforeDuplicate = await countEntries();
  await evaluate(send, `document.querySelector("[data-score-input]").value = "9"`);
  await clickText("SAVE SCORE");
  const clearedScore = await evaluate(send, `document.querySelector("[data-score-input]").value`);
  const afterFirst = await countEntries();
  await clickText("SAVE SCORE");
  view = await evaluate(send, measureExpression);
  note({
    name: "score-cleared",
    pass: clearedScore === "" && afterFirst === beforeDuplicate + 1 && await countEntries() === afterFirst && view.text.includes("Enter a score to save.") && view.text.includes("9 juggles"),
    file: await shot(send, path.join(outDir, "score-cleared.png")),
  });

  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await openHash(send, "/#/drill/day2-sole-touch-box-one-foot");
  await waitFor(send, `document.body.innerText.includes("Set 1 of 3")`);
  const plusDisabled = await evaluate(send, `(() => {
    const button = [...document.querySelectorAll("button")].find((node) => node.textContent.trim() === "ADD 1 GOOD REP");
    return Boolean(button && button.disabled);
  })()`);
  await clickText("ADD 1 GOOD REP");
  let count = await evaluate(send, `document.querySelector(".big-count").textContent`);
  note({
    name: "rep-before-start",
    pass: count === "0" && plusDisabled,
    file: await shot(send, path.join(outDir, "rep-before-start.png")),
  });
  await clickText("START");
  await clickText("ADD 1 GOOD REP");
  await clickText("SAVE SCORE");
  view = await evaluate(send, measureExpression);
  count = await evaluate(send, `document.querySelector(".big-count").textContent`);
  note({
    name: "set-advance",
    pass: view.text.includes("Set 2 of 3") && count === "0",
    file: await shot(send, path.join(outDir, "set-advance.png")),
  });

  await openHash(send, "/#/drill/day1-inside-outside-one-foot-dribbling");
  await waitFor(send, `document.body.innerText.includes("START REP")`);
  await clickText("START REP");
  const saveWhileRunning = await evaluate(send, `(() => {
    const save = [...document.querySelectorAll("button")].find((node) => node.textContent.trim() === "SAVE DRILL");
    return Boolean(save && save.disabled);
  })()`);
  await clickText("STOP REP");
  for (let rep = 1; rep < 5; rep += 1) {
    await clickText("START NEXT REP");
    await clickText("STOP REP");
  }
  const laps = await evaluate(send, `document.querySelectorAll(".set-dot.on").length`);
  const sixthDisabled = await evaluate(send, `(() => {
    const button = [...document.querySelectorAll("button")].find((node) => node.textContent.trim() === "START NEXT REP");
    return Boolean(button && button.disabled);
  })()`);
  note({
    name: "speed-limit",
    pass: laps === 5 && sixthDisabled && saveWhileRunning,
    file: await shot(send, path.join(outDir, "speed-limit.png")),
  });

  await clearBoard(send);
  await openHash(send, warmup);
  await evaluate(send, `document.querySelector("[data-score-input]").value = "21"`);
  await clickText("SAVE SCORE");
  await clickText("START TIMER");
  const toasts = await evaluate(send, `document.querySelectorAll(".pr-toast").length`);
  note({
    name: "one-toast",
    pass: toasts === 1,
    file: await shot(send, path.join(outDir, "one-toast.png")),
  });

  await evaluate(send, `localStorage.setItem("soccer-training-v1", "null")`);
  await send("Page.reload", { ignoreCache: true });
  await waitFor(send, `document.querySelector(".drill-screen, .hero")`, 30000);
  let bad = await evaluate(send, `document.body.innerText`);
  await evaluate(send, `localStorage.setItem("soccer-training-v1", JSON.stringify({ "warmup-juggling": { score: 1 } }))`);
  await send("Page.reload", { ignoreCache: true });
  await waitFor(send, `document.querySelector(".drill-screen, .hero")`, 30000);
  bad += await evaluate(send, `document.body.innerText`);
  note({
    name: "bad-cache",
    pass: !bad.includes("Could not load drills."),
    file: await shot(send, path.join(outDir, "bad-cache.png")),
  });

  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await clearBoard(send);
  await openHash(send, warmup);
  await evaluate(send, `document.querySelector("[data-score-input]").value = "17"`);
  await clickText("SAVE SCORE");
  await evaluate(send, `location.hash = "#/progress"`);
  await waitFor(send, `document.querySelector(".progress-view")`);
  view = await evaluate(send, measureExpression);
  const stacked = await evaluate(send, `(() => {
    const stats = [...document.querySelectorAll(".progress-stats .stat")].map((node) => node.getBoundingClientRect().top);
    return stats.length >= 2 && stats[1] > stats[0] + 8;
  })()`);
  const heading = await evaluate(send, `document.querySelector("h1")?.textContent || ""`);
  const esm = await evaluate(send, `performance.getEntriesByType("resource").some((entry) => entry.name.includes("esm.sh"))`);
  note({
    name: "progress-copy",
    pass: heading === "Progress" && !view.text.includes("Your saves") && !view.text.includes("Practice log") && view.text.includes("saves this week") && view.text.includes("17 juggles") && stacked && !esm && view.tabs.some((tab) => tab.text === "Progress"),
    file: await shot(send, path.join(outDir, "progress-phone.png")),
  });

  await evaluate(send, `location.hash = "#/nope"`);
  await waitFor(send, `location.hash === "#/"`);
  view = await evaluate(send, measureExpression);
  note({
    name: "odd-hash",
    pass: view.hash === "#/" && /next up/i.test(view.text),
    file: await shot(send, path.join(outDir, "odd-hash.png")),
  });

  await evaluate(send, `location.hash = "#/day/not-a-day"`);
  await waitFor(send, `location.hash === "#/"`);
  const dayTitle = await evaluate(send, `document.querySelector(".day-view h1")?.textContent || ""`);
  note({
    name: "bad-day",
    pass: dayTitle === "",
    file: await shot(send, path.join(outDir, "bad-day.png")),
  });

  await openHash(send, warmup);
  await clickText("Beginner");
  let src = await evaluate(send, `document.querySelector(".video-frame video")?.getAttribute("src") || ""`);
  const beginnerOn = await evaluate(send, `document.querySelector("[data-video='FreestyleBoxBeginner']")?.classList.contains("is-on")`);
  const beginner = src.includes("FreestyleBoxBeginner") && beginnerOn;
  await clickText("Beginner");
  src = await evaluate(send, `document.querySelector(".video-frame video")?.getAttribute("src") || ""`);
  note({
    name: "beginner-video",
    pass: beginner && src.includes("FreestyleBox.mp4") && !src.includes("Beginner"),
    file: await shot(send, path.join(outDir, "beginner-video.png")),
  });

  client.ws.close();
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  chrome.kill("SIGKILL");
  writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
  await delay(300);
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch (error) {
    console.error(error);
  }
}

if (failed) process.exit(1);
console.log("ok");
