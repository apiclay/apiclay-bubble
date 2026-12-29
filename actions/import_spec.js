/**
 * Bubble Server-Side Action: import_spec
 * Calls ApiClay's `/v1/import` REST endpoint (`POST https://api.apiclay.com/v1/import`).
 * Free; converts pasted cURL, Postman, OpenAPI, HAR, or Recorder text into route drafts.
 */

import { callBridgeRest } from "./shared.js";

export async function importSpec(properties = {}, context = {}) {
  try {
    const content = typeof properties.content === "string" ? properties.content : "";
    if (!content.trim()) {
      throw new TypeError("content is required (paste a cURL, Postman, OpenAPI, HAR, or Recorder definition)");
    }
    const kind = properties.kind !== undefined && properties.kind !== null ? String(properties.kind).trim() : "";

    const body = kind ? { content, kind } : { content };
    const res = await callBridgeRest({
      context,
      method: "POST",
      path: "/v1/import",
      body,
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        kind_detected: "",
        drafts_json: "[]",
        raw_json: res.data ? JSON.stringify(res.data) : "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const data = res.data && typeof res.data === "object" ? res.data : {};
    return {
      ok: true,
      status: res.status,
      kind_detected: String(data.kind_detected || kind || ""),
      drafts_json: JSON.stringify(Array.isArray(data.drafts) ? data.drafts : []),
      raw_json: JSON.stringify(data),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      kind_detected: "",
      drafts_json: "[]",
      raw_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to import API specification",
    };
  }
}

export default importSpec;
