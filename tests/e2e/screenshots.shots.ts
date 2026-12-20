import path from "node:path";
import { test, expect, seedBookmarks, configureProvider, setLanguage, grantPro, type Page } from "./fixtures";

/**
 * Marketing screenshots for the landing page. Not part of the regular E2E run
 * (the file name doesn't match *.e2e.ts); use `npm run screenshots`.
 * Output goes to $SCREENSHOTS_OUT (default: ./screenshots-out).
 */
const OUT = path.resolve(process.env.SCREENSHOTS_OUT ?? "screenshots-out");

const b = (title: string, url: string) => ({ title, url });

const FOLDERS = [
  {
    title: "Development",
    bookmarks: [
      b("GitHub - rust-lang/rust", "https://github.com/rust-lang/rust"),
      b("MDN Web Docs", "https://developer.mozilla.org/"),
      b("Svelte 5 documentation", "https://svelte.dev/docs"),
      b("Stack Overflow", "https://stackoverflow.com/"),
      b("TypeScript Handbook", "https://www.typescriptlang.org/docs/"),
      b("Tailwind CSS", "https://tailwindcss.com/docs"),
    ],
  },
  {
    title: "Cooking",
    bookmarks: [
      b("Sourdough bread for beginners", "https://www.kingarthurbaking.com/blog/sourdough"),
      b("Easy weeknight ramen", "https://www.seriouseats.com/ramen"),
      b("The Food Lab", "https://www.seriouseats.com/the-food-lab"),
    ],
  },
  {
    title: "Travel",
    bookmarks: [
      b("Lonely Planet — Japan", "https://www.lonelyplanet.com/japan"),
      b("Hiking trails in Portugal", "https://www.alltrails.com/portugal"),
      b("Skyscanner", "https://www.skyscanner.com/"),
    ],
  },
  {
    title: "Reading",
    bookmarks: [
      b("Paul Graham — Essays", "https://paulgraham.com/articles.html"),
      b("Hacker News", "https://news.ycombinator.com/"),
      b("The Verge", "https://www.theverge.com/"),
    ],
  },
  {
    title: "Old stuff",
    bookmarks: [
      b("Hacker News (again)", "https://news.ycombinator.com/"),
      b("Svelte docs", "https://svelte.dev/docs"),
    ],
  },
];

// These point at fake hosts the mock server answers for (see mock-server.ts), so the
// health check has real results to show without touching the network.
const HEALTH_DEMO = [
  b("Learn X in Y minutes", "http://learnxinyminutes.test/"),
  b("Vue.js guide", "http://vuejs-guide.test/"),
  b("Smitten Kitchen", "http://smittenkitchen.test/"),
  b("Wait But Why", "http://waitbutwhy.test/"),
  b("My first website (Geocities)", "http://geocities-fan.test/home"),
  b("Startup launch announcement", "http://startup-that-died.test/launch"),
  b("City council news, 2019", "http://oldnews.test/story"),
  b("Short link to the talk", "http://shortlink-moved.test/talk"),
];

const MESSY = [
  b("Learn Rust by example", "https://doc.rust-lang.org/rust-by-example/"),
  b("Best espresso machines of 2026", "https://www.wired.com/gallery/best-espresso-machines/"),
  b("Vite — next generation frontend tooling", "https://vite.dev/"),
  b("Kyoto in autumn: a local's guide", "https://www.lonelyplanet.com/kyoto"),
  b("Homemade pasta from scratch", "https://www.bonappetit.com/recipe/fresh-pasta"),
  b("Postgres indexing explained", "https://www.postgresql.org/docs/current/indexes.html"),
  b("Cheap flights to Lisbon", "https://www.kayak.com/flights/lisbon"),
  b("A tour of Go", "https://go.dev/tour/"),
  b("Why we left the cloud", "https://world.hey.com/dhh/why-we-left-the-cloud"),
  b("30-minute vegan curry", "https://www.bbcgoodfood.com/recipes/vegan-curry"),
  b("Docker for beginners", "https://docs.docker.com/get-started/"),
  b("Packing list for a week in Iceland", "https://guidetoiceland.is/packing"),
];

const NOTES: Record<string, string> = {
  "GitHub - rust-lang/rust": "The Rust compiler, standard library and tooling",
  "MDN Web Docs": "The reference for HTML, CSS and JavaScript",
  "Svelte 5 documentation": "Runes, snippets and the new reactivity model",
  "Stack Overflow": "Q&A for programming problems",
  "TypeScript Handbook": "The official guide to the type system",
  "Tailwind CSS": "Utility-first CSS framework docs",
  "Sourdough bread for beginners": "Starter, folding and baking, step by step",
  "Easy weeknight ramen": "A quick broth and toppings for busy evenings",
  "Lonely Planet — Japan": "Itineraries and practical tips for Japan",
  "Hiking trails in Portugal": "Trail maps and reviews along the coast",
  "Paul Graham — Essays": "Essays on startups, writing and ideas",
  "Hacker News": "Tech and startup news, ranked by the community",
  "Learn X in Y minutes": "Quick syntax tours of many languages",
  "Vue.js guide": "Official introduction to the Vue framework",
  "Smitten Kitchen": "Home-cooking blog with tested recipes",
  "Wait But Why": "Long-form illustrated essays on big topics",
  "My first website (Geocities)": "Personal homepage from the early web",
  "Startup launch announcement": "Launch post for a product that no longer exists",
  "City council news, 2019": "Local news archive",
  "Short link to the talk": "Redirect to a conference talk",
};
const TAGS: Record<string, string[]> = {
  "GitHub - rust-lang/rust": ["rust", "compiler", "open-source"],
  "MDN Web Docs": ["web", "reference", "javascript"],
  "Svelte 5 documentation": ["svelte", "frontend", "docs"],
  "Stack Overflow": ["q-and-a", "programming"],
  "TypeScript Handbook": ["typescript", "guide"],
  "Tailwind CSS": ["css", "frontend"],
  "Sourdough bread for beginners": ["baking", "recipe"],
  "Easy weeknight ramen": ["recipe", "japanese"],
  "Lonely Planet — Japan": ["travel", "japan", "guide"],
  "Hiking trails in Portugal": ["hiking", "portugal"],
  "Paul Graham — Essays": ["essays", "startups"],
  "Hacker News": ["news", "tech"],
  "Learn X in Y minutes": ["programming", "reference"],
  "Vue.js guide": ["frontend", "guide"],
  "Smitten Kitchen": ["recipe", "blog"],
  "Wait But Why": ["essays", "blog"],
};

