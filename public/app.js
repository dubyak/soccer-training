const app = document.getElementById("app");
const STORAGE_KEY = "soccer-training-v1";

const DAY_META = {
  warmup: { label: "Warm-Up", emoji: "🤹", theme: "sun" },
  day1: { label: "Day 1", emoji: "🌈", theme: "coral" },
  day2: { label: "Day 2", emoji: "🌊", theme: "teal" },
  day3: { label: "Day 3", emoji: "🌟", theme: "lav" },
};

const state = {
  drills: [],
  records: loadRecords(),
  route: parseRoute(),
  toast: null,
  ui: {
    drillTab: "practice",
    activeDrillId: null,
  },
  timer: {
    intervalId: null,
    startedAt: null,
    elapsedMs: 0,
    remainingSec: 0,
    repIndex: 0,
    count: 0,
    running: false,
    mode: null,
  },
};

window.addEventListener("hashchange", () => {
  stopTimer();
  state.route = parseRoute();
  render();
});

init().catch((error) => {
  app.innerHTML = `<div class="page"><div class="stickerbox" style="padding:24px">Could not load drills.<br><small>${escapeHtml(error.message)}</small></div></div>`;
});

async function init() {
  const response = await fetch("/drills.json");
  const payload = await response.json();
  state.drills = normalizeDrills(payload.drills || []);
  render();
}

function normalizeDrills(drills) {
  return drills
    .filter((drill) => !["DEMO Video:", "Beginner Video:"].includes(drill.name))
    .map((drill, index) => {
      const copy = { ...drill, sortOrder: index };
      if (copy.day === "day2" && copy.section.startsWith("Track your speed")) {
        copy.section = "Dribbling";
        copy.kind = "speed";
        copy.reps = 5;
        copy.trackAs = "seconds";
        copy.trackLabel = "sec";
      }
      if (copy.day === "day3" && copy.name.startsWith("CHOOSE 2 Other")) {
        copy.notes = [
          "Pick any 2 favorite turns or touches and try to beat your best score.",
          "Use the same wall/rebounder setup from the other first-touch drills.",
        ];
      }
      copy.videoFile = copy.video ? `/videos/${copy.video}.mp4` : null;
      copy.hasVideo = copy.video ? true : false;
      copy.section = cleanSection(copy.section);
      return copy;
    });
}

function cleanSection(section) {
  if (section.startsWith("Track your speed")) {
    return "Dribbling";
  }
  return section;
}

function parseRoute() {
  const hash = window.location.hash.replace(/^#\/?/, "");
  const [view = "", value = ""] = hash.split("/");
  if (view === "day" && value) return { view: "day", day: value };
  if (view === "drill" && value) return { view: "drill", id: decodeURIComponent(value) };
  if (view === "progress") return { view: "progress" };
  return { view: "home" };
}

const SCROLL_ANCHORS = [".drill-view", ".practice-pane", ".scroll", ".date-groups"];

function routeKey() {
  const route = state.route;
  return `${route.view}:${route.day || route.id || ""}`;
}

function readScroll() {
  const saved = {};
  for (const selector of SCROLL_ANCHORS) {
    const node = document.querySelector(selector);
    if (node) saved[selector] = node.scrollTop;
  }
  return saved;
}

function restoreScroll(saved) {
  for (const [selector, top] of Object.entries(saved)) {
    const node = document.querySelector(selector);
    if (node) node.scrollTop = top;
  }
}

function mediaPath(video) {
  const raw = video.currentSrc || video.getAttribute("src") || "";
  try {
    return new URL(raw, window.location.href).pathname;
  } catch {
    return raw;
  }
}

function takePlayingVideo(sameScreen) {
  if (!sameScreen) return null;
  const video = document.querySelector(".video-frame video");
  if (!video) return null;
  const kept = {
    node: video,
    path: mediaPath(video),
    playing: !video.paused && !video.ended,
  };
  video.remove();
  return kept;
}

function restorePlayingVideo(kept) {
  if (!kept) return;
  const fresh = document.querySelector(".video-frame video");
  if (!fresh || mediaPath(fresh) !== kept.path) return;
  fresh.replaceWith(kept.node);
  if (kept.playing) kept.node.play().catch(() => {});
}

function render() {
  const scroll = readScroll();
  const sameScreen = routeKey() === state.ui.renderedRoute;
  const keptVideo = takePlayingVideo(sameScreen);

  if (!state.drills.length) {
    app.innerHTML = `<div class="page"><div class="stickerbox" style="padding:24px">Loading drills…</div></div>`;
    return;
  }

  if (state.route.view === "day") {
    renderDay(state.route.day);
  } else if (state.route.view === "drill") {
    renderDrill(state.route.id);
  } else if (state.route.view === "progress") {
    renderProgress();
  } else {
    renderHome();
  }

  // innerHTML rebuilds the scroller and the video element.
  if (sameScreen) restoreScroll(scroll);
  restorePlayingVideo(keptVideo);
  state.ui.renderedRoute = routeKey();

  if (state.toast) {
    const toast = document.createElement("div");
    toast.className = "pr-toast";
    toast.textContent = state.toast;
    document.body.appendChild(toast);
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      state.toast = null;
      toast.remove();
    }, 2200);
  }
}

