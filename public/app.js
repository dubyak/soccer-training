import * as account from "/account.js?v=__ASSET__";
import { videos as videoConfig } from "/config.js?v=__ASSET__";
import {
  mergeByClientId,
  afterHashChange,
  afterSetSave,
  allowRepIncrement,
  allowSpeedStart,
  chooseSessionKey,
  countsThisWeek,
  freshTimer,
  movedCopy,
  nextClip,
  parseCache,
  readHeldRecords,
  recordsToStore,
  storeHeldRecords,
  scoreDecision,
  scoreFieldAfterSave,
  showTeamForms,
  speedSaveEnabled,
  TABS,
  parseHash,
  progressTitle,
} from "/rules.js?v=__ASSET__";

const app = document.getElementById("app");
const STORAGE_KEY = "soccer-training-v1";
const CACHE_CAP = 20;

const DAY_META = {
  warmup: { label: "Warm-up", emoji: "🤹", theme: "sun" },
  day1: { label: "Session 1", emoji: "🌈", theme: "coral" },
  day2: { label: "Session 2", emoji: "🌊", theme: "teal" },
  day3: { label: "Session 3", emoji: "🌟", theme: "lav" },
};

const state = {
  drills: [],
  records: {},
  player: null,
  route: parseHash(window.location.hash),
  toast: null,
  remote: emptyRemote(),
  ui: {
    activeDrillId: null,
    formError: null,
    photoStatus: null,
    teamEditor: false,
    movedNotice: null,
    scoreError: null,
    storageError: null,
  },
  timer: freshTimer({ id: "", durationSec: 60, kind: "timer", video: "" }),
};

let ready = false;

function commitRoute() {
  const route = parseHash(window.location.hash);
  if (route.redirect && window.location.hash !== route.redirect) {
    if (route.moved) state.ui.movedNotice = movedCopy(route.moved);
    window.location.hash = route.redirect;
    return false;
  }
  state.route = route;
  return true;
}

window.addEventListener("hashchange", () => {
  stopTimer();
  state.timer = afterHashChange(state.timer) || state.timer;
  state.timer.running = state.timer.phase === "running";
  if (!commitRoute() || !ready) return;
  if (state.route.name !== "me") state.ui.movedNotice = null;
  state.ui.formError = null;
  state.ui.photoStatus = null;
  state.ui.scoreError = null;
  render();
  loadRouteData();
});

init().catch((error) => {
  app.innerHTML = `<div class="page"><div class="stickerbox" style="padding:24px">Could not load drills.<br><small>${escapeHtml(error.message)}</small></div></div>`;
});

async function init() {
  const response = await fetch("/drills.json");
  const payload = await response.json();
  state.drills = normalizeDrills(payload.drills || []);
  state.player = await account.currentPlayer().catch(() => null);
  account.watchAuth(async () => {
    const next = await account.currentPlayer().catch(() => null);
    if ((next?.id || null) === (state.player?.id || null)) return;
    state.player = next;
    state.remote = emptyRemote();
    state.ui.teamEditor = false;
    await loadRecords();
    if (state.route.name === "me") loadRouteData();
    else render();
  });
  commitRoute();
  ready = true;
  await loadRecords();
  loadRouteData();
}

