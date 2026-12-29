/**
 * Shared validation, gateway HTTP helpers, MCP JSON-RPC client, and safe JSON path
 * utilities for Bubble.io Server-Side Actions and Client App elements.
 */

export const DEFAULT_BASE_URL = "https://api.apiclay.com";
export const APP_ID_RE = /^app_[A-Za-z0-9_-]+$/;

const HTTP_METHOD_RE = /^[A-Z]+$/;
const FORBIDDEN_ROUTE_PCT_RE = /%(?:2e|2f|5c|25|00|3f|23|3b)/i;
const CTRL_OR_NON_LATIN1_RE = /[\x00-\x1f\x7f]|[^\x00-\xff]/;
const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const FORBIDDEN_HEADERS = new Set([
  "authorization",
  "token",
  "host",
  "cookie",
  "proxy-authorization",
  "content-length",
  "connection",
  "transfer-encoding",
]);
const FORBIDDEN_PATH_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const SECRET_KEY_RE = /^(?:apiclay_|sk_|ak_)/i;
const MCP_PROTOCOL_VERSION = "2025-06-18";

export function validateHeaderValue(raw, label = "header") {
  const val = String(raw).trim();
  if (CTRL_OR_NON_LATIN1_RE.test(val)) {
    throw new TypeError(`Invalid characters in ${label}`);
  }
  return val;
}

export function validatePathSegment(raw, label = "segment") {
  if (typeof raw !== "string") {
    throw new TypeError(`${label} must be a non-empty string`);
  }
  const trimmed = raw.trim();
  if (!trimmed || /[\x00-\x20\x7f]/.test(trimmed)) {
    throw new TypeError(`${label} must be non-empty without whitespace or control characters`);
  }
  if (
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("?") ||
    trimmed.includes("#") ||
    trimmed.includes(";")
  ) {
    throw new TypeError(`${label} must be a single path-safe segment`);
  }
  if (trimmed === "." || trimmed === ".." || trimmed.includes("..") || FORBIDDEN_ROUTE_PCT_RE.test(trimmed)) {
    throw new TypeError(`${label} must not contain path traversal sequences`);
  }
  return trimmed;
}

export function validateRelativeRoutePath(raw, label = "path") {
  if (typeof raw !== "string") {
    throw new TypeError(`${label} must be a non-empty string`);
  }
  const trimmed = raw.trim();
  const stripped = trimmed.replace(/^\/+/, "").replace(/\/+$/, "");
  if (!stripped || /[\x00-\x20\x7f]/.test(trimmed)) {
    throw new TypeError(`${label} must be non-empty without whitespace or control characters`);
  }
  if (
    trimmed.includes("?") ||
    trimmed.includes("#") ||
    trimmed.includes("\\") ||
    trimmed.includes(";") ||
    stripped.includes("//") ||
    FORBIDDEN_ROUTE_PCT_RE.test(trimmed)
  ) {
    throw new TypeError(`${label} must not contain query strings, fragments, backslashes, or traversal sequences`);
  }
  for (const seg of stripped.split("/")) {
    if (!seg || seg === "." || seg === "..") {
      throw new TypeError(`${label} must not contain '.' or '..' traversal segments`);
    }
  }
  return trimmed;
}

export function getPluginApiKey(context) {
  const raw = context?.keys?.["ApiClay API Key"] ?? context?.keys?.apiClayApiKey ?? "";
  if (typeof raw !== "string" || !raw.trim()) {
    throw new TypeError("Missing private plugin key 'ApiClay API Key'. Configure it in the Bubble Plugins tab.");
  }
  const trimmed = raw.trim();
  if (APP_ID_RE.test(trimmed)) {
    throw new TypeError(
      "Plugin key 'ApiClay API Key' contains a public Client App ID (app_...). " +
        "Bubble Server-Side Actions require a secret API key from https://apiclay.com/dashboard/keys."
    );
  }
  if (CTRL_OR_NON_LATIN1_RE.test(trimmed)) {
    throw new TypeError("ApiClay API Key contains invalid characters");
  }
  return trimmed;
}

