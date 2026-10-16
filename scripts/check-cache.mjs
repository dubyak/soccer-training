import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nginx = readFileSync(path.join(repo, "nginx.conf"), "utf8");
const html = readFileSync(path.join(repo, "public/index.html"), "utf8");
const appSource = readFileSync(path.join(repo, "public/app.js"), "utf8");
const accountSource = readFileSync(path.join(repo, "public/account.js"), "utf8");
const entrypoint = readFileSync(path.join(repo, "scripts/docker-entrypoint.sh"), "utf8");
const mediaLine = nginx.split("\n").find((line) => line.includes("mp4"));

assert.match(html, /\/app\.css\?v=__ASSET__/);
assert.match(html, /\/app\.js\?v=__ASSET__/);
assert.match(appSource, /\/account\.js\?v=__ASSET__/);
assert.match(appSource, /\/rules\.js\?v=__ASSET__/);
assert.match(accountSource, /\/vendor\/supabase\.js\?v=__ASSET__/);
assert.match(accountSource, /\/config\.js\?v=__ASSET__/);
assert.match(accountSource, /\/rules\.js\?v=__ASSET__/);
assert.match(nginx, /location \/ \{[^}]*Cache-Control "no-cache"/);
assert.match(nginx, /\\\.\(js\|css\)\$ \{[^}]*Cache-Control "no-cache"/);
const mediaExts = mediaLine.match(/\(([^)]+)\)/)[1].split("|");
assert.equal(mediaExts.includes("js"), false);
assert.equal(mediaExts.includes("css"), false);
assert.match(entrypoint, /__ASSET__/);

const STAMP = "deploy2";
const root = path.join(repo, "public");
let mode = "old";
const hits = [];

function disk(pathname) {
  const relative = pathname.replace(/^\/+/, "");
  const file = path.resolve(root, relative);
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) return null;
  return readFileSync(file);
}

function stripAsset(text) {
  return text.replaceAll("?v=__ASSET__", "");
}

function stamp(text) {
  return text.replaceAll("__ASSET__", STAMP);
}

function withoutWatchAuth(text) {
  const start = text.indexOf("export function watchAuth");
  const end = text.indexOf("\n}\n", start);
  if (start < 0 || end < 0) throw new Error("watchAuth block missing");
  return text.slice(0, start) + text.slice(end + 3);
}

const accountText = readFileSync(path.join(root, "account.js"), "utf8");
const staleAccount = stripAsset(withoutWatchAuth(accountText));

function typeFor(pathname) {
  if (pathname.endsWith(".js")) return "text/javascript";
  if (pathname.endsWith(".css")) return "text/css";
  if (pathname.endsWith(".json")) return "application/json";
  if (pathname.endsWith(".html")) return "text/html; charset=utf-8";
  if (pathname.endsWith(".png")) return "image/png";
  if (pathname.endsWith(".ico")) return "image/x-icon";
  if (pathname.endsWith(".mp4")) return "video/mp4";
  return "application/octet-stream";
}

const server = createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  hits.push(url.pathname + url.search);
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  const versioned = url.searchParams.get("v") === STAMP;
  const freshAccount = versioned && pathname === "/account.js";
  let body;
  try {
    body = disk(pathname);
  } catch {
    res.writeHead(404);
    res.end("missing");
    return;
  }
  if (pathname === "/account.js" && !freshAccount) body = Buffer.from(staleAccount);
  else if (pathname.endsWith(".js") || pathname.endsWith(".html")) {
    const text = body.toString("utf8");
    body = Buffer.from(mode === "new" && (versioned || pathname.endsWith(".html")) ? stamp(text) : stripAsset(text));
  }
  const headers = { "Content-Type": typeFor(pathname) };
  if (pathname.endsWith(".html")) {
    if (mode === "new") headers["Cache-Control"] = "no-cache";
  } else if (pathname.endsWith(".js") || pathname.endsWith(".css")) {
    headers["Cache-Control"] = mode === "old" ? "public, max-age=604800" : "no-cache";
  }
  res.writeHead(200, headers);
  res.end(body);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}/`;
const profile = mkdtempSync(path.join(tmpdir(), "soccer-cache-"));
const debugPort = 9600 + Math.floor(Math.random() * 300);
const chromeBin = "/usr/bin/google-chrome-stable";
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

async function evaluate(send, expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "evaluate failed");
  return result.result.value;
}

async function waitFor(send, expression, timeoutMs = 20000) {
  const start = Date.now();
  let last = "";
  while (Date.now() - start < timeoutMs) {
    last = await evaluate(send, expression);
    if (last) return last;
    await delay(100);
  }
  const text = await evaluate(send, "document.body.innerText");
  throw new Error(`timed out waiting for ${expression}\n${text}`);
}

try {
  const page = await debugReady();
  const client = connect(page.webSocketDebuggerUrl);
  await client.opened;
  await client.send("Page.enable");
  await client.send("Network.enable");
  await client.send("Page.navigate", { url: base });
  const broken = await waitFor(
    client.send.bind(client),
    "document.body.innerText.includes('account.watchAuth is not a function') ? document.body.innerText : ''",
  );
  assert.match(broken, /Could not load drills/);
  console.log("PASS stale account.js breaks the new app.js");

  mode = "new";
  hits.length = 0;
  await client.send("Page.reload", { ignoreCache: false });
  const healed = await waitFor(
    client.send.bind(client),
    "/next up/i.test(document.body.innerText) && !document.body.innerText.includes('watchAuth') ? document.body.innerText : ''",
  );
  assert.match(healed, /next up/i);
  console.log(hits.filter((hit) => hit.includes(".js")).join("\n"));
  assert.equal(hits.some((hit) => hit.startsWith("/account.js?v=deploy2")), true);
  assert.equal(hits.some((hit) => hit === "/account.js"), false);
  console.log("PASS reload after the old 7-day cache loads versioned modules");
  client.ws.close();
} finally {
  server.close();
  try { chrome.kill("SIGKILL"); } catch { }
  await delay(200);
  rmSync(profile, { recursive: true, force: true });
}
