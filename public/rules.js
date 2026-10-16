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
    return { name: "me", tab: "me", redirect: "#/me" };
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
