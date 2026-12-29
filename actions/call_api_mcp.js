/**
 * Bubble Server-Side Action: call_api_mcp
 * Calls ApiClay MCP tool `apiclay_call_api` at `POST https://api.apiclay.com/v1/mcp`.
 * Billed; supports any marketplace vendor route as well as vendor="apiclay", path="extract"
 * with X-Proxy-Config and X-ApiClay-* control headers.
 */

import {
  assertNoBodyForGetHead,
  callMcpTool,
  parseOptionalJson,
  sanitizeHeaders,
  validateMethod,
  validateRelativeRoutePath,
  validateVendor,
} from "./shared.js";

export async function callApiMcp(properties = {}, context = {}) {
  try {
    const vendor = validateVendor(properties.vendor);
    const routePath = validateRelativeRoutePath(properties.path, "path");
    const method = validateMethod(properties.method || "GET");

    const args = { vendor, path: routePath, method };

    const rawQuery = parseOptionalJson(properties.query_json, "query_json");
    if (rawQuery !== null) {
      if (typeof rawQuery !== "object" || Array.isArray(rawQuery)) {
        throw new TypeError("query_json must be a JSON object");
      }
      const query = {};
      for (const [k, v] of Object.entries(rawQuery)) {
        if (v === undefined || v === null) continue;
        query[String(k)] = typeof v === "object" ? JSON.stringify(v) : String(v);
      }
      if (Object.keys(query).length > 0) args.query = query;
    }

    const rawBody = parseOptionalJson(properties.body_json, "Request body (JSON)");
    if (rawBody !== null) {
      if (typeof rawBody !== "object" || Array.isArray(rawBody)) {
        throw new TypeError("Request body (JSON) must be a JSON object");
      }
      assertNoBodyForGetHead(method, rawBody, "Request body (JSON)");
      if (method !== "GET" && method !== "HEAD") {
        args.body = rawBody;
      }
    }

    const rawHeaders = parseOptionalJson(properties.headers_json, "headers_json");
    if (rawHeaders !== null) {
      if (typeof rawHeaders !== "object" || Array.isArray(rawHeaders)) {
        throw new TypeError("headers_json must be a JSON object");
      }
      const cleanHeaders = sanitizeHeaders(rawHeaders);
      if (Object.keys(cleanHeaders).length > 0) args.headers = cleanHeaders;
    }

    const res = await callMcpTool({
      context,
      toolName: "apiclay_call_api",
      args,
    });
    if (!res.ok) {
      return {
        ok: false,
        status: Number(res.data?.status || res.status || 0),
        body_json: res.data?.body !== undefined ? JSON.stringify(res.data.body) : "",
        content_type: String(res.data?.content_type || ""),
        body_encoding: String(res.data?.body_encoding || ""),
        truncated: Boolean(res.data?.truncated),
        request_id: String(res.data?.request_id || ""),
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const data = res.data || {};
    const bodyOut =
      data.body === undefined || data.body === null
        ? ""
        : typeof data.body === "string"
          ? data.body
          : JSON.stringify(data.body);

    return {
      ok: true,
      status: Number(data.status || 200),
      body_json: bodyOut,
      content_type: String(data.content_type || ""),
      body_encoding: String(data.body_encoding || ""),
      truncated: Boolean(data.truncated),
      request_id: String(data.request_id || ""),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      body_json: "",
      content_type: "",
      body_encoding: "",
      truncated: false,
      request_id: "",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to execute MCP call_api",
    };
  }
}

export default callApiMcp;
