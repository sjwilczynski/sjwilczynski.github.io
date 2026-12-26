import { afterAll, describe, expect, test } from "bun:test";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import socialMedia from "../../src/content/social-media/data.json";
import concerts from "../../src/content/concerts/data.json";

const exec = promisify(execFile);
const tempRoots: string[] = [];

afterAll(async () => {
  await Promise.all(
    tempRoots.map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

// These integration cases deliberately build isolated copies: schema tests
// alone cannot prove that Astro wires validation and CV selection correctly.
// Fixtures live under test-results/ (inside the workspace so Vite resolves
// symlinked node_modules consistently) and reuse the workspace's hash-addressed
// Google Fonts cache while keeping each content data-store isolated.
async function createSiteFixture() {
  const workspace = process.cwd();
  const baseDir = join(workspace, "test-results");
  await mkdir(baseDir, { recursive: true });
  const fixture = await mkdtemp(join(baseDir, "site-build-test-"));
  tempRoots.push(fixture);

  const sharedFontsDir = join(workspace, "node_modules/.astro/fonts");
  const fixtureCacheDir = join(fixture, ".astro-cache");
  await Promise.all([
    mkdir(sharedFontsDir, { recursive: true }),
    mkdir(fixtureCacheDir, { recursive: true }),
    cp(join(workspace, "src"), join(fixture, "src"), { recursive: true }),
    cp(join(workspace, "package.json"), join(fixture, "package.json")),
    cp(join(workspace, "tsconfig.json"), join(fixture, "tsconfig.json")),
  ]);
  await Promise.all([
    symlink(join(workspace, "node_modules"), join(fixture, "node_modules")),
    symlink(sharedFontsDir, join(fixtureCacheDir, "fonts")),
    writeFile(
      join(fixture, "astro.config.ts"),
      `import config from ${JSON.stringify(join(workspace, "astro.config.ts"))};
export default { ...config, cacheDir: "./.astro-cache" };\n`,
    ),
  ]);
  return fixture;
}

function parseCvHtml(html: string) {
  const contacts: string[] = [];
  const sections: { heading: string; text: string }[] = [];
  let currentSection: { heading: string; text: string } | null = null;
  let inHeading = false;

  const rewriter = new HTMLRewriter()
    .on("header a", {
      element(el) {
        const href = el.getAttribute("href");
        if (href) contacts.push(href);
      },
    })
    .on("main section", {
      element(el) {
        currentSection = { heading: "", text: "" };
        sections.push(currentSection);
        el.onEndTag(() => {
          currentSection = null;
        });
      },
      text(chunk) {
        if (currentSection) currentSection.text += chunk.text;
      },
    })
    .on("main section h2", {
      element(el) {
        inHeading = true;
        el.onEndTag(() => {
          inHeading = false;
        });
      },
      text(chunk) {
        if (currentSection && inHeading) currentSection.heading += chunk.text;
      },
    });

  rewriter.transform(html);
  return {
    contacts,
    sections: sections.map((s) => ({
      heading: s.heading.trim(),
      text: s.text,
    })),
  };
}

describe("Astro build contracts", () => {
  test("CV selection is independent of translated headings and social icons", async () => {
    const fixture = await createSiteFixture();

    for (const lang of ["en", "pl"]) {
      const path = join(
        fixture,
        `src/content/skills/${lang}/2-certifications.json`,
      );
      const group: Record<string, unknown> = JSON.parse(
        await readFile(path, "utf8"),
      );
      await writeFile(
        path,
        JSON.stringify({ ...group, title: "Renamed credentials" }),
      );
    }
    await writeFile(
      join(fixture, "src/content/social-media/data.json"),
      JSON.stringify(
        socialMedia.map((entry) => ({
          ...entry,
          iconName: "fa:github",
          title: "Profile",
        })),
      ),
    );

    await exec("bun", ["run", "astro:build"], {
      cwd: fixture,
      timeout: 45_000,
    });

    for (const [route, certificationsHeading, skillsHeading] of [
      ["cv", "Certifications", "Skills"],
      ["pl/cv", "Certyfikaty", "Umiejętności"],
    ] as const) {
      const html = await readFile(
        join(fixture, `dist/${route}/index.html`),
        "utf8",
      );
      const content = parseCvHtml(html);

      expect(content.contacts).toContain(
        "https://www.linkedin.com/in/sjwilczynski/",
      );
      expect(
        content.sections.find(
          (section) => section.heading === certificationsHeading,
        )?.text,
      ).toContain("Oracle Certified Associate");
      expect(
        content.sections.find((section) => section.heading === skillsHeading)
          ?.text,
      ).not.toContain("Renamed credentials");
    }
  }, 60_000);

  test("invalid concert dates stop the content build with an actionable error", async () => {
    const fixture = await createSiteFixture();
    await writeFile(
      join(fixture, "src/content/concerts/data.json"),
      JSON.stringify(
        concerts.map((concert, index) =>
          index === 0 ? { ...concert, startDate: "31.02.2010" } : concert,
        ),
      ),
    );
    let errorText = "";
    let succeeded = false;
    try {
      await exec("bun", ["run", "astro:build"], {
        cwd: fixture,
        timeout: 45_000,
      });
      succeeded = true;
    } catch (err) {
      errorText = String(err) + ((err as { stderr?: string }).stderr ?? "");
    }
    expect(succeeded).toBe(false);
    expect(errorText).toMatch(
      /startDate[\s\S]*Date does not exist in the calendar/,
    );
  }, 60_000);
});
