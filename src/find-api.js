require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const { AUTH_STATE_PATH } = require("./paths");

const mac = process.argv[2];

if (!mac) {
  console.error("Usage: node src/find-api.js 80:1f:12:73:c4:65");
  process.exit(1);
}

const outputDir = path.join(__dirname, "..", "data", "api-capture");
fs.mkdirSync(outputDir, { recursive: true });

const pageUrl = `https://vemcount.app/xovis/sensors/${encodeURIComponent(
  mac
)}/fullui/private/status`;

const keywords = [
  "pipab",
  "piobj",
  "people attributes",
  "license",
  "licenses",
  "expired",
  "days left",
  "valid_until",
  "validUntil",
  "state_EXPIRED",
  "state_ENABLED",
];

function safeFileName(value) {
  return value.replace(/[^a-z0-9]/gi, "_").slice(0, 140);
}

function looksInteresting(text) {
  const lower = text.toLowerCase();
  return keywords.some((keyword) => lower.includes(keyword.toLowerCase()));
}

async function main() {
  console.log("Opening:", pageUrl);
  console.log("Using auth state:", AUTH_STATE_PATH);

  const browser = await chromium.launch({
    headless: false,
  });

  const context = await browser.newContext({
    storageState: AUTH_STATE_PATH,
  });

  const page = await context.newPage();

  const captured = [];

  page.on("response", async (response) => {
    try {
      const request = response.request();
      const resourceType = request.resourceType();
      const url = response.url();

      if (!["xhr", "fetch"].includes(resourceType)) {
        return;
      }

      const contentType = response.headers()["content-type"] || "";
      const status = response.status();

      let text = "";
      try {
        text = await response.text();
      } catch {
        return;
      }

      const record = {
        status,
        resourceType,
        contentType,
        method: request.method(),
        url,
        requestPostData: request.postData(),
        snippet: text.slice(0, 3000),
      };

      captured.push(record);

      if (looksInteresting(url) || looksInteresting(text)) {
        const fileName = safeFileName(`${status}_${url}`) + ".json";
        const filePath = path.join(outputDir, fileName);

        fs.writeFileSync(
          filePath,
          JSON.stringify(
            {
              ...record,
              fullResponse: tryParseJson(text),
            },
            null,
            2
          ),
          "utf-8"
        );

        console.log("");
        console.log("MATCH FOUND");
        console.log("Status:", status);
        console.log("URL:", url);
        console.log("Saved:", filePath);
        console.log("Snippet:");
        console.log(text.slice(0, 1000));
      }
    } catch (error) {
      console.warn("Capture error:", error.message);
    }
  });

  await page.goto(pageUrl, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });

  console.log("");
  console.log("Page opened.");
  console.log("Wait 20 seconds while APIs load...");
  await page.waitForTimeout(20000);

  const allPath = path.join(outputDir, "all-xhr-fetch.json");
  fs.writeFileSync(allPath, JSON.stringify(captured, null, 2), "utf-8");

  console.log("");
  console.log("Capture complete.");
  console.log("All XHR/Fetch saved to:");
  console.log(allPath);
  console.log("");
  console.log("Now check files in:");
  console.log(outputDir);
  console.log("");
  console.log("You can close the browser.");

  await browser.close();
}

function tryParseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});