function normalizeDrills(drills) {
  return drills.map((drill, index) => {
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
      copy.videoFile = copy.video ? videoUrl(copy.video) : null;
      copy.hasVideo = Boolean(copy.videoFile);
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

const SCREENS = {
  train: () => renderHome(),
  day: (route) => renderDay(route.day),
  drill: (route) => renderDrill(route.id),
  progress: () => renderProgress(),
  drillProgress: (route) => renderProgress(route.id),
  me: () => renderMe(),
};

function emptyRemote() {
  return {
    team: { status: "idle", value: null, error: null },
    leaderboard: { status: "idle", value: [], error: null },
  };
}

async function loadRouteData() {
  if (state.route.name !== "me" || !state.player) return;
  const teamSlot = state.remote.team;
  const boardSlot = state.remote.leaderboard;
  if (teamSlot.status !== "ready") teamSlot.status = "loading";
  if (boardSlot.status !== "ready") boardSlot.status = "loading";
  render();
  const [teamResult, boardResult] = await Promise.allSettled([account.myTeam(), account.leaderboard()]);
  state.remote.team = teamResult.status === "fulfilled"
    ? { status: "ready", value: teamResult.value, error: null }
    : { status: "error", value: null, error: teamResult.reason?.message || "Could not load your team." };
  state.remote.leaderboard = boardResult.status === "fulfilled"
    ? { status: "ready", value: boardResult.value, error: null }
    : { status: "error", value: [], error: boardResult.reason?.message || "Could not load the leaderboard." };
  render();
}

const SCROLL_ANCHORS = [".drill-scroll", ".scroll", ".recent-list"];

function routeKey() {
  const route = state.route;
  return `${route.name}:${route.day || route.id || ""}`;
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

function readFields() {
  return Array.from(document.querySelectorAll("form[data-form] input"), (input) => [input.form.dataset.form, input.name, input.value]);
}

function restoreFields(saved) {
  for (const [form, name, value] of saved) {
    const input = document.querySelector(`form[data-form="${form}"] input[name="${name}"]`);
    if (input) input.value = value;
  }
}

// Drill videos are not bundled with this repo. Set videos.baseUrl in config.js
// to a folder or bucket that serves <clip name>.mp4 to turn them on.
function videoUrl(clip) {
  const base = String(videoConfig?.baseUrl || "").replace(/\/+$/, "");
  return clip && base ? `${base}/${encodeURIComponent(clip)}.mp4` : "";
}

function renderVideo(clip) {
  if (!clip) return `<span class="soon">Video coming soon</span>`;
  const src = videoUrl(clip);
  if (!src) {
    return `<div class="video-placeholder" role="img" aria-label="Drill video placeholder"><span class="pitch-lines" aria-hidden="true"></span><span class="ball" aria-hidden="true">⚽</span><span class="ph-title">Drill video</span><span class="ph-note">Not included in this copy</span></div>`;
  }
  return `<video src="${escapeHtml(src)}" controls playsinline preload="metadata"></video>`;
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
  const scoreInput = document.querySelector("[data-score-input]");
  if (scoreInput) state.timer.draftScore = scoreInput.value;
  const scroll = readScroll();
  const fields = readFields();
  const sameScreen = routeKey() === state.ui.renderedRoute;
  const keptVideo = takePlayingVideo(sameScreen);

  if (!state.drills.length) {
    app.innerHTML = `<div class="page"><div class="stickerbox" style="padding:24px">Loading drills…</div></div>`;
    return;
  }

  SCREENS[state.route.name](state.route);

  if (sameScreen) {
    restoreScroll(scroll);
    restoreFields(fields);
  }
  restorePlayingVideo(keptVideo);
  state.ui.renderedRoute = routeKey();

  if (state.toast && state.route.name !== "drill") {
    state.toast = null;
    window.clearTimeout(state.toastTimer);
  }
  document.querySelectorAll(".pr-toast").forEach((node) => node.remove());
  document.querySelectorAll(".storage-error").forEach((node) => node.remove());
  if (state.ui.storageError) {
    const note = document.createElement("div");
    note.className = "storage-error";
    note.setAttribute("role", "alert");
    note.textContent = state.ui.storageError;
    document.body.appendChild(note);
  }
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

const SESSION_KEYS = ["day1", "day2", "day3"];

function nextSessionKey() {
  return chooseSessionKey(getAllEntries(), state.drills, new Date());
}

function savedToday(drill) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return getEntries(drill.id).some((entry) => new Date(entry.createdAt) >= start);
}

function nextUpDrill() {
  const warmup = state.drills.find((drill) => drill.day === "warmup");
  if (warmup && !savedToday(warmup)) return warmup;
  const session = state.drills.filter((drill) => drill.day === nextSessionKey());
  return session.find((drill) => !savedToday(drill)) || session[0] || warmup;
}

function renderHome() {
  const hero = nextUpDrill();
  const recentEntries = getAllEntries().slice(0, 3);
  app.innerHTML = `
    <main class="page home">
      ${renderAppBar("train")}
      <button class="hero" data-nav="#/drill/${hero.id}">
        <div>
          <div class="k">Next up</div>
          <div class="n">${escapeHtml(hero.name)}</div>
          <div class="b">${escapeHtml(DAY_META[hero.day].label)}${bestLabel(hero) ? ` · ${bestLabel(hero)}` : ""}</div>
        </div>
        <span class="cta">Start</span>
      </button>
      <div class="session-list">
        ${SESSION_KEYS.map((key) => `
          <button class="session ${key}" data-nav="#/day/${key}">
            <span>${escapeHtml(DAY_META[key].label)}</span>
            <strong>${escapeHtml(sectionTagline(key))}</strong>
            <em>${state.drills.filter((drill) => drill.day === key).length} drills</em>
          </button>`).join("")}
      </div>
      <section class="shell-card recent-block">
        <div class="section-row">
          <div class="section-title">Recent saves</div>
          <button class="ghost" data-nav="#/progress">Progress</button>
        </div>
        <div class="recent-list">${recentEntries.length ? recentEntries.map(renderRecentEntry).join("") : `<div class="empty-state">Nothing logged yet</div>`}</div>
      </section>
    </main>`;
  bindNav();
}

function renderDay(dayKey) {
  const meta = DAY_META[dayKey];
  if (!meta) {
    window.location.hash = "#/";
    return;
  }
  const drills = state.drills.filter((drill) => drill.day === dayKey);
  const grouped = groupBy(drills, (drill) => drill.section);

  app.innerHTML = `
    <main class="page day-view">
      ${renderAppBar("train")}
      <div class="title-row shell-card">
        <div>
          <h1>${escapeHtml(meta.label)}</h1>
          <div class="subhead">${escapeHtml(sectionTagline(dayKey))}</div>
        </div>
        <div class="day-head-side">
          
          <div class="day-pill">${drills.length} drills</div>
        </div>
      </div>
      <div class="scroll">
        ${Object.entries(grouped).map(([section, items]) => `
          <section class="sect">
            <div class="sect-hd">
              <div>
                <div>${section}</div>
                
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
  state.ui.activeDrillId = drill.id;
  const dayDrills = state.drills.filter((item) => item.day === drill.day);
  const drillIndex = dayDrills.findIndex((item) => item.id === drill.id);
  const best = getBest(drill);
  const timerState = ensureTimerState(drill);
  const previous = dayDrills[drillIndex - 1] || null;
  const next = dayDrills[drillIndex + 1] || null;
  const entries = getEntries(drill.id);
  const last = entries[entries.length - 1];
  const summary = `Best ${best ? escapeHtml(best.valueLabel) : "not yet"} · Last saved ${last ? escapeHtml(formatShortDateTime(last.createdAt)) : "not yet"}`;
  const labels = (drill.subNotes || []).filter((note) => note.label && !note.video);
  const clips = (drill.subNotes || []).filter((note) => note.video);
  const clipName = timerState.videoName || drill.video || "";

  app.innerHTML = `
    <main class="page drill-screen">
      ${renderAppBar("train")}
      <div class="drill-body">
        <div class="drill-scroll">
          <div class="meta">${escapeHtml(DAY_META[drill.day].label)} · ${drillIndex + 1} of ${dayDrills.length}</div>
          <h1>${escapeHtml(drill.name)}</h1>
          <div class="meta">${summary}</div>
          <div class="video-frame">
            ${renderVideo(clipName)}
          </div>
          <div class="instr">
            <div class="instruction-list">${renderInstructionRows(drill)}</div>
            ${labels.length || clips.length ? `<div class="chips">${labels.map((note) => `<span class="chip">${escapeHtml(note.label)}</span>`).join("")}${clips.length ? `<button type="button" class="chip${clipName === drill.video ? " is-on" : ""}" data-action="use-video" data-video="">Standard</button>` : ""}${clips.map((note) => `<button type="button" class="chip${clipName === note.video ? " is-on" : ""}" data-action="use-video" data-video="${escapeHtml(note.video)}">${escapeHtml(note.label)}</button>`).join("")}</div>` : ""}
          </div>
          <div class="pager">
            ${previous ? `<button class="ghost" data-nav="#/drill/${previous.id}">Previous</button>` : `<span></span>`}
            <button class="ghost" data-nav="#/progress/${drill.id}">See all scores</button>
            ${next ? `<button class="ghost" data-nav="#/drill/${next.id}">Next</button>` : `<button class="ghost" data-nav="#/day/${drill.day}">Session</button>`}
          </div>
        </div>
        <footer class="dock">
          ${renderPanel(drill, timerState, best)}
        </footer>
      </div>
    </main>
  `;
  bindNav();
  bindDrillActions(drill);
}

function renderAppBar(tabId) {
  return `
    <header class="app-bar">
      <div class="brand-title">Soccer Training</div>
      <nav class="app-bar-actions">
        ${TABS.map((tab) => `<button class="app-tab ${tab.id === tabId ? "is-active" : ""}" data-nav="${tab.hash}">${tab.label}</button>`).join("")}
      </nav>
    </header>
  `;
}

function renderProgress(drillId) {
  const known = drillId && state.drills.some((drill) => drill.id === drillId) ? drillId : null;
  const entries = getAllEntries().filter((entry) => !known || entry.drillId === known);
  const focus = known ? state.drills.find((drill) => drill.id === known) : null;
  const latest = entries[0];

  app.innerHTML = `
    <main class="page progress-view">
      ${renderAppBar("progress")}
      <div class="title-row">
        <h1>${progressTitle()}</h1>
        <div class="meta">${focus ? `${escapeHtml(focus.name)} · ` : ""}${entries.length} saves</div>
      </div>
      <div class="stats progress-stats">
        <div class="stat shell-card">
          <div class="stat-k">Total saves</div>
          <div class="stat-v">${entries.length}</div>
        </div>
        <div class="stat shell-card">
          <div class="stat-k">This week</div>
          <div class="stat-v">${entriesThisWeek()}</div>
          <div class="stat-b">saves this week</div>
        </div>
        ${latest ? `<button class="stat shell-card stat-link" data-nav="#/drill/${latest.drillId}">
          <div class="stat-k">Latest practice</div>
          <div class="stat-v">${escapeHtml(latest.drillName || formatDayLabel(latest.day))}</div>
          <div class="stat-b">${escapeHtml(formatShortDateTime(latest.createdAt))}</div>
        </button>` : `<div class="stat shell-card"><div class="stat-k">Latest practice</div><div class="stat-v">None yet</div></div>`}
      </div>
      <section class="shell-card progress-card">
        <div class="recent-list full">
          ${entries.length ? entries.map(renderRecentEntry).join("") : `<div class="empty-state">No practice saved yet</div>`}
        </div>
      </section>
    </main>
  `;
  bindNav();
}

function initials(username) {
  return String(username || "").slice(0, 2).toUpperCase();
}

function renderFace(player, size) {
  const letters = initials(player.username);
  const inner = player.avatarUrl
    ? `<img src="${escapeHtml(player.avatarUrl)}" alt="">`
    : escapeHtml(letters);
  const sizeClass = size === "lg" ? " face-lg" : "";
  return `<span class="face${sizeClass}" aria-hidden="true">${inner}</span>`;
}

function renderMe() {
  const player = state.player;
  const busy = state.ui.photoStatus === "saving" || state.ui.photoStatus === "removing";
  const chooseLabel = state.ui.photoStatus === "saving" ? "Saving photo…" : "Choose photo";
  const removeLabel = state.ui.photoStatus === "removing" ? "Removing photo…" : "Remove photo";
  const profile = player ? `
    <div class="account-photo">
      ${renderFace(player, "lg")}
      <div>
        <div class="account-who">Signed in as <strong>${escapeHtml(player.username)}</strong></div>
        <div class="form-row">
          <label class="btn-pop file-pick">${chooseLabel}<input type="file" accept="image/*" data-action="choose-photo" ${busy ? "disabled" : ""}></label>
          <button class="ghost strong" type="button" data-action="remove-photo" ${busy || !player.avatarUrl ? "disabled" : ""}>${removeLabel}</button>
          <form data-form="sign-out"><button class="ghost strong" type="submit">Sign out</button></form>
        </div>
      </div>
    </div>
  ` : `
    <form class="account-form" data-form="sign-in">
      <label>Username<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="3" maxlength="20"></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required minlength="6"></label>
      <div class="form-row">
        <button class="btn-pop" type="submit" name="mode" value="sign-in">Sign in</button>
        <button class="ghost strong" type="submit" name="mode" value="create">Create account</button>
      </div>
    </form>
  `;

  app.innerHTML = `
    <main class="page me-view">
      ${renderAppBar("me")}
      <h1>Me</h1>
      ${state.ui.movedNotice ? `<div class="moved-notice" role="status">${escapeHtml(state.ui.movedNotice)}</div>` : ""}
      ${state.ui.formError ? `<div class="form-error" role="alert">${escapeHtml(state.ui.formError)}</div>` : ""}
      <section class="shell-card account-card">
        <div class="section-title">Profile</div>
        ${profile}
      </section>
      ${player ? `
        <section class="shell-card account-card">
          <div class="section-title">Team</div>
          ${renderTeamSection()}
        </section>
        <section class="shell-card account-card">
          <div class="section-title">Leaderboard</div>
          ${renderBoardSection()}
        </section>
      ` : ""}
    </main>
  `;
  bindNav();
  bindForms();
  bindPhotoControls();
  bindTeamEditor();
}

function renderTeamSection() {
  const slot = state.remote.team;
  if (slot.status === "loading" || slot.status === "idle") return `<div class="empty-state">Loading…</div>`;
  if (slot.status === "error") return `<div class="form-error" role="alert">${escapeHtml(slot.error)}</div>`;
  const team = slot.value;
  if (!showTeamForms(Boolean(team), state.ui.teamEditor)) {
    return `
      <div class="team-name">${escapeHtml(team.name)}</div>
      <div class="section-k">Join code</div>
      <div class="join-code">${escapeHtml(team.joinCode)}</div>
      <div class="form-row">
        <button class="ghost strong" type="button" data-action="edit-team">Change team</button>
        <form data-form="leave-team"><button class="ghost strong" type="submit">Leave team</button></form>
      </div>
    `;
  }
  return `
    ${team ? `<button class="ghost" type="button" data-action="cancel-team">Cancel</button>` : `<div class="empty-state">You are not on a team yet.</div>`}
    ${teamForms()}
  `;
}

function renderBoardSection() {
  const slot = state.remote.leaderboard;
  if (slot.status === "loading" || slot.status === "idle") return `<div class="empty-state">Loading…</div>`;
  if (slot.status === "error") return `<div class="form-error" role="alert">${escapeHtml(slot.error)}</div>`;
  const board = slot.value || [];
  if (!board.length) return `<div class="empty-state">Join or create a team to see a leaderboard.</div>`;
  return `
    <div class="board-scroll">
      <table class="leaderboard">
        <thead><tr><th>#</th><th>Player</th><th>Saves (7 days)</th><th>Practice days</th><th>Best juggling</th></tr></thead>
        <tbody>
          ${board.map((row, index) => `
            <tr class="${row.username === state.player.username ? "is-me" : ""}">
              <td>${index + 1}</td>
              <td>${escapeHtml(row.username)}</td>
              <td>${escapeHtml(row.saves7d)}</td>
              <td>${escapeHtml(row.practiceDays7d)}</td>
              <td>${row.bestJuggling === null ? "None" : escapeHtml(row.bestJuggling)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function bindTeamEditor() {
  const edit = document.querySelector("[data-action=edit-team]");
  if (edit) {
    edit.addEventListener("click", () => {
      state.ui.teamEditor = true;
      render();
    });
  }
  const cancel = document.querySelector("[data-action=cancel-team]");
  if (cancel) {
    cancel.addEventListener("click", () => {
      state.ui.teamEditor = false;
      render();
    });
  }
}

async function runPhotoChange(status, action) {
  state.ui.formError = null;
  state.ui.photoStatus = status;
  render();
  try {
    state.player = await action();
  } catch (error) {
    state.ui.formError = error.message;
    state.player = await account.currentPlayer().catch(() => state.player);
  } finally {
    state.ui.photoStatus = null;
    render();
  }
}

function bindPhotoControls() {
  const input = document.querySelector("[data-action=choose-photo]");
  if (input) {
    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      input.value = "";
      if (!file) return;
      runPhotoChange("saving", () => account.setAvatar(file));
    });
  }
  const remove = document.querySelector("[data-action=remove-photo]");
  if (remove) {
    remove.addEventListener("click", () => {
      runPhotoChange("removing", () => account.clearAvatar());
    });
  }
}

function teamForms() {
  return `
    <form class="account-form" data-form="create-team">
      <label>New team name<input name="name" required maxlength="40" autocomplete="off"></label>
      <button class="btn-pop" type="submit">Create team</button>
    </form>
    <form class="account-form" data-form="join-team">
      <label>Join code<input name="code" required minlength="6" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false"></label>
      <button class="btn-pop" type="submit">Join team</button>
    </form>
  `;
}

const FORM_ACTIONS = {
  "sign-in": async (fields, mode) => {
    const enter = mode === "create" ? account.signUp : account.signIn;
    state.player = await enter(fields.username, fields.password);
    await loadRecords();
    state.remote = emptyRemote();
    state.ui.teamEditor = false;
    if (window.location.hash === "#/me") loadRouteData();
    else window.location.hash = "#/me";
  },
  "sign-out": async () => {
    await account.signOut();
    state.player = null;
    state.remote = emptyRemote();
    state.ui.teamEditor = false;
    await loadRecords();
  },
  "create-team": async (fields) => {
    state.remote.team = { status: "ready", value: await account.createTeam(fields.name), error: null };
    state.ui.teamEditor = false;
    state.remote.leaderboard = { status: "idle", value: [], error: null };
    loadRouteData();
  },
  "join-team": async (fields) => {
    state.remote.team = { status: "ready", value: await account.joinTeam(fields.code), error: null };
    state.ui.teamEditor = false;
    state.remote.leaderboard = { status: "idle", value: [], error: null };
    loadRouteData();
  },
  "leave-team": async () => {
    await account.leaveTeam();
    state.remote.team = { status: "ready", value: null, error: null };
    state.ui.teamEditor = false;
    state.remote.leaderboard = { status: "ready", value: [], error: null };
  },
};

function bindForms() {
  document.querySelectorAll("form[data-form]").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      if (event.submitter) event.submitter.disabled = true;
      state.ui.formError = null;
      try {
        await FORM_ACTIONS[form.dataset.form](fields, event.submitter?.value);
        form.reset();
      } catch (error) {
        state.ui.formError = error.message;
      }
      render();
    });
  });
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
        <div class="pr">${best ? `best ${escapeHtml(best.valueLabel)}` : ""}</div>
        <div class="clock">${formatStopwatch(timerState.elapsedMs)}</div>
        <div class="sub">${laps.length ? `${laps.length} rep${laps.length === 1 ? "" : "s"} captured` : "Tap start, then stop after each clean run"}</div>
        <div class="set-strip">${Array.from({ length: drill.reps || 5 }, (_, index) => `<div class="set-dot ${index < laps.length ? "on" : index === laps.length ? "now" : ""}"></div>`).join("")}</div>
      </div>
      <div class="action-dock">
        <button class="btn-pop" data-action="speed-toggle" ${timerState.phase === "running" || allowSpeedStart(timerState, drill.reps) ? "" : "disabled"}>${timerState.phase === "running" ? "STOP REP" : laps.length ? "START NEXT REP" : "START REP"}</button>
        <button class="btn-pop" data-action="speed-save" ${speedSaveEnabled(timerState) ? "" : "disabled"}>SAVE DRILL</button>
      </div>
    `;
  }

  if (drill.kind === "reps") {
    return `
      <div class="timer-panel">
        <div class="rep">${repText}</div>
        <div class="pr">${best ? `best ${escapeHtml(best.valueLabel)}` : ""}</div>
        <div class="clock">${formatClock(timerState.remainingSec)}</div>
        <div class="big-count">${timerState.count}</div>
        <div class="sub">${timerState.running ? "tap + every good rep" : "start the minute, then count reps"}</div>
      </div>
      <div class="action-dock">
        <button class="btn-pop" data-action="reps-toggle">${timerState.phase === "running" ? "PAUSE" : timerState.phase === "paused" ? "RESUME" : "START"}</button>
        <button class="btn-pop" data-action="reps-plus" ${allowRepIncrement(timerState) ? "" : "disabled"}>ADD 1 GOOD REP</button>
        <button class="btn-pop" data-action="reps-save" ${timerState.count ? "" : "disabled"}>SAVE SCORE</button>
      </div>
    `;
  }

  return `
    <div class="timer-panel">
      <div class="rep">timer</div>
      <div class="pr">${best ? `best ${escapeHtml(best.valueLabel)}` : ""}</div>
      <div class="clock">${formatClock(timerState.remainingSec)}</div>
      <div class="sub ${state.ui.scoreError ? "is-alert" : ""}" ${state.ui.scoreError ? "role=\"alert\"" : ""}>${escapeHtml(state.ui.scoreError || "Do the full warm-up, then enter the score")}</div>
    </div>
    <div class="action-dock">
      <button class="btn-pop" data-action="timer-toggle">${timerState.phase === "running" ? "PAUSE TIMER" : "START TIMER"}</button>
      <input class="count-input" data-score-input type="number" inputmode="numeric" min="0" placeholder="${escapeHtml(drill.trackLabel || "reps")}" aria-label="How many ${escapeHtml(drill.trackLabel || "reps")}?" value="${escapeHtml(timerState.draftScore || "")}">
      <button class="btn-pop" data-action="timer-save">SAVE SCORE</button>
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
    node.addEventListener("click", () => handleAction(drill, node.getAttribute("data-action"), node));
  });
}

