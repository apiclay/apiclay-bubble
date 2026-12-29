/**
 * Bubble Server-Side Action: create_client_app
 * Calls ApiClay MCP tool `apiclay_client_app_create` at `POST https://api.apiclay.com/v1/mcp`.
 * Free; creates a domain-locked public Client App (`app_...`) and returns SDK setup snippets.
 */

import crypto from "node:crypto";
import {
  callMcpTool,
  validateClientAppPlatform,
  validateClientAppRequestId,
  validateClientAppRoutes,
  validateWebOrigins,
} from "./shared.js";

export async function createClientApp(properties = {}, context = {}) {
  try {
    const requestId = properties.request_id !== undefined && properties.request_id !== null && String(properties.request_id).trim() !== ""
      ? validateClientAppRequestId(properties.request_id)
      : `bb_${crypto.randomBytes(12).toString("hex")}`;
    const name = typeof properties.name === "string" ? properties.name.trim() : "";
    if (!name) {
      throw new TypeError("name must be a non-empty string");
    }
    const platform = validateClientAppPlatform(properties.platform || "web");
    const routes = validateClientAppRoutes(properties.routes_json, "routes_json");

    const args = {
      request_id: requestId,
      name,
      platform,
      routes,
    };
    if (properties.web_origins_json && String(properties.web_origins_json).trim()) {
      const origins = validateWebOrigins(properties.web_origins_json, "web_origins_json");
      if (origins.length > 0) {
        args.web_origins = origins;
      }
    }

    const res = await callMcpTool({
      context,
      toolName: "apiclay_client_app_create",
      args,
    });
    if (!res.ok) {
      return {
        ok: false,
        app_id: "",
        sdks_json: "[]",
        calls_json: "[]",
        dashboard_url: "",
        credits_left: 0,
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const data = res.data || {};
    return {
      ok: true,
      app_id: String(data.app_id || ""),
      sdks_json: JSON.stringify(Array.isArray(data.sdks) ? data.sdks : []),
      calls_json: JSON.stringify(Array.isArray(data.calls) ? data.calls : []),
      dashboard_url: String(data.dashboard_url || ""),
      credits_left: Number.isFinite(Number(data.credits_left)) ? Number(data.credits_left) : 0,
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      app_id: "",
      sdks_json: "[]",
      calls_json: "[]",
      dashboard_url: "",
      credits_left: 0,
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to create Client App",
    };
  }
}

export default createClientApp;
