const fs = require("fs");
const { classifyPeopleAttributes } = require("./license-parser");
const { AUTH_STATE_PATH } = require("./paths");

function apiEnabled() {
  return String(process.env.USE_VEMCOUNT_API || "false").toLowerCase() === "true";
}

function buildApiUrl(mac) {
  const template = process.env.VEMCOUNT_API_URL || "";
  return template.replace("{mac}", encodeURIComponent(mac));
}

function loadCookieHeaderFromStorageState(storageStatePath = AUTH_STATE_PATH) {
  if (!fs.existsSync(storageStatePath)) return "";

  const state = JSON.parse(fs.readFileSync(storageStatePath, "utf-8"));
  const cookies = state.cookies || [];

  return cookies
    .filter((cookie) =>
      cookie.domain &&
      (cookie.domain.includes("vemcount.app") || cookie.domain.includes("log.vemcount.com"))
    )
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

function findPeopleAttributesInJson(data) {
  const pipab = data?.licenses?.find?.((item) => item.feature === "PIPAB");

  if (!pipab) return null;

  const state = String(pipab.state || "").toUpperCase();
  const remainingDays = Number(pipab.remaining_days ?? pipab.remainingDays ?? 0);

  if (state === "NOT_LICENSED") return "Not licensed";
  if (state === "EXPIRED") return "Expired";

  if (state === "ENABLED") {
    return remainingDays > 0 ? `${remainingDays} days left` : "Active";
  }

  if (state === "TEST_ENABLED") {
    return remainingDays > 0 ? `${remainingDays} days left` : "Trial";
  }

  return state || null;
}
async function fetchSensorIdentity(mac, options = {}) {
  const url = `https://vemcount.app/xovis/sensors/${encodeURIComponent(mac)}/api/v5/device/id`;

  const headers = {
    accept: "application/json, text/plain, */*",
    "x-requested-with": "XMLHttpRequest",
  };

  const cookieHeader = loadCookieHeaderFromStorageState(options.storageStatePath);
  if (cookieHeader) headers.cookie = cookieHeader;

  const response = await fetch(url, {
    method: "GET",
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    return {
      sensorName: "",
      sensorGroup: "",
    };
  }

  const data = await response.json();

  return {
    sensorName: data.name || "",
    sensorGroup: data.group || "",
  };
}
async function fetchSensorOnlineState(mac, options = {}) {
  const url = `https://vemcount.app/xovis/sensors/${encodeURIComponent(mac)}/api/v5/network/remotes/services/state`;

  const headers = {
    accept: "application/json, text/plain, */*",
    "x-requested-with": "XMLHttpRequest",
  };

  const cookieHeader = loadCookieHeaderFromStorageState(options.storageStatePath);
  if (cookieHeader) headers.cookie = cookieHeader;

  try {
    const response = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    if (!response.ok) {
      return {
        sensorOnline: false,
        licenseService: false,
        monitorService: false,
        updateService: false,
      };
    }

    const data = await response.json();

    return {
      sensorOnline: Boolean(data.connected),
      licenseService: Boolean(data.active_services?.license),
      monitorService: Boolean(data.active_services?.monitor_service),
      updateService: Boolean(data.active_services?.update_service),
    };
  } catch (_) {
    return {
      sensorOnline: false,
      licenseService: false,
      monitorService: false,
      updateService: false,
    };
  }
}

async function checkSensorViaApi(mac, options = {}) {
  if (!apiEnabled()) return null;

  const url = buildApiUrl(mac);
  if (!url) throw new Error("USE_VEMCOUNT_API=true but VEMCOUNT_API_URL is empty.");

  const headers = {
    accept: "application/json, text/plain, */*",
    "x-requested-with": "XMLHttpRequest",
  };

  if (process.env.VEMCOUNT_API_TOKEN) {
    headers.Authorization = `Bearer ${process.env.VEMCOUNT_API_TOKEN}`;
  }

  const cookieHeader = loadCookieHeaderFromStorageState(options.storageStatePath);
  if (cookieHeader) headers.cookie = cookieHeader;

  const response = await fetch(url, {
    method: "GET",
    headers,
    cache: "no-store",
  });

  const text = await response.text();

  if (!response.ok) {
    throw new Error(`API request failed with HTTP ${response.status}: ${text.slice(0, 200)}`);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (_) {
    throw new Error(`API did not return JSON: ${text.slice(0, 200)}`);
  }

  const raw = findPeopleAttributesInJson(data);
  const identity = await fetchSensorIdentity(mac, options);
  const onlineState = await fetchSensorOnlineState(mac, options);
  const classification = classifyPeopleAttributes(raw || "", options.warningDays || 30);

  return {
    mac,
    url,
    checkedAt: new Date().toISOString(),
    peopleAttributesRaw: raw || "People attributes not found in API response",
    licenseStatus: raw ? classification.licenseStatus : "unknown",
    daysLeft: raw ? classification.daysLeft : null,
    error: raw ? null : "API JSON did not expose People attributes in known fields.",
    source: "api",
    sensorName: identity.sensorName,
    sensorGroup: identity.sensorGroup,
    sensorOnline: onlineState.sensorOnline,
    licenseService: onlineState.licenseService,
    monitorService: onlineState.monitorService,
    updateService: onlineState.updateService,
      };
}

module.exports = {
  apiEnabled,
  checkSensorViaApi,
  findPeopleAttributesInJson,
  fetchSensorIdentity,
  fetchSensorOnlineState,
};