function renderHome() {
  const warmup = state.drills.find((drill) => drill.day === "warmup");
  const streak = computeStreak();
  const totalTried = state.drills.filter((drill) => getEntries(drill.id).length).length;
  const recentEntries = getAllEntries().slice(0, 6);
  const days = ["day1", "day2", "day3"].map((dayKey) => {
    const drills = state.drills.filter((drill) => drill.day === dayKey);
    const done = drills.filter((drill) => getEntries(drill.id).length).length;
    return `
      <button class="day" data-nav="#/day/${dayKey}">
        <div class="num">${DAY_META[dayKey].label}</div>
        <div class="name">${DAY_META[dayKey].emoji} ${sectionTagline(dayKey)}</div>
        <div class="desc">${daySummary(dayKey)}</div>
        <div class="count">${done} of ${drills.length} drills tried</div>
        <div class="cta">Open day</div>
      </button>
    `;
  }).join("");

  app.innerHTML = `
    <main class="page home">
      ${renderAppBar("home", "Training Board")}
      <div class="home-layout">
        <section class="home-main">
          <div class="head shell-card">
            <div>
              <h1>Soccer Training</h1>
              <div class="greet">Pick a day, watch the demo, save the score, and keep practice moving.</div>
            </div>
            <div class="streak">🔥 ${streak} day streak</div>
          </div>
          <button class="warmup" data-nav="#/drill/${warmup.id}">
            <div>
              <div class="k">Start here every day</div>
              <div class="n">${warmup.emoji} ${warmup.name}</div>
              <div class="b">${bestLabel(warmup)} • video + timer + score</div>
            </div>
            <div class="cta">Start warm-up</div>
          </button>
          <div class="days">${days}</div>
        </section>
        <aside class="home-side">
          <div class="stats">
            <div class="stat shell-card">
              <div class="stat-k">Today&apos;s start</div>
              <div class="stat-v">${warmup.emoji} Warm-Up</div>
              <div class="stat-b">${bestLabel(warmup)}</div>
            </div>
            <div class="stat shell-card">
              <div class="stat-k">Progress</div>
              <div class="stat-v">${getAllEntries().length}</div>
              <div class="stat-b">${totalTried} drills logged so far</div>
            </div>
            <div class="stat shell-card">
              <div class="stat-k">This week</div>
              <div class="stat-v">${entriesThisWeek()}</div>
              <div class="stat-b">practice saves this week</div>
            </div>
          </div>
          <div class="shell-card recent-block">
            <div class="section-row">
              <div>
                <div class="section-k">Practice log</div>
                <div class="section-title">Recent saves</div>
              </div>
              <button class="ghost strong" data-nav="#/progress">View progress</button>
            </div>
            <div class="recent-list">
              ${recentEntries.length ? recentEntries.map(renderRecentEntry).join("") : `<div class="empty-state">Nothing logged yet. Save a drill and it will show up here.</div>`}
            </div>
          </div>
        </aside>
      </div>
    </main>
  `;
  bindNav();
}

