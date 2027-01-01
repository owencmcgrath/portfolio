// Core user-flow tests against the production build in dist/.
// These cover the interaction subsystems in scripts/script.js that
// have no unit tests: pill nav, month switching, preview overlay
// lifecycle (open/minimize/restore/close), and the ?openPost deep
// link the standalone pages' back-link relies on. Selectors use the
// load-bearing DOM contract from AGENTS.md (IDs/classes in index.html).
const { test, expect } = require("@playwright/test");

function trackPageErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

test("home page renders the about view", async ({ page }) => {
  const errors = trackPageErrors(page);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Owen McGrath" })
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("writing pill switches view and month nav switches months", async ({
  page,
}) => {
  await page.goto("/");
  await page.click('#pill-nav a[data-item="writing"]');
  await expect(
    page.getByRole("heading", { name: "December 2026" })
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "What I Read in 2026" })
  ).toBeVisible();

  // Months are sorted newest-first at runtime (Dec=0, Sep=1, Jul=2)
  // regardless of manifest array order.
  await page.click('#month-nav button[data-month-index="1"]');
  await expect(
    page.getByRole("heading", { name: "September 2026" })
  ).toBeVisible();
  await expect(page.getByText("Doing Hard Things")).toBeVisible();
});

test("preview opens, minimizes to the dock, restores, and closes", async ({
  page,
}) => {
  const errors = trackPageErrors(page);
  await page.goto("/");
  await page.click('#pill-nav a[data-item="writing"]');
  await page.getByRole("link", { name: "What I Read in 2026" }).click();

  await expect(page.locator("#preview-overlay")).toBeVisible();
  await expect(page.locator("#preview-path")).toContainText(
    "writings/2026-12/what-i-read-in-2026.html"
  );
  await expect(
    page.locator("#preview-overlay").getByRole("heading", {
      name: "What I Read in 2026",
    })
  ).toBeVisible();

  await page.click("#preview-yellow");
  await expect(page.locator("#preview-dock")).toBeVisible();
  await expect(page.locator(".preview-tab-restore")).toBeVisible();

  await page.locator(".preview-tab-restore").click();
  await expect(page.locator("#preview-overlay")).toBeVisible();

  await page.click("#preview-red");
  await expect(page.locator("#preview-overlay")).toBeHidden();
  expect(errors).toEqual([]);
});

test("preview narration follows the stoplights", async ({ page }) => {
  const errors = trackPageErrors(page);
  await page.goto("/");
  await page.click('#pill-nav a[data-item="writing"]');
  await page.getByRole("link", { name: "What I Read in 2026" }).click();
  const narration = page.locator("#preview-narration");
  await expect(narration).toHaveAttribute("aria-label", "Listen to article");

  // Yellow (minimize): playback continues while docked, the dock
  // tab shows the speaker icon, and restoring does not reset it.
  await narration.click();
  await expect(narration).toHaveAttribute("aria-pressed", "true");
  await page.click("#preview-yellow");
  await expect(page.locator(".preview-tab")).toHaveClass(
    /narration-playing/
  );
  await expect(page.locator(".preview-tab-narration-icon")).toBeVisible();
  await expect(page.locator(".preview-tab-restore")).toHaveAttribute(
    "aria-label",
    /narration playing/
  );
  await page.locator(".preview-tab-restore").click();
  await expect(page.locator("#preview-overlay")).toBeVisible();
  await expect(narration).toHaveAttribute("aria-pressed", "true");

  // Green (modified click opens a new tab): home-tab narration
  // pauses in place instead of doubling up with the new tab.
  // Meta rather than Control: Ctrl+click is a secondary click on
  // macOS Chromium and never reaches the button's click handler.
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    page.click("#preview-green", { modifiers: ["Meta"] }),
  ]);
  await expect(narration).toHaveAttribute("aria-pressed", "false");
  await expect(narration).toHaveAttribute("aria-label", "Resume narration");
  await popup.close();

  // Resuming plays again; red (close) stops and the next open of
  // the same article starts idle.
  await narration.click();
  await expect(narration).toHaveAttribute("aria-pressed", "true");
  await page.click("#preview-red");
  await expect(page.locator("#preview-overlay")).toBeHidden();
  await page.getByRole("link", { name: "What I Read in 2026" }).click();
  await expect(page.locator("#preview-overlay")).toBeVisible();
  await expect(narration).toHaveAttribute("aria-label", "Listen to article");
  expect(errors).toEqual([]);
});

