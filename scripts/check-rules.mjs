import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  afterHashChange,
  afterSetSave,
  allowRepIncrement,
  allowSpeedStart,
  cappedRecords,
  capEntries,
  recordsToStore,
  scoreFieldAfterSave,
  storageFailureMessage,
  chooseSessionKey,
  movedCopy,
  nextClip,
  countsThisWeek,
  commitPendingQueue,
  dropPending,
  finishPendingRetry,
  guestCopyAfterFailure,
  overlayHeldPending,
  readHeldRecords,
  resultAfterUpload,
  saveFailureDisposition,
  storeHeldRecords,
  mergeByClientId,
  missingClientIds,
  parseCache,
  pendingForUser,
  practiceInstant,
  queuePending,
  readPendingQueue,
  uploadUserId,
  scoreDecision,
  shouldClearGuest,
  showTeamForms,
  speedSaveEnabled,
  TABS,
  parseHash,
  progressTitle,
} from "../public/rules.js";

assert.deepEqual(TABS.map((tab) => tab.id), ["train", "progress", "me"]);
assert.ok(TABS.every((tab) => tab.label && tab.hash));
assert.equal(progressTitle(), "Progress");

const unknown = parseHash("#/nope");
assert.equal(unknown.name, "train");
assert.equal(unknown.redirect, "#/");

const badDay = parseHash("#/day/not-a-day");
assert.equal(badDay.name, "train");
assert.equal(badDay.redirect, "#/");

assert.equal(parseHash("#/team").redirect, "#/me");
assert.equal(parseHash("#/team").moved, "team");
assert.equal(movedCopy("team"), "Team moved to Me.");
assert.equal(movedCopy("account"), "Account moved to Me.");
assert.equal(parseHash("#/account").redirect, "#/me");
assert.equal(parseHash("#/leaderboard").redirect, "#/me");
assert.equal(parseHash("#/day/day2").day, "day2");
assert.equal(parseHash("#/drill/warmup-juggling").id, "warmup-juggling");
assert.equal(parseHash("#/progress").name, "progress");
assert.equal(parseHash("#/progress/warmup-juggling").name, "drillProgress");
assert.equal(parseHash("#/progress/warmup-juggling").id, "warmup-juggling");
assert.equal(parseHash("#/").name, "train");
assert.equal(parseHash("").name, "train");
assert.equal(parseHash("#/me").name, "me");
assert.equal(parseHash("#/me").redirect, undefined);
assert.equal(showTeamForms(true, false), false);
assert.equal(showTeamForms(true, true), true);
assert.equal(showTeamForms(false, false), true);

const sessionDrills = [
  { id: "a", day: "day1" },
  { id: "b", day: "day1" },
  { id: "c", day: "day2" },
];
const afternoon = new Date(2026, 9, 16, 15, 0, 0);
assert.equal(chooseSessionKey([
  { drillId: "a", day: "day1", createdAt: new Date(2026, 9, 16, 14, 0, 0).toISOString() },
], sessionDrills, afternoon), "day1");
assert.equal(chooseSessionKey([
  { drillId: "a", day: "day1", createdAt: new Date(2026, 9, 16, 14, 0, 0).toISOString() },
  { drillId: "b", day: "day1", createdAt: new Date(2026, 9, 16, 14, 5, 0).toISOString() },
], sessionDrills, afternoon), "day2");
assert.equal(chooseSessionKey([
  { drillId: "a", day: "day1", createdAt: new Date(2026, 9, 15, 14, 0, 0).toISOString() },
], sessionDrills, afternoon), "day2");
assert.equal(chooseSessionKey([], sessionDrills, afternoon), "day1");

const running = { phase: "running", elapsedMs: 1200, laps: [], durationSec: 60, remainingSec: 40, startedAt: 1 };
const left = afterHashChange(running);
assert.equal(left.phase, "idle");
assert.equal(left.elapsedMs, 0);
assert.equal(left.remainingSec, 60);
assert.deepEqual(left.laps, []);
const paused = { phase: "paused", elapsedMs: 10, laps: [1.2], durationSec: 60 };
assert.equal(afterHashChange(paused).phase, "paused");
assert.deepEqual(afterHashChange(paused).laps, [1.2]);

