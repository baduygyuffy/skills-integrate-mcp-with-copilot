# Mergington High School Activities API

A super simple FastAPI application that allows students to view and sign up for extracurricular activities.

## TradingView webhook

The app also exposes an authenticated endpoint for TradingView alerts:

```text
POST /webhook/tradingview/{secret}
```

Set `TRADINGVIEW_WEBHOOK_SECRET` in Railway, then use this webhook URL in a
TradingView alert:

```text
https://<your-railway-domain>/webhook/tradingview/<same-secret>
```

Use valid JSON as the alert message, for example:

```json
{
  "symbol": "{{ticker}}",
  "action": "buy",
  "price": "{{close}}",
  "time": "{{time}}"
}
```

The webhook validates the secret and records basic metadata in Railway logs. It
does not place trades or connect to a brokerage account.

Received alerts are available to the dashboard through:

```text
GET /api/alerts
GET /api/tradingview/status
```

The dashboard refreshes alert data every five seconds and shows the latest
messages in the TradingView alerts panel.

Set `TRADINGVIEW_CHART_URL` in Railway to open the desired TradingView chart
from the dashboard button. The configured chart is
`https://www.tradingview.com/chart/Pl1kRTvi/` by default.

## Cloudflare Worker and Claude MCP bridge

The Worker project is configured in the repository-root `wrangler.toml`. It
accepts authenticated TradingView alerts (up to 16 KiB each), stores the latest
30 in `data/tradingview-alerts.json` in the configured GitHub repository, and
exposes read-only MCP tools for Claude. Claude pulls alerts when it calls the
tools; the Worker does not invoke Claude or place trades.

Create a GitHub token with **Contents: read and write** permission for
`Bader6188/bader-alerts`. From the repository root, authenticate and deploy:

```sh
npx wrangler login
npx wrangler deploy
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put TRADINGVIEW_WEBHOOK_SECRET
npx wrangler secret put MCP_AUTH_TOKEN
```

Use long, unique values for both `TRADINGVIEW_WEBHOOK_SECRET` and
`MCP_AUTH_TOKEN` (for example, generate URL-safe secrets with
`openssl rand -hex 32`). Configure the TradingView alert webhook URL as:

```text
https://<worker-subdomain>.workers.dev/webhook/<TRADINGVIEW_WEBHOOK_SECRET>
```

Send a JSON object as the alert message, for example:

```json
{"symbol":"{{ticker}}","action":"buy","price":"{{close}}","time":"{{time}}"}
```

After deployment, the remote MCP endpoint is
`https://<worker-subdomain>.workers.dev/mcp`. Configure Claude to connect to
that endpoint using HTTP Bearer authentication with the `MCP_AUTH_TOKEN`
secret. For Claude Desktop, install/configure the `mcp-remote` adapter and
point it at this remote endpoint. A protected header file avoids placing the
token in the process arguments:

```text
Authorization: Bearer <MCP_AUTH_TOKEN>
```

In the Claude Desktop `claude_desktop_config.json`, add an MCP server entry
with `mcp-remote`, the deployed URL, and the absolute path to that header file:

```json
{
  "mcpServers": {
    "bader-tv-bridge": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://<worker-subdomain>.workers.dev/mcp",
        "--header-file",
        "<absolute-path-to-protected-headers-file>",
        "--no-oauth"
      ]
    }
  }
}
```

The server provides `list_tradingview_alerts` and
`get_latest_tradingview_alert`. Claude reads the alerts when it calls these
tools; alerts are not pushed into Claude automatically. Do not put any of the
secrets in `wrangler.toml` or in the Git repository.

Health check: `GET /health`

## Features

- View all available extracurricular activities
- Sign up for activities

## Getting Started

1. Install the dependencies:

   ```
   pip install fastapi uvicorn
   ```

2. Run the application:

   ```
   python app.py
   ```

3. Open your browser and go to:
   - API documentation: http://localhost:8000/docs
   - Alternative documentation: http://localhost:8000/redoc

## API Endpoints

| Method | Endpoint                                                          | Description                                                         |
| ------ | ----------------------------------------------------------------- | ------------------------------------------------------------------- |
| GET    | `/activities`                                                     | Get all activities with their details and current participant count |
| POST   | `/activities/{activity_name}/signup?email=student@mergington.edu` | Sign up for an activity                                             |

## Data Model

The application uses a simple data model with meaningful identifiers:

1. **Activities** - Uses activity name as identifier:

   - Description
   - Schedule
   - Maximum number of participants allowed
   - List of student emails who are signed up

2. **Students** - Uses email as identifier:
   - Name
   - Grade level

All data is stored in memory, which means data will be reset when the server restarts.