test("openPost deep link opens the preview on load", async ({ page }) => {
  await page.goto("/?openPost=2026-12:what-i-read-in-2026.html");
  await expect(page.locator("#preview-overlay")).toBeVisible();
  await expect(page.locator("#preview-path")).toContainText(
    "writings/2026-12/what-i-read-in-2026.html"
  );
});

test("standalone post: footnotes, narration toggle, and back-link", async ({
  page,
}) => {
  const errors = trackPageErrors(page);
  await page.goto("/writings/2026-07/llms-as-grocery-stores.html");
  await expect(
    page.getByRole("heading", { name: "LLMs as Grocery Stores" })
  ).toBeVisible();

  // Footnote reference smooth-scrolls to the footnote body
  // (smooth-scroll.js preventDefaults the hash jump and Lenis-scrolls).
  await page.click('sup a[href="#fn1"]');
  await expect(page.locator("#fn1")).toBeInViewport();

  // Narration round button flips play (idle) <-> waveform (playing).
  const narration = page.locator("[data-narration-toggle]").first();
  await expect(narration).toHaveAttribute("aria-pressed", "false");
  await narration.click();
  await expect(narration).toHaveAttribute("aria-pressed", "true");
  await narration.click();
  await expect(narration).toHaveAttribute("aria-pressed", "false");

  // Back-link returns home and deep-links the same article's preview.
  await page.click(".back-link");
  await expect(page.locator("#preview-overlay")).toBeVisible();
  await expect(page.locator("#preview-path")).toContainText(
    "writings/2026-07/llms-as-grocery-stores.html"
  );
  expect(errors).toEqual([]);
});

test("Copy for Agents copies the llms.txt prompt and shows a toast", async ({
  page,
  context,
}) => {
  const errors = trackPageErrors(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const button = page.getByRole("button", { name: "Copy for Agents" });
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.locator("#agent-copy-toast")).toHaveText("Copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("/llms-full.txt");
  // Home and About tabs: hidden on Writing only, back on Home.
  await page.click('#pill-nav a[data-item="about"]');
  await expect(button).toBeVisible();
  await page.click('#pill-nav a[data-item="writing"]');
  await expect(button).toBeHidden();
  await page.click('#pill-nav a[data-item="home"]');
  await expect(button).toBeVisible();
  expect(errors).toEqual([]);
});

test("both page types link llms.txt via rel=describedby", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="describedby"]')).toHaveAttribute("href", "/llms.txt");
  await page.goto("/writings/2026-12/what-i-read-in-2026.html");
  await expect(page.locator('link[rel="describedby"]')).toHaveAttribute("href", "/llms.txt");
  const res = await page.request.get("/llms.txt");
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain("What I Read in 2026");
  const full = await page.request.get("/llms-full.txt");
  expect(full.status()).toBe(200);
  expect(await full.text()).toContain("## Résumé");
});

