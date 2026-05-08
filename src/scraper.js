const { chromium } = require("playwright");
const { classifyPeopleAttributes } = require("./license-parser");
const { apiEnabled, checkSensorViaApi } = require("./api-client");
const { AUTH_STATE_PATH } = require("./paths");

function sensorUrl(mac) {
  return `https://vemcount.app/xovis/sensors/${encodeURIComponent(mac)}/fullui/private/status`;
}

async function extractPeopleAttributes(page) {
  await page.waitForLoadState("domcontentloaded");

  const locator = page.locator("span.l-font-weight", { hasText: /People attributes/i }).first();
  await locator.waitFor({ timeout: Number(process.env.REQUEST_TIMEOUT_MS || 60000) });

  return locator.evaluate((label) => {
    const statusItem = label.closest(".card-status-item") || label.parentElement;
    const chip = statusItem?.querySelector(".mat-mdc-chip__text-label");
    return chip?.textContent?.replace(/\s+/g, " ").trim() || "";
  });
}

async function checkSensor(browser, mac, options = {}) {
  const warningDays = options.warningDays || Number(process.env.LICENSE_WARNING_DAYS || 30);

  if (apiEnabled()) {
    try {
      const apiResult = await checkSensorViaApi(mac, {
        warningDays,
        storageStatePath: options.storageStatePath || AUTH_STATE_PATH
      });

      if (apiResult) return apiResult;
    } catch (error) {
      console.warn(`API check failed for ${mac}; falling back to scraping: ${error.message}`);
    }
  }

  const url = sensorUrl(mac);
  const checkedAt = new Date().toISOString();
  let context;

  try {
    context = await browser.newContext({ storageState: options.storageStatePath || AUTH_STATE_PATH });
    const page = await context.newPage();
    page.setDefaultTimeout(Number(process.env.REQUEST_TIMEOUT_MS || 60000));

    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: Number(process.env.REQUEST_TIMEOUT_MS || 60000)
    });

    const bodyText = await page.locator("body").innerText({ timeout: 10000 }).catch(() => "");
    if (/login|sign in|username|password/i.test(bodyText) && !/people attributes/i.test(bodyText)) {
      throw new Error("Login page detected. Run npm run save-auth first.");
    }

    const peopleAttributesRaw = await extractPeopleAttributes(page);
    const classification = classifyPeopleAttributes(peopleAttributesRaw, warningDays);

    return {
      mac,
      url,
      checkedAt,
      peopleAttributesRaw,
      licenseStatus: classification.licenseStatus,
      daysLeft: classification.daysLeft,
      error: null,
      source: "scrape"
    };
  } catch (error) {
    return {
      mac,
      url,
      checkedAt,
      peopleAttributesRaw: "Error",
      licenseStatus: "unknown",
      daysLeft: null,
      error: error.message || "Unknown error",
      source: "scrape"
    };
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

async function createBrowser() {
  return chromium.launch({
    headless: String(process.env.HEADLESS || "true").toLowerCase() !== "false"
  });
}

module.exports = {
  createBrowser,
  checkSensor,
  sensorUrl,
  AUTH_STATE_PATH
};
