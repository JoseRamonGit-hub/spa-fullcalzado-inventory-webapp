/**
 * Compare two production dist directories with the same inventory and no network.
 * node scripts/benchmark-inventory.mjs <baseline-dist> <candidate-dist> [products]
 * Set BROWSER_CHANNEL=msedge to use installed Edge instead of Playwright Chromium.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { chromium } from "playwright";

const [before, after, size = "1000"] = process.argv.slice(2);
assert(before && after, "Pass baseline and candidate dist directories");
const count = Number(size);
assert(Number.isInteger(count) && count >= 20);
const products = Array.from({ length: count }, (_, i) => ({
  id: String(i),
  code: "CAL-" + i,
  description: ["Botín negro", "Sandalia azul", "Zapato marrón"][i % 3],
  price_usd: 22,
  stock: 5,
  active: true,
  business_id: "shop",
  created_at: "2026-01-01",
}));
const user = { id: "user", role: "admin", name: "Benchmark", email: "bench@example.invalid" };
const fixture = {
  "/auth/v1/user": user,
  "/rest/v1/users": user,
  "/rest/v1/businesses": [{ id: "shop", name: "Benchmark" }],
  "/rest/v1/products": products,
};
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
async function measure(directory) {
  const page = await browser.newPage();
  try {
    const scripts = new Map();
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://inventory.test") {
        return route.fulfill({ json: fixture[url.pathname] ?? [], headers: { "access-control-allow-origin": "*" } });
      }
      const path = url.pathname === "/inventory" ? "/index.html" : url.pathname;
      const file = resolve(directory, "." + path);
      assert(file.startsWith(resolve(directory) + sep));
      const body = await readFile(file);
      if (path.endsWith(".js")) scripts.set(path, body);
      return route.fulfill({ path: file, body });
    });
    await page.addInitScript((user) => {
      localStorage.setItem(
        "supabase-auth-storage",
        JSON.stringify({
          user,
          access_token: "fixture",
          refresh_token: "fixture",
          token_type: "bearer",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        }),
      );
    }, user);
    await page.goto("http://inventory.test/inventory");
    const input = page.locator('input[aria-label^="Buscar productos"]');
    await page.getByText("CAL-0", { exact: true }).first().waitFor();
    const gzipBytes = [...scripts.values()].reduce((total, body) => total + gzipSync(body).length, 0);
    // Observe the first matching table row commit. Each edit must change that row.
    const timings = [];
    for (const [query, code] of [
      ["s", "CAL-1"],
      ["marron", "CAL-2"],
      ["botin", "CAL-0"],
      ["CAL-19", "CAL-19"],
    ]) {
      await page.evaluate((code) => {
        window.rowTiming = new Promise((resolve) => {
          document.addEventListener(
            "input",
            () => {
              const start = performance.now();
              const observer = new MutationObserver(() => {
                if (
                  ![...document.querySelectorAll("tbody tr:first-child td")].some(
                    (td) => td.textContent.trim() === code,
                  )
                )
                  return;
                observer.disconnect();
                resolve(performance.now() - start);
              });
              observer.observe(document.body, { subtree: true, childList: true, characterData: true });
            },
            { capture: true, once: true },
          );
        });
      }, code);
      await input.fill(query);
      await page.getByText(code, { exact: true }).first().waitFor();
      await page.waitForFunction(
        () => Promise.race([window.rowTiming.then(() => true), new Promise((r) => setTimeout(() => r(false), 100))]),
        {},
        { timeout: 5000 },
      );
      timings.push(await page.evaluate(() => window.rowTiming));
    }
    return { gzipBytes, timings };
  } finally {
    await page.close();
  }
}
try {
  const results = [[], []];
  for (let round = 0; round < 8; round++) {
    for (const i of round % 2 ? [1, 0] : [0, 1]) results[i].push(await measure([before, after][i]));
  }
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
  };
  console.log(
    JSON.stringify(
      {
        browser: browser.version(),
        count,
        results,
        summary: results.map((rows) => ({
          medianGzipBytes: median(rows.map((r) => r.gzipBytes)),
          medianFirstEditMs: median(rows.map((r) => r.timings[0])),
          medianLaterEditMs: median(rows.flatMap((r) => r.timings.slice(1))),
        })),
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
