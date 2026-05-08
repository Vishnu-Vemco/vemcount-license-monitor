# Vemcount License Monitor Pro JSONDB

This version removes the native dependency `better-sqlite3`.

It stores data in:

```text
data/license-monitor.json
```

That means:

- No Visual Studio Build Tools required on Windows
- No native SQLite compilation
- Works better across Node 20 / 22 / 24
- Easier GitHub setup

## Install

```bash
npm install
npm run setup-browser
copy .env.example .env
npm run save-auth
npm start
```

For PowerShell, use:

```powershell
Copy-Item .env.example .env
```

Open:

```text
http://localhost:3000
```

## API endpoint

Default API endpoint is already set:

```text
https://vemcount.app/xovis/sensors/{mac}/api/v5/blob/store/SENSOR_SHOW_WIZARD
```

## Database

The app writes to:

```text
data/license-monitor.json
```

This file is ignored by Git.

## MAC list

Either edit:

```text
data/macs.csv
```

or paste/save MAC addresses in the dashboard.

## Frequency

Default:

```text
CHECK_CRON=0 8 */10 * *
```

This runs every 10th calendar day at 08:00.

## Alerts

Enable:

```text
ALERTS_ENABLED=true
```

For Slack:

```text
SLACK_ENABLED=true
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/...
```

For email:

```text
EMAIL_ENABLED=true
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=...
SMTP_PASS=...
EMAIL_FROM=...
EMAIL_TO=...
```

## Important

If API returns:

```text
People attributes not found in API response
```

send the JSON response body from DevTools Network > Response, and the exact field can be mapped.
