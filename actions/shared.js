/**
 * Shared validation, gateway HTTP helpers, MCP JSON-RPC client, and safe JSON path
 * utilities for Bubble.io Server-Side Actions and Client App elements.
 */

export const DEFAULT_BASE_URL = "https://api.apiclay.com";
export const APP_ID_RE = /^app_[A-Za-z0-9_-]+$/;
export const DEFAULT_TIMEOUT_MS = 25_000;
export const MAX_INLINE_BINARY_BYTES = 2 * 1024 * 1024;
export const DEFAULT_EXTRACT_PROXY = Object.freeze({
  apiclay: "residential",
  country: "US",
  cap_bytes: 2000000,
});

const TEXT_TYPE_RE =
  /^(text\/.*|application\/(.*\+)?(json|xml|jsonl|ndjson|x-ndjson|yaml|x-yaml|javascript|x-www-form-urlencoded)|image\/svg\+xml)$/i;
const OWN_PROXY_HOST_PART_RE = /^[^\s@/?#\\:]+$/;
const USER_DATA_KEYS = new Set([
  "target",
  "trigger_route",
  "input",
  "inputs",
  "result",
  "output_json",
  "last_sample",
  "extract",
  "browser_actions",
  "variable_defaults",
]);
const MONITOR_READONLY_KEYS = new Set(["monitor_id", "id", "state", "created_at", "updated_at"]);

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

export function validateOwnProxyHost(raw, label = "ApiClay Proxy Host") {
  const val = validateHeaderValue(raw, label);
  const colonIdx = val.lastIndexOf(":");
  if (colonIdx <= 0 || colonIdx === val.length - 1) {
    throw new TypeError(`"${label}" must look like proxy.example.com:8080 without http://`);
  }
  const hostPart = val.slice(0, colonIdx);
  const portPart = val.slice(colonIdx + 1);
  if (!OWN_PROXY_HOST_PART_RE.test(hostPart) || !/^\d{1,5}$/.test(portPart)) {
    throw new TypeError(`"${label}" must look like proxy.example.com:8080 without http://`);
  }
  const portNum = Number(portPart);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    throw new TypeError(`"${label}" port must be an integer between 1 and 65535`);
  }
  return `${hostPart.toLowerCase()}:${portNum}`;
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

export function parseEntries(raw, label = "list") {
  if (raw === undefined || raw === null || raw === "") return [];
  let list;
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      const parsed = parseOptionalJson(trimmed, label);
      if (!Array.isArray(parsed)) throw new TypeError(`${label} must be a JSON array or list of entries`);
      list = parsed;
    } else {
      list = [trimmed];
    }
  } else {
    throw new TypeError(`${label} must be a JSON array or newline-separated list`);
  }
  return list
    .flatMap((entry) => (entry === undefined || entry === null ? [] : String(entry).split(/[\r\n,]+/)))
    .map((s) => s.trim())
    .filter(Boolean);
}

export function validateWebOrigins(rawOrigins, label = "Web origins") {
  if (typeof rawOrigins === "string" && rawOrigins.trim() === "[]") return [];
  if (Array.isArray(rawOrigins) && rawOrigins.length === 0) return [];
  const entries = parseEntries(rawOrigins, label);
  return entries.map((raw, idx) => {
    const trimmed = validateHeaderValue(raw, `${label}[${idx}]`).replace(/\/+$/, "");
    if (!trimmed) {
      throw new TypeError(`${label}[${idx}] must be a non-empty origin string`);
    }
    return trimmed;
  });
}

export function isBinaryContentType(contentType) {
  const mediaType = String(contentType || "").split(";")[0].trim();
  return Boolean(mediaType && !TEXT_TYPE_RE.test(mediaType));
}

export function assertNoBodyForGetHead(method, body, fieldLabel = "Request body (JSON)") {
  if (method !== "GET" && method !== "HEAD") return;
  if (body === undefined || body === null || body === "") return;
  if (typeof body === "string" && !body.trim()) return;
  if (typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 0) return;
  throw new TypeError(`"${fieldLabel}" cannot be sent with ${method}. Choose another HTTP method or leave this field empty.`);
}

