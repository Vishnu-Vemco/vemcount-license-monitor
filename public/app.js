const expiredCount = document.getElementById("expiredCount");
const expiringCount = document.getElementById("expiringCount");
const healthyCount = document.getElementById("healthyCount");
const totalCount = document.getElementById("totalCount");

const onlineCount = document.getElementById("onlineCount");
const offlineCount = document.getElementById("offlineCount");
const lastRunMini = document.getElementById("lastRunMini");
const summaryGroup = document.getElementById("summaryGroup");

const runButton = document.getElementById("runButton");
const refreshButton = document.getElementById("refreshButton");
const saveMacsButton = document.getElementById("saveMacsButton");
const downloadCsvButton = document.getElementById("downloadCsvButton");

const macInput = document.getElementById("macInput");
const resultsBody = document.getElementById("resultsBody");
const filterInput = document.getElementById("filterInput");
const groupFilter = document.getElementById("groupFilter");
const tableSummary = document.getElementById("tableSummary");

let latestResults = [];
let currentFilteredResults = [];
let activeFilter = "attention";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function titleCase(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function statusBadge(status) {
  const normalized = String(status || "unknown").toLowerCase();

  const dot =
    normalized === "expired"
      ? "🔴"
      : normalized === "expiring"
      ? "🟠"
      : normalized === "healthy"
      ? "🟢"
      : "⚪";

  return `<span class="badge badge-${escapeHtml(normalized)}">${dot} ${escapeHtml(
    titleCase(normalized)
  )}</span>`;
}

function onlineBadge(value) {
  if (value === true) {
    return `<span class="badge badge-healthy">🟢 Online</span>`;
  }

  if (value === false) {
    return `<span class="badge badge-expired">🔴 Offline</span>`;
  }

  return `<span class="badge badge-unknown">⚪ Unknown</span>`;
}

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString();
}

async function loadSensors() {
  const response = await fetch("/api/sensors");
  const data = await response.json();

  macInput.value = data.sensors.map((item) => item.mac).join("\n");
}

async function loadStatus() {
  const response = await fetch("/api/status");
  const data = await response.json();

  latestResults = data.results || [];

  const expired = latestResults.filter((item) => item.license_status === "expired").length;
  const expiring = latestResults.filter((item) => item.license_status === "expiring").length;
  const healthy = latestResults.filter((item) => item.license_status === "healthy").length;
  const total = latestResults.length;
  const online = latestResults.filter((item) => item.sensor_online === true).length;
  const offline = latestResults.filter((item) => item.sensor_online === false).length;

  expiredCount.textContent = expired;
  expiringCount.textContent = expiring;
  healthyCount.textContent = healthy;
  totalCount.textContent = total;
  onlineCount.textContent = online;
  offlineCount.textContent = offline;

  if (data.check) {
    lastRunMini.textContent = formatDate(data.check.finished_at || data.check.started_at);
  } else {
    lastRunMini.textContent = "Never";
  }

  runButton.disabled = data.running;
  runButton.textContent = data.running ? "Running..." : "Run check now";

  updateGroupFilterOptions();
  updateSummaryGroup();
  renderFilteredResults();
}

function matchesActiveFilter(item) {
  const status = String(item.license_status || "unknown").toLowerCase();

  if (activeFilter === "all") return true;

  if (activeFilter === "attention") {
    return ["expired", "expiring", "unknown"].includes(status);
  }

  return status === activeFilter;
}

function updateGroupFilterOptions() {
  if (!groupFilter) return;

  const currentValue = groupFilter.value || "all";

  const groups = [
    ...new Set(
      latestResults
        .map((item) => item.sensor_group || "Ungrouped")
        .filter(Boolean)
    ),
  ].sort();

  groupFilter.innerHTML = `<option value="all">All Groups</option>`;

  groups.forEach((group) => {
    const option = document.createElement("option");
    option.value = group;
    option.textContent = group;
    groupFilter.appendChild(option);
  });

  if ([...groupFilter.options].some((option) => option.value === currentValue)) {
    groupFilter.value = currentValue;
  }
}

function rowsForSelectedGroup() {
  const selectedGroup = groupFilter ? groupFilter.value : "all";

  return latestResults.filter((item) => {
    const group = item.sensor_group || "Ungrouped";

    if (selectedGroup === "all") return true;

    return group.trim() === selectedGroup.trim();
  });
}