function renderDay(dayKey) {
  const meta = DAY_META[dayKey] || DAY_META.day1;
  const drills = state.drills.filter((drill) => drill.day === dayKey);
  const grouped = groupBy(drills, (drill) => drill.section);
  const completed = drills.filter((drill) => getEntries(drill.id).length).length;

  app.innerHTML = `
    <main class="page day-view">
      ${renderAppBar("day", meta.label)}
      <div class="title-row shell-card">
        <div>
          <h1>${meta.emoji} ${meta.label}</h1>
          <div class="subhead">${daySummary(dayKey)}</div>
        </div>
        <div class="day-head-side">
          <div class="crumbs"><span class="day">${meta.label}</span><span>${completed} of ${drills.length} tried</span></div>
          <div class="day-pill">${drills.length} drills</div>
        </div>
      </div>
      <div class="scroll">
        ${Object.entries(grouped).map(([section, items]) => `
          <section class="sect">
            <div class="sect-hd">
              <div>
                <div>${section}</div>
                <div class="sect-copy">${sectionDescription(section)}</div>
              </div>
              <span class="count">${items.length}</span>
            </div>
            <div class="drills">
              ${items.map((drill) => renderDrillCard(drill)).join("")}
            </div>
          </section>
        `).join("")}
      </div>
    </main>
  `;
  bindNav();
}

function renderDrill(drillId) {
  const drill = state.drills.find((item) => item.id === drillId);
  if (!drill) {
    window.location.hash = "#/";
    return;
  }
  if (state.ui.activeDrillId !== drill.id) {
    state.ui.activeDrillId = drill.id;
    state.ui.drillTab = "practice";
  }
  const dayDrills = state.drills.filter((item) => item.day === drill.day);
  const drillIndex = dayDrills.findIndex((item) => item.id === drill.id);
  const best = getBest(drill);
  const timerState = ensureTimerState(drill);
  const previous = dayDrills[drillIndex - 1] || null;
  const next = dayDrills[drillIndex + 1] || null;
  const queue = dayDrills.filter((item) => item.id !== drill.id).slice(0, 6);
  const entries = getEntries(drill.id);
  const isPracticeTab = state.ui.drillTab === "practice";

  app.innerHTML = `
    <main class="page drill-view">
      ${renderAppBar("drill", DAY_META[drill.day].label)}
      <div class="top drill-grid">
        <section class="video-col">
          <div class="head-row">
            <div>
              <div class="crumbs"><span class="day">${DAY_META[drill.day].label}</span><span>${drill.section}</span><span>${drillIndex + 1} of ${dayDrills.length}</span></div>
              <h1><span class="em">${drill.emoji}</span>${drill.name}</h1>
              <div class="subhead">${drillSubtitle(drill)}</div>
            </div>
            <div class="coach-bubble">you got this</div>
          </div>
          <div class="video-frame ${drill.hasVideo ? "" : "no-video"}">
            ${drill.hasVideo ? `
              <video src="${drill.videoFile}" controls playsinline preload="metadata"></video>
            ` : `
              <div class="play">▶</div>
            `}
          </div>
          <div class="queue">
            <div class="lbl">up next →</div>
            <div class="list">
              ${queue.map((item) => `
                <button class="qcard ${getEntries(item.id).length ? "" : "next"}" data-nav="#/drill/${item.id}">
                  <div class="em">${item.emoji}</div>
                  <div>
                    <div class="n">${item.name}</div>
                    <div class="b">${bestLabel(item)}</div>
                  </div>
                </button>
              `).join("")}
            </div>
          </div>
        </section>
        <section class="ctrl shell-card">
          <div class="ctrl-top">
            <div class="nav-actions">
              <button class="back" data-nav="#/day/${drill.day}">← ${DAY_META[drill.day].label}</button>
              <button class="back" data-nav="#/">Home</button>
            </div>
            <div class="pager compact">
              ${previous ? `<button class="ghost" data-nav="#/drill/${previous.id}">← Previous</button>` : `<div></div>`}
              ${next ? `<button class="ghost strong" data-nav="#/drill/${next.id}">Next →</button>` : `<button class="ghost strong" data-nav="#/day/${drill.day}">Finish day</button>`}
            </div>
          </div>
          <div class="mini-stats">
            <div class="mini shell-card">
              <div class="mini-k">Best</div>
              <div class="mini-v">${best ? best.valueLabel : "Not yet"}</div>
            </div>
            <div class="mini shell-card">
              <div class="mini-k">Mode</div>
              <div class="mini-v">${drillKindLabel(drill)}</div>
            </div>
            <div class="mini shell-card">
              <div class="mini-k">Last saved</div>
              <div class="mini-v">${entries[entries.length - 1] ? formatShortDateTime(entries[entries.length - 1].createdAt) : "Not yet"}</div>
            </div>
          </div>
          <div class="tab-row">
            <button class="tab-btn ${isPracticeTab ? "is-active" : ""}" data-action="show-practice">Do it now</button>
            <button class="tab-btn ${!isPracticeTab ? "is-active" : ""}" data-action="show-history">History</button>
          </div>
          ${isPracticeTab ? `
            <div class="practice-pane">
              <div class="control-stack">
                ${renderPanel(drill, timerState, best)}
              </div>
              <div class="instr">
                <div class="k">What to do</div>
                <div class="instruction-list">
                  ${renderInstructionRows(drill)}
                </div>
                <div class="chips">
                  ${instructionChips(drill).map((chip) => `<span class="chip ${chip.className || ""}">${chip.label}</span>`).join("")}
                </div>
              </div>
            </div>
          ` : `
            ${renderProgressCard(drill, true)}
          `}
        </section>
      </div>
    </main>
  `;
  bindNav();
  bindDrillActions(drill);
}