export function ownProxyFromContext(context) {
  const keys = context?.keys || {};
  const rawHost = String(keys["ApiClay Proxy Host"] ?? keys.apiClayProxyHost ?? "").trim();
  if (!rawHost) {
    throw new TypeError(
      'Enter your proxy host and port in the private plugin key "ApiClay Proxy Host" first, or set use_own_proxy to false.'
    );
  }
  const hostname = validateOwnProxyHost(rawHost, "ApiClay Proxy Host");
  const username = validateHeaderValue(String(keys["ApiClay Proxy Username"] ?? keys.apiClayProxyUsername ?? ""), "ApiClay Proxy Username");
  const rawPass = String(keys["ApiClay Proxy Password"] ?? keys.apiClayProxyPassword ?? "");
  if (CTRL_OR_NON_LATIN1_RE.test(rawPass)) {
    throw new TypeError('Plugin key "ApiClay Proxy Password" contains invalid characters');
  }
  return { hostname, username, password: rawPass };
}

export function resolveProxyConfig(rawProxy, useOwnProxy, context, fallbackDefault = null) {
  const parsed = parseOptionalJson(rawProxy, "Proxy config (JSON)");
  const wantOwnProxy = useOwnProxy === true || useOwnProxy === "true";

  if (parsed !== null) {
    if (typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new TypeError("Proxy config (JSON) must be a JSON object");
    }
    const out = { ...parsed };
    if (typeof out.hostname === "string" && out.hostname.trim()) {
      const normalizedTargetHost = validateOwnProxyHost(out.hostname, "proxy.hostname");
      out.hostname = normalizedTargetHost;
      const keys = context?.keys || {};
      const savedHostRaw = String(keys["ApiClay Proxy Host"] ?? keys.apiClayProxyHost ?? "").trim();
      const savedUser = String(keys["ApiClay Proxy Username"] ?? keys.apiClayProxyUsername ?? "").trim();
      const savedPass = String(keys["ApiClay Proxy Password"] ?? keys.apiClayProxyPassword ?? "");
      const normalizedSavedHost = savedHostRaw ? validateOwnProxyHost(savedHostRaw, "ApiClay Proxy Host") : "";
      if (wantOwnProxy && (!normalizedSavedHost || normalizedSavedHost !== normalizedTargetHost)) {
        throw new TypeError(
          `use_own_proxy is true, but proxy.hostname ("${normalizedTargetHost}") does not match saved "ApiClay Proxy Host".`
        );
      }
      // Only attach saved private proxy credentials when hostname matches the saved host (case-insensitive).
      if (normalizedSavedHost && normalizedSavedHost === normalizedTargetHost) {
        if (!out.username && savedUser) {
          out.username = validateHeaderValue(savedUser, "ApiClay Proxy Username");
        }
        if (!out.password && savedPass) {
          if (CTRL_OR_NON_LATIN1_RE.test(savedPass)) {
            throw new TypeError('Plugin key "ApiClay Proxy Password" contains invalid characters');
          }
          out.password = savedPass;
        }
      }
      return out;
    }
    if (wantOwnProxy) {
      return ownProxyFromContext(context);
    }
    return out;
  }

  if (wantOwnProxy) {
    return ownProxyFromContext(context);
  }
  return fallbackDefault ? { ...fallbackDefault } : null;
}