export function getPluginBaseUrl(context, allowInsecureHttp = false) {
  const raw = context?.keys?.["ApiClay Base URL"] ?? DEFAULT_BASE_URL;
  return validateBaseUrl(raw, allowInsecureHttp);
}

export function validateBaseUrl(raw = DEFAULT_BASE_URL, allowInsecureHttp = false) {
  const input = String(raw == null || raw === "" ? DEFAULT_BASE_URL : raw).trim();
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw new TypeError(`Invalid ApiClay Base URL: "${input}"`);
  }
  if (parsed.protocol !== "https:" && !(allowInsecureHttp && parsed.protocol === "http:")) {
    throw new TypeError(`ApiClay Base URL must use https:// (got "${parsed.protocol}")`);
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new TypeError("ApiClay Base URL must not include credentials, query params, or fragments");
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

export function validatePublicAppId(raw) {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new TypeError("ApiClay Client App element requires a public App ID (app_...)");
  }
  const trimmed = raw.trim();
  if (SECRET_KEY_RE.test(trimmed)) {
    throw new TypeError(
      "SECURITY ERROR: Never pass a secret ApiClay API key (apiclay_...) into the browser-side apiclay_client_app element! " +
        "Use a public Web Client App ID (app_...) from https://apiclay.com/dashboard/client-apps."
    );
  }
  if (!APP_ID_RE.test(trimmed)) {
    throw new TypeError("Public Client App ID must match ^app_[A-Za-z0-9_-]+$");
  }
  return trimmed;
}

export function validateVendor(raw) {
  return validatePathSegment(raw, "vendor");
}

export function validateClientAppRequestId(raw) {
  const trimmed = typeof raw === "string" ? validateHeaderValue(raw, "request_id") : "";
  if (!trimmed) {
    throw new TypeError("request_id must be a non-empty string");
  }
  return trimmed;
}

export function validateClientAppPlatform(raw = "web") {
  const plat = validateHeaderValue(raw || "web", "platform");
  if (!plat) {
    throw new TypeError("platform must be a non-empty string");
  }
  return plat;
}

export function validateClientAppVendor(raw) {
  return validatePathSegment(raw, "vendor");
}

export function validateBridgeId(raw, label = "id") {
  return validatePathSegment(raw, label);
}

export function validateBrowserEngine(raw) {
  if (raw === undefined || raw === null || raw === "") return "";
  return validateHeaderValue(raw, "browser_engine");
}

export function validateClientAppRoutes(rawRoutes, label = "routes_json") {
  const list = parseOptionalJson(rawRoutes, label);
  if (!Array.isArray(list) || list.length === 0) {
    throw new TypeError(`${label} must be a non-empty JSON array of { vendor, method, path } objects`);
  }
  return list.map((entry, idx) => {
    if (!entry || typeof entry !== "object") {
      throw new TypeError(`${label}[${idx}] must be an object { vendor, method, path }`);
    }
    const vendor = validateClientAppVendor(entry.vendor);
    const method = validateMethod(entry.method || "GET");
    const p = validateRelativeRoutePath(entry.path, `${label}[${idx}].path`);
    return { vendor, method, path: p };
  });
}

export function validateWebOrigins(rawOrigins, label = "web_origins_json") {
  const list = parseOptionalJson(rawOrigins, label);
  if (!Array.isArray(list)) {
    throw new TypeError(`${label} must be a JSON array of origin strings`);
  }
  return list.map((raw, idx) => {
    if (typeof raw !== "string" || !raw.trim()) {
      throw new TypeError(`${label}[${idx}] must be a non-empty origin string`);
    }
    const trimmed = validateHeaderValue(raw, `${label}[${idx}]`).replace(/\/+$/, "");
    if (!trimmed) {
      throw new TypeError(`${label}[${idx}] must be a non-empty origin string`);
    }
    return trimmed;
  });
}

