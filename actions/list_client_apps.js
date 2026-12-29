/**
 * Bubble Server-Side Action: list_client_apps
 * Calls ApiClay MCP tool `apiclay_client_apps_list` at `POST https://api.apiclay.com/v1/mcp`.
 * Free; lists Client Apps or fetches one app's routes, SDK snippets, and today's usage.
 */

import { APP_ID_RE, callMcpTool } from "./shared.js";

export async function listClientApps(properties = {}, context = {}) {
  try {
    const args = {};
    if (properties.app_id && String(properties.app_id).trim()) {
      const cleanId = String(properties.app_id).trim();
      if (!APP_ID_RE.test(cleanId)) {
        throw new TypeError("app_id must match ^app_[A-Za-z0-9_-]+$");
      }
      args.app_id = cleanId;
    }
    if (properties.cursor && String(properties.cursor).trim()) {
      args.cursor = String(properties.cursor).trim();
    }

    const res = await callMcpTool({
      context,
      toolName: "apiclay_client_apps_list",
      args,
    });
    if (!res.ok) {
      return {
        ok: false,
        count: 0,
        apps_json: "[]",
        app_json: "{}",
        sdks_json: "[]",
        calls_json: "[]",
        next_cursor: "",
        credits_left: 0,
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const data = res.data || {};
    const apps = Array.isArray(data.apps) ? data.apps : data.app ? [data.app] : [];
    return {
      ok: true,
      count: apps.length,
      apps_json: JSON.stringify(apps),
      app_json: JSON.stringify(data.app || {}),
      sdks_json: JSON.stringify(Array.isArray(data.sdks) ? data.sdks : []),
      calls_json: JSON.stringify(Array.isArray(data.calls) ? data.calls : []),
      next_cursor: String(data.next_cursor || ""),
      credits_left: Number.isFinite(Number(data.credits_left)) ? Number(data.credits_left) : 0,
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      count: 0,
      apps_json: "[]",
      app_json: "{}",
      sdks_json: "[]",
      calls_json: "[]",
      next_cursor: "",
      credits_left: 0,
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to list Client Apps",
    };
  }
}

export default listClientApps;
