import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// Real graphics cards round sin() differently from pixel to pixel, so the hash
// breaks into blocks. Use the integer-free hash instead.
function collectTsFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      files.push(full);
    }
  }
  return files;
}

describe("shader noise hash", () => {
  it("uses a hash that does not break into blocks on real graphics cards", () => {
    const root = join(process.cwd(), "src/games");
    const files = collectTsFiles(root);
    expect(files.length).toBeGreaterThan(10);

    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const broken = /fract\(\s*sin\(/.test(source);
      expect(broken, relative(process.cwd(), file)).toBe(false);
    }
  });
});