export function validateRoute(raw) {
  if (typeof raw !== "string") {
    throw new TypeError("ApiClay route must be a non-empty string");
  }
  const trimmed = raw.trim().replace(/^\/+/, "").replace(/\/+$/, "");
  if (!trimmed || /[\x00-\x20\x7f]/.test(trimmed)) {
    throw new TypeError("ApiClay route must not be empty or contain whitespace/control characters");
  }
  if (trimmed.includes("?") || trimmed.includes("#") || trimmed.includes("\\") || trimmed.includes("//")) {
    throw new TypeError("ApiClay route must not contain '?', '#', '\\', or '//'");
  }
  if (FORBIDDEN_ROUTE_PCT_RE.test(trimmed)) {
    throw new TypeError("ApiClay route contains disallowed percent-encoded traversal sequences");
  }
  for (const seg of trimmed.split("/")) {
    if (!seg || seg === "." || seg === "..") {
      throw new TypeError("ApiClay route must not contain '.' or '..' traversal segments");
    }
  }
  return trimmed;
}

export function validateMethod(raw = "GET") {
  const m = String(raw || "GET").trim().toUpperCase();
  if (!HTTP_METHOD_RE.test(m)) {
    throw new TypeError(`Invalid HTTP method "${raw}"`);
  }
  return m;
}

export function sanitizeHeaders(rawHeaders) {
  const out = {};
  if (!rawHeaders || typeof rawHeaders !== "object" || Array.isArray(rawHeaders)) return out;
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (v === undefined || v === null) continue;
    const name = String(k).trim();
    if (!HEADER_NAME_RE.test(name)) {
      throw new TypeError(`Invalid header name "${name}"`);
    }
    if (FORBIDDEN_HEADERS.has(name.toLowerCase())) {
      throw new TypeError(`Header "${name}" cannot be overridden`);
    }
    const val = String(v);
    if (CTRL_OR_NON_LATIN1_RE.test(val)) {
      throw new TypeError(`Invalid characters in header "${name}"`);
    }
    out[name] = val;
  }
  return out;
}

export function parseOptionalJson(raw, label = "JSON") {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(String(raw));
  } catch (err) {
    throw new TypeError(`Invalid ${label}: ${err.message}`);
  }
}

export function extractByPath(data, path) {
  if (!path || path === "$") return data;
  const normalized = String(path).trim().replace(/^\$\.?/, "");
  if (!normalized) return data;
  const tokens = [];
  const tokenRe = /([^.[\]]+)|\[(\d+|"[^"]*"|'[^']*')\]/g;
  let match;
  while ((match = tokenRe.exec(normalized)) !== null) {
    if (match[1] !== undefined) tokens.push(match[1]);
    else if (match[2] !== undefined) {
      const inner = match[2];
      tokens.push(
        (inner.startsWith('"') && inner.endsWith('"')) || (inner.startsWith("'") && inner.endsWith("'"))
          ? inner.slice(1, -1)
          : Number(inner)
      );
    }
  }
  let cursor = data;
  for (const token of tokens) {
    if (cursor === null || cursor === undefined) return undefined;
    const key = String(token);
    if (FORBIDDEN_PATH_KEYS.has(key)) {
      throw new TypeError(`Disallowed JSON path key "${key}"`);
    }
    if (typeof token === "number" && Array.isArray(cursor)) {
      cursor = cursor[token];
    } else if (typeof cursor === "object" && Object.prototype.hasOwnProperty.call(cursor, key)) {
      cursor = cursor[key];
    } else {
      return undefined;
    }
  }
  return cursor;
}

export function parseNdjson(raw) {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const out = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    out.push(JSON.parse(trimmed));
  }
  return out;
}

export function resolveFetch(context) {
  if (typeof context?.fetchImpl === "function") return context.fetchImpl;
  if (typeof globalThis.fetch === "function") return globalThis.fetch;
  throw new Error("No fetch implementation available in Bubble runtime");
}

/**
 * Call ApiClay's hosted MCP Streamable HTTP endpoint (`POST /v1/mcp`) with JSON-RPC 2.0.
 */
