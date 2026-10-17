export const TABS = [
  { id: "train", label: "Train", hash: "#/" },
  { id: "progress", label: "Progress", hash: "#/progress" },
  { id: "me", label: "Me", hash: "#/me" },
];

export function progressTitle() {
  return TABS.find((tab) => tab.id === "progress").label;
}

const DAYS = new Set(["warmup", "day1", "day2", "day3"]);

function decodePart(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}

export function parseHash(hash) {
  const raw = String(hash || "").replace(/^#\/?/, "");
  const slash = raw.indexOf("/");
  const view = slash === -1 ? raw : raw.slice(0, slash);
  const value = slash === -1 ? "" : raw.slice(slash + 1);

  if (view === "account" || view === "team" || view === "leaderboard") {
    return { name: "me", tab: "me", redirect: "#/me", moved: view };
  }
  if (view === "day") {
    if (DAYS.has(value)) return { name: "day", tab: "train", day: value };
    return { name: "train", tab: "train", redirect: "#/" };
  }
  if (view === "drill") {
    const id = decodePart(value);
    if (id) return { name: "drill", tab: "train", id };
    return { name: "train", tab: "train", redirect: "#/" };
  }
  if (view === "progress") {
    if (!value) return { name: "progress", tab: "progress" };
    const id = decodePart(value);
    if (id) return { name: "drillProgress", tab: "progress", id };
    return { name: "progress", tab: "progress" };
  }
  if (view === "me") return { name: "me", tab: "me" };
  if (view === "") return { name: "train", tab: "train" };
  return { name: "train", tab: "train", redirect: "#/" };
}

export function showTeamForms(hasTeam, editorOpen) {
  return !hasTeam || Boolean(editorOpen);
}

export const SESSION_KEYS = ["day1", "day2", "day3"];

const MOVED_LABELS = {
  account: "Account",
  team: "Team",
  leaderboard: "Leaderboard",
};

export function movedCopy(view) {
  const label = MOVED_LABELS[view];
  return label ? `${label} moved to Me.` : "";
}

export function chooseSessionKey(entries, drills, now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const list = Array.isArray(entries) ? entries : [];
  const savedToday = (drillId) => list.some((entry) => entry.drillId === drillId && new Date(entry.createdAt) >= start);
  const openToday = SESSION_KEYS.filter((key) => {
    const dayDrills = (drills || []).filter((drill) => drill.day === key);
    if (!dayDrills.length) return false;
    return dayDrills.some((drill) => savedToday(drill.id)) && dayDrills.some((drill) => !savedToday(drill.id));
  });
  if (openToday.length) {
    const latestOpen = list
      .filter((entry) => openToday.includes(entry.day) && new Date(entry.createdAt) >= start)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
    return latestOpen ? latestOpen.day : openToday[0];
  }
  const latest = list
    .filter((entry) => SESSION_KEYS.includes(entry.day))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  if (!latest) return SESSION_KEYS[0];
  return SESSION_KEYS[(SESSION_KEYS.indexOf(latest.day) + 1) % SESSION_KEYS.length];
}

export function freshTimer(drill) {
  return {
    drillId: drill.id,
    phase: "idle",
    running: false,
    startedAt: null,
    elapsedMs: 0,
    remainingSec: drill.durationSec || 60,
    durationSec: drill.durationSec || 60,
    repIndex: 0,
    count: 0,
    mode: drill.kind,
    laps: [],
    draftScore: "",
    videoName: drill.video || "",
    intervalId: null,
  };
}

export function afterHashChange(timer) {
  if (!timer || timer.phase !== "running") return timer;
  return {
    ...timer,
    phase: "idle",
    running: false,
    startedAt: null,
    elapsedMs: 0,
    remainingSec: timer.durationSec || 0,
    intervalId: null,
  };
}

export function scoreDecision(raw) {
  const text = String(raw ?? "").trim();
  const value = Number(text);
  if (!text || !Number.isFinite(value) || value <= 0) {
    return { action: "message", message: "Enter a score to save." };
  }
  return { action: "save", score: value };
}

export function afterSetSave(timer, sets, stop) {
  if (typeof stop === "function") stop();
  const total = Math.max(Number(sets) || 1, 1);
  return {
    ...timer,
    phase: "idle",
    running: false,
    startedAt: null,
    elapsedMs: 0,
    remainingSec: timer.durationSec || 60,
    repIndex: Math.min((timer.repIndex || 0) + 1, total - 1),
    count: 0,
    intervalId: null,
  };
}

export function allowRepIncrement(timer) {
  return Boolean(timer && timer.phase === "running" && timer.mode === "reps" && timer.remainingSec > 0);
}

export function allowSpeedStart(timer, reps) {
  const limit = reps || 5;
  return Boolean(timer && timer.phase !== "running" && (timer.laps || []).length < limit);
}

export function speedSaveEnabled(timer) {
  return Boolean(timer && timer.phase !== "running" && (timer.laps || []).length);
}

function scoreableEntry(entry) {
  return Boolean(entry)
    && typeof entry === "object"
    && Number.isFinite(entry.score)
    && entry.score > 0
    && !Number.isNaN(Date.parse(entry.createdAt));
}

export function stableClientId(drillId, entry) {
  if (typeof entry?.clientId === "string" && entry.clientId) return entry.clientId;
  const id = entry?.drillId || drillId || "drill";
  return `${id}|${entry?.createdAt}|${entry?.score}`;
}

export function parseCache(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const records = {};
  for (const [drillId, entries] of Object.entries(value)) {
    if (!Array.isArray(entries)) continue;
    const clean = entries.filter(scoreableEntry).map((entry) => ({
      ...entry,
      drillId: entry.drillId || drillId,
      clientId: stableClientId(drillId, entry),
    }));
    if (clean.length) records[drillId] = clean;
  }
  return records;
}

export function cappedRecords(records, cap, lowerBetterFor) {
  return Object.fromEntries(Object.entries(records || {}).map(([drillId, entries]) => [
    drillId,
    capEntries(entries, cap, Boolean(lowerBetterFor?.(drillId))),
  ]));
}

export function recordsToStore(records, signedIn, cap, lowerBetterFor) {
  if (!signedIn) {
    return Object.fromEntries(Object.entries(records || {}).map(([drillId, entries]) => [
      drillId,
      Array.isArray(entries) ? entries.slice() : [],
    ]));
  }
  return cappedRecords(records, cap, lowerBetterFor);
}

export function scoreFieldAfterSave() {
  return { draftScore: "", inputValue: "" };
}

export function storageFailureMessage() {
  return "Could not store every save on this device.";
}

export function capEntries(entries, cap, lowerBetter) {
  const list = Array.isArray(entries) ? entries : [];
  if (list.length <= cap) return list.slice();
  const best = [...list].sort((a, b) => (lowerBetter ? a.score - b.score : b.score - a.score))[0];
  const newest = list.slice(-(cap - 1));
  if (newest.some((entry) => entry.clientId === best.clientId)) return list.slice(-cap);
  const kept = new Set(newest.map((entry) => entry.clientId));
  kept.add(best.clientId);
  return list.filter((entry) => kept.has(entry.clientId));
}

export function nextClip(current, drillVideo, chosen) {
  if (!chosen || current === chosen) return drillVideo || "";
  return chosen;
}

export function legacyClientId(entry) {
  if (!entry || typeof entry.drillId !== "string" || !entry.drillId) return "";
  if (typeof entry.createdAt !== "string" || !entry.createdAt) return "";
  if (!Number.isFinite(Number(entry.score))) return "";
  return `${entry.drillId}|${entry.createdAt}|${entry.score}`;
}

export function sameStoredEntry(stored, entry) {
  if (!entry || typeof entry !== "object") return false;
  const keys = new Set([entry.clientId, legacyClientId(entry)].filter((key) => typeof key === "string" && key));
  return (stored || []).some((row) => {
    if (!row || typeof row !== "object") return false;
    return keys.has(row.clientId) || keys.has(legacyClientId(row));
  });
}

export function missingClientIds(serverEntries, localEntries) {
  return (localEntries || []).filter((entry) => entry?.clientId && !sameStoredEntry(serverEntries, entry));
}

function identityKeys(entry) {
  if (typeof entry?.clientId !== "string" || !entry.clientId) return [];
  const keys = [entry.clientId];
  const legacy = legacyClientId(entry);
  if (legacy && legacy !== entry.clientId) keys.push(legacy);
  return keys;
}

function preferStoredCopy(current, incoming, fromServer) {
  if (!current) return { ...incoming };
  const receivedAt = fromServer
    ? (incoming.receivedAt || current.receivedAt || null)
    : (current.receivedAt || incoming.receivedAt || null);
  return fromServer
    ? { ...current, ...incoming, receivedAt }
    : { ...incoming, ...current, receivedAt };
}

export function mergeByClientId(serverRecords, localRecords) {
  const records = {};
  const ids = new Set([...Object.keys(serverRecords || {}), ...Object.keys(localRecords || {})]);
  for (const drillId of ids) {
    const list = [];
    const index = new Map();
    const absorb = (entry, fromServer) => {
      const keys = identityKeys(entry);
      if (!keys.length) return;
      let found = -1;
      for (const key of keys) {
        if (index.has(key)) {
          found = index.get(key);
          break;
        }
      }
      if (found === -1) {
        found = list.length;
        list.push({ ...entry });
      } else {
        list[found] = preferStoredCopy(list[found], entry, fromServer);
      }
      for (const key of identityKeys(list[found])) index.set(key, found);
    };
    for (const entry of localRecords?.[drillId] || []) absorb(entry, false);
    for (const entry of serverRecords?.[drillId] || []) absorb(entry, true);
    list.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    if (list.length) records[drillId] = list;
  }
  return records;
}

export function readHeldRecords(holds, key, readStored) {
  if (holds && typeof holds === "object" && !Array.isArray(holds) && Object.prototype.hasOwnProperty.call(holds, key)) {
    return holds[key];
  }
  return readStored(key);
}

function storageRefused(error) {
  return typeof DOMException === "function" && error instanceof DOMException;
}

export function storeHeldRecords(holds, key, payloads, writeStored) {
  const next = holds && typeof holds === "object" && !Array.isArray(holds) ? { ...holds } : {};
  const list = Array.isArray(payloads) ? payloads : [];
  for (const payload of list) {
    try {
      writeStored(key, payload);
      delete next[key];
      return {
        holds: next,
        stored: payload,
        notice: payload === list[0] ? null : storageFailureMessage(),
      };
    } catch (error) {
      if (!storageRefused(error)) throw error;
    }
  }
  if (list.length) next[key] = list[0];
  return { holds: next, stored: null, notice: storageFailureMessage() };
}

export function newestPending(queue) {
  const next = {};
  for (const [userId, entries] of Object.entries(queue || {})) {
    if (Array.isArray(entries) && entries.length) next[userId] = [entries[entries.length - 1]];
  }
  return next;
}

export function overlayHeldPending(stored, holds) {
  const next = copyQueue(stored);
  if (!holds || typeof holds !== "object" || Array.isArray(holds)) return next;
  for (const [userId, entries] of Object.entries(holds)) {
    if (typeof userId !== "string" || !userId || !Array.isArray(entries)) continue;
    if (entries.length) next[userId] = entries.map((entry) => ({ ...entry }));
    else delete next[userId];
  }
  return next;
}

export function commitPendingQueue(queue, commit) {
  try {
    commit(queue);
    return { status: "stored", held: {}, notice: null };
  } catch (error) {
    if (!storageRefused(error)) throw error;
    const compact = newestPending(queue);
    if (JSON.stringify(compact) !== JSON.stringify(queue)) {
      try {
        commit(compact);
      } catch (compactError) {
        if (!storageRefused(compactError)) throw compactError;
      }
    }
    return { status: "held", held: copyQueue(queue), notice: storageFailureMessage() };
  }
}

export function resultAfterUpload(cleanup) {
  return { saved: true, notice: cleanup?.status === "held" ? cleanup.notice : null };
}

export function guestCopyAfterFailure(disposition, source = "upload") {
  if (source === "read") return "keep";
  return disposition === "permanent" ? "drop" : "keep";
}

export function shouldClearGuest(uploadSucceeded) {
  return uploadSucceeded === true;
}

function copyQueue(queue) {
  const next = {};
  if (!queue || typeof queue !== "object") return next;
  for (const [userId, entries] of Object.entries(queue)) {
    if (typeof userId !== "string" || !userId || !Array.isArray(entries)) continue;
    next[userId] = entries.map((entry) => ({ ...entry }));
  }
  return next;
}

export function readPendingQueue(raw) {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw || "{}");
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const queue = {};
  for (const [userId, entries] of Object.entries(value)) {
    if (typeof userId !== "string" || !userId || !Array.isArray(entries)) continue;
    const kept = [];
    for (const entry of entries) {
      if (!entry || typeof entry !== "object") continue;
      if (typeof entry.clientId !== "string" || !entry.clientId) continue;
      const ownerId = typeof entry.ownerId === "string" && entry.ownerId ? entry.ownerId : userId;
      if (ownerId !== userId) continue;
      kept.push({ ...entry, ownerId });
    }
    if (kept.length) queue[userId] = kept;
  }
  return queue;
}

