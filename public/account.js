import { createClient } from "/vendor/supabase.js?v=__ASSET__";
import { supabasePublic } from "/config.js?v=__ASSET__";
import {
  commitPendingQueue,
  finishPendingRetry,
  guestCopyAfterFailure,
  mergeByClientId,
  overlayHeldPending,
  resultAfterUpload,
  missingClientIds,
  parseCache,
  pendingForUser,
  queuePending,
  readPendingQueue,
  saveFailureDisposition,
  shouldClearGuest,
  uploadUserId,
} from "/rules.js?v=__ASSET__";

const LEGACY_KEY = "soccer-training-v1";
const PENDING_KEY = "soccer-training-pending-v1";
const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
const MIN_PASSWORD = 6;
const AVATAR_BUCKET = "avatars";
const AVATAR_SIDE = 256;
const AVATAR_MIME = "image/jpeg";

const supabase = createClient(supabasePublic.url, supabasePublic.anonKey);
let shownAvatarUrl = null;

function emailFor(username) {
  return `${username}@players.soccer-training.invalid`;
}

function parseCredentials(username, password) {
  const name = String(username || "").trim().toLowerCase();
  if (!USERNAME_PATTERN.test(name)) {
    throw new Error("Usernames are 3 to 20 letters, numbers, or underscores.");
  }
  if (String(password || "").length < MIN_PASSWORD) {
    throw new Error(`Passwords need at least ${MIN_PASSWORD} characters.`);
  }
  return name;
}

function avatarObjectPath(userId) {
  return `${userId}/avatar.jpg`;
}

function parseAvatarPath(raw, userId) {
  if (typeof raw !== "string" || raw === "") return null;
  const path = avatarObjectPath(userId);
  return raw === path ? path : null;
}

function keepAvatarUrl(url) {
  if (shownAvatarUrl && shownAvatarUrl !== url) URL.revokeObjectURL(shownAvatarUrl);
  shownAvatarUrl = url || null;
  return shownAvatarUrl;
}

function isImageFile(file) {
  if (!file) return false;
  if (String(file.type || "").startsWith("image/")) return true;
  return /\.(jpe?g|png|gif|webp|heic|heif|bmp|avif)$/i.test(file.name || "");
}

async function squareJpeg(file) {
  if (!isImageFile(file)) throw new Error("Choose a photo.");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Could not read that photo.");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  if (!side) {
    bitmap.close();
    throw new Error("Could not read that photo.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_SIDE;
  canvas.height = AVATAR_SIDE;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Could not read that photo.");
  }
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  context.drawImage(bitmap, sx, sy, side, side, 0, 0, AVATAR_SIDE, AVATAR_SIDE);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, AVATAR_MIME, 0.85));
  if (!blob) throw new Error("Could not read that photo.");
  return blob;
}

async function readAvatarUrl(userId) {
  const first = await supabase.from("profiles").select("avatar_path").eq("id", userId).maybeSingle();
  const missingColumn = first.error && (first.error.code === "42703" || String(first.error.message || "").includes("avatar_path"));
  if (missingColumn || first.error || !first.data) return keepAvatarUrl(null);
  const path = parseAvatarPath(first.data.avatar_path, userId);
  if (!path) return keepAvatarUrl(null);
  const downloaded = await supabase.storage.from(AVATAR_BUCKET).download(path);
  if (downloaded.error || !downloaded.data) return keepAvatarUrl(null);
  return keepAvatarUrl(URL.createObjectURL(downloaded.data));
}

async function playerFrom(user) {
  if (!user) return keepAvatarUrl(null);
  return {
    id: user.id,
    username: user.user_metadata.username,
    avatarUrl: await readAvatarUrl(user.id),
  };
}

function fail(error, fallback, status) {
  if (!error) return;
  const failure = new Error(error.message || fallback);
  failure.disposition = saveFailureDisposition(error, status);
  failure.permanent = failure.disposition === "permanent";
  throw failure;
}

export async function currentPlayer() {
  const { data } = await supabase.auth.getSession();
  return playerFrom(data.session?.user);
}

export async function signUp(username, password) {
  const name = parseCredentials(username, password);
  const { data, error } = await supabase.auth.signUp({
    email: emailFor(name),
    password,
    options: { data: { username: name } },
  });
  if (error?.code === "user_already_exists") throw new Error("That username is taken.");
  fail(error, "Could not create the account.");
  return playerFrom(data.user);
}