export function classifyApiError(status, parsed, rawText, { isCalledApi = false } = {}) {
  const obj = parsed && typeof parsed === "object" ? parsed : null;
  const nestedErr = obj && typeof obj.error === "object" && obj.error !== null ? obj.error : null;
  const ownCode = obj && typeof obj.code === "string" && obj.code === obj.error ? obj.code : "";
  const reason =
    (nestedErr && [nestedErr.message, nestedErr.error].find((v) => typeof v === "string" && v.trim())) ||
    (obj && [obj.message, obj.error].find((v) => typeof v === "string" && v.trim())) ||
    (typeof rawText === "string" && rawText.trim().slice(0, 500)) ||
    `HTTP ${status}`;

  if (ownCode === "AUTH_FAILED" || (!isCalledApi && status === 401)) {
    return {
      code: "AUTH_FAILED",
      message: "ApiClay rejected this API key. Check your key at https://apiclay.com/dashboard/keys.",
    };
  }
  if (ownCode === "INSUFFICIENT_BALANCE" || (!isCalledApi && status === 402)) {
    return {
      code: "INSUFFICIENT_BALANCE",
      message: "ApiClay credit balance exhausted. Top up at https://apiclay.com/dashboard/credits.",
    };
  }
  if (
    status === 429 &&
    (ownCode === "RATE_LIMIT_REACHED" || ownCode === "POLICY_LIMIT_EXCEEDED" || !isCalledApi)
  ) {
    return {
      code: ownCode || "RATE_LIMIT_REACHED",
      message: "ApiClay rate limit reached. Retry shortly.",
    };
  }
  if (isCalledApi && status === 403 && ownCode && ownCode !== "SOURCE_UNAVAILABLE") {
    return {
      code: ownCode,
      message: `ApiClay refused this request (HTTP 403 ${ownCode}): ${reason}`,
    };
  }
  if (isCalledApi && (status === 401 || status === 402 || status === 403 || status === 429)) {
    const upstreamCode =
      (obj && typeof obj.code === "string" && obj.code) ||
      (nestedErr && typeof nestedErr.code === "string" && nestedErr.code) ||
      (status === 429 ? "UPSTREAM_RATE_LIMITED" : "UPSTREAM_API_ERROR");
    return {
      code: String(upstreamCode),
      message: `The called API returned HTTP ${status}: ${reason} (This came from the called API, not from your ApiClay account.)`,
    };
  }
  const code =
    (obj && (obj.code || (nestedErr && nestedErr.code))) ||
    (status === 429 ? (isCalledApi ? "UPSTREAM_RATE_LIMITED" : "RATE_LIMIT_REACHED") : "API_ERROR");
  return {
    code: String(code),
    message: String(reason),
  };
}

export function isoFromUnixSeconds(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return "";
  const ms = n < 1e12 ? n * 1000 : n;
  if (Math.abs(ms) > 8.64e15) return "";
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

export function withIsoDates(value) {
  if (Array.isArray(value)) return value.map(withIsoDates);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    if (USER_DATA_KEYS.has(key)) {
      out[key] = v;
    } else if (typeof v === "number" && key.endsWith("_at")) {
      out[key] = isoFromUnixSeconds(v);
    } else {
      out[key] = withIsoDates(v);
    }
  }
  return out;
}