test("About tab shows paged place sections behind the rail", async ({
  page,
}) => {
  const errors = trackPageErrors(page);
  await page.goto("/");
  await expect(page.locator("#pill-nav a[role=tab]")).toHaveText(["Home", "About", "Writing"]);
  await page.click('#pill-nav a[data-item="about"]');
  const about = page.locator("#about-view");
  await expect(about).toBeVisible();
  await expect(page.locator("#home-view")).toBeHidden();
  await expect(page.locator("#month-nav")).toBeHidden();
  await expect(page.locator("#about-nav")).toBeVisible();
  // Paged like Writing: FNBO first, the other groups hidden.
  await expect(about.getByRole("heading", { name: "First National Bank of Omaha" })).toBeVisible();
  await expect(about.getByRole("heading", { name: "Technical Program Manager" })).toBeVisible();
  await expect(about.locator(".cv-group").nth(1)).toBeHidden();
  await expect(about.locator(".cv-group").nth(4)).toBeHidden();
  // Role index: numbered rows carry the dates; body date lines hidden.
  const rows = about.locator(".cv-group:not([hidden]) .cv-index li");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("01.");
  await expect(rows.nth(0)).toContainText("Technical Program Manager");
  await expect(rows.nth(0)).toContainText("June 2026 – Present");
  await expect(about.locator(".cv-group:not([hidden]) .cv-role .cv-meta").first()).toBeHidden();
  // Wheel mid-page scrolls content; at the bottom edge it pages.
  await about.evaluate((el) => {
    el.scrollTop = 300;
  });
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, 150);
  await expect(about.getByRole("heading", { name: "First National Bank of Omaha" })).toBeVisible();
  await about.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.mouse.wheel(0, 150);
  await expect(about.getByRole("heading", { name: "Creighton University" })).toBeVisible();
  // ArrowUp pages back once focus is off the pill tabs (Writing parity),
  // after the slide/paging lock (700ms, like the month scroll lock) clears.
  await page.waitForTimeout(700);
  await page.evaluate(() => globalThis.document.activeElement?.blur());
  await page.keyboard.press("ArrowUp");
  await expect(about.getByRole("heading", { name: "First National Bank of Omaha" })).toBeVisible();
  // Rail switches pages and moves aria-current.
  await page.click('#about-nav button[data-about-group="1"]');
  await expect(about.getByRole("heading", { name: "Creighton University" })).toBeVisible();
  await expect(about.getByRole("heading", { name: "Web Developer, Creighton iJay" })).toBeVisible();
  await expect(about.locator(".cv-group").nth(0)).toBeHidden();
  await expect(page.locator('#about-nav button[data-about-group="1"]')).toHaveAttribute("aria-current", "true");
  await page.click('#about-nav button[data-about-group="2"]');
  await expect(about.getByRole("heading", { name: "Pattern" })).toBeVisible();
  await expect(about.getByRole("heading", { name: "Business Analyst Intern" })).toBeVisible();
  // Single-role page: no index, so the date line stays in the body.
  await expect(about.locator(".cv-group:not([hidden]) .cv-index")).toHaveCount(0);
  await expect(about.locator(".cv-group:not([hidden]) .cv-role .cv-meta")).toBeVisible();
  await page.click('#about-nav button[data-about-group="3"]');
  await expect(about.getByRole("heading", { name: "Millard North High School" })).toBeVisible();
  await page.click('#about-nav button[data-about-group="4"]');
  await expect(about.getByRole("heading", { name: "Skills" })).toBeVisible();
  await expect(about.locator(".cv-group").nth(4)).toContainText("Snowflake");
  await expect(page.locator("#tab-about")).toHaveAttribute("aria-selected", "true");
  // Keyboard: ArrowRight from About activates Writing (rails swap).
  await page.focus("#tab-about");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#writing-view")).toBeVisible();
  await expect(about).toBeHidden();
  await expect(page.locator("#about-nav")).toBeHidden();
  await expect(page.locator("#month-nav")).toBeVisible();
  expect(errors).toEqual([]);
});

test("llms-full.txt carries the About write-ups", async ({ page }) => {
  const res = await page.request.get("/llms-full.txt");
  const text = await res.text();
  expect(text).toContain("## Experience, in Owen's words");
  expect(text).toContain("BluePrism");
  expect(text).toContain("June 2026 – Present");
});
