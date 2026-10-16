import assert from "node:assert/strict";
import { chooseSessionKey, movedCopy, parseHash, showTeamForms, TABS } from "../public/rules.js";

assert.deepEqual(TABS.map((tab) => tab.id), ["train", "progress", "me"]);
assert.ok(TABS.every((tab) => tab.label && tab.hash));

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

console.log("ok");
