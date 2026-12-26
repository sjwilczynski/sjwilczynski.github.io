import { test, expect, type Page } from "@playwright/test";

// Classify rendered theme from observable page background luminance rather than
// pinning exact palette RGB literals.
const renderedTheme = (page: Page) =>
  page.evaluate((): "light" | "dark" => {
    const bg = getComputedStyle(document.body).backgroundColor;
    const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!match) throw new Error(`Unexpected background color: ${bg}`);
    const luminance =
      0.2126 * Number(match[1]) +
      0.7152 * Number(match[2]) +
      0.0722 * Number(match[3]);
    return luminance < 128 ? "dark" : "light";
  });

test.describe("Theme switching and OS preference", () => {
  test("persists manual dark theme across reload and toggles back to light", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("/");

    const toggle = page.getByRole("button", { name: "Toggle dark mode" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(await renderedTheme(page)).toBe("light");

    // Light -> Dark
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => renderedTheme(page)).toBe("dark");

    // Persists across full reload and ignores OS changes while pinned
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(await renderedTheme(page)).toBe("dark");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.emulateMedia({ colorScheme: "light" });
    expect(await renderedTheme(page)).toBe("dark");

    // Dark -> Light
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => renderedTheme(page)).toBe("light");

    // Reload stays light
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(await renderedTheme(page)).toBe("light");
  });

  test("honors a saved light theme override on /404 when the OS prefers dark", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/");

    const toggle = page.getByRole("button", { name: "Toggle dark mode" });
    await toggle.click();
    await expect.poll(() => renderedTheme(page)).toBe("light");

    await page.goto("/404");
    expect(await renderedTheme(page)).toBe("light");
  });

  test("follows OS dark preference by default and reacts live when no override is stored", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/");

    const toggle = page.getByRole("button", { name: "Toggle dark mode" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(await renderedTheme(page)).toBe("dark");

    // OS changes live while no manual override is stored
    await page.emulateMedia({ colorScheme: "light" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => renderedTheme(page)).toBe("light");

    await page.emulateMedia({ colorScheme: "dark" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => renderedTheme(page)).toBe("dark");
  });

  test("renders OS dark theme without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({
      colorScheme: "dark",
      javaScriptEnabled: false,
    });
    const page = await context.newPage();
    await page.goto("/");

    expect(await renderedTheme(page)).toBe("dark");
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

    await expect.poll(() => renderedTheme(page)).toBe("dark");
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(await renderedTheme(page)).toBe("dark");
    expect(errors).toEqual([]);
  });
});