function folderFor(url: string): string {
  const dev = /rust|vite|postgres|go\.dev|docker|github|mozilla|svelte/.test(url);
  if (dev) return "Bookmarks bar/Development";
  if (/espresso|pasta|curry/.test(url)) return "Bookmarks bar/Cooking";
  if (/lonelyplanet|kayak|guidetoiceland/.test(url)) return "Bookmarks bar/Travel";
  return "Bookmarks bar/Reading";
}

async function shot(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    // A real popup is sized to its content; fill the screenshot with the page background instead
    await page.addStyleTag({ content: "html{background:#fff}@media (prefers-color-scheme:dark){html{background:#111827}}" });
    await page.screenshot({ path: path.join(OUT, `${name}${scheme === "dark" ? "-dark" : ""}.png`) });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

test.use({ deviceScaleFactor: 2 });

test("screenshots", async ({ openPopup, mock, context, extensionId }) => {
  mock.folderFor = folderFor;
  const page = await openPopup();
  await page.setViewportSize({ width: 420, height: 760 });
  // A believable provider in the Insights card (*.test resolves to the mock server)
  await configureProvider(page, `http://api.openai.test:${new URL(mock.origin).port}/v1`);
  await page.evaluate(async () => {
    const { providerConfig } = await chrome.storage.local.get("providerConfig");
    await chrome.storage.local.set({ providerConfig: { ...providerConfig, model: "gpt-4o-mini" } });
  });
  await setLanguage(page, "en");
  await grantPro(page); // the screenshots show the full-featured app, nothing gated

  // 1. Health check over the fake hosts only
  await seedBookmarks(page, { folders: [{ title: "Bookmarks to check", bookmarks: HEALTH_DEMO }] });
  await page.reload();
  await page.getByRole("button", { name: "Health", exact: true }).click();
  await page.getByRole("button", { name: "Run Health Check" }).click();
  await expect(page.getByText(/Broken/i).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await shot(page, "health");

  // 2. The rest of the library
  await seedBookmarks(page, { uncategorized: MESSY, folders: FOLDERS });
  await page.reload();
  await page.getByRole("button", { name: "Duplicates", exact: true }).click();
  await page.getByRole("button", { name: "Scan for Duplicates" }).click();
  await expect(page.getByText(/Hacker News/).first()).toBeVisible({ timeout: 15_000 });
  await shot(page, "duplicates");

  // Notes and tags (Pro)
  mock.noteFor = (title) => NOTES[title] ?? "Saved for later reading";
  mock.tagsFor = (title) => TAGS[title] ?? ["reference"];
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Load Bookmarks" }).click();
  await page.getByRole("button", { name: /^Generate \(/ }).click();
  await expect(page.getByText(/Generated notes for/)).toBeVisible({ timeout: 20_000 });
  await shot(page, "notes");
  await page.getByRole("button", { name: "Tags", exact: true }).click();
  await page.getByRole("button", { name: "AI Generate" }).click();
  await expect(page.getByText(/Generated tags for/)).toBeVisible({ timeout: 20_000 });
  await shot(page, "tags");

  await page.reload(); // the dashboard recomputes its coverage on load
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await expect(page.getByText(/aren't in a folder/)).toBeVisible();
  await expect(page.getByText(/37 \/ 37/).first()).toBeVisible();
  await shot(page, "dashboard");

  // 3. Organize preview
  await page.getByRole("button", { name: "Organize", exact: true }).click();
  await page.getByRole("button", { name: "Organize Uncategorized" }).click();
  await expect(page.getByRole("button", { name: /Apply \d+ moves/ })).toBeVisible();
  await shot(page, "organize");

  // 4. Search
  await page.keyboard.press("Control+f");
  await page.getByRole("textbox").first().fill("docs");
  await page.waitForTimeout(400);
  await shot(page, "search");
  await page.keyboard.press("Escape");

  // 5. French
  await setLanguage(page, "fr");
  await page.reload();
  await page.getByRole("button", { name: "Accueil", exact: true }).click();
  await expect(page.getByText(/ne sont pas dans un dossier/)).toBeVisible();
  await shot(page, "dashboard-fr");
});
