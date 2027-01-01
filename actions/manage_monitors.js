/**
 * Bubble Server-Side Action: manage_monitors
 * Calls ApiClay's Monitors REST endpoints (`/v1/monitors...`).
 * Supports: list, get, create, update (full JSON or active-only toggle), delete, run, deliveries.
 */

import {
  callBridgeRest,
  parseOptionalJson,
  stripMonitorReadOnlyFields,
  validateBridgeId,
  validatePathSegment,
  withIsoDates,
} from "./shared.js";

function parseOptionalBool(raw, label) {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw === "boolean") return raw;
  const s = String(raw).trim().toLowerCase();
  if (s === "true") return true;
  if (s === "false") return false;
  throw new TypeError(`${label} must be true or false`);
}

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
      const payload = parseOptionalJson(properties.payload_json, "Monitor payload (JSON)");
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new TypeError("Monitor payload (JSON) must be a JSON object describing the monitor");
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
        const active = parseOptionalBool(properties.active, "Active");
        const payload = parseOptionalJson(properties.payload_json, "Monitor payload (JSON)");
        if (payload !== null && (typeof payload !== "object" || Array.isArray(payload))) {
          throw new TypeError("Monitor payload (JSON) must be a JSON object");
        }
        if (!payload && active === undefined) {
          throw new TypeError('Set "Active" (true/false) or provide "Monitor payload (JSON)" to update');
        }
        // The API replaces the whole monitor, so read it first and send it back with the changes.
        // The signing secret is never returned; left out, the stored one stays.
        const existing = await callBridgeRest({ context, method: "GET", path });
        if (!existing.ok) {
          return {
            ok: false,
            status: existing.status,
            monitor_id: id,
            result_json: existing.data ? JSON.stringify(existing.data) : "{}",
            error_code: existing.error_code,
            error_message: existing.error_message,
          };
        }
        const mon = existing.data?.monitor || existing.data || {};
        body = { ...stripMonitorReadOnlyFields(mon), ...stripMonitorReadOnlyFields(payload) };
        if (active !== undefined) body.active = active;
        // "get" shows run_at as a date text; the API takes Unix seconds.
        if (typeof body.schedule?.run_at === "string" && !Number.isNaN(Date.parse(body.schedule.run_at))) {
          body.schedule = { ...body.schedule, run_at: Date.parse(body.schedule.run_at) / 1000 };
        }
      } else if (op === "delete") {
        method = "DELETE";
        path = `/v1/monitors/${id}`;
      } else if (op === "deliveries") {
        method = "GET";
        path = `/v1/monitors/${id}/deliveries`;
      } else {
        method = "POST";
        path = `/v1/monitors/${id}/${op}`;
        const payload = parseOptionalJson(properties.payload_json, "Monitor payload (JSON)");
        if (payload !== null) {
          if (typeof payload !== "object" || Array.isArray(payload)) {
            throw new TypeError("Monitor payload (JSON) must be a JSON object");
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

    const formatted = res.data && typeof res.data === "object" ? withIsoDates(res.data) : res.data;
    const monitorId = String(
      formatted?.monitor_id ||
        formatted?.monitor?.monitor_id ||
        formatted?.id ||
        formatted?.monitor?.id ||
        properties.monitor_id ||
        ""
    );
    return {
      ok: true,
      status: res.status,
      monitor_id: monitorId,
      result_json: typeof formatted === "string" ? formatted : JSON.stringify(formatted || {}),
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
