const fs = require("fs");
const path = require("path");

const ALERT_STATE_FILE = path.join(__dirname, "../data/alert-state.json");

function alertsEnabled() {
  return String(process.env.ENABLE_ALERTS || "false").toLowerCase() === "true";
}

function loadAlertState() {
  if (!fs.existsSync(ALERT_STATE_FILE)) {
    return {};
  }

  try {
    return JSON.parse(fs.readFileSync(ALERT_STATE_FILE, "utf8"));
  } catch {
    return {};
  }
}

function saveAlertState(state) {
  fs.mkdirSync(path.dirname(ALERT_STATE_FILE), { recursive: true });

  fs.writeFileSync(
    ALERT_STATE_FILE,
    JSON.stringify(state, null, 2),
    "utf8"
  );
}

async function sendTeamsMessage(text) {
  const webhook = process.env.TEAMS_WEBHOOK_URL;

  if (!webhook) {
    console.log("[alerts] Missing TEAMS_WEBHOOK_URL");
    return;
  }

  const payload = {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: {
          type: "AdaptiveCard",
          version: "1.2",
          body: [
            {
              type: "TextBlock",
              text: "🚨 VEMCOUNT ALERT",
              weight: "Bolder",
              size: "Large",
              color: "Attention",
            },
            {
              type: "TextBlock",
              text,
              wrap: true,
            },
          ],
        },
      },
    ],
  };

  const response = await fetch(webhook, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const responseText = await response.text();

  if (!response.ok) {
    console.log("[alerts] Teams webhook failed:");
    console.log(response.status);
    console.log(responseText);
  } else {
    console.log("[alerts] Teams alert sent");
  }
}

function buildAlertMessage(sensor, type) {
  const daysLeft = sensor.days_left ?? sensor.daysLeft;

  const lines = [
    `Type: ${type}`,
    `Group: ${sensor.sensor_group || sensor.sensorGroup || "Unknown"}`,
    `Sensor: ${sensor.sensor_name || sensor.sensorName || "Unknown"}`,
    `MAC: ${sensor.mac || "Unknown"}`,
    `Status: ${sensor.license_status || sensor.licenseStatus || "unknown"}`,
  ];

  if (daysLeft !== null && daysLeft !== undefined) {
    lines.push(`Days Left: ${daysLeft}`);
  }

  if (sensor.sensor_online === false || sensor.sensorOnline === false) {
    lines.push("Sensor State: OFFLINE");
  }

  lines.push(
    `Checked: ${sensor.checked_at || sensor.checkedAt || new Date().toISOString()}`
  );

  return lines.join("\n");
}

function getCurrentState(sensor) {
  return {
    status: String(sensor.license_status || sensor.licenseStatus || "unknown").toLowerCase(),
    online: sensor.sensor_online ?? sensor.sensorOnline ?? null,
    daysLeft: sensor.days_left ?? sensor.daysLeft ?? null,
  };
}

function getAlertType(previous, current) {
  if (current.online === false && previous.online !== false) {
    return "Sensor Offline";
  }

  if (current.status === "expired" && previous.status !== "expired") {
    return "License Expired";
  }

  if (current.status === "expiring" && previous.status !== "expiring") {
    return "License Expiring Soon";
  }

  return null;
}

async function processAlerts(results) {
  if (!alertsEnabled()) {
    console.log("[alerts] Disabled");
    return;
  }

  if (!Array.isArray(results) || results.length === 0) {
    console.log("[alerts] No results to process");
    return;
  }

  const state = loadAlertState();

  for (const sensor of results) {
    const mac = sensor.mac;

    if (!mac) continue;

    const current = getCurrentState(sensor);
    const previous = state[mac] || {};

    const alertType = getAlertType(previous, current);

    if (alertType) {
      await sendTeamsMessage(buildAlertMessage(sensor, alertType));
    } else {
      console.log(`[alerts] No change for ${mac}`);
    }

    state[mac] = {
      ...current,
      updatedAt: new Date().toISOString(),
    };
  }

  saveAlertState(state);
}

module.exports = {
  processAlerts,
};