function handleAction(drill, action, node) {
  const timer = ensureTimerState(drill);

  if (action === "use-video") {
    timer.videoName = nextClip(timer.videoName, drill.video, node?.getAttribute("data-video") || "");
    render();
    return;
  }

  if (action === "speed-toggle") {
    if (timer.phase === "running") {
      const elapsed = timer.startedAt ? Date.now() - timer.startedAt : timer.elapsedMs;
      pauseStopwatch();
      timer.laps = [...(timer.laps || []), Number((elapsed / 1000).toFixed(2))];
      timer.elapsedMs = 0;
      timer.startedAt = null;
      timer.phase = "idle";
      render();
      return;
    }
    if (!allowSpeedStart(timer, drill.reps)) return;
    startStopwatch();
    render();
    return;
  }

  if (action === "speed-save") {
    if (!speedSaveEnabled(timer)) return;
    const laps = timer.laps || [];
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
    if (timer.phase === "running") {
      stopTimer();
      timer.phase = "paused";
      timer.running = false;
    } else {
      startCountdown(drill, "reps");
    }
    render();
    return;
  }

  if (action === "reps-plus") {
    if (!allowRepIncrement(timer)) return;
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
    state.timer = afterSetSave(state.timer, drill.sets, stopTimer);
    render();
    return;
  }

  if (action === "timer-toggle") {
    if (timer.phase === "running") {
      stopTimer();
      timer.phase = "paused";
      timer.running = false;
    } else {
      startCountdown(drill, "timer");
    }
    render();
    return;
  }

  if (action === "timer-save") {
    const input = document.querySelector("[data-score-input]");
    const decision = scoreDecision(input?.value);
    timer.draftScore = input?.value || "";
    if (decision.action === "message") {
      state.ui.scoreError = decision.message;
      render();
      return;
    }
    if (decision.action === "ignore") {
      state.ui.scoreError = null;
      render();
      return;
    }
    state.ui.scoreError = null;
    saveEntry(drill, {
      type: "count",
      score: decision.score,
      valueLabel: `${decision.score} ${drill.trackLabel || "reps"}`,
      details: { seconds: drill.durationSec || 0 },
    });
    const cleared = scoreFieldAfterSave();
    if (input) input.value = cleared.inputValue;
    resetTimerState(drill);
    state.timer.draftScore = cleared.draftScore;
    render();
  }
}

