const ALERTS_PATH = "data/tradingview-alerts.json";
const MAX_BODY_BYTES = 16 * 1024;
const MAX_MCP_BODY_BYTES = 256 * 1024;
const MAX_STORED_ALERTS = 30;
const DEFAULT_ALERT_LIMIT = 20;

const MCP_TOOLS = [
  {
    name: "list_tradingview_alerts",
    description:
      "Read recent TradingView alerts stored in the configured GitHub repository. Results are returned newest first.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          description: "Maximum number of alerts to return (default 20).",
        },
        symbol: {
          type: "string",
          description: "Optional exact symbol filter, such as TADAWUL:1210.",
        },
        action: {
          type: "string",
          description: "Optional case-insensitive action filter, such as buy or sell.",
        },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "get_latest_tradingview_alert",
    description: "Read the newest TradingView alert, optionally filtered by symbol or action.",
    inputSchema: {
      type: "object",
      properties: {
        symbol: { type: "string", description: "Optional exact symbol filter." },
        action: { type: "string", description: "Optional case-insensitive action filter." },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health" && request.method === "GET") {
      return jsonResponse({
        status: "ok",
        githubConfigured: Boolean(env.GITHUB_OWNER && env.GITHUB_REPO && env.GITHUB_TOKEN),
        webhookConfigured: Boolean(env.TRADINGVIEW_WEBHOOK_SECRET),
        mcpConfigured: Boolean(env.MCP_AUTH_TOKEN),
      });
    }

    if (url.pathname.startsWith("/webhook/")) {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405, { Allow: "POST" });
      }
      return receiveTradingViewAlert(request, env, url);
    }

    if (url.pathname === "/mcp") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405, { Allow: "POST" });
      }
      if (!env.MCP_AUTH_TOKEN) {
        return jsonResponse({ error: "MCP endpoint is not configured" }, 503);
      }
      if (!hasBearerToken(request, env.MCP_AUTH_TOKEN)) {
        return jsonResponse({ error: "Unauthorized" }, 401, {
          "WWW-Authenticate": "Bearer",
        });
      }
      return handleMcpRequest(request, env);
    }

    return jsonResponse({ error: "Not found" }, 404);
  },
};

async function receiveTradingViewAlert(request, env, url) {
  if (!env.TRADINGVIEW_WEBHOOK_SECRET) {
    return jsonResponse({ error: "TradingView webhook is not configured" }, 503);
  }

  const suppliedSecret = url.pathname.slice("/webhook/".length);
  if (!constantTimeEqual(suppliedSecret, env.TRADINGVIEW_WEBHOOK_SECRET)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const body = await readLimitedBody(request, MAX_BODY_BYTES, "Webhook payload is too large");
  if (body instanceof Response) return body;

  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return jsonResponse({ error: "Webhook body must be valid JSON" }, 400);
  }
  if (!payload || Array.isArray(payload) || typeof payload !== "object") {
    return jsonResponse({ error: "Webhook JSON must be an object" }, 400);
  }

  if (!env.GITHUB_OWNER || !env.GITHUB_REPO || !env.GITHUB_TOKEN) {
    return jsonResponse({ error: "GitHub alert storage is not configured" }, 503);
  }

  const alert = {
    id: crypto.randomUUID(),
    received_at: new Date().toISOString(),
    payload,
  };

  try {
    await storeAlert(env, alert);
  } catch (error) {
    console.error("Could not store TradingView alert:", error.message);
    return jsonResponse({ error: "Could not store alert in the configured GitHub repository" }, 502);
  }

  return jsonResponse({ status: "received", alert_id: alert.id, received_at: alert.received_at }, 202);
}

async function readLimitedBody(request, maxBytes, errorMessage) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > maxBytes) {
    return jsonResponse({ error: errorMessage }, 413);
  }

  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      return jsonResponse({ error: errorMessage }, 413);
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function storeAlert(env, alert) {
  const apiUrl = contentsUrl(env);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const currentResponse = await githubFetch(apiUrl, env);
    let alerts = [];
    let sha;

    if (currentResponse.status === 200) {
      const currentFile = await currentResponse.json();
      sha = currentFile.sha;
      try {
        const decoded = new TextDecoder().decode(decodeBase64(currentFile.content));
        const stored = JSON.parse(decoded);
        if (!stored || !Array.isArray(stored.alerts)) {
          throw new Error("Stored alert file has an invalid shape");
        }
        alerts = stored.alerts;
      } catch (error) {
        throw new Error(`Could not read the stored alert file: ${error.message}`);
      }
    } else if (currentResponse.status !== 404) {
      throw new Error(await githubError(currentResponse));
    }

    alerts.unshift(alert);
    const content = encodeBase64(
      new TextEncoder().encode(
        `${JSON.stringify({ version: 1, alerts: alerts.slice(0, MAX_STORED_ALERTS) }, null, 2)}\n`,
      ),
    );
    const putResponse = await githubFetch(apiUrl, env, {
      method: "PUT",
      body: JSON.stringify({
        message: `Store TradingView alert ${alert.id}`,
        content,
        ...(sha ? { sha } : {}),
      }),
    });

    if (putResponse.ok) return;
    if (![409, 422].includes(putResponse.status) || attempt === 2) {
      throw new Error(await githubError(putResponse));
    }
  }
}

