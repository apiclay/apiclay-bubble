/**
 * Bubble Server-Side Action: call_client_app
 * Calls ApiClay MCP tool `apiclay_client_app_call` at `POST https://api.apiclay.com/v1/mcp`.
 * Billed; executes one route as a Client App with its permission group & limits enforced.
 */

import {
  APP_ID_RE,
  assertNoBodyForGetHead,
  callMcpTool,
  parseOptionalJson,
  validateClientAppVendor,
  validateMethod,
  validateRelativeRoutePath,
} from "./shared.js";

export async function callClientApp(properties = {}, context = {}) {
  try {
    const appId = typeof properties.app_id === "string" ? properties.app_id.trim() : "";
    if (!APP_ID_RE.test(appId)) {
      throw new TypeError("app_id must match ^app_[A-Za-z0-9_-]+$");
    }
    const vendor = validateClientAppVendor(properties.vendor);
    const routePath = validateRelativeRoutePath(properties.path, "path");
    const method = validateMethod(properties.method || "GET");

    const args = {
      app_id: appId,
      vendor,
      path: routePath,
      method,
    };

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

    const res = await callMcpTool({
      context,
      toolName: "apiclay_client_app_call",
      args,
    });
    if (!res.ok) {
      return {
        ok: false,
        status: Number(res.data?.status || res.status || 0),
        body_json: res.data?.body !== undefined ? JSON.stringify(res.data.body) : "",
        content_type: String(res.data?.content_type || ""),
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
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      body_json: "",
      content_type: "",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to execute Client App test call",
    };
  }
}

export default callClientApp;
