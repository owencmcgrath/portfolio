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
  await page.click('#month-nav a[data-month-index="1"]');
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