function contentsUrl(env) {
  const owner = encodeURIComponent(env.GITHUB_OWNER);
  const repo = encodeURIComponent(env.GITHUB_REPO);
  const path = ALERTS_PATH.split("/").map(encodeURIComponent).join("/");
  return `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
}

function githubFetch(url, env, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "bader-tv-bridge",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
}

async function githubError(response) {
  let message = `GitHub API returned HTTP ${response.status}`;
  try {
    const body = await response.json();
    if (typeof body.message === "string") message += `: ${body.message}`;
  } catch {
    // Keep the HTTP status when GitHub returns a non-JSON error body.
  }
  return message;
}

async function handleMcpRequest(request, env) {
  let message;
  try {
    const body = await readLimitedBody(
      request,
      MAX_MCP_BODY_BYTES,
      "MCP request body is too large",
    );
    if (body instanceof Response) return body;
    message = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return jsonResponse(rpcError(null, -32700, "Parse error"), 400);
  }

  if (Array.isArray(message)) {
    if (message.length === 0) return jsonResponse(rpcError(null, -32600, "Invalid Request"), 400);
    const replies = await Promise.all(message.map((entry) => processMcpMessage(entry, env)));
    const responses = replies.filter((reply) => reply !== null);
    return responses.length
      ? jsonResponse(responses)
      : new Response(null, { status: 202 });
  }

  const reply = await processMcpMessage(message, env);
  return reply === null ? new Response(null, { status: 202 }) : jsonResponse(reply);
}

async function processMcpMessage(message, env) {
  if (!message || typeof message !== "object" || message.jsonrpc !== "2.0") {
    return rpcError(null, -32600, "Invalid Request");
  }

  const id = message.id;
  if (typeof message.method !== "string") {
    return id === undefined ? null : rpcError(id, -32600, "Invalid Request");
  }
  if (id === undefined) return null;

  try {
    switch (message.method) {
      case "initialize":
        return rpcResult(id, {
          protocolVersion: message.params?.protocolVersion || "2025-03-26",
          capabilities: { tools: {} },
          serverInfo: { name: "bader-tv-bridge", version: "1.0.0" },
          instructions:
            "Use the read-only tools to inspect alerts received from TradingView. The server does not execute trades.",
        });
      case "ping":
        return rpcResult(id, {});
      case "tools/list":
        return rpcResult(id, { tools: MCP_TOOLS });
      case "tools/call":
        try {
          return rpcResult(id, await callTool(message.params, env));
        } catch (error) {
          return rpcResult(id, {
            content: [{ type: "text", text: error.message || "Tool execution failed" }],
            isError: true,
          });
        }
      default:
        return rpcError(id, -32601, `Method not found: ${message.method}`);
    }
  } catch (error) {
    return rpcError(id, -32603, error.message || "Internal error");
  }
}

async function callTool(params, env) {
  if (!params || typeof params.name !== "string") {
    throw new Error("Tool name is required");
  }

  const args = params.arguments || {};
  let alerts = await readStoredAlerts(env);
  const symbolFilter = typeof args.symbol === "string" ? args.symbol : null;
  const actionFilter = typeof args.action === "string" ? args.action.toLowerCase() : null;

  if (symbolFilter) {
    alerts = alerts.filter((alert) => alertSymbol(alert).toLowerCase() === symbolFilter.toLowerCase());
  }
  if (actionFilter) {
    alerts = alerts.filter((alert) => alertAction(alert).toLowerCase() === actionFilter);
  }

  if (params.name === "get_latest_tradingview_alert") {
    return toolResult(alerts[0] || null);
  }
  if (params.name === "list_tradingview_alerts") {
    const limit = args.limit === undefined ? DEFAULT_ALERT_LIMIT : args.limit;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new Error("limit must be an integer between 1 and 100");
    }
    return toolResult(alerts.slice(0, limit));
  }
  throw new Error(`Unknown tool: ${params.name}`);
}

async function readStoredAlerts(env) {
  if (!env.GITHUB_OWNER || !env.GITHUB_REPO || !env.GITHUB_TOKEN) {
    throw new Error("GitHub alert storage is not configured");
  }

  const response = await githubFetch(contentsUrl(env), env);
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(await githubError(response));

  const file = await response.json();
  let stored;
  try {
    stored = JSON.parse(new TextDecoder().decode(decodeBase64(file.content)));
  } catch {
    throw new Error("Stored alert file is not valid JSON");
  }
  if (!stored || !Array.isArray(stored.alerts)) {
    throw new Error("Stored alert file has an invalid shape");
  }
  return stored.alerts;
}

function alertSymbol(alert) {
  return String(alert?.payload?.symbol ?? "");
}

function alertAction(alert) {
  return String(alert?.payload?.action ?? "");
}

function toolResult(value) {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
    structuredContent: { result: value },
  };
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

function hasBearerToken(request, expected) {
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return Boolean(match && constantTimeEqual(match[1], expected));
}

function constantTimeEqual(left, right) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    difference |= (a[i % (a.length || 1)] || 0) ^ (b[i % (b.length || 1)] || 0);
  }
  return difference === 0;
}

function encodeBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64(value) {
  const binary = atob(value.replace(/\s/g, ""));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
