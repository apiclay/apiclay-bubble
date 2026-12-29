/**
 * Bubble Server-Side Action: manage_websets
 * Calls ApiClay's Websets REST endpoints (`/v1/websets...`, up to 10,000 rows & 6 MB).
 * Supports: list, get, create, rows, export_jsonl, export_csv, pause, resume, cancel, delete.
 */

import { callBridgeRest, parseOptionalJson, validateBridgeId, validatePathSegment } from "./shared.js";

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
      const payload = parseOptionalJson(properties.payload_json, "payload_json");
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new TypeError("payload_json must be a JSON object describing the webset");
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
        if (properties.status_filter && String(properties.status_filter).trim()) {
          query.status = String(properties.status_filter).trim();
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
        const payload = parseOptionalJson(properties.payload_json, "payload_json");
        if (payload !== null) {
          if (typeof payload !== "object" || Array.isArray(payload)) {
            throw new TypeError("payload_json must be a JSON object");
          }
          body = payload;
        }
      }
    }

    const res = await callBridgeRest({ context, method, path, query, body });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        webset_id: String(properties.webset_id || ""),
        result_json: res.data ? JSON.stringify(res.data) : "{}",
        raw_content: res.raw_text || "",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const websetId = String(res.data?.id || res.data?.webset?.id || properties.webset_id || "");
    const resultJson = typeof res.data === "string" ? JSON.stringify({ content: res.data }) : JSON.stringify(res.data || {});
    return {
      ok: true,
      status: res.status,
      webset_id: websetId,
      result_json: resultJson,
      raw_content: res.raw_text || "",
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      webset_id: String(properties?.webset_id || ""),
      result_json: "{}",
      raw_content: "",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to execute webset operation",
    };
  }
}

export default manageWebsets;
