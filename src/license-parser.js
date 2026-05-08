function classifyPeopleAttributes(rawValue, warningDays = 30) {
  const raw = String(rawValue || "").replace(/\s+/g, " ").trim();
  const lower = raw.toLowerCase();

  if (!raw) return { licenseStatus: "unknown", daysLeft: null };

  if (lower.includes("expired")) {
    return { licenseStatus: "expired", daysLeft: 0 };
  }

  if (lower.includes("not licensed") || lower.includes("not_licensed")) {
    return { licenseStatus: "expired", daysLeft: 0 };
  }

  const dayMatch = lower.match(/(\d+)\s*day/);
  if (dayMatch) {
    const daysLeft = Number(dayMatch[1]);
    return {
      licenseStatus: daysLeft <= warningDays ? "expiring" : "healthy",
      daysLeft,
    };
  }

  if (lower.includes("active") || lower.includes("valid") || lower.includes("ok") || lower.includes("trial")) {
    return { licenseStatus: "healthy", daysLeft: null };
  }

  return { licenseStatus: "unknown", daysLeft: null };
}

module.exports = { classifyPeopleAttributes };