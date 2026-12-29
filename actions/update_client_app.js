/**
 * Bubble Server-Side Action: update_client_app
 * Calls ApiClay MCP tool `apiclay_client_app_update` at `POST https://api.apiclay.com/v1/mcp`.
 * Free; pauses/resumes a Client App, removes routes or origins, or changes limits/alerts.
 */

import { APP_ID_RE, callMcpTool, validateClientAppRoutes, validateWebOrigins } from "./shared.js";

export async function updateClientApp(properties = {}, context = {}) {
  try {
    const appId = typeof properties.app_id === "string" ? properties.app_id.trim() : "";
    if (!APP_ID_RE.test(appId)) {
      throw new TypeError("app_id must match ^app_[A-Za-z0-9_-]+$");
    }
    const args = { app_id: appId };
    if (properties.remove_web_origins_json && String(properties.remove_web_origins_json).trim()) {
      const origins = validateWebOrigins(properties.remove_web_origins_json, "remove_web_origins_json");
      if (origins.length > 0) args.remove_web_origins = origins;
    }
    if (properties.remove_routes_json && String(properties.remove_routes_json).trim()) {
      args.remove_routes = validateClientAppRoutes(properties.remove_routes_json, "remove_routes_json");
    }
    if (properties.paused !== undefined && properties.paused !== null && properties.paused !== "") {
      if (typeof properties.paused !== "boolean") {
        throw new TypeError("paused must be a boolean");
      }
      args.paused = properties.paused;
    }
    if (
      properties.local_calls_per_hour !== undefined &&
      properties.local_calls_per_hour !== null &&
      properties.local_calls_per_hour !== ""
    ) {
      if (typeof properties.local_calls_per_hour === "boolean") {
        throw new TypeError("local_calls_per_hour must be a non-negative integer");
      }
      const n = Number(properties.local_calls_per_hour);
      if (!Number.isInteger(n) || n < 0) {
        throw new TypeError("local_calls_per_hour must be a non-negative integer");
      }
      args.local_calls_per_hour = n;
    }
    if (
      properties.spend_alert_credits_per_day !== undefined &&
      properties.spend_alert_credits_per_day !== null &&
      properties.spend_alert_credits_per_day !== ""
    ) {
      if (typeof properties.spend_alert_credits_per_day === "boolean") {
        throw new TypeError("spend_alert_credits_per_day must be a non-negative number");
      }
      const n = Number(properties.spend_alert_credits_per_day);
      if (!Number.isFinite(n) || n < 0) {
        throw new TypeError("spend_alert_credits_per_day must be a non-negative number");
      }
      args.spend_alert_credits_per_day = n;
    }
    if (Object.keys(args).length === 1) {
      throw new TypeError("Provide at least one update field (paused, remove_web_origins_json, remove_routes_json, local_calls_per_hour, or spend_alert_credits_per_day)");
    }

    const res = await callMcpTool({
      context,
      toolName: "apiclay_client_app_update",
      args,
    });
    if (!res.ok) {
      return {
        ok: false,
        app_id: appId,
        paused: false,
        app_json: "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const app = res.data?.app || {};
    return {
      ok: true,
      app_id: String(app.app_id || appId),
      paused: Boolean(app.paused),
      app_json: JSON.stringify(app),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      app_id: String(properties?.app_id || ""),
      paused: false,
      app_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to update Client App",
    };
  }
}

export default updateClientApp;