export async function signIn(username, password) {
  const name = parseCredentials(username, password);
  const { data, error } = await supabase.auth.signInWithPassword({ email: emailFor(name), password });
  if (error?.code === "invalid_credentials") throw new Error("Wrong username or password.");
  fail(error, "Could not sign in.");
  return playerFrom(data.user);
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  fail(error, "Could not sign out.");
  keepAvatarUrl(null);
}

export async function setAvatar(file) {
  const player = await currentPlayer();
  if (!player) throw new Error("Sign in first.");
  const blob = await squareJpeg(file);
  const path = avatarObjectPath(player.id);
  const uploaded = await supabase.storage.from(AVATAR_BUCKET).upload(path, blob, {
    contentType: AVATAR_MIME,
    upsert: true,
  });
  fail(uploaded.error, "Could not save your photo.");
  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", player.id);
  fail(error, "Could not save your photo.");
  return { ...player, avatarUrl: await readAvatarUrl(player.id) };
}

export async function clearAvatar() {
  const player = await currentPlayer();
  if (!player) throw new Error("Sign in first.");
  const { error } = await supabase.from("profiles").update({ avatar_path: null }).eq("id", player.id);
  fail(error, "Could not remove your photo.");
  const removed = await supabase.storage.from(AVATAR_BUCKET).remove([avatarObjectPath(player.id)]);
  fail(removed.error, "Could not remove your photo.");
  return { ...player, avatarUrl: keepAvatarUrl(null) };
}

function toRow(userId, entry) {
  return {
    user_id: userId,
    client_id: entry.clientId,
    drill_id: entry.drillId,
    drill_name: entry.drillName,
    day: entry.day,
    day_label: entry.dayLabel,
    section: entry.section,
    emoji: entry.emoji,
    entry_type: entry.type,
    score: entry.score,
    value_label: entry.valueLabel,
    details: entry.details || {},
    created_at: entry.createdAt,
  };
}

function toEntry(row) {
  return {
    clientId: row.client_id,
    type: row.entry_type,
    score: Number(row.score),
    valueLabel: row.value_label,
    details: row.details,
    drillId: row.drill_id,
    drillName: row.drill_name,
    day: row.day,
    dayLabel: row.day_label,
    section: row.section,
    emoji: row.emoji,
    createdAt: new Date(row.created_at).toISOString(),
    receivedAt: row.received_at ? new Date(row.received_at).toISOString() : null,
  };
}

const PAGE_SIZE = 1000;

let heldByUser = {};

function readQueue() {
  let stored = {};
  try {
    stored = readPendingQueue(window.localStorage.getItem(PENDING_KEY));
  } catch {
    stored = {};
  }
  return overlayHeldPending(stored, heldByUser);
}

function writeQueue(queue) {
  const outcome = commitPendingQueue(queue, (payload) => {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify(payload));
  });
  heldByUser = outcome.held;
  return outcome;
}

async function upsertEntries(entries, userId) {
  const id = userId || (await currentPlayer())?.id;
  if (!id) throw new Error("Sign in first.");
  const owned = entries.filter((entry) => !entry.ownerId || entry.ownerId === id);
  if (!owned.length) return;
  const { error, status } = await supabase
    .from("entries")
    .upsert(owned.map((entry) => toRow(id, entry)), { onConflict: "user_id,client_id", ignoreDuplicates: true });
  fail(error, "Could not save to your account.", status);
}

function legacyEntries() {
  try {
    const records = parseCache(JSON.parse(window.localStorage.getItem(LEGACY_KEY) || "{}"));
    return Object.values(records).flat();
  } catch {
    return [];
  }
}

function groupEntries(entries) {
  return entries.reduce((records, entry) => {
    (records[entry.drillId] ||= []).push(entry);
    return records;
  }, {});
}

