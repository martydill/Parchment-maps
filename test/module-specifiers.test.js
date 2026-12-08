import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

// Every .js file under a directory, recursively.
async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return sourceFiles(path);
      return entry.name.endsWith(".js") ? [path] : [];
    }),
  );
  return nested.flat();
}

// A browser keys ES modules by their full URL, so "./panels.js?v=30" and
// "./panels.js" load two separate copies of one module, each with its own
// state. Internal imports name each module by its plain path; only the entry
// script in index.html carries a cache-busting query.
test("internal imports never add a query string to a module path", async () => {
  const offenders = [];
  for (const file of await sourceFiles("src")) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(
      /(?:from\s+|import\s*\(\s*)["']([^"']+\.js\?[^"']*)["']/g,
    ))
      offenders.push(`${file}: ${match[1]}`);
  }
  assert.deepEqual(offenders, []);
});