function renderAppBar(activeView, contextLabel) {
  return `
    <header class="app-bar shell-card">
      <div class="brand-block">
        <div class="brand-k">Coach board</div>
        <div class="brand-title">Soccer Training</div>
      </div>
      <div class="app-bar-actions">
        <button class="app-tab ${activeView === "home" ? "is-active" : ""}" data-nav="#/">Home</button>
        <button class="app-tab ${activeView === "progress" ? "is-active" : ""}" data-nav="#/progress">Progress</button>
        <div class="context-chip">${escapeHtml(contextLabel)}</div>
      </div>
    </header>
  `;
}

function renderProgress() {
  const entries = getAllEntries();
  const groupedDays = groupBy(entries, (entry) => entry.createdAt.slice(0, 10));

  app.innerHTML = `
    <main class="page progress-view">
      ${renderAppBar("progress", "Progress")}
      <div class="title-row shell-card">
        <div>
          <h1>📈 Progress</h1>
          <div class="subhead">Every practice save is tracked with the drill, score, day, and time.</div>
        </div>
        <div class="day-head-side">
          <div class="crumbs"><span class="day">Progress</span><span>${entries.length} total saves</span></div>
        </div>
      </div>
      <div class="stats progress-stats">
        <div class="stat shell-card">
          <div class="stat-k">Total saves</div>
          <div class="stat-v">${entries.length}</div>
          <div class="stat-b">all practice logs on this iPad</div>
        </div>
        <div class="stat shell-card">
          <div class="stat-k">This week</div>
          <div class="stat-v">${entriesThisWeek()}</div>
          <div class="stat-b">practice saves in the last 7 days</div>
        </div>
        <div class="stat shell-card">
          <div class="stat-k">Latest practice</div>
          <div class="stat-v">${entries[0] ? formatDayLabel(entries[0].day) : "None yet"}</div>
          <div class="stat-b">${entries[0] ? formatShortDateTime(entries[0].createdAt) : "Save a drill to start"}</div>
        </div>
      </div>
      <div class="progress-layout">
        <section class="shell-card progress-card">
          <div class="section-k">Recent activity</div>
          <div class="section-title">Practice log</div>
          <div class="recent-list full">
            ${entries.length ? entries.slice(0, 24).map(renderRecentEntry).join("") : `<div class="empty-state">No practice saved yet.</div>`}
          </div>
        </section>
        <section class="shell-card progress-card">
          <div class="section-k">By day</div>
          <div class="section-title">Practice sessions by date</div>
          <div class="date-groups">
            ${entries.length ? Object.entries(groupedDays).slice(0, 10).map(([date, items]) => renderDateGroup(date, items)).join("") : `<div class="empty-state">No dates to show yet.</div>`}
          </div>
        </section>
      </div>
    </main>
  `;
  bindNav();
}

function renderDrillCard(drill) {
  const entries = getEntries(drill.id);
  const isDone = entries.length > 0;
  const best = bestLabel(drill);
  const classes = ["dcard"];
  if (isDone) classes.push("done");
  if (isPersonalRecordFresh(drill)) classes.push("pr");
  return `
    <button class="${classes.join(" ")}" data-nav="#/drill/${drill.id}">
      <div class="em">${drill.emoji}</div>
      <div class="info">
        <div class="n">${drill.name}</div>
        <div class="m">${drillKindLabel(drill)}</div>
        <div class="b">${best}</div>
      </div>
      <div class="go">${isDone ? "↺" : "▶"}</div>
    </button>
  `;
}