async function fetchEntries() {
  const rows = [];
  for (let from = 0; from < 50 * PAGE_SIZE; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("entries")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);
    fail(error, "Could not load your practice.");
    rows.push(...data.map(toEntry));
    if (data.length < PAGE_SIZE) break;
  }
  return rows.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export async function loadRecords() {
  const player = await currentPlayer();
  if (!player) return { records: {}, notices: [] };
  let serverEntries = await fetchEntries();
  const guest = legacyEntries();
  const missing = missingClientIds(serverEntries, guest);
  const notices = [];
  let failedGuest = [];
  if (guest.length && !missing.length && shouldClearGuest(true)) {
    window.localStorage.removeItem(LEGACY_KEY);
  } else if (missing.length) {
    try {
      await upsertEntries(missing, player.id);
    } catch (error) {
      failedGuest = missing;
      if (guestCopyAfterFailure(error.disposition, "upload") === "drop") {
        notices.push(error.message);
        window.localStorage.removeItem(LEGACY_KEY);
      }
    }
    if (!failedGuest.length) {
      try {
        serverEntries = await fetchEntries();
        if (shouldClearGuest(true)) window.localStorage.removeItem(LEGACY_KEY);
      } catch (error) {
        if (guestCopyAfterFailure(error.disposition, "read") === "drop") {
          window.localStorage.removeItem(LEGACY_KEY);
        } else {
          failedGuest = missing;
        }
        if (error?.message) notices.push(error.message);
      }
    }
  }
  const stillPending = [];
  let durabilityNotice = null;
  for (const entry of pendingForUser(readQueue(), player.id)) {
    let uploaded = missingClientIds(serverEntries, [entry]).length === 0;
    if (!uploaded) {
      const uploadAs = uploadUserId(entry, player.id);
      if (uploadAs) {
        try {
          await upsertEntries([entry], uploadAs);
          uploaded = true;
        } catch (error) {
          if (error.permanent) {
            uploaded = "permanent";
            notices.push(error.message);
          } else {
            stillPending.push(entry);
          }
        }
      }
    }
    const wrote = writeQueue(finishPendingRetry(readQueue(), player.id, entry.clientId, uploaded));
    if (wrote.notice) durabilityNotice = wrote.notice;
  }
  if (durabilityNotice) notices.push(durabilityNotice);
  const local = groupEntries([...failedGuest, ...stillPending]);
  return { records: mergeByClientId(groupEntries(serverEntries), local), notices };
}

export async function saveEntry(entry, userId) {
  const playerId = userId || (await currentPlayer())?.id;
  if (!playerId) throw new Error("Sign in first.");
  const owned = { ...entry, ownerId: playerId };
  const queued = writeQueue(queuePending(readQueue(), owned));
  try {
    await upsertEntries([owned], playerId);
  } catch (error) {
    if (error.permanent) {
      writeQueue(finishPendingRetry(readQueue(), playerId, owned.clientId, "permanent"));
      throw error;
    }
    if (queued.status === "held") throw new Error(queued.notice);
    throw error;
  }
  const settled = writeQueue(finishPendingRetry(readQueue(), playerId, owned.clientId, true));
  return resultAfterUpload(settled);
}

export function watchAuth(onChange) {
  return supabase.auth.onAuthStateChange((event, session) => {
    if (event === "INITIAL_SESSION") return;
    onChange(session?.user ?? null);
  });
}

function toTeam(row) {
  return row ? { id: row.id, name: row.name, joinCode: row.join_code } : null;
}

export async function myTeam() {
  const { data, error } = await supabase.from("teams").select("id,name,join_code").maybeSingle();
  fail(error, "Could not load your team.");
  return toTeam(data);
}

export async function createTeam(name) {
  const { data, error } = await supabase.rpc("create_team", { team_name: name });
  fail(error, "Could not create the team.");
  return toTeam(data);
}

export async function joinTeam(code) {
  const { data, error } = await supabase.rpc("join_team", { code });
  fail(error, "Could not join that team.");
  return toTeam(data);
}

export async function leaveTeam() {
  const { error } = await supabase.rpc("leave_team");
  fail(error, "Could not leave the team.");
}

export async function leaderboard() {
  const { data, error } = await supabase.rpc("team_leaderboard");
  fail(error, "Could not load the leaderboard.");
  return data.map((row) => ({
    username: row.username,
    saves7d: row.saves_7d,
    practiceDays7d: row.practice_days_7d,
    bestJuggling: row.best_juggling === null ? null : Number(row.best_juggling),
  }));
}
