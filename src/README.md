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