export function stripMonitorReadOnlyFields(monitor) {
  const out = {};
  for (const [k, v] of Object.entries(monitor || {})) {
    if (MONITOR_READONLY_KEYS.has(k)) continue;
    if (k === "webhook" && v && typeof v === "object" && !Array.isArray(v)) {
      const wh = { ...v };
      delete wh.secret_set;
      out.webhook = wh;
    } else {
      out[k] = v;
    }
  }
  return out;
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
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new TypeError(
      `"${label}" is not valid JSON. If you inserted a dynamic value, quotes or line breaks inside that value can break JSON formatting.`
    );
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

export async function fetchWithTimeout(context, url, init = {}) {
  const fetchImpl = resolveFetch(context);
  const rawTimeout = context?.timeoutMs;
  const timeoutMs =
    Number.isFinite(Number(rawTimeout)) && Number(rawTimeout) > 0
      ? Math.floor(Number(rawTimeout))
      : DEFAULT_TIMEOUT_MS;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timedOut = false;
  const timer = controller
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs)
    : null;
  if (timer && typeof timer.unref === "function") timer.unref();
  try {
    const reqInit = { redirect: "manual", ...init };
    if (controller) reqInit.signal = controller.signal;
    return await fetchImpl(url, reqInit);
  } catch (err) {
    if (timedOut || err?.name === "AbortError") {
      const timeoutErr = new Error(
        `ApiClay request timed out after ${timeoutMs}ms. For slow routes, enable async_mode or use Websets.`
      );
      timeoutErr.code = "REQUEST_TIMEOUT";
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runTimedFetch(context, url, init, consumeResponse) {
  const fetchImpl = resolveFetch(context);
  const rawTimeout = context?.timeoutMs;
  const timeoutMs =
    Number.isFinite(Number(rawTimeout)) && Number(rawTimeout) > 0
      ? Math.floor(Number(rawTimeout))
      : DEFAULT_TIMEOUT_MS;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timedOut = false;
  const timer = controller
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs)
    : null;
  if (timer && typeof timer.unref === "function") timer.unref();
  try {
    const reqInit = { redirect: "manual", ...init };
    if (controller) reqInit.signal = controller.signal;
    const res = await fetchImpl(url, reqInit);
    if (res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400)) {
      const redirectErr = new Error(
        `Unexpected HTTP redirect (${res.status || 302}) blocked to protect credentials.`
      );
      redirectErr.code = "REDIRECT_BLOCKED";
      redirectErr.status = res.status || 302;
      throw redirectErr;
    }
    return await consumeResponse(res);
  } catch (err) {
    if (timedOut || err?.name === "AbortError") {
      const timeoutErr = new Error(
        `ApiClay request timed out after ${timeoutMs}ms. For slow routes, enable async_mode or use Websets.`
      );
      timeoutErr.code = "REQUEST_TIMEOUT";
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function readBoundedBinaryBuffer(res, cap) {
  const declaredLen = Number(res.headers?.get?.("content-length"));
  if (Number.isFinite(declaredLen) && declaredLen > cap) {
    try {
      await res.body?.cancel?.();
    } catch {
      // Ignore stream cancel errors after size check failure
    }
    return { tooLarge: true, byteLength: declaredLen, buffer: null };
  }
  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
        total += chunk.byteLength;
        if (total > cap) {
          try {
            await reader.cancel();
          } catch {
            // Ignore stream cancel errors when reporting overflow
          }
          return { tooLarge: true, byteLength: total, buffer: null };
        }
        chunks.push(chunk);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // Ignore if already released
      }
    }
    return { tooLarge: false, byteLength: total, buffer: Buffer.concat(chunks, total) };
  }
  const buf =
    typeof res.arrayBuffer === "function"
      ? Buffer.from(await res.arrayBuffer())
      : Buffer.from(typeof res.text === "function" ? await res.text() : "", "binary");
  if (buf.byteLength > cap) {
    return { tooLarge: true, byteLength: buf.byteLength, buffer: null };
  }
  return { tooLarge: false, byteLength: buf.byteLength, buffer: buf };
}

/**
 * Call ApiClay's hosted MCP Streamable HTTP endpoint (`POST /v1/mcp`) with JSON-RPC 2.0.
 */
export async function callMcpTool({ context, toolName, args = {}, allowInsecureHttp = false }) {
  const apiKey = getPluginApiKey(context);
  const baseUrl = getPluginBaseUrl(context, allowInsecureHttp);

  try {
    return await runTimedFetch(
      context,
      `${baseUrl}/v1/mcp`,
      {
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
      },
      async (res) => {
        const rawText = typeof res.text === "function" ? await res.text() : "";
        let parsed = null;
        try {
          parsed = rawText ? JSON.parse(rawText) : null;
        } catch {
          parsed = null;
        }
        const retryAfterHdr = Number(res.headers?.get?.("retry-after") || 0);
        const retryAfter = Number.isFinite(retryAfterHdr) && retryAfterHdr > 0 ? Math.ceil(retryAfterHdr) : 0;

        if (!res.ok) {
          const errPayload = parsed && typeof parsed.error === "object" && parsed.error !== null ? parsed.error : parsed;
          const classified = classifyApiError(res.status, errPayload, rawText, { isCalledApi: false });
          return {
            ok: false,
            status: res.status,
            retry_after: Number(parsed?.retry_after || retryAfter || 0),
            error_code: classified.code,
            error_message: classified.message,
            data: null,
          };
        }

        if (parsed?.error) {
          const errObj = typeof parsed.error === "object" && parsed.error !== null ? parsed.error : null;
          return {
            ok: false,
            status: res.status,
            retry_after: retryAfter,
            error_code: String(errObj?.code ?? parsed.code ?? "MCP_RPC_ERROR"),
            error_message: String(
              errObj?.message || (typeof parsed.error === "string" ? parsed.error : "") || parsed.message || "MCP RPC error"
            ),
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
          const errField = structured?.error;
          const errObj = typeof errField === "object" && errField !== null ? errField : null;
          const flatErrStr = typeof errField === "string" && errField.trim() ? errField.trim() : "";
          const errCode =
            (errObj && typeof errObj.code === "string" && errObj.code.trim()) ||
            (typeof structured?.code === "string" && structured.code.trim()) ||
            (flatErrStr && /^[A-Z0-9_]+$/.test(flatErrStr) ? flatErrStr : "") ||
            "MCP_TOOL_ERROR";
          const fallbackText = typeof structured?.text === "string" && structured.text.trim() ? structured.text.trim() : "";
          const errMessage =
            (errObj && typeof errObj.message === "string" && errObj.message.trim()) ||
            (typeof structured?.message === "string" && structured.message.trim()) ||
            flatErrStr ||
            fallbackText ||
            "ApiClay MCP tool call failed";
          return {
            ok: false,
            status: res.status,
            retry_after: retryAfter,
            error_code: String(errCode),
            error_message: String(errMessage),
            data: structured ?? null,
          };
        }

        return { ok: true, status: res.status, retry_after: retryAfter, error_code: "", error_message: "", data: structured ?? {} };
      }
    );
  } catch (err) {
    return {
      ok: false,
      status: Number(err?.status || 0),
      retry_after: 0,
      error_code: err?.code === "REQUEST_TIMEOUT" || err?.code === "REDIRECT_BLOCKED" ? err.code : "NETWORK_ERROR",
      error_message: err?.message || "ApiClay MCP request failed",
      data: null,
    };
  }
}

/**
 * Call an ApiClay `/v1/*` REST API endpoint authenticated with the private Bubble key.
 */
export async function callBridgeRest({ context, method = "GET", path, query, body, allowInsecureHttp = false }) {
  const apiKey = getPluginApiKey(context);
  const baseUrl = getPluginBaseUrl(context, allowInsecureHttp);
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

  try {
    return await runTimedFetch(context, url, { method: cleanMethod, headers, body: reqBody }, async (res) => {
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

      const retryAfterHdr = Number(res.headers?.get?.("retry-after") || 0);
      const retryAfter = Number.isFinite(retryAfterHdr) && retryAfterHdr > 0 ? Math.ceil(retryAfterHdr) : 0;

      if (!res.ok) {
        const classified = classifyApiError(res.status, parsed, rawText, { isCalledApi: false });
        return {
          ok: false,
          status: res.status,
          data: parsed,
          raw_text: rawText,
          retry_after: Number(parsed?.retry_after || retryAfter || 0),
          error_code: classified.code,
          error_message: classified.message,
        };
      }

      return {
        ok: true,
        status: res.status,
        data: parsed !== null ? parsed : rawText,
        raw_text: rawText,
        retry_after: Number(parsed?.retry_after || retryAfter || 0),
        error_code: "",
        error_message: "",
      };
    });
  } catch (err) {
    return {
      ok: false,
      status: Number(err?.status || 0),
      data: null,
      raw_text: "",
      retry_after: 0,
      error_code: err?.code === "REQUEST_TIMEOUT" || err?.code === "REDIRECT_BLOCKED" ? err.code : "NETWORK_ERROR",
      error_message: err?.message || "ApiClay REST request failed",
    };
  }
}
