/**
 * Bubble Server-Side Action: manage_automations
 * Calls ApiClay's Automations REST endpoints (`/v1/automations`, `/v1/automations/runs`).
 * Supports: list, create, runs.
 */

import { callBridgeRest, parseOptionalJson, validateBridgeId, validatePathSegment, withIsoDates } from "./shared.js";

export async function manageAutomations(properties = {}, context = {}) {
  try {
    const op = validatePathSegment(String(properties.operation || "list").toLowerCase(), "operation");

    let method = "GET";
    let path = "/v1/automations";
    let query;
    let body;

    if (op === "list") {
      method = "GET";
      path = "/v1/automations";
    } else if (op === "create") {
      method = "POST";
      path = "/v1/automations";
      const payload = parseOptionalJson(properties.payload_json, "Automation payload (JSON)");
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new TypeError("Automation payload (JSON) must be a JSON object");
      }
      body = payload;
    } else if (op === "runs") {
      method = "GET";
      path = "/v1/automations/runs";
      query = {};
      if (properties.automation_id !== undefined && properties.automation_id !== null && String(properties.automation_id).trim() !== "") {
        query.automation_id = validateBridgeId(String(properties.automation_id), "automation_id");
      }
      if (properties.limit !== undefined && properties.limit !== null && properties.limit !== "") {
        if (typeof properties.limit === "boolean") {
          throw new TypeError("limit must be a positive integer");
        }
        const n = Number(properties.limit);
        if (!Number.isInteger(n) || n < 1) {
          throw new TypeError("limit must be a positive integer");
        }
        query.limit = n;
      }
    } else {
      throw new TypeError(`Unsupported automation operation "${op}". Expected list, create, or runs.`);
    }

    const res = await callBridgeRest({ context, method, path, query, body });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        automation_id: String(properties.automation_id || ""),
        result_json: res.data ? JSON.stringify(res.data) : "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const formatted = res.data && typeof res.data === "object" ? withIsoDates(res.data) : res.data;
    const automationId = String(
      formatted?.automation_id ||
        formatted?.automation?.automation_id ||
        formatted?.id ||
        properties.automation_id ||
        ""
    );
    return {
      ok: true,
      status: res.status,
      automation_id: automationId,
      result_json: JSON.stringify(formatted || {}),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      automation_id: String(properties?.automation_id || ""),
      result_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to execute automation operation",
    };
  }
}

export default manageAutomations;