assert.equal(scoreDecision("").action, "message");
assert.equal(scoreDecision("   ").message, "Enter a score to save.");
assert.equal(scoreDecision("0").message, "Enter a score to save.");
assert.equal(scoreDecision("-3").message, "Enter a score to save.");
assert.equal(scoreDecision("12").score, 12);

const advanced = afterSetSave({ repIndex: 0, count: 4, durationSec: 60, laps: [] }, 3);
assert.equal(advanced.repIndex, 1);
assert.equal(advanced.count, 0);
assert.equal(afterSetSave({ repIndex: 2, count: 4, durationSec: 60 }, 3).repIndex, 2);
let stopped = 0;
const cleared = afterSetSave({ phase: "running", intervalId: 9, repIndex: 0, count: 2, durationSec: 60 }, 3, () => { stopped += 1; });
assert.equal(stopped, 1);
assert.equal(cleared.intervalId, null);
assert.equal(cleared.phase, "idle");

assert.equal(allowRepIncrement({ phase: "idle", mode: "reps", remainingSec: 60 }), false);
assert.equal(allowRepIncrement({ phase: "running", mode: "reps", remainingSec: 0 }), false);
assert.equal(allowRepIncrement({ phase: "running", mode: "reps", remainingSec: 10 }), true);
assert.equal(allowSpeedStart({ phase: "idle", laps: [1, 2, 3, 4, 5] }, 5), false);
assert.equal(allowSpeedStart({ phase: "running", laps: [] }, 5), false);
assert.equal(speedSaveEnabled({ phase: "running", laps: [1] }), false);
assert.equal(speedSaveEnabled({ phase: "idle", laps: [1] }), true);

assert.deepEqual(parseCache(null), {});
assert.deepEqual(parseCache({ drill: { score: 1 } }), {});
const kept = parseCache({
  drill: [
    { score: 0, clientId: "a", createdAt: "2026-10-16T00:00:00.000Z" },
    { score: 4, clientId: "b", createdAt: "2026-10-16T00:00:00.000Z" },
    { score: 4, createdAt: "2026-10-15T00:00:00.000Z" },
    { score: 5, clientId: "", createdAt: "2026-10-14T00:00:00.000Z" },
  ],
});
assert.deepEqual(kept.drill.map((entry) => entry.clientId), [
  "b",
  "drill|2026-10-15T00:00:00.000Z|4",
  "drill|2026-10-14T00:00:00.000Z|5",
]);
const history = Array.from({ length: 25 }, (_, index) => ({
  clientId: `c${index}`,
  score: index === 0 ? 100 : index,
  createdAt: `2026-10-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`,
}));
const memory = { drill: history };
const stored = cappedRecords(memory, 20, () => false);
assert.equal(memory.drill.length, 25);
assert.equal(stored.drill.length, 20);
assert.equal(stored.drill[0].clientId, "c0");
const guestCopy = recordsToStore(memory, false, 20, () => false);
assert.equal(guestCopy.drill.length, 25);
assert.equal(guestCopy.drill[0].clientId, "c0");
assert.equal(guestCopy.drill[24].clientId, "c24");
assert.equal(recordsToStore(memory, true, 20, () => false).drill.length, 20);
assert.equal(memory.drill.length, 25);
assert.deepEqual(scoreFieldAfterSave(), { draftScore: "", inputValue: "" });
assert.equal(storageFailureMessage(), "Could not store every save on this device.");

const rows = [
  { clientId: "best", score: 9, createdAt: "2026-10-01T00:00:00.000Z" },
  { clientId: "n1", score: 1, createdAt: "2026-10-02T00:00:00.000Z" },
  { clientId: "n2", score: 2, createdAt: "2026-10-03T00:00:00.000Z" },
  { clientId: "n3", score: 3, createdAt: "2026-10-04T00:00:00.000Z" },
];
assert.deepEqual(capEntries(rows, 3, false).map((entry) => entry.clientId), ["best", "n2", "n3"]);

