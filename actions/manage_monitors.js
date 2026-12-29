/**
 * Bubble Server-Side Action: manage_monitors
 * Calls ApiClay's Monitors REST endpoints (`/v1/monitors...`).
 * Supports: list, get, create, update, delete, run, deliveries.
 */

import { callBridgeRest, parseOptionalJson, validateBridgeId, validatePathSegment } from "./shared.js";

export async function manageMonitors(properties = {}, context = {}) {
  try {
    const op = validatePathSegment(String(properties.operation || "list").toLowerCase(), "operation");

    let method = "GET";
    let path = "/v1/monitors";
    let body;

    if (op === "list") {
      method = "GET";
      path = "/v1/monitors";
    } else if (op === "create") {
      method = "POST";
      path = "/v1/monitors";
      const payload = parseOptionalJson(properties.payload_json, "payload_json");
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new TypeError("payload_json must be a JSON object describing the monitor");
      }
      body = payload;
    } else {
      const id = validateBridgeId(properties.monitor_id, "monitor_id");
      if (op === "get") {
        method = "GET";
        path = `/v1/monitors/${id}`;
      } else if (op === "update") {
        method = "PUT";
        path = `/v1/monitors/${id}`;
        const payload = parseOptionalJson(properties.payload_json, "payload_json");
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
          throw new TypeError("payload_json must be a JSON object describing the updated monitor");
        }
        body = payload;
      } else if (op === "delete") {
        method = "DELETE";
        path = `/v1/monitors/${id}`;
      } else if (op === "deliveries") {
        method = "GET";
        path = `/v1/monitors/${id}/deliveries`;
      } else {
        method = "POST";
        path = `/v1/monitors/${id}/${op}`;
        const payload = parseOptionalJson(properties.payload_json, "payload_json");
        if (payload !== null) {
          if (typeof payload !== "object" || Array.isArray(payload)) {
            throw new TypeError("payload_json must be a JSON object");
          }
          body = payload;
        }
      }
    }

    const res = await callBridgeRest({ context, method, path, body });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        monitor_id: String(properties.monitor_id || ""),
        result_json: res.data ? JSON.stringify(res.data) : "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const monitorId = String(res.data?.id || res.data?.monitor?.id || properties.monitor_id || "");
    return {
      ok: true,
      status: res.status,
      monitor_id: monitorId,
      result_json: typeof res.data === "string" ? res.data : JSON.stringify(res.data || {}),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      monitor_id: String(properties?.monitor_id || ""),
      result_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to execute monitor operation",
    };
  }
}

export default manageMonitors;