export function pendingForUser(queue, userId) {
  if (typeof userId !== "string" || !userId) return [];
  const list = copyQueue(queue)[userId];
  return Array.isArray(list) ? list.filter((entry) => entry.ownerId === userId) : [];
}

export function uploadUserId(entry, currentUserId) {
  if (!entry || typeof currentUserId !== "string" || !currentUserId) return null;
  if (entry.ownerId !== currentUserId) return null;
  return currentUserId;
}

export function queuePending(queue, entry) {
  const next = copyQueue(queue);
  if (!entry || typeof entry.ownerId !== "string" || !entry.ownerId) return next;
  if (typeof entry.clientId !== "string" || !entry.clientId) return next;
  const list = next[entry.ownerId] || [];
  if (!list.some((item) => item.clientId === entry.clientId)) {
    list.push({ ...entry, ownerId: entry.ownerId });
  }
  next[entry.ownerId] = list;
  return next;
}

export function dropPending(queue, userId, clientId) {
  const next = copyQueue(queue);
  if (!userId || !Array.isArray(next[userId])) return next;
  const list = next[userId].filter((item) => item.clientId !== clientId);
  if (list.length) next[userId] = list;
  else delete next[userId];
  return next;
}

const PERMANENT_STATUS = new Set([400, 403, 409, 410, 413, 415, 422]);
const PERMANENT_CODE = new Set(["23514", "23505"]);

export function saveFailureDisposition(error, status) {
  if (!error) return "ok";
  const http = Number(status);
  const code = String(error.code || "");
  if (PERMANENT_CODE.has(code) || PERMANENT_STATUS.has(http)) return "permanent";
  return "retry";
}

export function finishPendingRetry(latest, userId, clientId, uploaded) {
  if (uploaded === true || uploaded === "permanent") return dropPending(latest, userId, clientId);
  return copyQueue(latest);
}

export function practiceInstant(createdAt, receivedAt) {
  const created = Date.parse(createdAt);
  const received = Date.parse(receivedAt);
  if (Number.isNaN(created)) return receivedAt;
  if (Number.isNaN(received)) return createdAt;
  return created <= received ? createdAt : receivedAt;
}

export function countsThisWeek(createdAt, receivedAt, now) {
  const instant = Date.parse(practiceInstant(createdAt, receivedAt));
  if (Number.isNaN(instant)) return false;
  const end = now.getTime();
  return instant >= end - 7 * 24 * 60 * 60 * 1000 && instant <= end;
}