assert.equal(nextClip("FreestyleBox", "FreestyleBox", "FreestyleBoxBeginner"), "FreestyleBoxBeginner");
assert.equal(nextClip("FreestyleBoxBeginner", "FreestyleBox", "FreestyleBoxBeginner"), "FreestyleBox");
assert.equal(nextClip("FreestyleBoxBeginner", "FreestyleBox", ""), "FreestyleBox");

const server = { drill: [{ clientId: "server", score: 1, createdAt: "2026-10-16T00:00:00.000Z" }] };
const local = { drill: [{ clientId: "pending", score: 2, createdAt: "2026-10-16T00:01:00.000Z" }] };
const merged = mergeByClientId(server, local);
assert.deepEqual(merged.drill.map((entry) => entry.clientId), ["server", "pending"]);
assert.equal(mergeByClientId(merged, local).drill.length, 2);
const clocked = mergeByClientId(
  { drill: [{ clientId: "same", score: 1, createdAt: "2026-10-16T00:00:00.000Z", receivedAt: "2026-10-16T12:00:00.000Z" }] },
  { drill: [{ clientId: "same", score: 1, createdAt: "2026-10-16T00:00:00.000Z" }] },
);
assert.equal(clocked.drill.length, 1);
assert.equal(clocked.drill[0].receivedAt, "2026-10-16T12:00:00.000Z");
assert.equal(
  mergeByClientId(clocked, { drill: [{ clientId: "same", score: 1, createdAt: "2026-10-16T00:00:00.000Z" }] }).drill[0].receivedAt,
  "2026-10-16T12:00:00.000Z",
);
const legacyCreated = "2026-08-01T15:00:00.000Z";
const legacyServerEntry = {
  clientId: `day1-roll-touch|${legacyCreated}|9`,
  drillId: "day1-roll-touch",
  createdAt: legacyCreated,
  score: 9,
  receivedAt: "2026-10-16T12:00:00.000Z",
};
const randomCached = {
  clientId: "ab12",
  drillId: "day1-roll-touch",
  createdAt: legacyCreated,
  score: 9,
};
const reconciled = mergeByClientId({ drill: [legacyServerEntry] }, { drill: [randomCached] });
assert.equal(reconciled.drill.length, 1);
assert.equal(reconciled.drill[0].clientId, legacyServerEntry.clientId);
assert.equal(reconciled.drill[0].receivedAt, "2026-10-16T12:00:00.000Z");
assert.equal(mergeByClientId(reconciled, { drill: [randomCached] }).drill.length, 1);
assert.equal(mergeByClientId(reconciled, { drill: [randomCached] }).drill[0].receivedAt, "2026-10-16T12:00:00.000Z");
assert.deepEqual(missingClientIds([{ clientId: "server" }], [{ clientId: "server" }, { clientId: "guest" }]).map((entry) => entry.clientId), ["guest"]);
const imported = {
  clientId: "day1-roll-touch|2026-08-01T15:00:00.000Z|9",
  drillId: "day1-roll-touch",
  createdAt: "2026-08-01T15:00:00.000Z",
  score: 9,
};
const queuedGuest = {
  clientId: "ab12",
  drillId: "day1-roll-touch",
  createdAt: "2026-08-01T15:00:00.000Z",
  score: 9,
};
assert.deepEqual(missingClientIds([imported], [queuedGuest]), []);
assert.equal(missingClientIds([queuedGuest], [{ ...imported, clientId: imported.clientId }]).length, 0);
assert.equal(missingClientIds([imported], [{ ...queuedGuest, createdAt: "2026-08-02T15:00:00.000Z" }]).length, 1);
assert.equal(shouldClearGuest(false), false);
assert.equal(shouldClearGuest(true), true);