function renderPanel(drill, timerState, best) {
  const speedRep = Math.min((timerState.laps?.length || 0) + 1, drill.reps || 5);
  const repText = drill.kind === "speed"
    ? `Rep ${speedRep} of ${drill.reps || 5}`
    : drill.kind === "reps" && drill.sets
      ? `Set ${Math.min(timerState.repIndex + 1, drill.sets)} of ${drill.sets}`
      : drill.kind === "timer"
        ? formatClock(timerState.remainingSec || drill.durationSec || 0)
        : "";

  if (drill.kind === "speed") {
    const laps = timerState.laps || [];
    return `
      <div class="timer-panel">
        <div class="rep">${repText}</div>
        <div class="pr">${best ? `best ${best.valueLabel}` : "new drill ⭐"}</div>
        <div class="clock">${formatStopwatch(timerState.elapsedMs)}</div>
        <div class="sub">${laps.length ? `${laps.length} rep${laps.length === 1 ? "" : "s"} captured` : "Tap start, then stop after each clean run"}</div>
        <div class="set-strip">${Array.from({ length: drill.reps || 5 }, (_, index) => `<div class="set-dot ${index < laps.length ? "on" : index === laps.length ? "now" : ""}"></div>`).join("")}</div>
      </div>
      <div class="action-dock">
        <button class="btn-pop" data-action="speed-toggle">${timerState.running ? "STOP REP" : laps.length ? "START NEXT REP" : "START REP"} ⏱</button>
        <button class="btn-pop" data-action="speed-save" ${laps.length ? "" : "disabled"} style="${laps.length ? "" : "opacity:.45"}">SAVE DRILL ✅</button>
      </div>
    `;
  }

  if (drill.kind === "reps") {
    return `
      <div class="timer-panel">
        <div class="rep">${repText}</div>
        <div class="pr">${best ? `best ${best.valueLabel}` : "beat your best ⭐"}</div>
        <div class="clock">${formatClock(timerState.remainingSec)}</div>
        <div class="big-count">${timerState.count}</div>
        <div class="sub">${timerState.running ? "tap + every good rep" : "start the minute, then count reps"}</div>
      </div>
      <div class="action-dock">
        <button class="btn-pop" data-action="reps-toggle">${timerState.running ? "PAUSE" : timerState.startedAt ? "RESUME" : "START"} ▶</button>
        <button class="btn-pop" data-action="reps-plus">ADD 1 GOOD REP</button>
        <button class="btn-pop" data-action="reps-save" ${timerState.count ? "" : "disabled"} style="${timerState.count ? "" : "opacity:.45"}">SAVE SCORE ✅</button>
      </div>
    `;
  }

  return `
    <div class="timer-panel">
      <div class="rep">timer</div>
      <div class="pr">${best ? `best ${best.valueLabel}` : "track your score ⭐"}</div>
      <div class="clock">${formatClock(timerState.remainingSec)}</div>
      <div class="sub">Do the full warm-up, then enter the score</div>
    </div>
    <div class="action-dock">
      <button class="btn-pop" data-action="timer-toggle">${timerState.running ? "PAUSE TIMER" : "START TIMER"} ▶</button>
      <input class="count-input" data-score-input type="number" inputmode="numeric" min="0" placeholder="How many ${drill.trackLabel || "reps"}?">
      <button class="btn-pop" data-action="timer-save">SAVE SCORE ✅</button>
    </div>
  `;
}

function bindNav() {
  document.querySelectorAll("[data-nav]").forEach((node) => {
    node.addEventListener("click", () => {
      window.location.hash = node.getAttribute("data-nav");
    });
  });
}

function bindDrillActions(drill) {
  document.querySelectorAll("[data-action]").forEach((node) => {
    node.addEventListener("click", () => handleAction(drill, node.getAttribute("data-action")));
  });
}