function updateSummaryGroup() {
  const selectedGroup = groupFilter ? groupFilter.value : "all";
  summaryGroup.textContent = selectedGroup === "all" ? "All Groups" : selectedGroup;
}

function renderFilteredResults() {
  const query = (filterInput?.value || "").trim().toLowerCase();

  const filtered = rowsForSelectedGroup()
    .filter(matchesActiveFilter)
    .filter((item) => {
      if (!query) return true;

      return [
        item.mac,
        item.sensor_name,
        item.sensor_group,
        item.license_status,
        item.people_attributes_raw,
        item.error,
        item.source,
        item.sensor_online === true ? "online" : "",
        item.sensor_online === false ? "offline" : "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });

  currentFilteredResults = filtered;
  tableSummary.textContent = `${filtered.length} shown of ${latestResults.length} total sensor result(s).`;
  renderResults(filtered);
}

function renderResults(results) {
  resultsBody.innerHTML = "";

  if (results.length === 0) {
    resultsBody.innerHTML =
      '<tr><td colspan="10" class="empty">No matching sensors found.</td></tr>';
    return;
  }

  results.forEach((item) => {
    const row = document.createElement("tr");

    row.innerHTML = `
      <td>${escapeHtml(item.sensor_group || "")}</td>
      <td>${escapeHtml(item.sensor_name || "")}</td>
      <td><strong>${escapeHtml(item.mac)}</strong></td>
      <td>${onlineBadge(item.sensor_online)}</td>
      <td>${statusBadge(item.license_status)}</td>
      <td>${escapeHtml(item.people_attributes_raw)}</td>
      <td>${escapeHtml(item.days_left ?? "")}</td>
      <td><span class="source-badge">${escapeHtml(item.source || "unknown")}</span></td>
      <td>${escapeHtml(formatDate(item.checked_at))}</td>
      <td class="error-text">${escapeHtml(item.error || "")}</td>
    `;

    resultsBody.appendChild(row);
  });
}

async function saveMacs() {
  saveMacsButton.disabled = true;

  await fetch("/api/sensors", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      macs: macInput.value,
    }),
  });

  saveMacsButton.disabled = false;
  alert("MAC list saved.");
}

async function runNow() {
  runButton.disabled = true;

  await fetch("/api/sensors", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      macs: macInput.value,
    }),
  });

  await fetch("/api/run", {
    method: "POST",
  });

  setTimeout(() => {
    loadStatus();
  }, 1000);
}

function downloadCsv() {
  const lines = [
    [
      "Group",
      "Sensor Name",
      "MAC",
      "Online",
      "Status",
      "People Attributes",
      "Days Left",
      "Source",
      "Checked At",
      "URL",
      "Error",
    ]
      .map(csvCell)
      .join(","),
  ];

  currentFilteredResults.forEach((item) => {
    lines.push(
      [
        item.sensor_group || "",
        item.sensor_name || "",
        item.mac,
        item.sensor_online === true
          ? "Online"
          : item.sensor_online === false
          ? "Offline"
          : "Unknown",
        item.license_status,
        item.people_attributes_raw,
        item.days_left ?? "",
        item.source || "",
        item.checked_at,
        item.url,
        item.error || "",
      ]
        .map(csvCell)
        .join(",")
    );
  });

  const blob = new Blob([lines.join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = `vemcount-filtered-report-${new Date()
    .toISOString()
    .slice(0, 10)}.csv`;

  anchor.click();
  URL.revokeObjectURL(url);
}

document.querySelectorAll(".tab").forEach((button) => {
  button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;

    document.querySelectorAll(".tab").forEach((tab) => {
      tab.classList.remove("active");
    });

    button.classList.add("active");
    renderFilteredResults();
  });
});

document.querySelectorAll("[data-filter-card]").forEach((card) => {
  card.addEventListener("click", () => {
    activeFilter = card.dataset.filterCard;

    document.querySelectorAll(".tab").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.filter === activeFilter);
    });

    renderFilteredResults();

    document.querySelector(".table-wrap")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  });
});

saveMacsButton.addEventListener("click", saveMacs);
runButton.addEventListener("click", runNow);
refreshButton.addEventListener("click", loadStatus);
downloadCsvButton.addEventListener("click", downloadCsv);
filterInput.addEventListener("input", renderFilteredResults);

if (groupFilter) {
  groupFilter.addEventListener("change", () => {
    updateSummaryGroup();
    renderFilteredResults();
  });
}

loadSensors();
loadStatus();

setInterval(() => {
  loadStatus();
}, 10000);
