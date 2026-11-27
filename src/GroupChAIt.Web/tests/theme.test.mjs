import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  applyAppearance, contrastRatio, DEFAULT_APPEARANCE, normalizeAccent,
  parseAppearance, readableAccent, resolveScheme, SURFACES,
} from "../src/theme.ts";

test("settings reject malformed input and normalize valid accents", () => {
  assert.deepEqual(parseAppearance({ mode: "system", accent: "#abcdef" }),
    { mode: "system", accent: "#ABCDEF" });
  for (const input of [null, {}, { mode: "other", accent: "#123456" },
    { mode: "light", accent: "#fff" }, { mode: "dark", accent: 123 }]) {
    assert.throws(() => parseAppearance(input));
  }
  assert.throws(() => normalizeAccent("red"));
});

test("system preference affects only System mode", () => {
  assert.equal(resolveScheme("system", true), "dark");
  assert.equal(resolveScheme("system", false), "light");
  assert.equal(resolveScheme("light", true), "light");
  assert.equal(resolveScheme("dark", false), "dark");
});

test("custom accents provide AA text and focus contrast including hover surfaces", () => {
  for (const scheme of ["light", "dark"]) {
    for (const accent of ["#FFFFFF", "#000000", "#6366F1", "#10B981", "#FF0000", "#0000FF", "#FFFF00"]) {
      const adjusted = readableAccent(accent, scheme);
      for (const surface of SURFACES[scheme]) {
        assert.ok(contrastRatio(adjusted, surface) >= 4.5, `${accent} on ${surface}`);
      }
    }
  }
});

test("Health switch thumbs and hovered accent text meet actual CSS contrast thresholds", () => {
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  const light = css.match(/:root\s*\{([^}]+)\}/)[1];
  const dark = css.match(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/)[1];
  const token = (rules, name) => rules.match(new RegExp(`--${name}:\\s*(#[0-9a-f]+)`, "i"))[1];
  for (const [scheme, rules] of [["light", light], ["dark", dark]]) {
    for (const track of ["ready", "offline"]) {
      assert.ok(contrastRatio(token(rules, "switch-thumb"), token(rules, track)) >= 3,
        `${scheme} ${track} switch thumb`);
    }
    for (const accent of ["#6366F1", "#FFFFFF", "#000000", "#10B981"]) {
      assert.ok(contrastRatio(readableAccent(accent, scheme), token(rules, "hover")) >= 4.5);
    }
  }
});

test("applying and resetting appearance changes root tokens, not view identity", () => {
  const values = new Map();
  globalThis.document = { documentElement: {
    dataset: {}, style: { setProperty: (key, value) => values.set(key, value) },
  } };
  try {
    applyAppearance({ mode: "system", accent: "#ABCDEF" }, true);
    assert.equal(document.documentElement.dataset.theme, "dark");
    assert.equal(values.get("--ui-accent"), "#ABCDEF");
    applyAppearance(DEFAULT_APPEARANCE, true);
    assert.equal(document.documentElement.dataset.theme, "light");
    assert.equal(values.get("--ui-accent"), DEFAULT_APPEARANCE.accent);
  } finally {
    delete globalThis.document;
  }
});
