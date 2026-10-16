import { createClient } from "https://esm.sh/@supabase/supabase-js@2.118.0";
import { supabasePublic } from "/config.js";

const LEGACY_KEY = "soccer-training-v1";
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
  const { data, error } = await supabase.from("profiles").select("avatar_path").eq("id", userId).maybeSingle();
  if (error || !data) return keepAvatarUrl(null);
  const path = parseAvatarPath(data.avatar_path, userId);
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

function fail(error, fallback) {
  if (error) throw new Error(error.message || fallback);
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
  };
}

async function upsertEntries(entries) {
  const player = await currentPlayer();
  const { error } = await supabase
    .from("entries")
    .upsert(entries.map((entry) => toRow(player.id, entry)), { onConflict: "user_id,client_id", ignoreDuplicates: true });
  fail(error, "Could not save to your account.");
}

function legacyEntries() {
  try {
    const records = JSON.parse(window.localStorage.getItem(LEGACY_KEY) || "{}");
    return Object.values(records).flat().map((entry) => ({
      ...entry,
      clientId: `${entry.drillId}|${entry.createdAt}|${entry.score}`,
    }));
  } catch {
    return [];
  }
}

async function fetchEntries() {
  const { data, error } = await supabase.from("entries").select("*").order("created_at");
  fail(error, "Could not load your practice.");
  return data.map(toEntry);
}

export async function loadRecords() {
  let entries = await fetchEntries();
  const legacy = entries.length ? [] : legacyEntries();
  if (legacy.length) {
    await upsertEntries(legacy);
    entries = await fetchEntries();
  }
  return entries.reduce((records, entry) => {
    (records[entry.drillId] ||= []).push(entry);
    return records;
  }, {});
}

export async function saveEntry(entry) {
  await upsertEntries([entry]);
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