let queue = queuePending({}, { clientId: "a", score: 4, ownerId: "user-a" });
queue = queuePending(queue, { clientId: "b", score: 5, ownerId: "user-b" });
queue = queuePending(queue, { clientId: "a", score: 9, ownerId: "user-a" });
assert.deepEqual(pendingForUser(queue, "user-a").map((entry) => entry.clientId), ["a"]);
assert.equal(pendingForUser(queue, "user-a")[0].score, 4);
assert.equal(uploadUserId(pendingForUser(queue, "user-a")[0], "user-b"), null);
assert.equal(uploadUserId(pendingForUser(queue, "user-a")[0], "user-a"), "user-a");
assert.equal(uploadUserId({ clientId: "loose", score: 1 }, "user-a"), null);
const reloaded = readPendingQueue(JSON.stringify(queue));
assert.equal(pendingForUser(reloaded, "user-b")[0].clientId, "b");
assert.equal(pendingForUser(reloaded, "user-b")[0].ownerId, "user-b");
const poisoned = readPendingQueue({ "user-a": [{ clientId: "stolen", score: 1, ownerId: "user-b" }] });
assert.equal(pendingForUser(poisoned, "user-a").length, 0);
assert.equal(pendingForUser(poisoned, "user-b").length, 0);
const keptOther = dropPending(reloaded, "user-a", "a");
assert.equal(pendingForUser(keptOther, "user-a").length, 0);
assert.equal(pendingForUser(keptOther, "user-b")[0].clientId, "b");
assert.deepEqual(queuePending({}, { clientId: "x", score: 1 }), {});
const started = queuePending(
  queuePending({}, { clientId: "a", score: 1, ownerId: "user-a" }),
  { clientId: "b", score: 2, ownerId: "user-a" },
);
const during = queuePending(started, { clientId: "c", score: 3, ownerId: "user-a" });
assert.deepEqual(
  pendingForUser(finishPendingRetry(during, "user-a", "a", true), "user-a").map((entry) => entry.clientId),
  ["b", "c"],
);
assert.deepEqual(
  pendingForUser(finishPendingRetry(during, "user-a", "a", false), "user-a").map((entry) => entry.clientId),
  ["a", "b", "c"],
);
assert.deepEqual(
  pendingForUser(finishPendingRetry(during, "user-a", "a", "permanent"), "user-a").map((entry) => entry.clientId),
  ["b", "c"],
);
assert.equal(saveFailureDisposition({ code: "23514", message: "check" }, 400), "permanent");
assert.equal(saveFailureDisposition({ code: "23514", message: "check" }, undefined), "permanent");
assert.equal(saveFailureDisposition({ message: "nope" }, 422), "permanent");
assert.equal(saveFailureDisposition({ message: "down" }, 503), "retry");
assert.equal(saveFailureDisposition({ message: "offline" }, 0), "retry");
assert.equal(saveFailureDisposition(null, 201), "ok");
assert.equal(saveFailureDisposition({ message: "timeout" }, 408), "retry");
assert.equal(saveFailureDisposition({ message: "slow down" }, 429), "retry");
assert.equal(saveFailureDisposition({ message: "signed out" }, 401), "retry");
assert.equal(saveFailureDisposition({ message: "missing" }, 404), "retry");
assert.equal(saveFailureDisposition({ message: "forbidden" }, 403), "permanent");
assert.equal(saveFailureDisposition({ message: "conflict" }, 409), "permanent");
assert.equal(saveFailureDisposition({ message: "gone" }, 410), "permanent");
assert.equal(saveFailureDisposition({ message: "too big" }, 413), "permanent");
assert.equal(saveFailureDisposition({ message: "type" }, 415), "permanent");
assert.equal(saveFailureDisposition({ code: "23505", message: "dup" }, undefined), "permanent");
assert.equal(saveFailureDisposition({ code: "23505", message: "dup" }, 409), "permanent");
assert.equal(guestCopyAfterFailure(saveFailureDisposition({ message: "timeout" }, 408)), "keep");
assert.equal(guestCopyAfterFailure(saveFailureDisposition({ message: "slow down" }, 429)), "keep");
assert.equal(guestCopyAfterFailure(saveFailureDisposition({ message: "signed out" }, 401)), "keep");
assert.equal(guestCopyAfterFailure(saveFailureDisposition({ code: "23514", message: "check" }, 400)), "drop");
assert.equal(guestCopyAfterFailure("retry"), "keep");
assert.equal(guestCopyAfterFailure("permanent", "read"), "keep");
assert.equal(guestCopyAfterFailure("permanent", "upload"), "drop");

