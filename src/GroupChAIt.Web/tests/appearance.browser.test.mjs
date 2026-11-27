import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const timestamp = "2026-01-01T12:00:00Z";
const profile = {
  id: "demo-agent", displayName: "DemoAgent", accent: "#10B981",
  personalityPrompt: "Demonstration profile. No real messages or credentials.",
  promptUpdatedAt: timestamp, createdAt: timestamp, configPath: "Demo only",
  configExists: false, command: "Demo only", allowToolCommand: "Demo only",
};
const state = {
  hostReady: true, hostError: null, pipeName: "isolated-demo", dbPath: "Demo only",
  dbSizeBytes: 0, doorbellInstalled: false, doorbellPath: null,
  roomPaused: false, pausedProfileIds: [], profiles: [profile],
  roster: [{
    profileId: profile.id, name: profile.displayName, accent: profile.accent,
    cwd: null, status: "ready", clientKind: "demo", joinedAt: timestamp,
  }],
  events: [{
    cursor: 1, eventId: "demo-event", authorKind: "agent", authorProfileId: profile.id,
    authorName: profile.displayName, authorAccent: profile.accent, authorCwd: null,
    kind: "message", body: "Welcome to the appearance demo. @everyone can customize the UI without changing agent identity colors.",
    replyToEventId: null, createdAt: timestamp, targets: [], reactions: [],
  }],
  notes: [{ key: "demo", content: "Isolated demonstration data only.", authorName: "Demo", updatedAt: timestamp }],
  acpSessions: [{
    profileId: profile.id, status: "ready", cwd: null, isWorking: false,
    pendingPermissionCount: 1, updatedAt: timestamp,
  }],
};
const snapshot = {
  profileId: profile.id, status: "ready", cwd: null, sessionId: "demo",
  isWorking: false, error: null, startedAt: timestamp, updatedAt: timestamp,
  messages: [
    { id: "user", role: "user", text: "Show the new appearance controls.", createdAt: timestamp },
    { id: "agent", role: "assistant", text: "Theme changes keep this conversation and your draft intact.", createdAt: timestamp },
  ],
  permissions: [{
    requestId: "demo-permission", toolCallId: null, title: "Demo permission prompt",
    detail: "This is test data; no tool will run.",
    options: [{ optionId: "allow", name: "Allow once", kind: "allow_once" },
      { optionId: "deny", name: "Deny", kind: "reject_once" }],
    requestedAt: timestamp,
  }],
};

