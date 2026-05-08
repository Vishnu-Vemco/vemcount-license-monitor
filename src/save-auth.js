require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const { AUTH_STATE_PATH } = require("./paths");

async function main() {
  fs.mkdirSync(path.dirname(AUTH_STATE_PATH), { recursive: true });

  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.goto(process.env.VEMCOUNT_LOGIN_URL || "https://vemcount.app", {
    waitUntil: "domcontentloaded"
  });

  console.log("Log in manually in the opened browser.");
  console.log("After login succeeds, return here and press Enter.");

  process.stdin.resume();
  process.stdin.once("data", async () => {
    await context.storageState({ path: AUTH_STATE_PATH });
    console.log(`Saved auth state to ${AUTH_STATE_PATH}`);
    await browser.close();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