function handleAction(drill, action) {
  const timer = ensureTimerState(drill);

  if (action === "show-practice") {
    state.ui.drillTab = "practice";
    render();
    return;
  }

  if (action === "show-history") {
    state.ui.drillTab = "history";
    render();
    return;
  }

  if (action === "speed-toggle") {
    if (timer.running) {
      pauseStopwatch();
      timer.laps = timer.laps || [];
      timer.laps.push(Number((timer.elapsedMs / 1000).toFixed(2)));
      timer.elapsedMs = 0;
      timer.startedAt = null;
      if (timer.laps.length >= (drill.reps || 5)) {
        timer.running = false;
      }
      render();
      return;
    }
    startStopwatch();
    render();
    return;
  }

  if (action === "speed-save") {
    const laps = timer.laps || [];
    if (!laps.length) return;
    const bestLap = Math.min(...laps);
    saveEntry(drill, {
      type: "speed",
      score: bestLap,
      valueLabel: `${bestLap.toFixed(2)} sec`,
      details: { laps },
    });
    resetTimerState(drill);
    render();
    return;
  }

  if (action === "reps-toggle") {
    if (timer.running) {
      stopTimer();
      timer.running = false;
    } else {
      startCountdown(drill, "reps");
    }
    render();
    return;
  }

  if (action === "reps-plus") {
    timer.count += 1;
    render();
    return;
  }

  if (action === "reps-save") {
    if (!timer.count) return;
    saveEntry(drill, {
      type: "count",
      score: timer.count,
      valueLabel: `${timer.count} ${drill.trackLabel || "reps"}`,
      details: { seconds: drill.durationSec || 60 },
    });
    resetTimerState(drill);
    render();
    return;
  }

  if (action === "timer-toggle") {
    if (timer.running) {
      stopTimer();
      timer.running = false;
    } else {
      startCountdown(drill, "timer");
    }
    render();
    return;
  }

  if (action === "timer-save") {
    const input = document.querySelector("[data-score-input]");
    const value = Number(input?.value || 0);
    if (!Number.isFinite(value) || value <= 0) return;
    saveEntry(drill, {
      type: "count",
      score: value,
      valueLabel: `${value} ${drill.trackLabel || "reps"}`,
      details: { seconds: drill.durationSec || 0 },
    });
    resetTimerState(drill);
    render();
  }
}

function startStopwatch() {
  stopTimer();
  const timer = state.timer;
  timer.running = true;
  timer.mode = "speed";
  timer.startedAt = Date.now();
  timer.intervalId = window.setInterval(() => {
    timer.elapsedMs = Date.now() - timer.startedAt;
    updateClockOnly();
  }, 33);
}

function pauseStopwatch() {
  stopTimer();
  state.timer.running = false;
}

function startCountdown(drill, mode) {
  stopTimer();
  const timer = state.timer;
  timer.running = true;
  timer.mode = mode;
  if (!timer.remainingSec) {
    timer.remainingSec = drill.durationSec || 60;
  }
  timer.startedAt = Date.now();
  const startRemaining = timer.remainingSec;
  timer.intervalId = window.setInterval(() => {
    const elapsed = Math.floor((Date.now() - timer.startedAt) / 1000);
    timer.remainingSec = Math.max(startRemaining - elapsed, 0);
    updateClockOnly();
    if (!timer.remainingSec) {
      stopTimer();
      timer.running = false;
      render();
    }
  }, 250);
}

function stopTimer() {
  if (state.timer.intervalId) {
    window.clearInterval(state.timer.intervalId);
    state.timer.intervalId = null;
  }
}

function updateClockOnly() {
  const clock = document.querySelector(".timer-panel .clock");
  const sub = document.querySelector(".timer-panel .sub");
  if (!clock) return;
  if (state.timer.mode === "speed") {
    clock.textContent = formatStopwatch(state.timer.elapsedMs);
  } else {
    clock.textContent = formatClock(state.timer.remainingSec);
    if (sub && state.timer.mode === "reps") {
      sub.textContent = state.timer.running ? "tap + every good rep" : "start the minute, then count reps";
    }
  }
}

function ensureTimerState(drill) {
  const timer = state.timer;
  if (timer.drillId !== drill.id) {
    resetTimerState(drill);
  }
  return state.timer;
}

function resetTimerState(drill) {
  stopTimer();
  state.timer = {
    drillId: drill.id,
    intervalId: null,
    startedAt: null,
    elapsedMs: 0,
    remainingSec: drill.durationSec || 60,
    repIndex: 0,
    count: 0,
    running: false,
    mode: drill.kind,
    laps: [],
  };
}

function saveEntry(drill, entry) {
  const entries = getEntries(drill.id);
  const isPR = isPersonalBest(drill, entry.score, entries);
  const record = {
    ...entry,
    drillId: drill.id,
    drillName: drill.name,
    day: drill.day,
    dayLabel: DAY_META[drill.day]?.label || drill.day,
    section: drill.section,
    emoji: drill.emoji,
    createdAt: new Date().toISOString(),
  };
  state.records[drill.id] = [...entries, record].slice(-20);
  persistRecords();
  if (isPR) {
    state.toast = `New best! ${record.valueLabel} 🏆`;
  }
}

