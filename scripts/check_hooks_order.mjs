// Regression check: no React hook calls after a conditional early return
// inside a component. That pattern changes the hook count between renders
// (e.g. signed-out vs signed-in) and crashes with
// "Rendered more hooks than during the previous render".
// Heuristic scan of top-level components in src/components + src/app pages.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const HOOK = /^\s{2}(?:const|let|var)?\s*.*\buse(State|Effect|Memo|Callback|Ref|Context|Reducer|Transition|Id|LayoutEffect)\s*\(/;
const files = [
  ...readdirSync("src/components").filter((f) => f.endsWith(".tsx")).map((f) => join("src/components", f)),
  "src/app/error.tsx",
  "src/app/global-error.tsx",
  "src/app/verify/page.tsx",
];

let failures = 0;
for (const file of files) {
  const lines = readFileSync(file, "utf8").split("\n");
  let component = null;
  let earlyReturnAt = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fn = line.match(/^(?:export\s+)?(?:default\s+)?function\s+([A-Z][A-Za-z0-9]*)/);
    if (fn) {
      component = fn[1];
      earlyReturnAt = null;
      continue;
    }
    if (!component) continue;
    // Conditional early return at component top level (2-space indent).
    if (/^ {2}if\s*\(.*\)\s*return\b/.test(line)) earlyReturnAt = i + 1;
    if (/^ {2}if\s*\(.*\)\s*\{\s*$/.test(line)) {
      for (let j = i + 1; j < Math.min(i + 4, lines.length); j++) {
        if (/^ {4}return\b/.test(lines[j])) earlyReturnAt = i + 1;
      }
    }
    if (earlyReturnAt && HOOK.test(line)) {
      console.error(`FAIL ${file}:${i + 1} hook in ${component} after conditional early return at line ${earlyReturnAt}`);
      failures++;
    }
  }
}
if (failures) {
  console.error(`check_hooks_order: ${failures} violation(s)`);
  process.exit(1);
}
console.log(`check_hooks_order: OK (${files.length} files, no hooks after conditional early returns)`);
