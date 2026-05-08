const fs = require("fs");
const path = require("path");
const { JSON_DB_PATH } = require("./paths");

const dataDir = path.dirname(JSON_DB_PATH);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const initialDb = {
  sensors: [],
  checks: [],
  results: [],
  alerts: [],
  counters: {
    checkId: 0,
    resultId: 0,
    alertId: 0
  }
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function readDb() {
  if (!fs.existsSync(JSON_DB_PATH)) {
    writeDb(initialDb);
  }

  try {
    const raw = fs.readFileSync(JSON_DB_PATH, "utf-8");
    const parsed = JSON.parse(raw);

    return {
      ...clone(initialDb),
      ...parsed,
      counters: {
        ...initialDb.counters,
        ...(parsed.counters || {})
      }
    };
  } catch (error) {
    const backupPath = `${JSON_DB_PATH}.corrupt-${Date.now()}`;
    if (fs.existsSync(JSON_DB_PATH)) {
      fs.copyFileSync(JSON_DB_PATH, backupPath);
    }
    writeDb(initialDb);
    return clone(initialDb);
  }
}

function writeDb(db) {
  const tempPath = `${JSON_DB_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), "utf-8");
  fs.renameSync(tempPath, JSON_DB_PATH);
}

function updateDb(mutator) {
  const db = readDb();
  const result = mutator(db);
  writeDb(db);
  return result;
}

function replaceSensors(macs) {
  const uniqueMacs = [...new Set(macs.map((mac) => String(mac).trim()).filter(Boolean))];

  updateDb((db) => {
    db.sensors = uniqueMacs.map((mac) => ({
      mac,
      enabled: true,
      created_at: new Date().toISOString()
    }));
  });
}

function getEnabledSensors() {
  const db = readDb();
  return db.sensors
    .filter((sensor) => sensor.enabled !== false)
    .sort((a, b) => a.mac.localeCompare(b.mac))
    .map((sensor) => ({ mac: sensor.mac }));
}

function createCheck(total) {
  return updateDb((db) => {
    db.counters.checkId += 1;
    const check = {
      id: db.counters.checkId,
      started_at: new Date().toISOString(),
      finished_at: null,
      total,
      completed: 0,
      status: "running",
      error: null
    };
    db.checks.push(check);
    return check.id;
  });
}

function finishCheck(checkId, status, error = null) {
  updateDb((db) => {
    const check = db.checks.find((item) => item.id === Number(checkId));
    if (check) {
      check.finished_at = new Date().toISOString();
      check.status = status;
      check.error = error;
    }
  });
}

function incrementCheck(checkId) {
  updateDb((db) => {
    const check = db.checks.find((item) => item.id === Number(checkId));
    if (check) {
      check.completed += 1;
    }
  });
}

function insertResult(result) {
  updateDb((db) => {
    db.counters.resultId += 1;

    db.results.push({
      id: db.counters.resultId,
      check_id: Number(result.checkId),

      mac: result.mac,

      sensor_name: result.sensorName || "",
      sensor_group: result.sensorGroup || "",
      sensor_online: result.sensorOnline ?? null,
      license_service: result.licenseService ?? null,
      monitor_service: result.monitorService ?? null,
      update_service: result.updateService ?? null,

      people_attributes_raw: result.peopleAttributesRaw,

      license_status: result.licenseStatus,
      days_left: result.daysLeft,

      checked_at: result.checkedAt,

      url: result.url,
      error: result.error,

      source: result.source || "unknown"
    });
  });
}

function latestCheck() {
  const db = readDb();
  return clone([...db.checks].sort((a, b) => b.id - a.id)[0] || null);
}

function sortResults(results) {
  const rank = { expired: 1, expiring: 2, unknown: 3, healthy: 4 };
  return results.sort((a, b) =>
    (rank[a.license_status] || 9) - (rank[b.license_status] || 9) ||
    (a.days_left ?? 999999) - (b.days_left ?? 999999) ||
    a.mac.localeCompare(b.mac)
  );
}

function latestResults() {
  const check = latestCheck();
  if (!check) return [];

  const db = readDb();
  return clone(sortResults(db.results.filter((item) => item.check_id === check.id)));
}

function resultsForCheck(checkId) {
  const db = readDb();
  return clone(
    db.results
      .filter((item) => item.check_id === Number(checkId))
      .sort((a, b) => a.mac.localeCompare(b.mac))
  );
}

function previousProblemResults(currentCheckId) {
  const db = readDb();
  const previous = [...db.checks]
    .filter((check) => check.id < Number(currentCheckId) && check.status === "done")
    .sort((a, b) => b.id - a.id)[0];

  if (!previous) return [];

  return clone(
    db.results.filter((item) =>
      item.check_id === previous.id &&
      ["expired", "expiring", "unknown"].includes(item.license_status)
    )
  );
}

function historySummary(limit = 30) {
  const db = readDb();
  const checks = [...db.checks].sort((a, b) => b.id - a.id).slice(0, Number(limit)).reverse();

  return clone(checks.map((check) => {
    const results = db.results.filter((item) => item.check_id === check.id);
    return {
      id: check.id,
      started_at: check.started_at,
      finished_at: check.finished_at,
      status: check.status,
      expired: results.filter((item) => item.license_status === "expired").length,
      expiring: results.filter((item) => item.license_status === "expiring").length,
      healthy: results.filter((item) => item.license_status === "healthy").length,
      unknown: results.filter((item) => item.license_status === "unknown").length
    };
  }));
}

function insertAlertEvent(event) {
  updateDb((db) => {
    db.counters.alertId += 1;
    db.alerts.push({
      id: db.counters.alertId,
      check_id: Number(event.checkId),
      sent_at: new Date().toISOString(),
      channel: event.channel,
      expired_count: event.expiredCount,
      expiring_count: event.expiringCount,
      unknown_count: event.unknownCount,
      message: event.message || "",
      error: event.error || null
    });
  });
}

module.exports = {
  replaceSensors,
  getEnabledSensors,
  createCheck,
  finishCheck,
  incrementCheck,
  insertResult,
  latestCheck,
  latestResults,
  resultsForCheck,
  previousProblemResults,
  historySummary,
  insertAlertEvent
};
