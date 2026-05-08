const path = require("path");

const AUTH_STATE_PATH = path.join(__dirname, "..", "playwright", ".auth", "vemcount.json");
const JSON_DB_PATH = path.join(__dirname, "..", "data", "license-monitor.json");

module.exports = {
  AUTH_STATE_PATH,
  JSON_DB_PATH
};
