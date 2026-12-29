/**
 * Bubble Server-Side Action: manage_websets
 * Calls ApiClay's Websets REST endpoints (`/v1/websets...`, up to 10,000 rows & 6 MB).
 * Supports: list, get, create, rows, export_jsonl, export_csv, pause, resume, cancel, delete.
 */

import { callBridgeRest, parseOptionalJson, validateBridgeId, validatePathSegment, withIsoDates } from "./shared.js";

export async function manageWebsets(properties = {}, context = {}) {
  try {
    const op = validatePathSegment(String(properties.operation || "list").toLowerCase(), "operation");

    let method = "GET";
    let path = "/v1/websets";
    let query;
    let body;

    if (op === "list") {
      method = "GET";
      path = "/v1/websets";
    } else if (op === "create") {
      method = "POST";
      path = "/v1/websets";
      const payload = parseOptionalJson(properties.payload_json, "Webset payload (JSON)");
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new TypeError("Webset payload (JSON) must be a JSON object describing the webset");
      }
      body = payload;
    } else {
      const id = validateBridgeId(properties.webset_id, "webset_id");
      if (op === "get") {
        method = "GET";
        path = `/v1/websets/${id}`;
      } else if (op === "rows") {
        method = "GET";
        path = `/v1/websets/${id}/rows`;
        query = {};
        if (properties.offset !== undefined && properties.offset !== null && properties.offset !== "") {
          if (typeof properties.offset === "boolean" || !Number.isInteger(Number(properties.offset)) || Number(properties.offset) < 0) {
            throw new TypeError("offset must be a non-negative integer");
          }
          query.offset = Number(properties.offset);
        }
        if (properties.limit !== undefined && properties.limit !== null && properties.limit !== "") {
          if (typeof properties.limit === "boolean" || !Number.isInteger(Number(properties.limit)) || Number(properties.limit) < 1) {
            throw new TypeError("limit must be a positive integer");
          }
          query.limit = Number(properties.limit);
        }
      } else if (op.startsWith("export_")) {
        const fmt = validatePathSegment(op.slice("export_".length), "export format");
        method = "GET";
        path = `/v1/websets/${id}/export.${fmt}`;
      } else if (op === "delete") {
        method = "DELETE";
        path = `/v1/websets/${id}`;
      } else {
        method = "POST";
        path = `/v1/websets/${id}/${op}`;
        const payload = parseOptionalJson(properties.payload_json, "Webset payload (JSON)");
        if (payload !== null) {
          if (typeof payload !== "object" || Array.isArray(payload)) {
            throw new TypeError("Webset payload (JSON) must be a JSON object");
          }
          body = { ...payload };
        }
        if (op === "resume" && properties.max_cost_credits !== undefined && properties.max_cost_credits !== "") {
          const rawMax = properties.max_cost_credits;
          if (rawMax === null || (typeof rawMax === "string" && rawMax.trim().toLowerCase() === "null")) {
            body = { ...(body || {}), max_cost_credits: null };
          } else {
            if (typeof rawMax === "boolean") {
              throw new TypeError("max_cost_credits must be a positive number or null");
            }
            const n = Number(rawMax);
            if (!Number.isFinite(n) || n <= 0) {
              throw new TypeError("max_cost_credits must be a positive number or null");
            }
            body = { ...(body || {}), max_cost_credits: n };
          }
        }
      }
    }

    const res = await callBridgeRest({ context, method, path, query, body });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        webset_id: String(properties.webset_id || ""),
        export_url: "",
        retry_after: Number(res.retry_after || 0),
        result_json: res.data ? JSON.stringify(res.data) : "{}",
        raw_content: res.raw_text || "",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const formatted = res.data && typeof res.data === "object" ? withIsoDates(res.data) : res.data;
    const websetId = String(
      formatted?.webset_id ||
        formatted?.webset?.webset_id ||
        formatted?.id ||
        formatted?.webset?.id ||
        properties.webset_id ||
        ""
    );
    const exportUrl = typeof formatted?.url === "string" ? formatted.url : "";
    const resultJson = typeof formatted === "string" ? JSON.stringify({ content: formatted }) : JSON.stringify(formatted || {});
    return {
      ok: true,
      status: res.status,
      webset_id: websetId,
      export_url: exportUrl,
      retry_after: Number(formatted?.retry_after || res.retry_after || 0),
      result_json: resultJson,
      raw_content: typeof formatted === "string" ? formatted : res.raw_text || "",
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      webset_id: String(properties?.webset_id || ""),
      export_url: "",
      retry_after: 0,
      result_json: "{}",
      raw_content: "",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to execute webset operation",
    };
  }
}

export default manageWebsets;
