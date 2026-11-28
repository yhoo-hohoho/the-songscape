import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright");

const baseUrl = "http://127.0.0.1:8095/";
const outputDir = fileURLToPath(new URL("../outputs/assets/", import.meta.url));
await fs.mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

async function save(name) {
  await page.screenshot({ path: path.join(outputDir, name), fullPage: false });
}

await page.goto(baseUrl, { waitUntil: "networkidle" });
await page.waitForTimeout(450);
await save("01-listening-room.png");

await page.getByRole("button", { name: "The Breakout Lab", exact: true }).first().click();
await page.waitForTimeout(450);
const input = page.getByRole("textbox", { name: "Search a song or artist" });
await input.fill("All Too Well");
await page.getByRole("button", { name: "Search" }).click();
await page.waitForTimeout(700);
const target = page.locator(".search-result").filter({ hasText: "All Too Well (Taylor's Version)" }).first();
if (await target.count()) {
  await target.click();
  await page.waitForTimeout(900);
}
await save("02-breakout-lab.png");

await page.getByRole("button", { name: "Open The Atlas" }).click();
await page.waitForTimeout(600);
await save("03-echo-atlas.png");

for (let index = 0; index < 3; index += 1) {
  await page.getByRole("button", { name: "Next page" }).click();
  await page.waitForTimeout(180);
}
await page.getByRole("button", { name: "Create The Kept Line" }).click();
await page.waitForTimeout(300);
await page.locator('textarea[name="line"]').fill("The road was quiet enough to hear the rain.");
await page.locator('input[name="detail"]').fill("a charcoal sweater and a paper ticket");
await page.locator('input[name="place"]').fill("the back seat of a taxi");
await page.locator('input[name="scent"]').fill("sandalwood perfume");
await page.locator('input[name="space"]').fill("rain at one in the morning");
await page.getByRole("button", { name: "Compose the card" }).click();
await page.waitForTimeout(1500);
await save("04-kept-line.png");

await browser.close();