function startStopwatch() {
  stopTimer();
  const timer = state.timer;
  timer.phase = "running";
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
  state.timer.phase = "idle";
  state.timer.running = false;
}

function startCountdown(drill, mode) {
  stopTimer();
  const timer = state.timer;
  timer.phase = "running";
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
      timer.phase = "idle";
      timer.running = false;
      timer.startedAt = null;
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
  if (state.timer.drillId !== drill.id) resetTimerState(drill, false);
  return state.timer;
}

function resetTimerState(drill, keepDraft = false) {
  stopTimer();
  const draft = keepDraft ? state.timer.draftScore : "";
  state.timer = freshTimer(drill);
  state.timer.draftScore = draft || "";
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
    clientId: newClientId(),
  };
  state.records[drill.id] = [...entries, record];
  persistRecords();
  if (isPR) {
    state.toast = `Best ${record.valueLabel}`;
  }
  if (state.player) {
    account.saveEntry(record, state.player.id).then((result) => {
      if (!result?.notice) return;
      state.ui.storageError = result.notice;
      render();
    }).catch(showError);
  }
}

function newClientId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function showError(error) {
  state.toast = error.message;
  render();
}

function cacheKey() {
  return state.player ? `${STORAGE_KEY}:${state.player.id}` : STORAGE_KEY;
}

