"""FastAPI service with an authenticated TradingView webhook receiver."""

import hmac
import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

logger = logging.getLogger("tradingview")

received_alerts = []

app = FastAPI(
    title="TradingView Webhook API",
    description="Authenticated TradingView alert receiver with example activity endpoints",
)

# Mount the static files directory
current_dir = Path(__file__).parent
app.mount("/static", StaticFiles(directory=os.path.join(Path(__file__).parent,
          "static")), name="static")

# In-memory activity database
activities = {
    "Chess Club": {
        "description": "Learn strategies and compete in chess tournaments",
        "schedule": "Fridays, 3:30 PM - 5:00 PM",
        "max_participants": 12,
        "participants": ["michael@mergington.edu", "daniel@mergington.edu"]
    },
    "Programming Class": {
        "description": "Learn programming fundamentals and build software projects",
        "schedule": "Tuesdays and Thursdays, 3:30 PM - 4:30 PM",
        "max_participants": 20,
        "participants": ["emma@mergington.edu", "sophia@mergington.edu"]
    },
    "Gym Class": {
        "description": "Physical education and sports activities",
        "schedule": "Mondays, Wednesdays, Fridays, 2:00 PM - 3:00 PM",
        "max_participants": 30,
        "participants": ["john@mergington.edu", "olivia@mergington.edu"]
    },
    "Soccer Team": {
        "description": "Join the school soccer team and compete in matches",
        "schedule": "Tuesdays and Thursdays, 4:00 PM - 5:30 PM",
        "max_participants": 22,
        "participants": ["liam@mergington.edu", "noah@mergington.edu"]
    },
    "Basketball Team": {
        "description": "Practice and play basketball with the school team",
        "schedule": "Wednesdays and Fridays, 3:30 PM - 5:00 PM",
        "max_participants": 15,
        "participants": ["ava@mergington.edu", "mia@mergington.edu"]
    },
    "Art Club": {
        "description": "Explore your creativity through painting and drawing",
        "schedule": "Thursdays, 3:30 PM - 5:00 PM",
        "max_participants": 15,
        "participants": ["amelia@mergington.edu", "harper@mergington.edu"]
    },
    "Drama Club": {
        "description": "Act, direct, and produce plays and performances",
        "schedule": "Mondays and Wednesdays, 4:00 PM - 5:30 PM",
        "max_participants": 20,
        "participants": ["ella@mergington.edu", "scarlett@mergington.edu"]
    },
    "Math Club": {
        "description": "Solve challenging problems and participate in math competitions",
        "schedule": "Tuesdays, 3:30 PM - 4:30 PM",
        "max_participants": 10,
        "participants": ["james@mergington.edu", "benjamin@mergington.edu"]
    },
    "Debate Team": {
        "description": "Develop public speaking and argumentation skills",
        "schedule": "Fridays, 4:00 PM - 5:30 PM",
        "max_participants": 12,
        "participants": ["charlotte@mergington.edu", "henry@mergington.edu"]
    }
}


@app.get("/")
def root():
    """Serve the trading dashboard."""
    return FileResponse(current_dir / "static" / "index.html")


@app.get("/health")
def health():
    """Health check used by Railway and external uptime monitors."""
    return {"status": "ok"}


@app.get("/favicon.ico")
def favicon():
    return FileResponse(
        current_dir / "static" / "favicon.svg",
        media_type="image/svg+xml",
    )


@app.post("/webhook/tradingview/{secret}")
async def tradingview_webhook(secret: str, request: Request):
    """Receive an authenticated TradingView alert without placing a trade.

    TradingView does not support custom authentication headers for webhooks, so
    the shared secret is part of the webhook URL. The service only acknowledges
    and logs basic alert metadata; order execution must be added explicitly.
    """
    expected_secret = os.getenv("TRADINGVIEW_WEBHOOK_SECRET")
    if not expected_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="TradingView webhook is not configured",
        )

    if not hmac.compare_digest(secret, expected_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid webhook secret",
        )

    body = await request.body()
    if len(body) > 64 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Webhook payload is too large",
        )

    try:
        payload = json.loads(body) if body else {}
    except (json.JSONDecodeError, UnicodeDecodeError):
        payload = {"message": body.decode("utf-8", errors="replace")}

    if not isinstance(payload, dict):
        payload = {"data": payload}

    alert_id = str(uuid4())
    received_at = datetime.now(timezone.utc).isoformat()
    logger.info(
        "TradingView alert received id=%s symbol=%s action=%s price=%s",
        alert_id,
        payload.get("symbol", "unknown"),
        payload.get("action", "unknown"),
        payload.get("price", "unknown"),
    )

    received_alerts.append(
        {
            "alert_id": alert_id,
            "received_at": received_at,
            "symbol": payload.get("symbol", "unknown"),
            "action": payload.get("action", "unknown"),
            "price": payload.get("price", "unknown"),
        }
    )
    if len(received_alerts) > 100:
        del received_alerts[:-100]

    return {
        "status": "received",
        "alert_id": alert_id,
        "received_at": received_at,
    }


@app.get("/api/alerts")
def get_tradingview_alerts():
    """Return the most recent in-memory alerts for the dashboard."""
    return {
        "count": len(received_alerts),
        "alerts": list(reversed(received_alerts)),
    }


@app.get("/api/tradingview/status")
def get_tradingview_status():
    """Return whether webhook receiving is configured without exposing the secret."""
    return {
        "configured": bool(os.getenv("TRADINGVIEW_WEBHOOK_SECRET")),
        "alert_count": len(received_alerts),
        "chart_url": os.getenv(
            "TRADINGVIEW_CHART_URL",
            "https://www.tradingview.com/chart/Pl1kRTvi/",
        ),
    }


@app.get("/activities")
def get_activities():
    return activities


@app.post("/activities/{activity_name}/signup")
def signup_for_activity(activity_name: str, email: str):
    """Sign up a student for an activity"""
    # Validate activity exists
    if activity_name not in activities:
        raise HTTPException(status_code=404, detail="Activity not found")

    # Get the specific activity
    activity = activities[activity_name]

    # Validate student is not already signed up
    if email in activity["participants"]:
        raise HTTPException(
            status_code=400,
            detail="Student is already signed up"
        )

    # Add student
    activity["participants"].append(email)
    return {"message": f"Signed up {email} for {activity_name}"}


@app.delete("/activities/{activity_name}/unregister")
def unregister_from_activity(activity_name: str, email: str):
    """Unregister a student from an activity"""
    # Validate activity exists
    if activity_name not in activities:
        raise HTTPException(status_code=404, detail="Activity not found")

    # Get the specific activity
    activity = activities[activity_name]

    # Validate student is signed up
    if email not in activity["participants"]:
        raise HTTPException(
            status_code=400,
            detail="Student is not signed up for this activity"
        )

    # Remove student
    activity["participants"].remove(email)
    return {"message": f"Unregistered {email} from {activity_name}"}