const playerA = { drill: [{ clientId: "a-save", score: 4, createdAt: "2026-08-01T15:00:00.000Z" }] };
const playerB = { drill: [{ clientId: "b-save", score: 8, createdAt: "2026-08-02T15:00:00.000Z" }] };
const disk = new Map([
  ["soccer-training-v1:player-b", playerB],
]);
let holds = {};
const quotaError = () => new DOMException("quota", "QuotaExceededError");
const failedHold = storeHeldRecords(holds, "soccer-training-v1:player-a", [playerA], () => {
  throw quotaError();
});
holds = failedHold.holds;
assert.equal(failedHold.notice, storageFailureMessage());
let readKey = "";
const loadedB = readHeldRecords(holds, "soccer-training-v1:player-b", (key) => {
  readKey = key;
  return disk.get(key);
});
assert.equal(readKey, "soccer-training-v1:player-b");
assert.equal(loadedB.drill[0].clientId, "b-save");
const savedB = storeHeldRecords(holds, "soccer-training-v1:player-b", [loadedB], (key, payload) => {
  disk.set(key, payload);
});
assert.equal(disk.get("soccer-training-v1:player-b").drill[0].clientId, "b-save");
assert.equal(disk.has("soccer-training-v1:player-a"), false);
assert.equal(readHeldRecords(savedB.holds, "soccer-training-v1:player-a", () => ({})).drill[0].clientId, "a-save");
assert.equal(readHeldRecords(savedB.holds, "soccer-training-v1:player-b", () => ({ drill: [] })).drill.length, 0);
assert.throws(() => storeHeldRecords({}, "soccer-training-v1", [playerA], () => {
  throw new TypeError("bad record");
}), TypeError);
const blocked = storeHeldRecords({}, "soccer-training-v1:player-a", [playerA], () => {
  throw new DOMException("blocked", "SecurityError");
});
assert.equal(blocked.notice, storageFailureMessage());
assert.equal(blocked.holds["soccer-training-v1:player-a"].drill[0].clientId, "a-save");
const firefoxQuota = new DOMException("quota", "NS_ERROR_DOM_QUOTA_REACHED");
const firefoxHeld = storeHeldRecords({}, "soccer-training-v1:player-a", [playerA], () => {
  throw firefoxQuota;
});
assert.equal(firefoxHeld.notice, storageFailureMessage());
assert.equal(firefoxHeld.stored, null);

