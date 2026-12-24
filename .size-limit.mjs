import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const INLINE_JS_PATH = ".astro/size-limit-inline.js";

// Collect unique inline executable <script> blocks across built HTML routes so
// Astro's hoisted inline scripts and the head theme script count toward the JS
// budget alongside external bundles without shipping an extra file in dist/.
const uniqueInlineScripts = new Set();
for (const htmlFile of globSync("dist/**/*.html").sort()) {
  const html = readFileSync(htmlFile, "utf8");
  for (const [, attrs, body] of html.matchAll(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
  )) {
    const code = body.trim();
    if (!code || /\bsrc\s*=/i.test(attrs) || /ld\+json/i.test(attrs)) continue;
    uniqueInlineScripts.add(code);
  }
}

mkdirSync(".astro", { recursive: true });
writeFileSync(
  INLINE_JS_PATH,
  [...uniqueInlineScripts].map((code) => `(() => {\n${code}\n})();`).join("\n"),
  "utf8",
);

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
