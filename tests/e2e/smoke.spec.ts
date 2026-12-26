import { test, expect } from "@playwright/test";

const SECTIONS = [
  "about",
  "experience",
  "education",
  "projects",
  "research",
  "skills",
  "achievements",
  "interests",
] as const;

test.describe("Smoke tests", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("all sections are present", async ({ page }) => {
    for (const section of SECTIONS) {
      const el = page.locator(`section#${section}`);
      await expect(el).toBeAttached();
    }
  });

  test("section reveal keeps its scroll-driven timeline through minification", async ({
    page,
  }) => {
    // The reveal is intentionally suppressed under prefers-reduced-motion, so
    // pin no-preference to keep this assertion deterministic across runners.
    await page.emulateMedia({ reducedMotion: "no-preference" });

    const supported = await page.evaluate(() =>
      CSS.supports("animation-timeline: view()"),
    );
    test.skip(!supported, "browser lacks scroll-driven animation support");

    // Regression guard: the CSS minifier used to fold `animation-timeline`
    // into the `animation` shorthand, producing invalid CSS that reset the
    // timeline to `auto` and silently disabled the reveal animation.
    const styles = await page
      .locator(".section-inner")
      .first()
      .evaluate((el) => {
        const cs = getComputedStyle(el);
        return { name: cs.animationName, timeline: cs.animationTimeline };
      });

    expect(styles.name).toBe("section-enter");
    expect(styles.timeline).toBe("view()");
  });

  test("navigation scrollspy highlights active section", async ({ page }) => {
    const skillsLink = page.getByRole("navigation").getByRole("link", {
      name: "Skills",
      exact: true,
    });

    await skillsLink.click();
    await expect(skillsLink).toHaveAttribute("aria-current", "location");
  });

  test("concerts disclosure expands, reveals top and bottom concerts on scroll, collapses, and works after EN->PL switch", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.locator("section#interests").scrollIntoViewIfNeeded();

    const showToggle = page.getByText(
      "Click here to view the full concerts list",
    );
    const hideToggle = page.getByText(
      "Click here to hide the full concerts list",
    );
    const items = page.locator(".timeline-element");

    await expect(showToggle).toBeVisible();
    await expect(items.first()).toBeHidden();

    // Expand
    await showToggle.click();
    await expect(hideToggle).toBeVisible();
    await expect(items.first()).toBeVisible();

    // Newest concert first (en-GB DD/MM/YYYY), oldest last, both settle at
    // full observable visibility without pinning live concert titles or CSS matrices.
    const cardOpacity = (item: ReturnType<typeof items.first>) =>
      item
        .locator(".timeline-content")
        .evaluate((el) => Number(getComputedStyle(el).opacity));

    const parseEnStartDate = (text: string) => {
      const match = text.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})/);
      if (!match) throw new Error(`Unexpected EN concert date: ${text}`);
      return new Date(
        Number(match[3]),
        Number(match[2]) - 1,
        Number(match[1]),
      ).getTime();
    };

    const firstDateEl = items.first().locator(".timeline-date--desktop");
    const lastDateEl = items.last().locator(".timeline-date--desktop");
    await expect(firstDateEl).toHaveText(
      /^\d{2}\/\d{2}\/\d{4}( - \d{2}\/\d{2}\/\d{4})?$/,
    );
    await expect(items.first().locator(".timeline-content")).toBeVisible();
    await expect.poll(() => cardOpacity(items.first())).toBe(1);

    await items.last().scrollIntoViewIfNeeded();
    await expect(lastDateEl).toHaveText(
      /^\d{2}\/\d{2}\/\d{4}( - \d{2}\/\d{2}\/\d{4})?$/,
    );
    await expect(items.last().locator(".timeline-content")).toBeVisible();
    await expect.poll(() => cardOpacity(items.last())).toBe(1);

    const firstTs = parseEnStartDate((await firstDateEl.textContent()) ?? "");
    const lastTs = parseEnStartDate((await lastDateEl.textContent()) ?? "");
    expect(firstTs).toBeGreaterThan(lastTs);

    // The guitar icon symbol is emitted once and reused across every concert
    // item with a real rendered box (catching broken <use> references).
    await expect(
      page.locator('.concerts-details symbol[id*="guitar"]'),
    ).toHaveCount(1);
    const icons = page.locator(".concerts-details .timeline-icon svg");
    expect(await icons.count()).toBeGreaterThan(1);
    const secondIconBox = await icons.nth(1).boundingBox();
    expect(secondIconBox?.width ?? 0).toBeGreaterThan(0);
    expect(secondIconBox?.height ?? 0).toBeGreaterThan(0);

    // Collapse and re-open to verify observer resets and replays cleanly.
    await hideToggle.scrollIntoViewIfNeeded();
    await hideToggle.click();
    await expect(showToggle).toBeVisible();
    await expect(items.first()).toBeHidden();

    await showToggle.click();
    await expect(items.first().locator(".timeline-content")).toBeVisible();
    await expect.poll(() => cardOpacity(items.first())).toBe(1);
    await hideToggle.click();
    await expect(items.first()).toBeHidden();

    // Switch EN -> PL via ClientRouter and verify concerts toggle works on /pl/.
    await page.getByRole("link", { name: "Switch to Polish (PL)" }).click();
    await expect(page).toHaveURL(/\/pl\/$/);
    await page.locator("section#interests").scrollIntoViewIfNeeded();

    const plShow = page.getByText(
      "Kliknij, aby zobaczyć pełną listę koncertów",
    );
    const plHide = page.getByText("Kliknij, aby ukryć pełną listę koncertów");
    await expect(plShow).toBeVisible();
    await plShow.click();
    await expect(plHide).toBeVisible();
    await expect(items.first()).toBeVisible();
    await expect(items.first().locator(".timeline-date--desktop")).toHaveText(
      /^\d{1,2}\.\d{2}\.\d{4}( - \d{1,2}\.\d{2}\.\d{4})?$/,
    );

    await plHide.click();
    await expect(plShow).toBeVisible();
    await expect(items.first()).toBeHidden();
  });

  test("concerts disclosure keeps first concert visible on mobile, works with JS disabled, and reveals when opened before load", async ({
    page,
    browser,
  }) => {
    // Mobile: opening the toggle must keep the concerts list in view AFTER
    // scrolling finishes (rather than scrolling up to #interests above the fold).
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const toggle = page.getByText("Click here to view the full concerts list");
    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();
    // Wait for smooth scroll to settle (scrollY unchanged for >150ms).
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          let lastY = window.scrollY;
          let stableMs = 0;
          let lastTime = performance.now();
          const check = (now: number) => {
            if (Math.abs(window.scrollY - lastY) < 1) {
              stableMs += now - lastTime;
              if (stableMs >= 200) return resolve();
            } else {
              lastY = window.scrollY;
              stableMs = 0;
            }
            lastTime = now;
            requestAnimationFrame(check);
          };
          requestAnimationFrame(check);
        }),
    );
    const firstCard = page
      .locator(".timeline-element")
      .first()
      .locator(".timeline-content");
    await expect(firstCard).toBeInViewport();
    await expect
      .poll(() =>
        firstCard.evaluate((el) => Number(getComputedStyle(el).opacity)),
      )
      .toBe(1);

    // Pre-load open (e.g. browser auto-expanding <details> for a text-fragment
    // URL or user clicking before astro:page-load): cards must still reveal.
    const firstTitle = (await firstCard.locator("h3").textContent())?.trim();
    if (!firstTitle) throw new Error("Missing first concert title");
    const fragmentPage = await browser.newPage({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "no-preference",
    });
    await fragmentPage.goto(`/#:~:text=${encodeURIComponent(firstTitle)}`);
    const fragmentCard = fragmentPage
      .locator(".timeline-element")
      .first()
      .locator(".timeline-content");
    await expect(fragmentCard).toBeVisible();
    await expect
      .poll(() =>
        fragmentCard.evaluate((el) => Number(getComputedStyle(el).opacity)),
      )
      .toBe(1);
    await fragmentPage.close();

    // JS disabled: native <details> opens and renders items at full opacity.
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const noJsPage = await ctx.newPage();
    await noJsPage.goto("/");
    const noJsToggle = noJsPage.getByText(
      "Click here to view the full concerts list",
    );
    await noJsToggle.scrollIntoViewIfNeeded();
    await noJsToggle.click();
    const noJsCard = noJsPage
      .locator(".timeline-element")
      .first()
      .locator(".timeline-content");
    await expect(noJsCard).toBeVisible();
    expect(
      await noJsCard.evaluate((el) => Number(getComputedStyle(el).opacity)),
    ).toBe(1);
    await ctx.close();
  });

  test("non-home routes avoid ClientRouter and only preload used normal-style fonts", async ({
    page,
  }) => {
    const getPreloadedFontFaces = () =>
      page.evaluate(() => {
        const preloadedUrls = Array.from(
          document.querySelectorAll<HTMLLinkElement>(
            'link[rel="preload"][as="font"]',
          ),
        ).map((link) => new URL(link.href).pathname);

        const faces: { url: string; family: string; style: string }[] = [];
        for (const sheet of document.styleSheets) {
          let rules: CSSRuleList;
          try {
            rules = sheet.cssRules;
          } catch {
            continue;
          }
          for (const rule of rules) {
            if (rule instanceof CSSFontFaceRule) {
              const src = rule.style.getPropertyValue("src");
              const match = src.match(/url\(["']?([^"')]+)["']?\)/);
              if (match?.[1]) {
                faces.push({
                  url: new URL(match[1], location.origin).pathname,
                  family: rule.style.getPropertyValue("font-family"),
                  style: rule.style.getPropertyValue("font-style"),
                });
              }
            }
          }
        }
        return preloadedUrls.map((url) => ({
          url,
          faces: faces.filter((face) => face.url === url),
        }));
      });

    // Home preloads only normal-style fonts (no eager italic Mulish preload).
    const homePreloads = await getPreloadedFontFaces();
    expect(homePreloads.length).toBeGreaterThan(0);
    for (const preload of homePreloads) {
      expect(preload.faces.length).toBeGreaterThan(0);
      expect(preload.faces.every((f) => f.style === "normal")).toBe(true);
    }

    // Printable CV routes ship zero JS; /404 ships zero external JS bundles
    // (only the tiny inline theme script to respect saved theme overrides).
    for (const route of ["/cv", "/pl/cv", "/404"]) {
      await page.goto(route);
      await expect(
        page.locator(route === "/404" ? "script[src]" : "script"),
      ).toHaveCount(0);

      const preloads = await getPreloadedFontFaces();
      expect(preloads.length).toBeGreaterThan(0);
      for (const preload of preloads) {
        expect(preload.faces.length).toBeGreaterThan(0);
        expect(preload.faces.every((f) => f.style === "normal")).toBe(true);
        if (route !== "/404") {
          expect(preload.faces.every((f) => !/Saira/i.test(f.family))).toBe(
            true,
          );
        }
      }
    }
  });

  // Characterization tests locking the content-model rendering: project link
  // text/href, the lone certification link, the comma-joined skills line, and a
  // podcast link must survive the JSON->Markdown/typed-data migration.
  test("project descriptions render real links on the home page", async ({
    page,
  }) => {
    const nova = page.getByRole("link", { name: "Nova Facade repository" });
    await expect(nova).toHaveAttribute(
      "href",
      "https://github.com/microsoft/nova-facade",
    );

    await expect(
      page.getByRole("link", { name: "Nova React Test Utils" }),
    ).toHaveAttribute(
      "href",
      "https://github.com/microsoft/nova-facade/blob/main/packages/nova-react-test-utils",
    );
  });

  test("certification link and podcast link render on the home page", async ({
    page,
  }) => {
    await expect(
      page.getByRole("link", { name: "Oracle Certified Associate" }),
    ).toHaveAttribute("href", /youracclaim\.com\/badges\//);

    await expect(
      page.getByRole("link", { name: "Radio Naukowe" }),
    ).toHaveAttribute(
      "href",
      "https://open.spotify.com/show/0O2XCgJvR6IuFgUBwOEUoL",
    );
  });

  test("printable CV preserves project links, skills order and cert link", async ({
    page,
  }) => {
    await page.goto("/cv");

    await expect(
      page.getByRole("link", { name: "Nova Facade repository" }),
    ).toHaveAttribute("href", "https://github.com/microsoft/nova-facade");

    // The first skills line is the (untitled) general-skills group, joined in
    // authoring order with ", ".
    await expect(page.locator(".skill-line").first()).toContainText(
      "Visual regression testing/unit testing, Design patterns, Code review, Analytical thinking, Algorithms & data structures, Building accessible interfaces",
    );

    await expect(
      page.getByRole("link", { name: "Oracle Certified Associate" }),
    ).toHaveAttribute("href", /youracclaim\.com\/badges\//);
  });

  test("printable CV page renders and is linked from home", async ({
    page,
  }) => {
    // Home page exposes a download link wired to the generated PDF.
    const downloadLink = page.getByRole("link", { name: "Download CV (PDF)" });
    await expect(downloadLink).toHaveAttribute("download");
    await expect(downloadLink).toHaveAttribute("href", /cv\.pdf$/);

    // The /cv page renders with its key sections, including the ones added
    // to match the printed CV (Interests, Certifications).
    await page.goto("/cv");
    for (const heading of [
      "Work experience",
      "Projects",
      "Skills",
      "Interests",
      "Education",
      "Certifications",
    ]) {
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    }
  });

  test("printable CV has no horizontal overflow on a narrow phone", async ({
    page,
  }) => {
    // The header contact line packs long, space-less URLs (GitHub, the personal
    // site, LinkedIn, email). Without wrapping they pushed the document wider
    // than the viewport and caused horizontal scrolling on phones.
    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto("/cv");

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));

    // Allow a 1px rounding tolerance; anything more means real overflow.
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });

  test("home page has no horizontal overflow on a narrow phone", async ({
    page,
  }) => {
    // The About social icons carry CSS-only hover tooltips. They used to stay
    // laid out (position:absolute, opacity:0) while hidden, so the rightmost
    // nowrap tooltip poked past the viewport and caused a horizontal scrollbar
    // at 320px. They are now `display:none` until hover/focus, leaving layout.
    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto("/");

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));

    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });

  test("social icon tooltip reveals on hover, stays hoverable, dismisses with Escape, and works after EN->PL switch", async ({
    page,
  }) => {
    const icon = page.getByRole("link", { name: "Linkedin" });
    const tooltip = page.getByText("Linkedin", { exact: true });

    await expect(tooltip).toBeHidden();

    await icon.hover();
    await expect(tooltip).toBeVisible();

    // WCAG 1.4.13 Hoverable: moving pointer onto the tooltip keeps it open.
    await tooltip.hover();
    await expect(tooltip).toBeVisible();

    // WCAG 1.4.13 Dismissible: Escape closes the tooltip without moving pointer.
    await page.keyboard.press("Escape");
    await expect(tooltip).toBeHidden();

    // Leaving and re-hovering re-enables the tooltip.
    await page.mouse.move(0, 0);
    await icon.hover();
    await expect(tooltip).toBeVisible();

    // Switch EN -> PL via ClientRouter and confirm Escape dismiss still works.
    await page.getByRole("link", { name: "Switch to Polish (PL)" }).click();
    await expect(page).toHaveURL(/\/pl\/$/);
    const plCvIcon = page.getByRole("link", { name: "Pobierz CV (PDF)" });
    const plCvTip = page.getByText("Pobierz CV (PDF)", { exact: true });
    await plCvIcon.hover();
    await expect(plCvTip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(plCvTip).toBeHidden();
  });

  test("social icon tooltip reveals on keyboard Tab and dismisses with Escape while keeping focus", async ({
    page,
  }) => {
    const linkedin = page.getByRole("link", { name: "Linkedin" });
    const tooltip = page.getByText("Linkedin", { exact: true });

    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      if (await linkedin.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(linkedin).toBeFocused();
    await expect(tooltip).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(tooltip).toBeHidden();
    await expect(linkedin).toBeFocused();

    // Tabbing away and back re-enables the tooltip.
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(linkedin).toBeFocused();
    await expect(tooltip).toBeVisible();
  });

  test("social icon tooltip stays inside viewport with no overflow on narrow mobile", async ({
    page,
  }) => {
    // Narrow mobile: rightmost tooltip ("Download CV (PDF)") stays inside [0, 320]
    // and never introduces horizontal scroll while hovered.
    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto("/");
    const cvLink = page.getByRole("link", { name: "Download CV (PDF)" });
    const cvTip = page.getByText("Download CV (PDF)", { exact: true });
    await cvLink.hover();
    await expect(cvTip).toBeVisible();

    const mobileBox = await cvTip.boundingBox();
    if (!mobileBox) throw new Error("missing mobile tooltip box");
    expect(mobileBox.x).toBeGreaterThanOrEqual(-1);
    expect(mobileBox.x + mobileBox.width).toBeLessThanOrEqual(321);

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });

  // The date-layout fix pairs each experience role with its own tenure inside
  // the same `.role-row` (rather than dumping every date in a trailing column
  // disconnected from the role). Guard the structural role<->date association.
  test("each experience role shows its tenure within its own row", async ({
    page,
  }) => {
    const rows = page.locator("section#experience .role-row");
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const row = rows.nth(i);
      await expect(row.locator("h3")).toHaveCount(1);
      // Every experience role carries its tenure as one or more nowrap ranges.
      await expect(row.locator(".role-date .range").first()).toBeVisible();
    }
  });

  test("experience tenure sits beside the title on desktop and stacks on a phone", async ({
    page,
  }) => {
    const row = page.locator("section#experience .role-row").first();
    const title = row.locator("h3");
    const date = row.locator(".role-date");

    // Desktop: the date shares the row with the title, flush to its right.
    await page.setViewportSize({ width: 1280, height: 900 });
    const desktopTitle = await title.boundingBox();
    const desktopDate = await date.boundingBox();
    if (!desktopTitle || !desktopDate) throw new Error("missing role boxes");
    expect(desktopDate.x).toBeGreaterThan(desktopTitle.x);
    expect(desktopDate.y).toBeLessThan(desktopTitle.y + desktopTitle.height);

    // Phone: the @container query stacks the date directly under the title,
    // left-aligned to the same edge, so the role<->date pairing stays obvious.
    await page.setViewportSize({ width: 320, height: 760 });
    const phoneTitle = await title.boundingBox();
    const phoneDate = await date.boundingBox();
    if (!phoneTitle || !phoneDate) throw new Error("missing role boxes");
    expect(phoneDate.y).toBeGreaterThanOrEqual(
      phoneTitle.y + phoneTitle.height - 2,
    );
    expect(Math.abs(phoneDate.x - phoneTitle.x)).toBeLessThanOrEqual(2);
  });
});