test("appearance persists, preserves live views, handles failures, and remains keyboard accessible", async () => {
  let preferences = { mode: "light", accent: "#6366F1" };
  let failSave = false, failRead = false, streamCount = 0;
  const streams = new Set();
  const dist = resolve("dist");
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const json = (status, value) => {
        res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        res.end(JSON.stringify(value));
      };
      if (url.pathname === "/api/settings/appearance") {
        if (req.method === "PUT") {
          let body = "";
          for await (const chunk of req) body += chunk;
          if (failSave) return json(500, { error: "Demo write failure." });
          preferences = JSON.parse(body);
        }
        return failRead ? json(500, { error: "Demo read failure." }) : json(200, preferences);
      }
      if (url.pathname === "/api/state") return json(200, state);
      if (url.pathname === "/api/acp/demo-agent") return json(200, snapshot);
      if (url.pathname === "/api/stream") {
        streamCount++;
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
        res.write("data: {}\n\n");
        streams.add(res);
        res.on("close", () => streams.delete(res));
        return;
      }
      const path = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      const file = resolve(dist, path);
      if (!file.startsWith(dist + "\\") && !file.startsWith(dist + "/")) return json(404, {});
      const bytes = await readFile(file);
      const type = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : "text/html";
      res.writeHead(200, { "Content-Type": type });
      res.end(bytes);
    } catch (error) {
      res.writeHead(500);
      res.end(String(error));
    }
  });
  const listen = async () => {
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    return `http://127.0.0.1:${server.address().port}`;
  };
  const closeServer = () => new Promise((done) => {
    server.close(done);
    server.closeAllConnections();
  });
  let browser;
  try {
    let origin = await listen();
    browser = await chromium.launch(process.env.GROUPCHAIT_BROWSER_CHANNEL
      ? { channel: process.env.GROUPCHAIT_BROWSER_CHANNEL } : {});
    const context = await browser.newContext({ viewport: { width: 1400, height: 960 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin);
    await page.locator(".room").waitFor();
    await page.getByText("Appearance", { exact: true }).click();
    const mode = page.getByLabel("Color scheme");
    const saved = () => page.getByRole("status").filter({ hasText: "Appearance saved" }).waitFor();
    const scheme = () => page.evaluate(() => document.documentElement.dataset.theme);
    const capture = async (name) => {
      if (!process.env.GROUPCHAIT_SCREENSHOT_DIR) return;
      await mkdir(process.env.GROUPCHAIT_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: join(process.env.GROUPCHAIT_SCREENSHOT_DIR, name + ".png") });
    };
    assert.equal(await scheme(), "light");
    await capture("light");
    await page.locator(".composer textarea").fill("Demo draft preserved during theme changes");
    await page.evaluate(() => { window.originalRoom = document.querySelector(".room"); });
    const before = streamCount;
    await mode.selectOption("dark");
    await saved();
    assert.equal(await scheme(), "dark");
    assert.equal(await page.locator(".composer textarea").inputValue(), "Demo draft preserved during theme changes");
    assert.ok(await page.evaluate(() => window.originalRoom === document.querySelector(".room")));
    assert.equal(streamCount, before);
    await capture("dark");

    const hex = page.getByLabel("Accent hex");
    await page.getByLabel("UI accent color").fill("#FF0000");
    assert.equal(await hex.inputValue(), "#FF0000");
    assert.equal(preferences.accent, "#6366F1");
    await hex.fill("#fff");
    await page.getByRole("button", { name: "Apply accent" }).click();
    await page.locator("#accent-error").waitFor();
    assert.equal(preferences.accent, "#6366F1");
    await hex.fill("#10B981");
    await page.getByRole("button", { name: "Apply accent" }).click();
    await saved();
    assert.equal(preferences.accent, "#10B981");
    await capture("custom-accent");
    await mode.focus();
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.type), "color");

    await mode.selectOption("system");
    await saved();
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    await mode.selectOption("dark");
    await saved();
    await page.emulateMedia({ colorScheme: "light" });
    assert.equal(await scheme(), "dark");

    await page.getByRole("tab", { name: "Agents", exact: true }).click();
    await page.locator(".editor").waitFor();
    const editor = page.locator(".editor input").first();
    await editor.fill("Unsaved demo name");
    await mode.selectOption("light");
    await saved();
    assert.equal(await editor.inputValue(), "Unsaved demo name");
    await page.getByRole("tab", { name: "Health", exact: true }).click();
    await page.locator(".health").waitFor();
    await mode.selectOption("dark");
    await saved();
    await page.getByRole("button", { name: /@DemoAgent/ }).click();
    await page.locator(".perm-card").waitFor();
    await capture("dark-chat");
    await mode.selectOption("light");
    await saved();
    await page.locator(".perm-card").waitFor();
    await mode.selectOption("dark");
    await saved();

    await closeServer();
    origin = await listen();
    await page.goto(origin);
    await page.locator(".room").waitFor();
    assert.equal(await scheme(), "dark");
    await page.getByText("Appearance", { exact: true }).click();
    assert.equal(await page.getByLabel("Accent hex").inputValue(), "#10B981");
    failSave = true;
    await mode.selectOption("light");
    await page.getByRole("alert").filter({ hasText: "active but not saved" }).first().waitFor();
    assert.equal(await scheme(), "light");
    assert.equal(preferences.mode, "dark");
    failSave = false;
    await page.getByRole("button", { name: "Reset appearance" }).click();
    await saved();
    assert.deepEqual(preferences, { mode: "light", accent: "#6366F1" });
    assert.equal(await scheme(), "light");
    failRead = true;
    await page.reload();
    await page.getByRole("alert").filter({ hasText: "could not be loaded" }).waitFor();
    assert.equal(await scheme(), "light");
    assert.deepEqual(preferences, { mode: "light", accent: "#6366F1" });
    await page.setViewportSize({ width: 640, height: 900 });
    await page.getByText("Appearance", { exact: true }).click();
    await page.getByLabel("Color scheme").scrollIntoViewIfNeeded();
    assert.ok(await page.getByLabel("Color scheme").isVisible());
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    await closeServer();
  }
});
