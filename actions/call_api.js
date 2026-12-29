/**
 * Bubble Server-Side Action: call_api
 * Calls any ApiClay gateway route: https://api.apiclay.com/v1/api/<vendor>/<path>
 * Authenticated server-side with `Authorization: Bearer <ApiClay API Key>`.
 */

import {
  assertNoBodyForGetHead,
  classifyApiError,
  extractByPath,
  getPluginApiKey,
  getPluginBaseUrl,
  isBinaryContentType,
  MAX_INLINE_BINARY_BYTES,
  parseOptionalJson,
  readBoundedBinaryBuffer,
  resolveProxyConfig,
  runTimedFetch,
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

    const vendor = validateVendor(properties.vendor);
    const cleanPath = validateRoute(properties.path);
    const method = validateMethod(properties.method || "GET");

    const params = parseOptionalJson(properties.params_json, "Query/Body params (JSON)");
    const explicitBody = parseOptionalJson(properties.body_json, "Request body (JSON)");
    assertNoBodyForGetHead(method, explicitBody, "Request body (JSON)");
    const customHeaders = sanitizeHeaders(parseOptionalJson(properties.headers_json, "Custom headers (JSON)"));

    const headers = {
      ...customHeaders,
      Authorization: `Bearer ${apiKey}`,
    };
    if (properties.request_id !== undefined && properties.request_id !== null && String(properties.request_id).trim() !== "") {
      headers["X-Request-ID"] = validateHeaderValue(properties.request_id, "X-Request-ID");
    }
    if (properties.html_mode !== undefined && properties.html_mode !== null && String(properties.html_mode).trim() !== "") {
      headers["X-ApiClay-Html"] = validateHeaderValue(properties.html_mode, "X-ApiClay-Html");
    }
    if (properties.render_mode !== undefined && properties.render_mode !== null && String(properties.render_mode).trim() !== "") {
      headers["X-ApiClay-Render"] = validateHeaderValue(properties.render_mode, "X-ApiClay-Render");
    }
    if (properties.html_selector !== undefined && properties.html_selector !== null && String(properties.html_selector).trim() !== "") {
      headers["X-ApiClay-Html-Selector"] = validateHeaderValue(properties.html_selector, "X-ApiClay-Html-Selector");
    }
    if (properties.async_mode === true || properties.async_mode === "true") {
      headers["X-ApiClay-Async"] = "true";
    }
    const proxy = resolveProxyConfig(properties.proxy_config_json, properties.use_own_proxy, context, null);
    if (proxy) {
      headers["X-Proxy-Config"] = validateHeaderValue(JSON.stringify(proxy), "X-Proxy-Config");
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

    return await runTimedFetch(context, url, { method, headers, body }, async (res) => {
      const contentType = String(res.headers?.get?.("content-type") || "");

      if (res.ok && method !== "HEAD" && isBinaryContentType(contentType)) {
        const cap =
          Number.isFinite(Number(context?.maxBinaryBytes)) && Number(context.maxBinaryBytes) > 0
            ? Math.floor(Number(context.maxBinaryBytes))
            : MAX_INLINE_BINARY_BYTES;
        const binary = await readBoundedBinaryBuffer(res, cap);
        if (binary.tooLarge) {
          return {
            ok: false,
            status: res.status,
            content_type: contentType,
            is_binary: true,
            file_base64: "",
            body_json: "",
            extracted_value: "",
            error_code: "BINARY_TOO_LARGE",
            error_message: `Binary response (${binary.byteLength} bytes) exceeds Bubble SSA inline limit (${cap} bytes).`,
          };
        }
        return {
          ok: true,
          status: res.status,
          content_type: contentType,
          is_binary: true,
          file_base64: binary.buffer.toString("base64"),
          body_json: "",
          extracted_value: "",
          error_code: "",
          error_message: "",
        };
      }

      const rawText = typeof res.text === "function" ? await res.text() : "";
      let parsedBody = rawText;
      const ct = contentType.toLowerCase();
      if (ct.includes("json") || (rawText && (rawText.trim().startsWith("{") || rawText.trim().startsWith("[")))) {
        try {
          parsedBody = JSON.parse(rawText);
        } catch {
          parsedBody = rawText;
        }
      }

      if (!res.ok) {
        const classified = classifyApiError(res.status, parsedBody, rawText, { isCalledApi: true });
        return {
          ok: false,
          status: res.status,
          content_type: contentType,
          is_binary: false,
          file_base64: "",
          body_json: typeof parsedBody === "string" ? parsedBody : JSON.stringify(parsedBody),
          extracted_value: "",
          error_code: classified.code,
          error_message: classified.message,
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
        content_type: contentType,
        is_binary: false,
        file_base64: "",
        body_json: typeof parsedBody === "string" ? parsedBody : JSON.stringify(parsedBody),
        extracted_value: extractedValue,
        error_code: "",
        error_message: "",
      };
    });
  } catch (err) {
    return {
      ok: false,
      status: Number(err?.status || 0),
      content_type: "",
      is_binary: false,
      file_base64: "",
      body_json: "",
      extracted_value: "",
      error_code: err?.code === "REQUEST_TIMEOUT" || err?.code === "REDIRECT_BLOCKED" ? err.code : "INVALID_INPUT",
      error_message: err?.message || "Failed to execute ApiClay route call",
    };
  }
}

export default callApi;
