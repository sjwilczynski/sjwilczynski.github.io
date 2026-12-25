import { test, expect, type Page } from "@playwright/test";

const LIGHT_BG = "rgb(242, 242, 242)";
const DARK_BG = "rgb(15, 20, 26)";

const bodyBg = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test.describe("Theme switching and OS preference", () => {
  test("persists manual dark theme across reload and toggles back to light", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("/");

    const toggle = page.getByRole("button", { name: "Toggle dark mode" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(await bodyBg(page)).toBe(LIGHT_BG);

    // Light -> Dark
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => bodyBg(page)).toBe(DARK_BG);

    // Persists across full reload and ignores OS changes while pinned
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(await bodyBg(page)).toBe(DARK_BG);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.emulateMedia({ colorScheme: "light" });
    expect(await bodyBg(page)).toBe(DARK_BG);

    // Dark -> Light
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => bodyBg(page)).toBe(LIGHT_BG);

    // Reload stays light
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(await bodyBg(page)).toBe(LIGHT_BG);
  });

  test("honors a saved light theme override on /404 when the OS prefers dark", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/");

    const toggle = page.getByRole("button", { name: "Toggle dark mode" });
    await toggle.click();
    await expect.poll(() => bodyBg(page)).toBe(LIGHT_BG);

    await page.goto("/404");
    expect(await bodyBg(page)).toBe(LIGHT_BG);
  });

  test("follows OS dark preference by default and reacts live when no override is stored", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/");

    const toggle = page.getByRole("button", { name: "Toggle dark mode" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(await bodyBg(page)).toBe(DARK_BG);

    // OS changes live while no manual override is stored
    await page.emulateMedia({ colorScheme: "light" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => bodyBg(page)).toBe(LIGHT_BG);

    await page.emulateMedia({ colorScheme: "dark" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => bodyBg(page)).toBe(DARK_BG);
  });

  test("renders OS dark theme without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({
      colorScheme: "dark",
      javaScriptEnabled: false,
    });
    const page = await context.newPage();
    await page.goto("/");

    expect(await bodyBg(page)).toBe(DARK_BG);
    await expect(page.locator(".theme-toggle .icon-sun")).toBeVisible();
    await expect(page.locator(".theme-toggle .icon-moon")).toBeHidden();
    await context.close();
  });

  test("handles rapid overlapping theme activations cleanly during view transitions", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.emulateMedia({
      colorScheme: "light",
      reducedMotion: "no-preference",
    });
    await page.goto("/");

    const toggle = page.getByRole("button", { name: "Toggle dark mode" });
    // Reach the toggle via keyboard Tab, then trigger 3 rapid Enter presses so
    // activations reach the button mid-transition (pointer clicks during an
    // active view transition hit the root overlay instead of the button).
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      if (await toggle.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(toggle).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");

    // The final overlapping transition must still run the radial clip-path wipe
    // (not have its styling stripped early by the aborted earlier transitions).
    const hasRadialWipe = () =>
      page.evaluate(() =>
        document.getAnimations().some((anim) => {
          const effect = anim.effect as KeyframeEffect | null;
          return (
            effect?.pseudoElement === "::view-transition-new(root)" &&
            effect.getKeyframes().some((kf) => "clipPath" in kf)
          );
        }),
      );
    await expect.poll(hasRadialWipe).toBe(true);

    // Once the final transition completes, no view-transition animations remain
    // and no unhandled AbortError rejections were logged.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document
              .getAnimations()
              .filter((anim) =>
                (
                  anim.effect as KeyframeEffect | null
                )?.pseudoElement?.startsWith("::view-transition"),
              ).length,
        ),
      )
      .toBe(0);
    await expect.poll(() => bodyBg(page)).toBe(DARK_BG);
    expect(errors).toEqual([]);
  });
});
