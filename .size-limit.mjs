import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const DIST_DIR = "dist";
const INLINE_JS_PATH = ".astro/size-limit-inline.js";
const JS_SCRIPT_TYPES = new Set([
  "",
  "module",
  "text/javascript",
  "application/javascript",
]);

function walkHtml(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkHtml(fullPath));
    } else if (entry.name.endsWith(".html")) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function extractInlineScripts(html) {
  const scripts = [];
  const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  for (const [, attrs, body] of html.matchAll(pattern)) {
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const typeMatch = attrs.match(
      /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i,
    );
    const type = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? "")
      .trim()
      .toLowerCase();
    if (!JS_SCRIPT_TYPES.has(type)) continue;
    const trimmed = body.trim();
    if (trimmed) scripts.push(trimmed);
  }
  return scripts;
}

// Collect unique inline executable <script> blocks across built HTML routes so
// Astro's hoisted inline scripts and the head theme script count toward the JS
// budget alongside external bundles without shipping an extra file in dist/.
const uniqueInlineScripts = new Set();
if (existsSync(DIST_DIR)) {
  for (const htmlFile of walkHtml(DIST_DIR)) {
    for (const script of extractInlineScripts(readFileSync(htmlFile, "utf8"))) {
      uniqueInlineScripts.add(script);
    }
  }
}

mkdirSync(".astro", { recursive: true });
const bundledInlineJs = [...uniqueInlineScripts]
  .map((code) => `(() => {\n${code}\n})();`)
  .join("\n");
writeFileSync(INLINE_JS_PATH, bundledInlineJs, "utf8");

export default [
  {
    name: "CSS",
    path: "dist/**/*.css",
    limit: "6 KB",
  },
  {
    name: "JS",
    path: ["dist/**/*.js", INLINE_JS_PATH],
    limit: "7 KB",
  },
];
