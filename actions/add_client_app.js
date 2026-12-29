/**
 * Bubble Server-Side Action: add_client_app
 * Calls ApiClay MCP tool `apiclay_client_app_add` at `POST https://api.apiclay.com/v1/mcp`.
 * Free; appends HTTPS web origins and/or vendor routes to an existing Client App.
 */

import { APP_ID_RE, callMcpTool, validateClientAppRoutes, validateWebOrigins } from "./shared.js";

export async function addClientApp(properties = {}, context = {}) {
  try {
    const appId = typeof properties.app_id === "string" ? properties.app_id.trim() : "";
    if (!APP_ID_RE.test(appId)) {
      throw new TypeError("app_id must match ^app_[A-Za-z0-9_-]+$");
    }
    const args = { app_id: appId };
    if (properties.routes_json && String(properties.routes_json).trim()) {
      args.routes = validateClientAppRoutes(properties.routes_json, "routes_json");
    }
    if (properties.web_origins_json && String(properties.web_origins_json).trim()) {
      const origins = validateWebOrigins(properties.web_origins_json, "web_origins_json");
      if (origins.length > 0) args.web_origins = origins;
    }
    if (!args.routes && !args.web_origins) {
      throw new TypeError("Provide a non-empty routes_json and/or web_origins_json array to add");
    }

    const res = await callMcpTool({
      context,
      toolName: "apiclay_client_app_add",
      args,
    });
    if (!res.ok) {
      return {
        ok: false,
        app_id: appId,
        app_json: "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const app = res.data?.app || {};
    return {
      ok: true,
      app_id: String(app.app_id || appId),
      app_json: JSON.stringify(app),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      app_id: String(properties?.app_id || ""),
      app_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to add routes or origins to Client App",
    };
  }
}

export default addClientApp;