export async function callMcpTool({ context, toolName, args = {}, allowInsecureHttp = false }) {
  const apiKey = getPluginApiKey(context);
  const baseUrl = getPluginBaseUrl(context, allowInsecureHttp);
  const fetchImpl = resolveFetch(context);

  const res = await fetchImpl(`${baseUrl}/v1/mcp`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "MCP-Protocol-Version": MCP_PROTOCOL_VERSION,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: toolName,
        arguments: args,
      },
    }),
  });

  const rawText = typeof res.text === "function" ? await res.text() : "";
  let parsed = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const code = parsed?.code || parsed?.error?.code || (res.status === 401 ? "AUTH_FAILED" : "MCP_HTTP_ERROR");
    const message = parsed?.message || parsed?.error?.message || `ApiClay MCP returned HTTP ${res.status}`;
    return { ok: false, status: res.status, error_code: String(code), error_message: String(message), data: null };
  }

  if (parsed?.error) {
    return {
      ok: false,
      status: res.status,
      error_code: String(parsed.error.code ?? "MCP_RPC_ERROR"),
      error_message: String(parsed.error.message || "MCP RPC error"),
      data: null,
    };
  }

  const toolResult = parsed?.result || {};
  let structured = toolResult.structuredContent;
  if (structured === undefined && Array.isArray(toolResult.content) && toolResult.content[0]?.text) {
    try {
      structured = JSON.parse(toolResult.content[0].text);
    } catch {
      structured = { text: toolResult.content[0].text };
    }
  }

  if (toolResult.isError || structured?.error) {
    const errObj = structured?.error || {};
    const fallbackText = typeof structured?.text === "string" && structured.text.trim() ? structured.text.trim() : "";
    return {
      ok: false,
      status: res.status,
      error_code: String(errObj.code || "MCP_TOOL_ERROR"),
      error_message: String(errObj.message || fallbackText || "ApiClay MCP tool call failed"),
      data: structured ?? null,
    };
  }

  return { ok: true, status: res.status, error_code: "", error_message: "", data: structured ?? {} };
}

/**
 * Call an ApiClay `/v1/*` REST API endpoint authenticated with the private Bubble key.
 */
export async function callBridgeRest({ context, method = "GET", path, query, body, allowInsecureHttp = false }) {
  const apiKey = getPluginApiKey(context);
  const baseUrl = getPluginBaseUrl(context, allowInsecureHttp);
  const fetchImpl = resolveFetch(context);
  const cleanMethod = validateMethod(method);
  if (
    typeof path !== "string" ||
    !path.startsWith("/v1/") ||
    /[\x00-\x20\x7f]/.test(path) ||
    path.includes("?") ||
    path.includes("#") ||
    path.includes("\\") ||
    path.includes("..") ||
    FORBIDDEN_ROUTE_PCT_RE.test(path)
  ) {
    throw new TypeError('ApiClay REST path must be a path-safe string starting with "/v1/"');
  }

  let url = `${baseUrl}${path}`;
  if (query && typeof query === "object") {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === "") continue;
      qs.set(k, String(v));
    }
    const qstr = qs.toString();
    if (qstr) url += `?${qstr}`;
  }

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    Accept: "application/json",
  };
  let reqBody;
  if (body !== undefined && (cleanMethod === "POST" || cleanMethod === "PUT" || cleanMethod === "PATCH")) {
    reqBody = typeof body === "string" ? body : JSON.stringify(body);
    headers["Content-Type"] = "application/json";
  }

  const res = await fetchImpl(url, { method: cleanMethod, headers, body: reqBody });
  const rawText = typeof res.text === "function" ? await res.text() : "";
  const ct = String(res.headers?.get?.("content-type") || "").toLowerCase();
  let parsed = null;
  if (rawText && (ct.includes("json") || rawText.trim().startsWith("{") || rawText.trim().startsWith("["))) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const code =
      (parsed && typeof parsed === "object" && (parsed.code || (typeof parsed.error === "string" ? "API_ERROR" : parsed.error?.code))) ||
      (res.status === 402 ? "INSUFFICIENT_BALANCE" : res.status === 429 ? "RATE_LIMIT_REACHED" : "API_ERROR");
    const message =
      (parsed && typeof parsed === "object" && (parsed.message || (typeof parsed.error === "string" ? parsed.error : parsed.error?.message))) ||
      `ApiClay returned HTTP ${res.status}`;
    return {
      ok: false,
      status: res.status,
      data: parsed,
      raw_text: rawText,
      error_code: String(code),
      error_message: String(message),
    };
  }

  return {
    ok: true,
    status: res.status,
    data: parsed !== null ? parsed : rawText,
    raw_text: rawText,
    error_code: "",
    error_message: "",
  };
}
