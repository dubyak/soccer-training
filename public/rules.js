export const TABS = [
  { id: "train", label: "Train", hash: "#/" },
  { id: "progress", label: "Progress", hash: "#/progress" },
  { id: "me", label: "Me", hash: "#/me" },
];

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