let heldRecords = {};

function readCache() {
  const key = cacheKey();
  return readHeldRecords(heldRecords, key, (storageKey) => {
    try {
      return parseCache(JSON.parse(window.localStorage.getItem(storageKey) || "{}"));
    } catch {
      return {};
    }
  });
}

let loadTicket = 0;

async function loadRecords() {
  const ticket = ++loadTicket;
  state.records = readCache();
  render();
  if (!state.player) return;
  try {
    const loaded = await account.loadRecords();
    if (ticket !== loadTicket) return;
    state.records = mergeByClientId(loaded.records, state.records);
    if (loaded.notices?.length) state.toast = loaded.notices[0];
    persistRecords();
  } catch (error) {
    if (ticket !== loadTicket) return;
    state.toast = error.message;
  }
  if (ticket === loadTicket) render();
}

function persistRecords() {
  const lowerBetterFor = (drillId) => {
    const drill = state.drills.find((item) => item.id === drillId);
    return drill ? isLowerBetter(drill) : false;
  };
  const full = recordsToStore(state.records, Boolean(state.player), CACHE_CAP, lowerBetterFor);
  const capped = recordsToStore(state.records, true, CACHE_CAP, lowerBetterFor);
  const payloads = [full];
  if (JSON.stringify(capped) !== JSON.stringify(full)) payloads.push(capped);
  const outcome = storeHeldRecords(heldRecords, cacheKey(), payloads, (key, payload) => {
    window.localStorage.setItem(key, JSON.stringify(payload));
  });
  heldRecords = outcome.holds;
  state.ui.storageError = outcome.notice;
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
  return best ? `Best ${escapeHtml(best.valueLabel)}` : "";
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

function getAllEntries() {
  return Object.values(state.records)
    .flat()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function entriesThisWeek() {
  const now = new Date();
  return getAllEntries().filter((entry) => countsThisWeek(entry.createdAt, entry.receivedAt, now)).length;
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
  if (dayKey === "warmup") return "Juggling";
  if (dayKey === "day1") return "Dribbling + Turns";
  if (dayKey === "day2") return "Dribbling + Ball Mastery";
  if (dayKey === "day3") return "Ball Mastery + First Touch";
  return "";
}

function formatShortDateTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDayLabel(dayKey) {
  return DAY_META[dayKey]?.label || dayKey;
}

function drillKindLabel(drill) {
  if (drill.kind === "speed") return "Timed speed drill";
  if (drill.kind === "reps") return "1-minute rep drill";
  return "Warm-up timer";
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

function renderRecentEntry(entry) {
  return `
    <button class="recent-entry" data-nav="#/progress/${entry.drillId}">
      <div class="recent-copy">
        <div class="recent-title">${escapeHtml(entry.drillName || "Practice")}</div>
        <div class="recent-meta">${escapeHtml(formatDayLabel(entry.day))} • ${escapeHtml(formatShortDateTime(entry.createdAt))}</div>
      </div>
      <div class="recent-score">${escapeHtml(entry.valueLabel)}</div>
    </button>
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
