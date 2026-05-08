const fs = require("fs");
const path = require("path");
const {
  getEnabledSensors,
  createCheck,
  finishCheck,
  incrementCheck,
  insertResult,
  replaceSensors,
  resultsForCheck
} = require("./db");
const { createBrowser, checkSensor } = require("./scraper");
const { processAlerts } = require("./alerts");

function normalizeMacs(text) {
  return [...new Set(String(text || "").split(/[\n,;\s]+/).map((item) => item.trim()).filter(Boolean))];
}

function importMacsFromCsv(filePath = path.join(__dirname, "..", "data", "macs.csv")) {
  if (!fs.existsSync(filePath)) return;

  const text = fs.readFileSync(filePath, "utf-8");
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const macs = lines
    .filter((line) => !/^mac$/i.test(line))
    .map((line) => line.split(",")[0].trim())
    .filter(Boolean);

  if (macs.length > 0) replaceSensors(macs);
}

async function runWithConcurrency(items, limit, worker) {
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      await worker(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runWorker));
}

async function runCheck() {
  //importMacsFromCsv();

  const sensors = getEnabledSensors();
  const macs = sensors.map((sensor) => sensor.mac);
  const checkId = createCheck(macs.length);

  if (macs.length === 0) {
    finishCheck(checkId, "done", "No MAC addresses configured.");
    return { checkId, total: 0 };
  }

  const browser = await createBrowser();
  const parallel = Math.max(1, Number(process.env.PARALLEL_BROWSERS || 3));

  try {
    await runWithConcurrency(macs, parallel, async (mac) => {
      const result = await checkSensor(browser, mac, {
        warningDays: Number(process.env.LICENSE_WARNING_DAYS || 30)
      });

      insertResult({ checkId, ...result });
      incrementCheck(checkId);
      console.log(`[${result.source}] [${result.licenseStatus}] ${mac}: ${result.peopleAttributesRaw}${result.error ? ` (${result.error})` : ""}`);
    });

    finishCheck(checkId, "done");
    const results = resultsForCheck(checkId);
    await processAlerts(results);
    return { checkId, total: macs.length };
  } catch (error) {
    finishCheck(checkId, "failed", error.message || "Check failed");
    throw error;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

module.exports = { runCheck, normalizeMacs, importMacsFromCsv };