function loadRecords() {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function persistRecords() {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records));
}

function getEntries(drillId) {
  return state.records[drillId] || [];
}

function getBest(drill) {
  const entries = getEntries(drill.id);
  if (!entries.length) return null;
  const sorted = [...entries].sort((a, b) => isLowerBetter(drill) ? a.score - b.score : b.score - a.score);
  return sorted[0];
}

function bestLabel(drill) {
  const best = getBest(drill);
  return best ? `best ${best.valueLabel}` : "not tried";
}

function isLowerBetter(drill) {
  return drill.kind === "speed";
}

function isPersonalBest(drill, score, entries) {
  if (!entries.length) return true;
  const values = entries.map((entry) => entry.score);
  return isLowerBetter(drill) ? score < Math.min(...values) : score > Math.max(...values);
}

function isPersonalRecordFresh(drill) {
  const entries = getEntries(drill.id);
  if (!entries.length) return false;
  const latest = entries[entries.length - 1];
  const best = getBest(drill);
  return latest.createdAt === best?.createdAt;
}

function computeStreak() {
  const days = new Set(
    Object.values(state.records)
      .flat()
      .map((entry) => entry.createdAt.slice(0, 10)),
  );
  return days.size;
}

function getAllEntries() {
  return Object.values(state.records)
    .flat()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function entriesThisWeek() {
  const now = new Date();
  const cutoff = new Date(now);
  cutoff.setDate(now.getDate() - 7);
  return getAllEntries().filter((entry) => new Date(entry.createdAt) >= cutoff).length;
}

function instructionChips(drill) {
  const chips = [];
  if (drill.kind === "speed") chips.push({ label: `🔁 ${drill.reps || 5} reps` });
  if (drill.kind === "reps") chips.push({ label: `⏱ ${Math.round((drill.durationSec || 60) / 60)} min` });
  if (drill.kind === "timer") chips.push({ label: `⏱ ${Math.round((drill.durationSec || 600) / 60)} min` });
  drill.subNotes?.forEach((note) => {
    if (note.label) chips.push({ label: `💡 ${note.label}` });
  });
  const setupLine = drill.notes.find((note) => note.startsWith("Setup:"));
  if (setupLine) chips.push({ label: `🚧 ${trimPrefix(setupLine, "Setup:")}` });
  return chips.slice(0, 4);
}

function trimPrefix(text, prefix = "") {
  if (!prefix) {
    return text.replace(/^[A-Za-z ]+:\s*/, "");
  }
  return text.replace(prefix, "").trim();
}

function formatClock(totalSec) {
  const minutes = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const seconds = String(totalSec % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function formatStopwatch(ms) {
  const minutes = String(Math.floor(ms / 60000)).padStart(2, "0");
  const seconds = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
  const hundredths = String(Math.floor((ms % 1000) / 10)).padStart(2, "0");
  return `${minutes}:${seconds}.${hundredths}`;
}

function groupBy(items, getKey) {
  return items.reduce((groups, item) => {
    const key = getKey(item);
    groups[key] = groups[key] || [];
    groups[key].push(item);
    return groups;
  }, {});
}

function sectionTagline(dayKey) {
  if (dayKey === "day1") return "Dribbling + Turns";
  if (dayKey === "day2") return "Dribbling + Ball Mastery";
  return "Ball Mastery + First Touch";
}

function daySummary(dayKey) {
  if (dayKey === "day1") return "Tight touches, quick feet, and turning cleanly.";
  if (dayKey === "day2") return "Speed dribbling, ball control, and one-touch work.";
  return "Ball mastery, first touch, and finishing the cycle strong.";
}

function formatShortDateTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDateHeading(value) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(`${value}T12:00:00`));
}

function formatDayLabel(dayKey) {
  return DAY_META[dayKey]?.label || dayKey;
}

function sectionDescription(section) {
  if (section === "Dribbling") return "Move through the cones cleanly and fast.";
  if (section === "Ball Mastery") return "Stay sharp on the ball and count quality reps.";
  if (section === "First Touch" || section === "First Touch/Turns") return "Use the wall and turn with control.";
  return "Follow the demo, then log your best score.";
}

function drillKindLabel(drill) {
  if (drill.kind === "speed") return "Timed speed drill";
  if (drill.kind === "reps") return "1-minute rep drill";
  return "Warm-up timer";
}

function drillSubtitle(drill) {
  if (drill.kind === "speed") return "Run the pattern cleanly. Save your fastest rep.";
  if (drill.kind === "reps") return "Start the minute. Tap every quality rep.";
  return "Warm up first. Then save your best score.";
}

function renderInstructionRows(drill) {
  const setupLine = drill.notes.find((note) => note.startsWith("Setup:"));
  const timeLine = drill.notes.find((note) => note.startsWith("Time:"));
  const repLine = drill.notes.find((note) => note.startsWith("Repetitions:"));
  const goalLine = drill.notes.find((note) => !note.startsWith("Setup:") && !note.startsWith("Time:") && !note.startsWith("Repetitions:"));
  const rows = [
    setupLine ? { label: "Setup", value: trimPrefix(setupLine, "Setup:") } : null,
    timeLine ? { label: "Time", value: trimPrefix(timeLine, "Time:") } : null,
    repLine ? { label: "Reps", value: trimPrefix(repLine, "Repetitions:") } : null,
    goalLine ? { label: "Focus", value: trimPrefix(goalLine) } : null,
  ].filter(Boolean);

  return rows.map((row) => `
    <div class="instruction-row">
      <div class="instruction-label">${escapeHtml(row.label)}</div>
      <div class="instruction-copy">${escapeHtml(row.value)}</div>
    </div>
  `).join("");
}

function renderProgressCard(drill, embedded = false) {
  const entries = getEntries(drill.id).slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const chartEntries = entries.slice(0, 6).reverse();
  const chart = chartEntries.length ? renderTrendBars(drill, chartEntries) : `<div class="empty-state small">Save this drill a few times and the trend will show up here.</div>`;

  return `
    <div class="${embedded ? "trend-card embedded-card" : "shell-card trend-card"}">
      <div class="section-row">
        <div>
          <div class="section-k">Progress</div>
          <div class="section-title">How this drill is trending</div>
        </div>
        <button class="ghost" data-nav="#/progress">All logs</button>
      </div>
      <div class="trend-rail">
        ${chart}
      </div>
      <div class="history-list">
        ${entries.length ? entries.slice(0, 5).map((entry, index) => renderHistoryEntry(entry, index === 0)).join("") : `<div class="empty-state small">No saved practice yet.</div>`}
      </div>
    </div>
  `;
}

function renderTrendBars(drill, entries) {
  const values = entries.map((entry) => Number(entry.score));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, 1);

  return `
    <div class="trend-bars">
      ${entries.map((entry) => {
        const ratio = isLowerBetter(drill)
          ? (max - entry.score) / range
          : (entry.score - min) / range;
        const height = 28 + Math.round(ratio * 72);
        return `
          <div class="trend-col">
            <div class="trend-bar-wrap">
              <div class="trend-bar" style="height:${height}px"></div>
            </div>
            <div class="trend-score">${escapeHtml(entry.valueLabel)}</div>
            <div class="trend-date">${escapeHtml(formatShortDateTime(entry.createdAt))}</div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderHistoryEntry(entry, isLatest) {
  return `
    <div class="history-entry">
      <div>
        <div class="history-title">${isLatest ? "Latest save" : "Saved practice"}</div>
        <div class="history-meta">${escapeHtml(formatShortDateTime(entry.createdAt))} • ${escapeHtml(entry.dayLabel || formatDayLabel(entry.day))}</div>
      </div>
      <div class="history-score">${escapeHtml(entry.valueLabel)}</div>
    </div>
  `;
}

function renderRecentEntry(entry) {
  return `
    <div class="recent-entry">
      <div class="recent-emoji">${escapeHtml(entry.emoji || "⚽")}</div>
      <div class="recent-copy">
        <div class="recent-title">${escapeHtml(entry.drillName || "Practice")}</div>
        <div class="recent-meta">${escapeHtml(entry.dayLabel || formatDayLabel(entry.day))} • ${escapeHtml(entry.section || "")} • ${escapeHtml(formatShortDateTime(entry.createdAt))}</div>
      </div>
      <div class="recent-score">${escapeHtml(entry.valueLabel)}</div>
    </div>
  `;
}

function renderDateGroup(date, items) {
  return `
    <div class="date-group">
      <div class="date-head">${escapeHtml(formatDateHeading(date))}<span>${items.length} save${items.length === 1 ? "" : "s"}</span></div>
      <div class="date-items">
        ${items.slice(0, 6).map(renderRecentEntry).join("")}
      </div>
    </div>
  `;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
