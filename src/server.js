require("dotenv").config();

const express = require("express");
const cron = require("node-cron");
const path = require("path");
const { replaceSensors, getEnabledSensors, latestCheck, latestResults, historySummary } = require("./db");
const { runCheck, normalizeMacs } = require("./runner");

const app = express();
const port = Number(process.env.PORT || 3000);
let running = false;

function basicAuth(req, res, next) {
  const user = process.env.DASHBOARD_USERNAME;
  const pass = process.env.DASHBOARD_PASSWORD;
  if (!user || !pass) return next();

  const header = req.headers.authorization || "";
  const token = header.split(" ")[1] || "";
  const [providedUser, providedPass] = Buffer.from(token, "base64").toString().split(":");

  if (providedUser === user && providedPass === pass) return next();

  res.set("WWW-Authenticate", "Basic realm=\"Vemcount License Monitor\"");
  res.status(401).send("Authentication required");
}

app.use(express.json({ limit: "2mb" }));
app.use(basicAuth);
app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/api/status", (req, res) => {
  const check = latestCheck();
  const results = latestResults();
  const summary = {
    expired: results.filter((item) => item.license_status === "expired").length,
    expiring: results.filter((item) => item.license_status === "expiring").length,
    healthy: results.filter((item) => item.license_status === "healthy").length,
    unknown: results.filter((item) => item.license_status === "unknown").length
  };
  res.json({ running, check, summary, results });
});

app.get("/api/history", (req, res) => {
  res.json({ history: historySummary(Number(req.query.limit || 30)) });
});

app.get("/api/sensors", (req, res) => {
  res.json({ sensors: getEnabledSensors() });
});

app.post("/api/sensors", (req, res) => {
  const macs = normalizeMacs(req.body.macs || "");
  replaceSensors(macs);
  res.json({ ok: true, count: macs.length });
});

app.post("/api/run", async (req, res) => {
  if (running) {
    res.status(409).json({ ok: false, error: "Check already running." });
    return;
  }

  running = true;
  res.json({ ok: true, message: "Check started." });

  try {
    await runCheck();
  } catch (error) {
    console.error(error);
  } finally {
    running = false;
  }
});

const cronExpression = process.env.CHECK_CRON || "0 8 */10 * *";

cron.schedule(cronExpression, async () => {
  if (running) return;
  running = true;
  console.log(`Scheduled check started: ${new Date().toISOString()}`);

  try {
    await runCheck();
  } catch (error) {
    console.error(error);
  } finally {
    running = false;
  }
});

app.listen(port, () => {
  console.log(`Vemcount License Monitor JSONDB running at http://localhost:${port}`);
  console.log(`Schedule: ${cronExpression}`);
});