const pendingQueue = {
  "user-a": [
    { clientId: "old", score: 1, ownerId: "user-a" },
    { clientId: "new", score: 2, ownerId: "user-a" },
  ],
};
const attempts = [];
const heldQueue = commitPendingQueue(pendingQueue, (payload) => {
  attempts.push(payload["user-a"].map((entry) => entry.clientId));
  if (payload["user-a"].length > 1) throw quotaError();
});
assert.deepEqual(attempts, [["old", "new"], ["new"]]);
assert.equal(heldQueue.status, "held");
assert.deepEqual(heldQueue.held["user-a"].map((entry) => entry.clientId), ["old", "new"]);
assert.equal(heldQueue.notice, storageFailureMessage());
const storedOnDisk = [];
commitPendingQueue(pendingQueue, (payload) => {
  if (payload["user-a"].length > 1) throw quotaError();
  storedOnDisk.push(payload["user-a"].map((entry) => entry.clientId));
});
assert.deepEqual(storedOnDisk, [["new"]]);
const storedQueue = commitPendingQueue(pendingQueue, () => {});
assert.equal(storedQueue.status, "stored");
assert.deepEqual(storedQueue.held, {});
assert.equal(storedQueue.notice, null);
const mergedQueue = overlayHeldPending(
  { "user-b": [{ clientId: "b", score: 1, ownerId: "user-b" }] },
  heldQueue.held,
);
assert.deepEqual(pendingForUser(mergedQueue, "user-a").map((entry) => entry.clientId), ["old", "new"]);
assert.deepEqual(pendingForUser(mergedQueue, "user-b").map((entry) => entry.clientId), ["b"]);
assert.throws(() => commitPendingQueue(pendingQueue, () => {
  throw new TypeError("bad queue");
}), TypeError);
const uploaded = resultAfterUpload({ status: "held", notice: storageFailureMessage() });
assert.equal(uploaded.saved, true);
assert.equal(uploaded.notice, storageFailureMessage());
assert.equal(resultAfterUpload({ status: "stored", notice: null }).notice, null);
const weekNow = new Date("2026-10-16T12:00:00.000Z");
assert.equal(practiceInstant("2026-08-01T00:00:00.000Z", "2026-10-16T12:00:00.000Z"), "2026-08-01T00:00:00.000Z");
assert.equal(practiceInstant("2026-10-20T00:00:00.000Z", "2026-10-16T12:00:00.000Z"), "2026-10-16T12:00:00.000Z");
assert.equal(countsThisWeek("2026-08-01T00:00:00.000Z", "2026-10-16T12:00:00.000Z", weekNow), false);
assert.equal(countsThisWeek("2026-10-15T12:00:00.000Z", "2026-10-16T12:00:00.000Z", weekNow), true);
assert.equal(countsThisWeek("2026-10-20T00:00:00.000Z", "2026-10-16T12:00:00.000Z", weekNow), true);

const sql = readFileSync(new URL("../supabase/migrations/20261016140000_entry_guards.sql", import.meta.url), "utf8").replace(/\s+/g, " ");
assert.match(sql, /score > 0/);
assert.match(sql, /add column if not exists received_at timestamptz/i);
assert.match(sql, /set received_at = coalesce\(created_at, pg_catalog\.now\(\)\)/i);
assert.match(sql, /alter column received_at set default now\(\)/i);
assert.match(sql, /alter column received_at set not null/i);
assert.match(sql, /new\.received_at := pg_catalog\.now\(\)/);
assert.match(sql, /new\.received_at := old\.received_at/);
assert.match(sql, /drop trigger if exists entries_set_received_at/i);
assert.match(sql, /raise notice 'entries with score <= 0: %'/);
assert.match(sql, /drop constraint if exists entries_score_positive/i);
assert.match(sql, /check \(score > 0\) not valid/i);
assert.doesNotMatch(sql, /add column received_at timestamptz not null/i);
assert.match(sql, /revoke update \(username\) on public\.profiles from authenticated, anon/i);
assert.match(sql, /alter table storage\.objects enable row level security/i);
assert.match(sql, /insufficient_privilege/);
assert.match(sql, /least\(e\.created_at, e\.received_at\) >= now\(\) - interval '7 days'/);
assert.match(sql, /least\(e\.created_at, e\.received_at\) <= now\(\)/);
assert.doesNotMatch(sql, /where e\.received_at >= now\(\) - interval '7 days'/);
assert.match(sql, /warmup-juggling/);
assert.doesNotMatch(sql, /created_at\s*[<>]=?\s*now\(\)/i);

const accountSource = readFileSync(new URL("../public/account.js", import.meta.url), "utf8");
const vendorSource = readFileSync(new URL("../public/vendor/supabase.js", import.meta.url), "utf8");
const vendorNote = readFileSync(new URL("../public/vendor/README.md", import.meta.url), "utf8");
assert.match(accountSource, /\/vendor\/supabase\.js/);
assert.doesNotMatch(accountSource, /esm\.sh/);
assert.match(vendorSource, /2\.118\.0/);
assert.match(vendorSource, /createClient/);
assert.match(vendorNote, /2\.118\.0/);
assert.match(vendorNote, /dist\/umd\/supabase\.js/);

console.log("ok");
