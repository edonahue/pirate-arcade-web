#!/usr/bin/env node
/**
 * Visual contrast check for Pirate Arcade CSS tokens.
 * Reads colors from src/styles/tokens.css (dark from :root, light from
 * [data-theme="light"]). Fails if any required pair is below its minimum.
 *
 * Usage:
 *   node scripts/check-visual-contrast.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveTokensPath() {
  const candidates = [
    path.resolve(__dirname, "../src/styles/tokens.css"),
    path.resolve(process.cwd(), "src/styles/tokens.css"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

const TOKENS_PATH = resolveTokensPath();

function hexToRgb(hex) {
  const h = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(h)) {
    throw new Error(`Unsupported hex color: ${hex}`);
  }
  return {
    r: parseInt(h.substring(0, 2), 16),
    g: parseInt(h.substring(2, 4), 16),
    b: parseInt(h.substring(4, 6), 16),
  };
}

function parseColor(value, tokenName) {
  const v = value.trim();
  if (v.toLowerCase() === "transparent") {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  if (v.startsWith("#")) {
    const rgb = hexToRgb(v);
    return { ...rgb, a: 1 };
  }
  const m = v.match(
    /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i,
  );
  if (m) {
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] === undefined ? 1 : Number(m[4]),
    };
  }
  throw new Error(
    `Token ${tokenName} has unsupported color value "${value}" (expected #rrggbb or rgba(...))`,
  );
}

function relativeLuminance({ r, g, b }) {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function blendOverBackground(fg, bg) {
  const a = fg.a;
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

function formatColor(c) {
  if (c.a < 1) {
    return `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})`;
  }
  return `#${[c.r, c.g, c.b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

function readTokensCss() {
  try {
    return fs.readFileSync(TOKENS_PATH, "utf8");
  } catch (err) {
    console.error(`❌ Could not read ${TOKENS_PATH}: ${err.message}`);
    process.exit(1);
  }
}

function extractBlock(css, selector) {
  // Match selector followed by { ... } (non-nested blocks in this file).
  const re = new RegExp(
    `${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([\\s\\S]*?)\\}`,
    "m",
  );
  const m = css.match(re);
  if (!m) {
    throw new Error(`Could not find ${selector} block in tokens.css`);
  }
  return m[1];
}

function parseBlock(block) {
  const tokens = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let m;
  while ((m = re.exec(block)) !== null) {
    tokens[m[1]] = m[2].trim();
  }
  return tokens;
}

function resolveValue(name, maps, stack = []) {
  // maps: [themeMap, darkMap] for lookup; missing in themeMap falls back to darkMap.
  const [themeMap, darkMap] = maps;
  const raw = Object.prototype.hasOwnProperty.call(themeMap, name)
    ? themeMap[name]
    : Object.prototype.hasOwnProperty.call(darkMap, name)
      ? darkMap[name]
      : undefined;

  if (raw === undefined) {
    throw new Error(`Missing token ${name}`);
  }
  if (stack.includes(name)) {
    throw new Error(
      `Cycle resolving token ${name}: ${[...stack, name].join(" -> ")}`,
    );
  }

  const varRe = /^var\(\s*(--[a-z0-9-]+)\s*\)$/i;
  const m = raw.match(varRe);
  if (m) {
    return resolveValue(m[1], maps, [...stack, name]);
  }

  // Also handle values that contain a var() somewhere inside (defensive).
  const innerVar = raw.match(/var\(\s*(--[a-z0-9-]+)\s*\)/i);
  if (innerVar && raw.trim() !== innerVar[0]) {
    // Not a pure var() reference; not expected, but treat as error for safety.
    // (No such case in current tokens.)
  }
  if (innerVar) {
    // If the whole value is just a var() we already handled; otherwise resolve the var.
    if (raw.trim() === innerVar[0]) {
      return resolveValue(innerVar[1], maps, [...stack, name]);
    }
  }

  return { raw, name };
}

function resolveColorToken(name, themeMap, darkMap) {
  const { raw } = resolveValue(name, [themeMap, darkMap], []);
  return parseColor(raw, name);
}

function getThemeTokens(css) {
  const rootBlock = extractBlock(css, ":root");
  const lightBlock = extractBlock(css, ':root[data-theme="light"]');
  const dark = parseBlock(rootBlock);
  const lightOverrides = parseBlock(lightBlock);
  // Light theme inherits dark values for missing tokens.
  const light = { ...dark, ...lightOverrides };
  return { dark, light };
}

function friendlyTokenName(token) {
  const names = {
    "--ink": "ink",
    "--ink-strong": "ink-strong",
    "--muted": "muted",
    "--accent": "accent",
    "--focus": "focus",
    "--bg": "page",
    "--surface": "surface",
    "--surface-card": "surface card",
    "--paper-cta-fg": "button words",
    "--paper-cta-bg": "button",
  };
  return names[token] || token.replace(/^--/, "");
}

function resolveBackground(name, themeMap, darkMap, pageBg) {
  const color = resolveColorToken(name, themeMap, darkMap);
  if (color.a < 1) {
    // A half clear ground is laid over --bg first, as now.
    return blendOverBackground(color, pageBg);
  }
  return color;
}

function checkTheme(themeName, themeMap, darkMap) {
  const pageBg = resolveColorToken("--bg", themeMap, darkMap);
  if (pageBg.a < 1) {
    throw new Error(`${themeName} theme: --bg must be an opaque color`);
  }

  const pairs = [
    { fg: "--ink", bg: "--bg", min: 4.5 },
    { fg: "--ink", bg: "--surface", min: 4.5 },
    { fg: "--ink", bg: "--surface-card", min: 4.5 },
    { fg: "--ink-strong", bg: "--bg", min: 4.5 },
    { fg: "--ink-strong", bg: "--surface", min: 4.5 },
    { fg: "--ink-strong", bg: "--surface-card", min: 4.5 },
    { fg: "--muted", bg: "--bg", min: 4.5 },
    { fg: "--muted", bg: "--surface", min: 4.5 },
    { fg: "--muted", bg: "--surface-card", min: 4.5 },
    { fg: "--accent", bg: "--bg", min: 4.5 },
    { fg: "--accent", bg: "--surface", min: 4.5 },
    { fg: "--paper-cta-fg", bg: "--paper-cta-bg", min: 4.5 },
    { fg: "--focus", bg: "--bg", min: 3 },
  ];

  let failures = 0;

  for (const pair of pairs) {
    const fg = resolveColorToken(pair.fg, themeMap, darkMap);
    const bg = resolveBackground(pair.bg, themeMap, darkMap, pageBg);

    // If foreground is semi-transparent, composite it over the background too.
    const fgResolved = fg.a < 1 ? blendOverBackground(fg, bg) : fg;

    const ratio = contrastRatio(fgResolved, bg);
    const pass = ratio >= pair.min;
    const label = `${friendlyTokenName(pair.fg)} on ${friendlyTokenName(pair.bg)}`;
    const status = pass ? "PASS" : "FAIL";
    console.log(
      `${status} ${themeName}, ${label} ${ratio.toFixed(1)}:1 (min ${pair.min}:1)`,
    );
    if (!pass) failures++;
  }

  return failures;
}

function main() {
  const css = readTokensCss();
  const { dark, light } = getThemeTokens(css);

  let failures = 0;
  failures += checkTheme("Dark", dark, dark);
  failures += checkTheme("Light", light, dark);

  if (failures > 0) {
    console.error(`\n${failures} contrast check(s) failed.`);
    process.exit(1);
  }

  console.log("\nAll contrast checks passed.");
}

main();
