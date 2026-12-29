/**
 * Bubble Server-Side Action: call_api
 * Calls any ApiClay gateway route: https://api.apiclay.com/v1/api/<vendor>/<path>
 * Authenticated server-side with `Authorization: Bearer <ApiClay API Key>`.
 */

import {
  extractByPath,
  getPluginApiKey,
  getPluginBaseUrl,
  parseOptionalJson,
  resolveFetch,
  sanitizeHeaders,
  validateHeaderValue,
  validateMethod,
  validateRoute,
  validateVendor,
} from "./shared.js";

export async function callApi(properties = {}, context = {}) {
  try {
    const apiKey = getPluginApiKey(context);
    const baseUrl = getPluginBaseUrl(context);
    const fetchImpl = resolveFetch(context);

    const vendor = validateVendor(properties.vendor);
    const cleanPath = validateRoute(properties.path);
    const method = validateMethod(properties.method || "GET");

    const params = parseOptionalJson(properties.params_json, "params_json");
    const explicitBody = parseOptionalJson(properties.body_json, "body_json");
    const customHeaders = sanitizeHeaders(parseOptionalJson(properties.headers_json, "headers_json"));

    const headers = {
      ...customHeaders,
      Authorization: `Bearer ${apiKey}`,
    };
    if (properties.request_id !== undefined && properties.request_id !== null && String(properties.request_id).trim() !== "") {
      headers["X-Request-ID"] = validateHeaderValue(properties.request_id, "X-Request-ID");
    }

    let url = `${baseUrl}/v1/api/${vendor}/${cleanPath}`;
    let body;
    if (method === "GET" || method === "HEAD") {
      if (params && typeof params === "object" && !Array.isArray(params)) {
        const qs = new URLSearchParams();
        for (const [k, v] of Object.entries(params)) {
          if (v === undefined || v === null) continue;
          qs.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
        }
        const qstr = qs.toString();
        if (qstr) url += `?${qstr}`;
      }
    } else {
      const payload = explicitBody !== null ? explicitBody : params;
      if (payload !== null && (method !== "DELETE" || Object.keys(payload || {}).length > 0)) {
        body = typeof payload === "string" ? payload : JSON.stringify(payload);
        if (!Object.keys(headers).some((h) => h.toLowerCase() === "content-type")) {
          headers["Content-Type"] = "application/json";
        }
      }
    }

    const res = await fetchImpl(url, { method, headers, body });
    const rawText = typeof res.text === "function" ? await res.text() : "";

    let parsedBody = rawText;
    const ct = String(res.headers?.get?.("content-type") || "").toLowerCase();
    if (ct.includes("json") || (rawText && (rawText.trim().startsWith("{") || rawText.trim().startsWith("[")))) {
      try {
        parsedBody = JSON.parse(rawText);
      } catch {
        parsedBody = rawText;
      }
    }

    if (!res.ok) {
      const errCode =
        (parsedBody && typeof parsedBody === "object" && parsedBody.code) ||
        (res.status === 402 ? "INSUFFICIENT_BALANCE" : res.status === 429 ? "RATE_LIMIT_REACHED" : "API_ERROR");
      const errMsg =
        res.status === 402 || errCode === "INSUFFICIENT_BALANCE"
          ? "ApiClay credit balance exhausted. Top up at https://apiclay.com/dashboard."
          : (parsedBody && typeof parsedBody === "object" && parsedBody.message) || `ApiClay returned HTTP ${res.status}`;
      return {
        ok: false,
        status: res.status,
        body_json: typeof parsedBody === "string" ? parsedBody : JSON.stringify(parsedBody),
        extracted_value: "",
        error_code: String(errCode),
        error_message: String(errMsg),
      };
    }

    let extractedValue = "";
    if (properties.extract_path && typeof parsedBody === "object" && parsedBody !== null) {
      const val = extractByPath(parsedBody, properties.extract_path);
      extractedValue = val === undefined || val === null ? "" : typeof val === "object" ? JSON.stringify(val) : String(val);
    }

    return {
      ok: true,
      status: res.status,
      body_json: typeof parsedBody === "string" ? parsedBody : JSON.stringify(parsedBody),
      extracted_value: extractedValue,
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      body_json: "",
      extracted_value: "",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to execute ApiClay route call",
    };
  }
}

export default callApi;
