/**
 * Bubble Server-Side Action: extract_url
 * Calls ApiClay URL Extraction at https://api.apiclay.com/v1/api/apiclay/extract.
 *
 * - Single URL: GET /v1/api/apiclay/extract?url=<url> with X-Proxy-Config and X-ApiClay-* headers.
 * - Batch URLs: POST /v1/api/apiclay/extract with JSON body and NDJSON response parsing.
 */

import {
  classifyApiError,
  DEFAULT_EXTRACT_PROXY,
  getPluginApiKey,
  getPluginBaseUrl,
  isBinaryContentType,
  MAX_INLINE_BINARY_BYTES,
  parseNdjson,
  parseOptionalJson,
  readBoundedBinaryBuffer,
  resolveProxyConfig,
  runTimedFetch,
  validateBrowserEngine,
  validateHeaderValue,
} from "./shared.js";

function validateTargetUrl(raw) {
  const parsed = new URL(String(raw || "").trim());
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new TypeError(`URL must start with http:// or https:// (got "${parsed.protocol}")`);
  }
  return parsed.toString();
}

export async function extractUrl(properties = {}, context = {}) {
  try {
    const apiKey = getPluginApiKey(context);
    const baseUrl = getPluginBaseUrl(context);

    const outputMode = properties.output_mode !== undefined && properties.output_mode !== null && String(properties.output_mode).trim() !== ""
      ? String(properties.output_mode).trim()
      : "markdown";
    const renderMode = properties.render_mode !== undefined && properties.render_mode !== null && String(properties.render_mode).trim() !== ""
      ? String(properties.render_mode).trim()
      : "auto";
    const waitUntil = properties.wait_until !== undefined && properties.wait_until !== null && String(properties.wait_until).trim() !== ""
      ? String(properties.wait_until).trim()
      : "";
    const cleanBrowserEngine = validateBrowserEngine(properties.browser_engine);
    const extractSpec = parseOptionalJson(properties.extract_json, "Structured extract spec (JSON)");
    if (extractSpec !== null && (typeof extractSpec !== "object" || Array.isArray(extractSpec))) {
      throw new TypeError("Structured extract spec (JSON) must be a JSON object");
    }

    const proxyConfig = resolveProxyConfig(
      properties.proxy_config_json,
      properties.use_own_proxy,
      context,
      DEFAULT_EXTRACT_PROXY
    );

    const urlsList = parseOptionalJson(properties.urls_json, "Batch URLs (JSON array)");
    if (Array.isArray(urlsList) && urlsList.length > 0) {
      const cleanUrls = urlsList.map(validateTargetUrl);
      const body = {
        urls: cleanUrls,
        output_mode: outputMode,
        render_mode: renderMode,
      };
      if (proxyConfig) body.proxy = proxyConfig;
      if (properties.html_selector) body.html_selector = String(properties.html_selector);
      if (cleanBrowserEngine) body.browser_engine = cleanBrowserEngine;
      if (waitUntil) body.wait_until = waitUntil;
      if (properties.eval_js) body.eval_js = String(properties.eval_js);
      if (properties.intercept_url) body.intercept_url = String(properties.intercept_url);
      if (extractSpec) body.extract = extractSpec;

      return await runTimedFetch(
        context,
        `${baseUrl}/v1/api/apiclay/extract`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
        async (res) => {
          const rawText = typeof res.text === "function" ? await res.text() : "";
          const extractCost = String(res.headers?.get?.("x-apiclay-extract-cost") || "");
          if (!res.ok) {
            let parsedErr = null;
            try {
              parsedErr = rawText.trim().startsWith("{") ? JSON.parse(rawText) : null;
            } catch {
              parsedErr = null;
            }
            const classified = classifyApiError(res.status, parsedErr, rawText, { isCalledApi: true });
            return {
              ok: false,
              status: res.status,
              content: "",
              results_json: "[]",
              extract_cost: extractCost,
              content_type: String(res.headers?.get?.("content-type") || ""),
              is_binary: false,
              file_base64: "",
              error_code: classified.code,
              error_message: classified.message,
            };
          }
          const lines = parseNdjson(rawText);
          return {
            ok: true,
            status: res.status,
            content: rawText,
            results_json: JSON.stringify(lines),
            extract_cost: extractCost,
            content_type: String(res.headers?.get?.("content-type") || ""),
            is_binary: false,
            file_base64: "",
            error_code: "",
            error_message: "",
          };
        }
      );
    }

    const cleanUrl = validateTargetUrl(properties.url);
    const headers = {
      Authorization: `Bearer ${apiKey}`,
      "X-ApiClay-Html": validateHeaderValue(outputMode, "X-ApiClay-Html"),
      "X-ApiClay-Render": validateHeaderValue(renderMode, "X-ApiClay-Render"),
    };
    if (proxyConfig) headers["X-Proxy-Config"] = validateHeaderValue(JSON.stringify(proxyConfig), "X-Proxy-Config");
    if (properties.html_selector) headers["X-ApiClay-Html-Selector"] = validateHeaderValue(properties.html_selector, "X-ApiClay-Html-Selector");
    if (cleanBrowserEngine) headers["X-ApiClay-Browser"] = cleanBrowserEngine;
    if (waitUntil) headers["X-ApiClay-Wait-Until"] = validateHeaderValue(waitUntil, "X-ApiClay-Wait-Until");
    if (properties.eval_js) headers["X-ApiClay-Eval"] = validateHeaderValue(properties.eval_js, "X-ApiClay-Eval");
    if (properties.intercept_url) headers["X-ApiClay-Intercept-Url"] = validateHeaderValue(properties.intercept_url, "X-ApiClay-Intercept-Url");
    if (extractSpec) headers["X-ApiClay-Extract"] = validateHeaderValue(JSON.stringify(extractSpec), "X-ApiClay-Extract");

    return await runTimedFetch(
      context,
      `${baseUrl}/v1/api/apiclay/extract?url=${encodeURIComponent(cleanUrl)}`,
      {
        method: "GET",
        headers,
      },
      async (res) => {
        const contentType = String(res.headers?.get?.("content-type") || "");
        if (res.ok && isBinaryContentType(contentType)) {
          const file = await readBoundedBinaryBuffer(res, MAX_INLINE_BINARY_BYTES);
          return {
            ok: !file.tooLarge,
            status: res.status,
            content: "",
            results_json: "{}",
            extract_cost: String(res.headers?.get?.("x-apiclay-extract-cost") || ""),
            content_type: contentType,
            is_binary: true,
            file_base64: file.tooLarge ? "" : file.buffer.toString("base64"),
            error_code: file.tooLarge ? "BINARY_TOO_LARGE" : "",
            error_message: file.tooLarge
              ? `The file (${file.byteLength} bytes) is larger than the ${MAX_INLINE_BINARY_BYTES} byte limit of this action.`
              : "",
          };
        }

        const rawText = typeof res.text === "function" ? await res.text() : "";
        const extractCost = String(res.headers?.get?.("x-apiclay-extract-cost") || "");
        if (!res.ok) {
          let parsedErr = null;
          try {
            parsedErr = rawText.trim().startsWith("{") ? JSON.parse(rawText) : null;
          } catch {
            parsedErr = null;
          }
          const classified = classifyApiError(res.status, parsedErr, rawText, { isCalledApi: true });
          return {
            ok: false,
            status: res.status,
            content: "",
            results_json: "{}",
            extract_cost: extractCost,
            content_type: contentType,
            is_binary: false,
            file_base64: "",
            error_code: classified.code,
            error_message: classified.message,
          };
        }

        let resultsJson = "";
        const ct = contentType.toLowerCase();
        if (ct.includes("json") && rawText.trim()) {
          try {
            JSON.parse(rawText);
            resultsJson = rawText;
          } catch {
            resultsJson = JSON.stringify({ url: cleanUrl, output_mode: outputMode, content: rawText });
          }
        } else {
          resultsJson = JSON.stringify({ url: cleanUrl, output_mode: outputMode, content: rawText });
        }

        return {
          ok: true,
          status: res.status,
          content: rawText,
          results_json: resultsJson,
          extract_cost: extractCost,
          content_type: contentType,
          is_binary: false,
          file_base64: "",
          error_code: "",
          error_message: "",
        };
      }
    );
  } catch (err) {
    return {
      ok: false,
      status: Number(err?.status || 0),
      content: "",
      results_json: "{}",
      extract_cost: "",
      content_type: "",
      is_binary: false,
      file_base64: "",
      error_code: err?.code === "REQUEST_TIMEOUT" || err?.code === "REDIRECT_BLOCKED" ? err.code : "INVALID_INPUT",
      error_message: err?.message || "Failed to extract URL with ApiClay",
    };
  }
}

export default extractUrl;
