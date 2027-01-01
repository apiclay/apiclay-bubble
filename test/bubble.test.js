import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

import { searchApis } from "../actions/search_apis.js";
import { describeApi } from "../actions/describe_api.js";
import { callApi } from "../actions/call_api.js";
import { callApiMcp } from "../actions/call_api_mcp.js";
import { extractUrl } from "../actions/extract_url.js";
import { listClientApps } from "../actions/list_client_apps.js";
import { createClientApp } from "../actions/create_client_app.js";
import { addClientApp } from "../actions/add_client_app.js";
import { updateClientApp } from "../actions/update_client_app.js";
import { callClientApp } from "../actions/call_client_app.js";
import { accountStatus } from "../actions/account_status.js";
import { pricingCatalog } from "../actions/pricing_catalog.js";
import { manageMonitors } from "../actions/manage_monitors.js";
import { manageWebsets } from "../actions/manage_websets.js";
import { manageAutomations } from "../actions/manage_automations.js";
import { manageAsyncRuns } from "../actions/manage_async_runs.js";
import { importSpec } from "../actions/import_spec.js";
import { createApi } from "../actions/create_api.js";
import { isoFromUnixSeconds } from "../actions/shared.js";
import {
  callRoute,
  destroy,
  extractUrlClient,
  initialize,
  update,
} from "../actions/apiclay_client_app.js";
import { buildAll } from "../scripts/build.js";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function loadApiClayClient() {
  try {
    return (await import("@apiclay/web")).ApiClayClient;
  } catch {
    const monorepoSdk = path.resolve(__dirname, "..", "..", "..", "sdks", "web", "index.js");
    if (fs.existsSync(monorepoSdk)) {
      return (await import(pathToFileURL(monorepoSdk).href)).ApiClayClient;
    }
    throw new Error("Could not resolve @apiclay/web. Run `npm install` before running `npm test`.");
  }
}

const ApiClayClient = await loadApiClayClient();

function mockResponse(body, status = 200, headers = { "content-type": "application/json" }) {
  const isBuf = Buffer.isBuffer(body) || body instanceof Uint8Array;
  const raw = isBuf ? Buffer.from(body) : typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    async text() {
      return isBuf ? raw.toString("utf8") : raw;
    },
    async json() {
      return JSON.parse(isBuf ? raw.toString("utf8") : raw);
    },
    async arrayBuffer() {
      const buf = isBuf ? raw : Buffer.from(raw, "utf8");
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    },
  };
}

function makeBubbleInstance() {
  const states = {};
  const events = [];
  return {
    data: {},
    states,
    events,
    publishState(k, v) {
      states[k] = v;
    },
    triggerEvent(name) {
      events.push(name);
    },
  };
}

test("plugin.json declares private API key, 18 SSAs covering ApiClay REST + MCP Client Apps, LICENSE, PRIVACY.md, ApiClay Team metadata, and browser-safe client element", () => {
  const root = path.join(__dirname, "..");
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8"));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.ok(fs.existsSync(path.join(root, "LICENSE")));
  const privacy = fs.readFileSync(path.join(root, "PRIVACY.md"), "utf8");
  assert.ok(privacy.includes("ApiClay Team"));
  assert.ok(privacy.includes("hello@apiclay.com"));
  assert.ok(!privacy.includes("OAuth 2.1"));
  assert.equal(manifest.meta_data.author, "ApiClay Team");
  assert.equal(manifest.meta_data.support_email, "hello@apiclay.com");
  assert.equal(pkg.author.name, "ApiClay Team");
  assert.equal(pkg.author.email, "hello@apiclay.com");
  assert.equal(manifest.plugin_keys["ApiClay API Key"].type, "private");
  assert.equal("ApiClay Base URL" in manifest.plugin_keys, false);
  assert.equal(manifest.plugin_keys["ApiClay Proxy Host"].type, "private");
  assert.equal(manifest.plugin_keys["ApiClay Proxy Username"].type, "private");
  assert.equal(manifest.plugin_keys["ApiClay Proxy Password"].type, "private");
  assert.equal("status_filter" in manifest.server_actions.manage_websets.fields, false);
  assert.equal("max_cost_credits" in manifest.server_actions.manage_websets.fields, true);
  assert.equal(manifest.server_actions.extract_url.fields.proxy_config_json.optional, true);
  assert.deepEqual(Object.keys(manifest.server_actions).sort(), [
    "account_status",
    "add_client_app",
    "call_api",
    "call_api_mcp",
    "call_client_app",
    "create_api",
    "create_client_app",
    "describe_api",
    "extract_url",
    "import_spec",
    "list_client_apps",
    "manage_async_runs",
    "manage_automations",
    "manage_monitors",
    "manage_websets",
    "pricing_catalog",
    "search_apis",
    "update_client_app",
  ]);
  assert.equal(manifest.elements.apiclay_client_app.uses_public_app_id, true);
});

test("search_apis and describe_api call /v1/catalog/* REST API with private Bearer key", async () => {
  const calls = [];
  const context = {
    keys: { "ApiClay API Key": "apiclay_bubble_secret_1" },
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      if (url.startsWith("https://api.apiclay.com/v1/catalog/search")) {
        return mockResponse({
          count: 2,
          results: [
            { vendor: "recipeapi", title: "Recipe API" },
            { vendor: "weatherapi", title: "Weather API" },
          ],
        });
      }
      return mockResponse({
        vendor: "recipeapi",
        title: "Recipe API",
        call_path_prefix: "/v1/api/recipeapi",
        routes: [{ method: "GET", path: "search" }],
      });
    },
  };

  const searchRes = await searchApis({ query: "recipe", limit: 10 }, context);
  assert.equal(searchRes.ok, true);
  assert.equal(searchRes.count, 2);
  assert.deepEqual(searchRes.vendors, ["recipeapi", "weatherapi"]);
  assert.equal(calls[0].url, "https://api.apiclay.com/v1/catalog/search?q=recipe&limit=10");
  assert.equal(calls[0].init.headers.Authorization, "Bearer apiclay_bubble_secret_1");

  const descRes = await describeApi({ vendor: "recipeapi" }, context);
  assert.equal(descRes.ok, true);
  assert.equal(descRes.title, "Recipe API");
  assert.equal(descRes.call_path_prefix, "/v1/api/recipeapi");
  assert.equal(calls[1].url, "https://api.apiclay.com/v1/catalog/recipeapi");
  assert.equal(JSON.parse(descRes.routes_json).length, 1);

  // Forward-compatibility: future datasource ("clickhouse") and limit > 50 pass through cleanly
  const futureSearch = await searchApis({ query: "db", datasource_type: "clickhouse", limit: 100 }, context);
  assert.equal(futureSearch.ok, true);
  assert.equal(calls[calls.length - 1].url, "https://api.apiclay.com/v1/catalog/search?q=db&datasource_type=clickhouse&limit=100");

  // Safety Guard #1: path traversal blocked in describe_api
  const badVendor = await describeApi({ vendor: "../balance" }, context);
  assert.equal(badVendor.ok, false);
});

test("call_api calls /v1/api/<vendor>/<path>, extracts JSON path, blocks traversal & rejects public App ID", async () => {
  const seen = [];
  const context = {
    keys: {
      "ApiClay API Key": "apiclay_bubble_secret_2",
      "ApiClay Proxy Host": "brd.superproxy.io:22225",
      "ApiClay Proxy Username": "proxy-user",
      "ApiClay Proxy Password": "proxy-pass",
    },
    fetchImpl: async (url, init) => {
      seen.push({ url, init });
      if (url.includes("/empty")) {
        return mockResponse({ code: "INSUFFICIENT_BALANCE", error: "INSUFFICIENT_BALANCE", message: "Out of credits" }, 402);
      }
      if (url.includes("/upstream-401")) {
        return mockResponse({ error: "unauthorized", message: "Upstream vendor rejected token" }, 401);
      }
      if (url.includes("/upstream-402")) {
        return mockResponse({ error: "payment_required", message: "Upstream vendor quota hit" }, 402);
      }
      if (url.includes("/apiclay-403")) {
        return mockResponse({ code: "AUTH_FAILED", error: "AUTH_FAILED", message: "Invalid ApiClay key" }, 403);
      }
      if (url.includes("/shot")) {
        return mockResponse(Buffer.from([0x89, 0x50, 0x4e, 0x47]), 200, { "content-type": "image/png" });
      }
      return mockResponse({ data: { top: { name: "Paneer Tikka" } } }, 200);
    },
  };

  const okRes = await callApi(
    {
      vendor: "recipeapi",
      path: "search",
      method: "GET",
      params_json: '{"q":"paneer"}',
      extract_path: "data.top.name",
      request_id: "req-bubble-1",
      html_mode: "markdown",
      render_mode: "auto",
      html_selector: "main",
      async_mode: true,
      use_own_proxy: true,
    },
    context
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.status, 200);
  assert.equal(okRes.extracted_value, "Paneer Tikka");
  assert.equal(okRes.is_binary, false);
  assert.equal(seen[0].url, "https://api.apiclay.com/v1/api/recipeapi/search?q=paneer");
  assert.equal(seen[0].init.headers["X-Request-ID"], "req-bubble-1");
  assert.equal(seen[0].init.headers["X-ApiClay-Html"], "markdown");
  assert.equal(seen[0].init.headers["X-ApiClay-Render"], "auto");
  assert.equal(seen[0].init.headers["X-ApiClay-Html-Selector"], "main");
  assert.equal(seen[0].init.headers["X-ApiClay-Async"], "true");
  assert.deepEqual(JSON.parse(seen[0].init.headers["X-Proxy-Config"]), {
    hostname: "brd.superproxy.io:22225",
    username: "proxy-user",
    password: "proxy-pass",
  });

  // Binary response (PNG/PDF) returns base64 cleanly; HEAD does not classify as binary; >2 MiB rejected; timeout handled
  const binRes = await callApi({ vendor: "recipeapi", path: "shot", html_mode: "screenshot" }, context);
  assert.equal(binRes.ok, true);
  assert.equal(binRes.is_binary, true);
  assert.equal(binRes.content_type, "image/png");
  assert.equal(binRes.file_base64, Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64"));
  assert.equal(binRes.body_json, "");

  const headBin = await callApi({ vendor: "recipeapi", path: "shot", method: "HEAD" }, context);
  assert.equal(headBin.ok, true);
  assert.equal(headBin.is_binary, false);
  assert.equal(headBin.file_base64, "");

  const oversizedBin = await callApi(
    { vendor: "recipeapi", path: "shot" },
    { ...context, maxBinaryBytes: 2 }
  );
  assert.equal(oversizedBin.ok, false);
  assert.equal(oversizedBin.error_code, "BINARY_TOO_LARGE");

  const timedOutCall = await callApi(
    { vendor: "recipeapi", path: "slow" },
    {
      keys: context.keys,
      timeoutMs: 20,
      fetchImpl: async (_url, init) =>
        new Promise((_, reject) => {
          init.signal?.addEventListener("abort", () => {
            const e = new Error("Aborted");
            e.name = "AbortError";
            reject(e);
          });
        }),
    }
  );
  assert.equal(timedOutCall.ok, false);
  assert.equal(timedOutCall.error_code, "REQUEST_TIMEOUT");

  // Rejects non-empty body on GET/HEAD instead of silently dropping it
  const getWithBody = await callApi({ vendor: "recipeapi", path: "search", method: "GET", body_json: '{"x":1}' }, context);
  assert.equal(getWithBody.ok, false);
  assert.equal(getWithBody.error_code, "INVALID_INPUT");
  assert.match(getWithBody.error_message, /cannot be sent with GET/i);

  // ApiClay vs upstream 401/402/403 disambiguation
  const emptyCredits = await callApi({ vendor: "recipeapi", path: "empty" }, context);
  assert.equal(emptyCredits.ok, false);
  assert.equal(emptyCredits.error_code, "INSUFFICIENT_BALANCE");
  assert.match(emptyCredits.error_message, /balance/i);

  const up401 = await callApi({ vendor: "recipeapi", path: "upstream-401" }, context);
  assert.equal(up401.ok, false);
  assert.equal(up401.status, 401);
  assert.equal(up401.error_code, "UPSTREAM_API_ERROR");
  assert.match(up401.error_message, /called API returned HTTP 401/i);
  assert.ok(!/ApiClay rejected this API key/i.test(up401.error_message));

  const up402 = await callApi({ vendor: "recipeapi", path: "upstream-402" }, context);
  assert.equal(up402.ok, false);
  assert.equal(up402.status, 402);
  assert.equal(up402.error_code, "UPSTREAM_API_ERROR");
  assert.ok(!/credit balance exhausted/i.test(up402.error_message));

  const apiclay403 = await callApi({ vendor: "recipeapi", path: "apiclay-403" }, context);
  assert.equal(apiclay403.ok, false);
  assert.equal(apiclay403.status, 403);
  assert.equal(apiclay403.error_code, "AUTH_FAILED");

  // Helpful JSON parse error mentions quotes or line breaks
  const badJson = await callApi({ vendor: "recipeapi", path: "search", params_json: '{"q":"bad\nline"}' }, context);
  assert.equal(badJson.ok, false);
  assert.match(badJson.error_message, /quotes or line breaks/i);

  const badTraversal = await callApi({ vendor: "recipeapi", path: "../secret" }, context);
  assert.equal(badTraversal.ok, false);
  assert.equal(badTraversal.error_code, "INVALID_INPUT");

  // Rejects public App ID in private SSA key slot
  const wrongKey = await callApi(
    { vendor: "recipeapi", path: "search" },
    { keys: { "ApiClay API Key": "app_public_123" }, fetchImpl: context.fetchImpl }
  );
  assert.equal(wrongKey.ok, false);
  assert.match(wrongKey.error_message, /Client App ID/);
});

test("extract_url handles single GET with X-Proxy-Config and batch POST NDJSON", async () => {
  const seen = [];
  const context = {
    keys: { "ApiClay API Key": "apiclay_bubble_extract" },
    fetchImpl: async (url, init) => {
      seen.push({ url, init });
      if (init.method === "GET") {
        return mockResponse("# Extracted Markdown", 200, {
          "content-type": "text/markdown",
          "x-apiclay-extract-cost": "0.0042",
        });
      }
      const ndjson = [
        JSON.stringify({ index: 0, url: "https://example.com/1", status: 200, result: "# One", charged: true }),
        JSON.stringify({ index: 1, url: "https://example.com/2", status: 200, result: "# Two", charged: true }),
      ].join("\n");
      return mockResponse(ndjson, 200, { "content-type": "application/x-ndjson" });
    },
  };

  const single = await extractUrl(
    {
      url: "https://example.com/blog",
      output_mode: "json",
      render_mode: "auto",
      html_selector: "article",
      browser_engine: "auto",
      eval_js: "document.title",
      intercept_url: "/api/items",
      extract_json: '{"root":"article","fields":{"title":"h1"}}',
      proxy_config_json: '{"apiclay":"residential","country":"US","cap_bytes":1000000}',
    },
    context
  );
  assert.equal(single.ok, true);
  assert.equal(single.content, "# Extracted Markdown");
  assert.equal(single.extract_cost, "0.0042");
  assert.equal(
    seen[0].url,
    "https://api.apiclay.com/v1/api/apiclay/extract?url=https%3A%2F%2Fexample.com%2Fblog"
  );
  assert.equal(seen[0].init.headers["X-ApiClay-Html"], "json");
  assert.equal(seen[0].init.headers["X-ApiClay-Html-Selector"], "article");
  assert.equal(seen[0].init.headers["X-ApiClay-Browser"], "auto");
  assert.equal(seen[0].init.headers["X-ApiClay-Eval"], "document.title");
  assert.equal(seen[0].init.headers["X-ApiClay-Intercept-Url"], "/api/items");
  assert.ok(seen[0].init.headers["X-ApiClay-Extract"]);
  assert.ok(seen[0].init.headers["X-Proxy-Config"]);

  const batch = await extractUrl(
    {
      urls_json: '["https://example.com/1","https://example.com/2"]',
      output_mode: "markdown",
      render_mode: "static",
      browser_engine: "auto",
      eval_js: "window.__DATA__",
      intercept_url: "/v1/data",
      extract_json: '{"root":"main"}',
      proxy_config_json: '{"apiclay":"datacenter"}',
    },
    context
  );
  assert.equal(batch.ok, true);
  assert.equal(JSON.parse(batch.results_json).length, 2);
  assert.equal(seen[1].init.method, "POST");
  assert.equal(seen[1].url, "https://api.apiclay.com/v1/api/apiclay/extract");
  const batchBody = JSON.parse(seen[1].init.body);
  assert.equal(batchBody.eval_js, "window.__DATA__");
  assert.equal(batchBody.intercept_url, "/v1/data");
  assert.deepEqual(batchBody.extract, { root: "main" });

  // Forward-compatibility: future proxy pool, future modes, >20 batch URLs pass through to fetch
  const futureGet = await extractUrl(
    {
      url: "https://example.com/blog",
      output_mode: "ast_v2",
      render_mode: "load",
      wait_until: "hydration",
      browser_engine: "firefox_next",
      proxy_config_json: '{"apiclay":"satellite","country":"JP"}',
    },
    context
  );
  assert.equal(futureGet.ok, true);
  const lastGetHdrs = seen[seen.length - 1].init.headers;
  assert.equal(lastGetHdrs["X-ApiClay-Html"], "ast_v2");
  assert.equal(lastGetHdrs["X-ApiClay-Render"], "load");
  assert.equal(lastGetHdrs["X-ApiClay-Wait-Until"], "hydration");
  assert.equal(lastGetHdrs["X-ApiClay-Browser"], "firefox_next");
  assert.deepEqual(JSON.parse(lastGetHdrs["X-Proxy-Config"]), { apiclay: "satellite", country: "JP" });

  const batch25Urls = Array.from({ length: 25 }, (_, i) => `https://example.com/u/${i}`);
  const futureBatch = await extractUrl(
    {
      urls_json: JSON.stringify(batch25Urls),
      render_mode: "networkidle0",
      proxy_config_json: '{"apiclay":"satellite"}',
    },
    context
  );
  assert.equal(futureBatch.ok, true);
  assert.equal(JSON.parse(seen[seen.length - 1].init.body).urls.length, 25);

  // Omitting proxy_config_json defaults automatically to US residential proxy
  const defaultProxyCall = await extractUrl({ url: "https://example.com/default-proxy" }, context);
  assert.equal(defaultProxyCall.ok, true);
  assert.deepEqual(JSON.parse(seen[seen.length - 1].init.headers["X-Proxy-Config"]), {
    apiclay: "residential",
    country: "US",
    cap_bytes: 2000000,
  });

  // Own proxy credentials from private plugin keys only attach when use_own_proxy is true and host matches
  const ownProxyCtx = {
    keys: {
      "ApiClay API Key": "apiclay_bubble_extract",
      "ApiClay Proxy Host": "brd.superproxy.io:22225",
      "ApiClay Proxy Username": "u1",
      "ApiClay Proxy Password": "p1",
    },
    fetchImpl: context.fetchImpl,
  };
  const ownProxyRes = await extractUrl({ url: "https://example.com/own", use_own_proxy: true }, ownProxyCtx);
  assert.equal(ownProxyRes.ok, true);
  assert.deepEqual(JSON.parse(seen[seen.length - 1].init.headers["X-Proxy-Config"]), {
    hostname: "brd.superproxy.io:22225",
    username: "u1",
    password: "p1",
  });
  // Different hostname with use_own_proxy: false MUST NOT leak saved credentials; use_own_proxy: true returns explicit error
  const diffHostNoOwn = await extractUrl(
    { url: "https://example.com/other", use_own_proxy: false, proxy_config_json: '{"hostname":"other.proxy:8080"}' },
    ownProxyCtx
  );
  assert.equal(diffHostNoOwn.ok, true);
  assert.deepEqual(JSON.parse(seen[seen.length - 1].init.headers["X-Proxy-Config"]), { hostname: "other.proxy:8080" });

  const diffHostOwn = await extractUrl(
    { url: "https://example.com/other", use_own_proxy: true, proxy_config_json: '{"hostname":"other.proxy:8080"}' },
    ownProxyCtx
  );
  assert.equal(diffHostOwn.ok, false);
  assert.match(diffHostOwn.error_message, /does not match saved "ApiClay Proxy Host"/i);

  // Case-insensitive host match attaches credentials cleanly, and invalid ports (:0, :70000) are rejected
  const caseHostOwn = await extractUrl(
    { url: "https://example.com/case", use_own_proxy: true, proxy_config_json: '{"hostname":"BRD.SuperProxy.IO:22225"}' },
    ownProxyCtx
  );
  assert.equal(caseHostOwn.ok, true);
  assert.deepEqual(JSON.parse(seen[seen.length - 1].init.headers["X-Proxy-Config"]), {
    hostname: "brd.superproxy.io:22225",
    username: "u1",
    password: "p1",
  });
  assert.equal((await extractUrl({ url: "https://example.com/p0", proxy_config_json: '{"hostname":"proxy.example.com:0"}' }, ownProxyCtx)).ok, false);
  assert.equal((await extractUrl({ url: "https://example.com/p70k", proxy_config_json: '{"hostname":"proxy.example.com:70000"}' }, ownProxyCtx)).ok, false);

  // Malformed JSON response with application/json content-type still produces valid JSON in results_json
  const badJsonExtract = await extractUrl(
    { url: "https://example.com/broken-json" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_extract" },
      fetchImpl: async () => mockResponse("{not valid json", 200, { "content-type": "application/json" }),
    }
  );
  assert.equal(badJsonExtract.ok, true);
  assert.equal(JSON.parse(badJsonExtract.results_json).content, "{not valid json");

  // Server 400 propagates cleanly
  const serverErr = await extractUrl(
    { url: "https://example.com/blog" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_extract" },
      fetchImpl: async () => mockResponse({ code: "PROXY_REQUIRED", error: "PROXY_REQUIRED", message: "Proxy required" }, 400),
    }
  );
  assert.equal(serverErr.ok, false);
  assert.equal(serverErr.status, 400);
  assert.equal(serverErr.error_code, "PROXY_REQUIRED");

  // Header CRLF injection remains strictly blocked (Guard #1)
  const crlfEngine = await extractUrl(
    {
      url: "https://example.com/blog",
      browser_engine: "auto\r\nInjected: 1",
      proxy_config_json: '{"apiclay":"datacenter"}',
    },
    context
  );
  assert.equal(crlfEngine.ok, false);
  assert.equal(crlfEngine.error_code, "INVALID_INPUT");
});

test("apiclay_client_app element enforces public App ID, publishes Bubble states, and works with real @apiclay/web ApiClayClient", async () => {
  const badInst = makeBubbleInstance();
  initialize(badInst, { client: new ApiClayClient() });
  const badOut = await update(badInst, { app_id: "apiclay_secret_leaked" }, { client: new ApiClayClient() });
  assert.equal(badOut.ok, false);
  assert.match(badInst.states.error_message, /SECURITY ERROR/);
  assert.deepEqual(badInst.events, ["error_occurred"]);

  const inst = makeBubbleInstance();
  const client = new ApiClayClient();
  const mockFetch = async (url, init) => {
    if (url.endsWith("/v1/client-apps/device")) {
      const payload = JSON.parse(init.body);
      assert.equal(payload.app_id, "app_bubble_live_1");
      return mockResponse({
        pass: "jwt_bubble_pass_1",
        device_id: "dev_b_1",
        expires_at: Math.floor(Date.now() / 1000) + 7 * 86400,
        per_second_limit: 10,
      });
    }
    if (url.includes("/v1/api/apiclay/extract")) {
      return mockResponse({ code: "ROUTE_NOT_ALLOWED", message: "Client Apps cannot call platform extract directly" }, 403);
    }
    if (url.includes("/v1/api/myscraper/extract")) {
      assert.equal(init.headers.Authorization, "Bearer jwt_bubble_pass_1");
      return mockResponse({ title: "Extracted via Vendor Route" }, 200);
    }
    assert.equal(init.headers.Authorization, "Bearer jwt_bubble_pass_1");
    return mockResponse({ results: [{ id: 1, name: "Mutter Paneer" }] }, 200);
  };

  initialize(inst, { client });
  const res = await update(
    inst,
    {
      app_id: "app_bubble_live_1",
      route: "recipeapi/search",
      params_json: '{"q":"paneer"}',
      items_path: "results",
      auto_load: true,
    },
    { client, fetchImpl: mockFetch, storage: "memory" }
  );

  assert.equal(res.ok, true);
  assert.equal(inst.states.status, "ready");
  assert.equal(inst.states.is_loading, false);
  assert.deepEqual(JSON.parse(inst.states.items_json), [{ id: 1, name: "Mutter Paneer" }]);
  assert.equal(inst.events[0], "data_loaded");

  // Direct apiclay/extract is blocked on Client Apps (gateway enforces vendor APIs only)
  const blockedPlatformExt = await extractUrlClient(
    inst,
    { route: "apiclay/extract", url: "https://example.com/recipe" },
    { client, fetchImpl: mockFetch, storage: "memory" }
  );
  assert.equal(blockedPlatformExt.ok, false);
  assert.equal(blockedPlatformExt.error.code, "ROUTE_NOT_ALLOWED");

  // Permitted vendor wrapper route succeeds via Client App pass
  const extRes = await extractUrlClient(
    inst,
    { route: "myscraper/extract", url: "https://allowed.example.com/recipe" },
    { client, fetchImpl: mockFetch, storage: "memory" }
  );
  assert.equal(extRes.ok, true);
  assert.equal(JSON.parse(inst.states.data_json).title, "Extracted via Vendor Route");

  // Direct callRoute check + APP_PAUSED / ACCOUNT_INACTIVE neutral masking
  const routeRes = await callRoute(inst, { route: "recipeapi/search", params_json: '{"q":"dal"}' }, { client });
  assert.equal(routeRes.ok, true);

  const pausedInst = makeBubbleInstance();
  const pausedClient = {
    start() {},
    stop() {},
    async call() {
      const e = new Error("Owner paused this app");
      e.code = "APP_PAUSED";
      throw e;
    },
  };
  initialize(pausedInst, { client: pausedClient });
  await update(pausedInst, { app_id: "app_bubble_live_1", route: "recipeapi/search", auto_load: true }, { client: pausedClient });
  assert.equal(pausedInst.states.error_code, "APP_PAUSED");
  assert.equal(pausedInst.states.error_message, "Service temporarily unavailable.");

  destroy(inst);
});

test("Client App SSAs cover list, create, add, update, and call via /v1/mcp", async () => {
  const seen = [];
  const context = {
    keys: { "ApiClay API Key": "apiclay_bubble_mcp_ca" },
    fetchImpl: async (url, init) => {
      assert.equal(url, "https://api.apiclay.com/v1/mcp");
      assert.equal(init.headers["MCP-Protocol-Version"], "2025-06-18");
      const rpc = JSON.parse(init.body);
      seen.push(rpc);
      const tool = rpc.params.name;
      const args = rpc.params.arguments;
      if (tool === "apiclay_client_apps_list") {
        if (args.cursor === "plain_error") {
          return mockResponse({
            jsonrpc: "2.0",
            id: 1,
            result: { isError: true, content: [{ type: "text", text: "Bubble plain error text" }] },
          });
        }
        return mockResponse({
          jsonrpc: "2.0",
          id: 1,
          result: { structuredContent: { apps: [{ app_id: "app_bb_1" }], credits_left: 42 } },
        });
      }
      if (tool === "apiclay_call_api") {
        return mockResponse({
          jsonrpc: "2.0",
          id: 1,
          result: {
            structuredContent: {
              status: 200,
              content_type: "text/markdown",
              body: "# Extracted",
              body_encoding: "text",
              truncated: false,
              request_id: "req-mcp-1",
            },
          },
        });
      }
      if (tool === "apiclay_client_app_create") {
        assert.ok(typeof args.request_id === "string" && args.request_id.length > 0);
        return mockResponse({
          jsonrpc: "2.0",
          id: 1,
          result: {
            structuredContent: {
              app_id: "app_bb_created_1",
              sdks: [{ sdk: "@apiclay/web" }],
              calls: [{ call: "recipeapi/search", method: "GET" }],
              dashboard_url: "https://apiclay.com/dashboard/client-apps",
              credits_left: 42,
            },
          },
        });
      }
      if (tool === "apiclay_client_app_add") {
        return mockResponse({
          jsonrpc: "2.0",
          id: 1,
          result: { structuredContent: { app: { app_id: args.app_id, web_origins: args.web_origins } } },
        });
      }
      if (tool === "apiclay_client_app_update") {
        return mockResponse({
          jsonrpc: "2.0",
          id: 1,
          result: { structuredContent: { app: { app_id: args.app_id, paused: args.paused } } },
        });
      }
      if (tool === "apiclay_client_app_call") {
        assert.equal("headers" in args, false);
        if (args.query?.limit !== undefined) assert.equal(args.query.limit, "5");
        return mockResponse({
          jsonrpc: "2.0",
          id: 1,
          result: { structuredContent: { status: 200, content_type: "application/json", body: { results: ["ok"] } } },
        });
      }
      throw new Error(`Unexpected tool ${tool}`);
    },
  };

  const mcpCall = await callApiMcp(
    {
      vendor: "apiclay",
      path: "extract",
      method: "GET",
      query_json: '{"url":"https://example.com/post"}',
      headers_json: '{"X-ApiClay-Html":"markdown","X-Proxy-Config":"{\\"apiclay\\":\\"datacenter\\"}"}',
    },
    context
  );
  assert.equal(mcpCall.ok, true);
  assert.equal(mcpCall.status, 200);
  assert.equal(mcpCall.body_json, "# Extracted");
  assert.equal(mcpCall.request_id, "req-mcp-1");

  const listed = await listClientApps({}, context);
  assert.equal(listed.ok, true);
  assert.equal(listed.count, 1);
  assert.equal(listed.credits_left, 42);

  const created = await createClientApp(
    {
      name: "Bubble Live App",
      platform: "web",
      routes_json: '[{"vendor":"recipeapi","method":"GET","path":"search"}]',
      web_origins_json: '["https://myapp.bubbleapps.io"]',
    },
    context
  );
  assert.equal(created.ok, true);
  assert.equal(created.app_id, "app_bb_created_1");

  const added = await addClientApp(
    { app_id: "app_bb_created_1", web_origins_json: "https://www.myapp.com\nhttps://beta.myapp.com/" },
    context
  );
  assert.equal(added.ok, true);
  assert.deepEqual(JSON.parse(added.app_json).web_origins, ["https://www.myapp.com", "https://beta.myapp.com"]);

  const updated = await updateClientApp(
    { app_id: "app_bb_created_1", paused: true, local_calls_per_hour: 100, spend_alert_credits_per_day: 3 },
    context
  );
  assert.equal(updated.ok, true);
  assert.equal(updated.paused, true);

  const testCall = await callClientApp(
    { app_id: "app_bb_created_1", vendor: "recipeapi", path: "search", method: "GET", query_json: '{"q":"paneer","limit":5}' },
    context
  );
  assert.equal(testCall.ok, true);
  assert.equal(testCall.status, 200);
  assert.equal(seen[5].params.arguments.query.limit, "5");
  assert.equal(seen.length, 6);

  // Forward-compatibility: future platforms, >200 routes, >50 origins, >512 path, >10000 local_calls_per_hour, dotted/short/apiclay vendor pass through
  const futureApp = await createClientApp(
    {
      request_id: "short",
      name: "B".repeat(120),
      platform: "visionos",
      routes_json: JSON.stringify(
        Array.from({ length: 205 }, (_, i) => ({
          vendor: i === 0 ? "bad.vendor" : i === 1 ? "a" : "apiclay",
          method: "GET",
          path: i === 0 ? "p".repeat(600) : `r${i}`,
        }))
      ),
      web_origins_json: JSON.stringify(Array.from({ length: 55 }, (_, i) => `https://app${i}.bubbleapps.io`)),
    },
    context
  );
  assert.equal(futureApp.ok, true);
  assert.equal((await updateClientApp({ app_id: "app_bb_created_1", local_calls_per_hour: 50000 }, context)).ok, true);
  assert.equal((await callClientApp({ app_id: "app_bb_created_1", vendor: "a", path: "search" }, context)).ok, true);

  // Rejects non-empty body on GET in callApiMcp & callClientApp
  const mcpGetBody = await callApiMcp({ vendor: "recipeapi", path: "search", method: "GET", body_json: '{"a":1}' }, context);
  assert.equal(mcpGetBody.ok, false);
  assert.equal(mcpGetBody.error_code, "INVALID_INPUT");
  const caGetBody = await callClientApp({ app_id: "app_bb_created_1", vendor: "recipeapi", path: "search", method: "GET", body_json: '{"a":1}' }, context);
  assert.equal(caGetBody.ok, false);
  assert.equal(caGetBody.error_code, "INVALID_INPUT");

  // Server 403 error propagates cleanly; non-AUTH_FAILED 403 & flat string parsed.error on MCP handled cleanly
  const serverDenied = await callClientApp(
    { app_id: "app_bb_created_1", vendor: "apiclay", path: "extract" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_mcp_ca" },
      fetchImpl: async () => mockResponse({ code: "ROUTE_NOT_ALLOWED_IN_APPS", message: "Disallowed" }, 403),
    }
  );
  assert.equal(serverDenied.ok, false);
  assert.equal(serverDenied.status, 403);
  assert.equal(serverDenied.error_code, "ROUTE_NOT_ALLOWED_IN_APPS");

  const flatMcpErr = await listClientApps(
    {},
    {
      keys: { "ApiClay API Key": "apiclay_bubble_mcp_ca" },
      fetchImpl: async () => mockResponse({ error: "ROUTE_NOT_ALLOWED", code: "ROUTE_NOT_ALLOWED" }, 403),
    }
  );
  assert.equal(flatMcpErr.ok, false);
  assert.equal(flatMcpErr.error_code, "ROUTE_NOT_ALLOWED");

  const waf403Mcp = await listClientApps(
    {},
    {
      keys: { "ApiClay API Key": "apiclay_bubble_mcp_ca" },
      fetchImpl: async () => mockResponse("<html>WAF Forbidden</html>", 403, { "content-type": "text/html" }),
    }
  );
  assert.equal(waf403Mcp.ok, false);
  assert.notEqual(waf403Mcp.error_code, "AUTH_FAILED");

  // Safety Guard #1: spoofed headers (Authorization/Token/Host/Cookie), path traversal, and CRLF remain strictly blocked
  assert.equal((await callApiMcp({ vendor: "recipeapi", path: "search", headers_json: '{"Authorization":"Bearer bad"}' }, context)).ok, false);
  assert.equal((await callApiMcp({ vendor: "recipeapi", path: "search", headers_json: '{"Token":"spoof"}' }, context)).ok, false);
  assert.equal((await callApiMcp({ vendor: "recipeapi", path: "search", headers_json: '{"Cookie":"sid=1"}' }, context)).ok, false);
  assert.equal(
    (await createClientApp({ name: "Traversal", routes_json: '[{"vendor":"../evil","method":"GET","path":"search"}]' }, context)).ok,
    false
  );
  assert.equal(
    (await createClientApp({ request_id: "bad\r\nid", name: "CRLF", routes_json: '[{"vendor":"recipeapi","method":"GET","path":"search"}]' }, context)).ok,
    false
  );

  // Safety Guard #3: empty arrays/strings omitted and booleans rejected for numeric fields
  const emptyAdd = await addClientApp({ app_id: "app_bb_created_1", web_origins_json: "[]" }, context);
  assert.equal(emptyAdd.ok, false);
  const emptyUpdate = await updateClientApp({ app_id: "app_bb_created_1", remove_web_origins_json: "[]" }, context);
  assert.equal(emptyUpdate.ok, false);
  const emptyNumUpdate = await updateClientApp(
    { app_id: "app_bb_created_1", local_calls_per_hour: "", spend_alert_credits_per_day: "" },
    context
  );
  assert.equal(emptyNumUpdate.ok, false);
  const boolNumUpdate = await updateClientApp({ app_id: "app_bb_created_1", local_calls_per_hour: false }, context);
  assert.equal(boolNumUpdate.ok, false);
  const boolSpendUpdate = await updateClientApp({ app_id: "app_bb_created_1", spend_alert_credits_per_day: true }, context);
  assert.equal(boolSpendUpdate.ok, false);
  const boolSearchLimit = await searchApis({ query: "recipe", limit: true }, context);
  assert.equal(boolSearchLimit.ok, false);

  const plainErr = await listClientApps({ cursor: "plain_error" }, context);
  assert.equal(plainErr.ok, false);
  assert.equal(plainErr.error_message, "Bubble plain error text");
});

test("ApiClay /v1/ REST API SSAs cover account_status, pricing_catalog, manage_monitors, manage_websets, import_spec, and create_api", async () => {
  const seen = [];
  const context = {
    keys: { "ApiClay API Key": "apiclay_bubble_bridge_key" },
    fetchImpl: async (url, init) => {
      seen.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
      assert.equal(init.headers.Authorization, "Bearer apiclay_bubble_bridge_key");
      if (url.startsWith("https://api.apiclay.com/v1/account/status")) {
        return mockResponse({
          balance: 123.45,
          timezone: "America/New_York",
          first_activity_at: 1735300000,
          today_spend: 1.2,
        });
      }
      if (url === "https://api.apiclay.com/v1/pricing/catalog") {
        return mockResponse({
          available: true,
          options: [
            { pool: "residential", country: "US", price_per_gb: 2.5 },
            { pool: "residential", country: "GB", price_per_gb: 2.5 },
          ],
        });
      }
      if (url === "https://api.apiclay.com/v1/monitors" && init.method === "POST") {
        return mockResponse({ monitor_id: "mon789", monitor: { monitor_id: "mon789", name: "Price Watch", created_at: 1735300000 } }, 201);
      }
      if (url === "https://api.apiclay.com/v1/monitors/mon789" && init.method === "GET") {
        return mockResponse({
          monitor_id: "mon789",
          id: "mon789",
          name: "Price Watch",
          active: true,
          schedule: "0 * * * *",
          state: { last_run_at: 1735300000 },
          created_at: 1735300000,
          updated_at: 1735300100,
          webhook: { url: "https://hook.example.com", secret_set: true },
          target: { vendor: "recipeapi", path: "search", created_at: 1735300000 },
        });
      }
      if (url === "https://api.apiclay.com/v1/monitors/mon789" && init.method === "PUT") {
        const sent = JSON.parse(init.body);
        return mockResponse({ monitor_id: "mon789", monitor: sent });
      }
      if (url === "https://api.apiclay.com/v1/websets" && init.method === "POST") {
        return mockResponse({ webset_id: "ws789", webset: { status: "queued", created_at: 1735300000 } }, 201);
      }
      if (url.endsWith("/export.csv")) {
        return mockResponse({ url: "https://s3.example.com/exports/ws789.csv?sig=1", format: "csv", webset_id: "ws789" }, 200);
      }
      if (url.endsWith("/export.jsonl")) {
        return mockResponse(
          { status: "preparing", format: "jsonl", webset_id: "ws789", retry_after: 5 },
          202,
          { "content-type": "application/json", "retry-after": "5" }
        );
      }
      if (url === "https://api.apiclay.com/v1/import") {
        return mockResponse({ kind_detected: "curl", drafts: [{ name: "Get Items", method: "GET" }] });
      }
      if (url === "https://api.apiclay.com/v1/apis") {
        return mockResponse({ message: "Created", company_id: "cmp_1", username: "mynewapi", warnings: [] }, 201);
      }
      return mockResponse({ ok: true, url });
    },
  };

  const acct = await accountStatus({ tz: "America/New_York", days: 5, start_date: "2025-12-20T00:00:00Z", include_analytics: true }, context);
  assert.equal(acct.ok, true);
  assert.equal(acct.balance, 123.45);
  assert.equal(acct.timezone, "America/New_York");
  assert.equal(JSON.parse(acct.data_json).first_activity_at, "2024-12-27T11:46:40.000Z");
  assert.equal(
    seen[0].url,
    "https://api.apiclay.com/v1/account/status?tz=America%2FNew_York&days=5&start_date=2025-12-20&include_analytics=true"
  );

  const pricing = await pricingCatalog({ country: "us" }, context);
  assert.equal(pricing.ok, true);
  assert.equal(JSON.parse(pricing.catalog_json).options.length, 1);
  assert.equal(JSON.parse(pricing.catalog_json).options[0].country, "US");

  assert.equal((await manageMonitors({ operation: "list" }, context)).ok, true);
  const createdMon = await manageMonitors(
    { operation: "create", payload_json: '{"name":"Price Watch","target":{"vendor":"recipeapi","path":"search","method":"GET"}}' },
    context
  );
  assert.equal(createdMon.ok, true);
  assert.equal(createdMon.monitor_id, "mon789");
  assert.equal(JSON.parse(createdMon.result_json).monitor.created_at, "2024-12-27T11:46:40.000Z");

  // Read-modify-write active toggle strips read-only keys & preserves target/webhook without clobbering
  const toggledMon = await manageMonitors({ operation: "update", monitor_id: "mon789", active: false }, context);
  assert.equal(toggledMon.ok, true);
  const putReq = seen[seen.length - 1];
  assert.equal(putReq.method, "PUT");
  assert.equal(putReq.body.active, false);
  assert.equal(putReq.body.schedule, "0 * * * *");
  assert.equal("monitor_id" in putReq.body, false);
  assert.equal("state" in putReq.body, false);
  assert.equal("secret_set" in putReq.body.webhook, false);
  // User data inside `target` is NOT altered by ISO date conversion
  const fetchedMon = await manageMonitors({ operation: "get", monitor_id: "mon789" }, context);
  assert.equal(fetchedMon.ok, true);
  assert.equal(JSON.parse(fetchedMon.result_json).created_at, "2024-12-27T11:46:40.000Z");
  assert.equal(JSON.parse(fetchedMon.result_json).target.created_at, 1735300000);

  assert.equal((await manageMonitors({ operation: "update", monitor_id: "mon789", payload_json: '{"name":"Price Watch 2"}' }, context)).ok, true);
  // Only the named part changes; the rest goes back as it was, without a secret
  const renamed = seen[seen.length - 1].body;
  assert.equal(renamed.name, "Price Watch 2");
  assert.equal(renamed.active, true);
  assert.equal(renamed.schedule, "0 * * * *");
  assert.deepEqual(renamed.webhook, { url: "https://hook.example.com" });
  assert.equal(renamed.target.vendor, "recipeapi");
  assert.equal("state" in renamed, false);
  await manageMonitors(
    { operation: "update", monitor_id: "mon789", payload_json: '{"schedule":{"kind":"once_at","run_at":"2027-01-01T00:00:00.000Z"}}' },
    context
  );
  assert.equal(seen[seen.length - 1].body.schedule.run_at, 1798761600);
  assert.equal((await manageMonitors({ operation: "run", monitor_id: "mon789" }, context)).ok, true);
  assert.equal((await manageMonitors({ operation: "deliveries", monitor_id: "mon789" }, context)).ok, true);
  assert.equal((await manageMonitors({ operation: "delete", monitor_id: "mon789" }, context)).ok, true);
  assert.equal((await manageMonitors({ operation: "delete", monitor_id: "../bad" }, context)).ok, false);

  assert.equal((await manageWebsets({ operation: "list" }, context)).ok, true);
  const createdWs = await manageWebsets(
    { operation: "create", payload_json: '{"name":"Enrich","rows":[{"q":"paneer"}]}' },
    context
  );
  assert.equal(createdWs.ok, true);
  assert.equal(createdWs.webset_id, "ws789");
  assert.equal((await manageWebsets({ operation: "get", webset_id: "ws789" }, context)).ok, true);
  // rows omits status query param even if legacy status_filter is passed
  assert.equal((await manageWebsets({ operation: "rows", webset_id: "ws789", offset: 0, limit: 25, status_filter: "done" }, context)).ok, true);
  assert.equal(seen[seen.length - 1].url, "https://api.apiclay.com/v1/websets/ws789/rows?offset=0&limit=25");

  const jsonlExp = await manageWebsets({ operation: "export_jsonl", webset_id: "ws789" }, context);
  assert.equal(jsonlExp.ok, true);
  assert.equal(jsonlExp.status, 202);
  assert.equal(jsonlExp.retry_after, 5);
  assert.equal(jsonlExp.export_url, "");

  const csvExp = await manageWebsets({ operation: "export_csv", webset_id: "ws789" }, context);
  assert.equal(csvExp.ok, true);
  assert.equal(csvExp.export_url, "https://s3.example.com/exports/ws789.csv?sig=1");
  assert.equal(csvExp.retry_after, 0);
  assert.equal((await manageWebsets({ operation: "pause", webset_id: "ws789" }, context)).ok, true);
  assert.equal((await manageWebsets({ operation: "resume", webset_id: "ws789", max_cost_credits: 9.5 }, context)).ok, true);
  assert.deepEqual(seen[seen.length - 1].body, { max_cost_credits: 9.5 });
  assert.equal((await manageWebsets({ operation: "cancel", webset_id: "ws789" }, context)).ok, true);
  assert.equal((await manageWebsets({ operation: "delete", webset_id: "ws789" }, context)).ok, true);

  // Automations + Async Runs SSAs
  assert.equal((await manageAutomations({ operation: "list" }, context)).ok, true);
  assert.equal(seen[seen.length - 1].url, "https://api.apiclay.com/v1/automations");
  assert.equal((await manageAutomations({ operation: "create", payload_json: '{"name":"Auto 1"}' }, context)).ok, true);
  assert.equal((await manageAutomations({ operation: "runs", automation_id: "auto1", limit: 10 }, context)).ok, true);
  assert.equal(seen[seen.length - 1].url, "https://api.apiclay.com/v1/automations/runs?automation_id=auto1&limit=10");

  assert.equal((await manageAsyncRuns({ operation: "get", run_id: "run_bb_1" }, context)).ok, true);
  assert.equal(seen[seen.length - 1].url, "https://api.apiclay.com/v1/api/apiclay/runs/run_bb_1");
  assert.equal((await manageAsyncRuns({ operation: "cancel", run_id: "run_bb_1" }, context)).ok, true);
  assert.equal(seen[seen.length - 1].method, "DELETE");
  assert.equal((await manageAsyncRuns({ operation: "approve", run_id: "run_bb_1", payload_json: '{"approved":true}' }, context)).ok, true);
  assert.equal(seen[seen.length - 1].url, "https://api.apiclay.com/v1/api/apiclay/runs/run_bb_1/approve");
  assert.deepEqual(seen[seen.length - 1].body, { approved: true });

  // isoFromUnixSeconds handles Unix seconds, Unix milliseconds, and out-of-range values without throwing RangeError
  assert.equal(isoFromUnixSeconds(1700000000), "2023-11-14T22:13:20.000Z");
  assert.equal(isoFromUnixSeconds(1700000000000), "2023-11-14T22:13:20.000Z");
  assert.equal(isoFromUnixSeconds(9e15), "");

  // Forward-compatibility: future webset export/action, monitor action, import kind, and listing status pass through
  assert.equal((await manageWebsets({ operation: "export_parquet", webset_id: "ws-future_1" }, context)).ok, true);
  assert.equal(seen[seen.length - 1].url, "https://api.apiclay.com/v1/websets/ws-future_1/export.parquet");
  assert.equal((await manageWebsets({ operation: "retry", webset_id: "ws-future_1" }, context)).ok, true);
  assert.equal(seen[seen.length - 1].url, "https://api.apiclay.com/v1/websets/ws-future_1/retry");
  assert.equal((await manageMonitors({ operation: "pause", monitor_id: "mon-future_1" }, context)).ok, true);
  assert.equal(seen[seen.length - 1].url, "https://api.apiclay.com/v1/monitors/mon-future_1/pause");
  assert.equal((await manageWebsets({ operation: "../evil", webset_id: "ws789" }, context)).ok, false);

  const imported = await importSpec({ content: "curl https://api.example.com/items", kind: "curl" }, context);
  assert.equal(imported.ok, true);
  assert.equal(imported.kind_detected, "curl");

  // Server 400 on import kind="live_url" propagates cleanly rather than hard-throwing client-side
  const serverRejectedKind = await importSpec(
    { content: "https://example.com", kind: "live_url" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_bridge_key" },
      fetchImpl: async () => mockResponse({ code: "UNSUPPORTED_IMPORT_KIND", message: "live_url not accepted" }, 400),
    }
  );
  assert.equal(serverRejectedKind.ok, false);
  assert.equal(serverRejectedKind.status, 400);
  assert.equal(serverRejectedKind.error_code, "UNSUPPORTED_IMPORT_KIND");

  const createdApi = await createApi(
    {
      payload_json: '{"name":"My New API","datasource_type":"custom_http_api","short_title":"Demo","version":"1.0","about":"Demo API listing","category":"Food","tags":["demo"],"pay_as_you_go_price":0.01}',
      status: "private",
      is_active: true,
    },
    context
  );
  assert.equal(createdApi.ok, true);
  assert.equal(createdApi.username, "mynewapi");
  const createdApiBody = JSON.parse(createdApi.result_json);
  assert.equal(createdApiBody.status, "private");
  assert.equal(createdApiBody.is_active, true);

  // Forward-compatibility: future status passes through; string "true"/"false" accepted; non-boolean "yes" rejected
  const futureStatusApi = await createApi({ payload_json: '{"name":"X"}', status: "unlisted", is_active: true }, context);
  assert.equal(futureStatusApi.ok, true);
  const strTrueActive = await createApi({ payload_json: '{"name":"X"}', status: "private", is_active: "true" }, context);
  assert.equal(strTrueActive.ok, true);
  assert.equal(JSON.parse(strTrueActive.result_json).is_active, true);
  const strFalseActive = await createApi({ payload_json: '{"name":"X"}', status: "private", is_active: "false" }, context);
  assert.equal(strFalseActive.ok, true);
  assert.equal(JSON.parse(strFalseActive.result_json).is_active, false);
  const nonBoolActive = await createApi({ payload_json: '{"name":"X"}', status: "private", is_active: "yes" }, context);
  assert.equal(nonBoolActive.ok, false);
  // Omitting is_active forwards cleanly without coercing to false, letting server return 400
  const serverMissingActive = await createApi(
    { payload_json: '{"name":"X"}', status: "private" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_bridge_key" },
      fetchImpl: async (_url, init) => {
        assert.equal("is_active" in JSON.parse(init.body), false);
        return mockResponse({ code: "INVALID_REQUEST", message: "is_active is required" }, 400);
      },
    }
  );
  assert.equal(serverMissingActive.ok, false);
  assert.equal(serverMissingActive.status, 400);
});

test("Bubble Round-2 regressions: chunked binary stream cap, body-read timeout, redirect block, MCP flat errors, upstream 429, resume >0, global pricing, only_approving", async () => {
  // 1. Chunked binary stream without Content-Length stops early on overflow & releases lock even if cancel rejects
  let chunksRead = 0;
  let lockReleased = false;
  let cancelCalled = false;
  const chunkedBinaryRes = await callApi(
    { vendor: "docs", path: "file.pdf", method: "GET" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      maxBinaryBytes: 8,
      fetchImpl: async (_url, init) => {
        assert.equal(init.redirect, "manual");
        return {
          ok: true,
          status: 200,
          headers: { get: (k) => (k.toLowerCase() === "content-type" ? "application/pdf" : null) },
          body: {
            getReader() {
              return {
                async read() {
                  chunksRead++;
                  if (chunksRead <= 5) return { done: false, value: new Uint8Array([1, 2, 3, 4, 5]) };
                  return { done: true, value: undefined };
                },
                async cancel() {
                  cancelCalled = true;
                  throw new Error("already closed");
                },
                releaseLock() {
                  lockReleased = true;
                },
              };
            },
          },
          async arrayBuffer() {
            throw new Error("Should stream via getReader instead of calling arrayBuffer");
          },
        };
      },
    }
  );
  assert.equal(chunkedBinaryRes.ok, false);
  assert.equal(chunkedBinaryRes.error_code, "BINARY_TOO_LARGE");
  assert.equal(chunksRead, 2);
  assert.equal(cancelCalled, true);
  assert.equal(lockReleased, true);

  // 2. Timeout stays armed during stalled body read
  const stalledBodyRes = await callApi(
    { vendor: "slow", path: "stream", method: "GET" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      timeoutMs: 25,
      fetchImpl: async (_url, init) => ({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        text: () =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener("abort", () => {
              const e = new Error("Aborted");
              e.name = "AbortError";
              reject(e);
            });
          }),
      }),
    }
  );
  assert.equal(stalledBodyRes.ok, false);
  assert.equal(stalledBodyRes.error_code, "REQUEST_TIMEOUT");

  // 3. HTTP 3xx redirect blocked to protect Authorization / X-Proxy-Config headers
  const redirectRes = await callApi(
    { vendor: "acme", path: "bounce", method: "GET" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      fetchImpl: async (_url, init) => {
        assert.equal(init.redirect, "manual");
        return { ok: false, status: 302, headers: { get: () => "https://evil.example" }, text: async () => "" };
      },
    }
  );
  assert.equal(redirectRes.ok, false);
  assert.equal(redirectRes.error_code, "REDIRECT_BLOCKED");

  // 4. Flat-string MCP isError preserves structured error/code/message
  const flatMcpErr = await listClientApps(
    {},
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      fetchImpl: async () =>
        mockResponse({
          jsonrpc: "2.0",
          id: 1,
          result: {
            isError: true,
            structuredContent: { error: "NOT_OWNER", code: "NOT_OWNER", message: "Monitor not found" },
          },
        }),
    }
  );
  assert.equal(flatMcpErr.ok, false);
  assert.equal(flatMcpErr.error_code, "NOT_OWNER");
  assert.equal(flatMcpErr.error_message, "Monitor not found");

  // 5. Upstream vendor 429 gets UPSTREAM_RATE_LIMITED, NOT ApiClay RATE_LIMIT_REACHED
  const upstream429 = await callApi(
    { vendor: "thirdparty", path: "search", method: "GET" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      fetchImpl: async () => mockResponse({ message: "Vendor burst limit exceeded" }, 429),
    }
  );
  assert.equal(upstream429.ok, false);
  assert.equal(upstream429.error_code, "UPSTREAM_RATE_LIMITED");
  assert.match(upstream429.error_message, /called API/i);

  // 6. resumeWebset rejects 0 (matching Flask > 0) and accepts null
  const zeroCap = await manageWebsets(
    { operation: "resume", webset_id: "ws1", max_cost_credits: 0 },
    { keys: { "ApiClay API Key": "apiclay_bubble_r2" }, fetchImpl: async () => mockResponse({ ok: true }) }
  );
  assert.equal(zeroCap.ok, false);
  assert.match(zeroCap.error_message, /positive number/i);

  let nullResumeBody = null;
  const nullCap = await manageWebsets(
    { operation: "resume", webset_id: "ws1", max_cost_credits: "null" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      fetchImpl: async (_url, init) => {
        nullResumeBody = JSON.parse(init.body);
        return mockResponse({ webset_id: "ws1", status: "queued" });
      },
    }
  );
  assert.equal(nullCap.ok, true);
  assert.deepEqual(nullResumeBody, { max_cost_credits: null });

  // 7. pricing_catalog country filter preserves global (country: "") proxy pools
  const pricingRes = await pricingCatalog(
    { country: "US" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      fetchImpl: async () =>
        mockResponse({
          options: [
            { pool: "datacenter", country: "", price_per_gb: 0.5 },
            { pool: "residential", country: "US", price_per_gb: 2.5 },
            { pool: "residential", country: "DE", price_per_gb: 2.5 },
          ],
        }),
    }
  );
  assert.equal(pricingRes.ok, true);
  const pricingOpts = JSON.parse(pricingRes.catalog_json).options;
  assert.equal(pricingOpts.length, 2);
  assert.deepEqual(
    pricingOpts.map((o) => o.country),
    ["", "US"]
  );

  // 8. manage_async_runs cancel supports only_approving=true and plugin.json declares field
  let cancelUrl = "";
  const cancelRes = await manageAsyncRuns(
    { operation: "cancel", run_id: "run_approving_1", only_approving: true },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      fetchImpl: async (url) => {
        cancelUrl = url;
        return mockResponse({ run_id: "run_approving_1", status: "cancelled", done: true });
      },
    }
  );
  assert.equal(cancelRes.ok, true);
  assert.equal(cancelUrl, "https://api.apiclay.com/v1/api/apiclay/runs/run_approving_1?only_approving=true");
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "plugin.json"), "utf8"));
  assert.equal("only_approving" in manifest.server_actions.manage_async_runs.fields, true);

  // 9. /extract SOURCE_UNAVAILABLE (401/402/403/429) attributed to upstream; non-429 405/413 POLICY_LIMIT_EXCEEDED not misclassified as rate limit; genuine ApiClay 403/429 attributed to ApiClay
  for (const st of [401, 402, 403, 429]) {
    const singleErr = await extractUrl(
      { url: "https://target.example.com/page" },
      {
        keys: { "ApiClay API Key": "apiclay_bubble_r2" },
        fetchImpl: async () =>
          mockResponse({ error: "SOURCE_UNAVAILABLE", code: "SOURCE_UNAVAILABLE", message: `Upstream answered HTTP ${st}` }, st),
      }
    );
    assert.equal(singleErr.ok, false);
    assert.equal(singleErr.error_code, "SOURCE_UNAVAILABLE");
    assert.match(singleErr.error_message, /called API/i);
    assert.doesNotMatch(singleErr.error_message, /ApiClay refused|ApiClay rejected|ApiClay credit|ApiClay rate limit/i);

    const batchErr = await extractUrl(
      { urls_json: '["https://target.example.com/a","https://target.example.com/b"]' },
      {
        keys: { "ApiClay API Key": "apiclay_bubble_r2" },
        fetchImpl: async () =>
          mockResponse({ error: "SOURCE_UNAVAILABLE", code: "SOURCE_UNAVAILABLE", message: `Upstream answered HTTP ${st}` }, st),
      }
    );
    assert.equal(batchErr.ok, false);
    assert.equal(batchErr.error_code, "SOURCE_UNAVAILABLE");
    assert.match(batchErr.error_message, /called API/i);
  }

  for (const [st, msg] of [[405, "Method not allowed"], [413, "Payload too large"]]) {
    const non429Policy = await callApi(
      { vendor: "acme", path: "upload", method: "POST", body_json: '{"a":1}' },
      {
        keys: { "ApiClay API Key": "apiclay_bubble_r2" },
        fetchImpl: async () =>
          mockResponse({ error: "POLICY_LIMIT_EXCEEDED", code: "POLICY_LIMIT_EXCEEDED", message: msg }, st),
      }
    );
    assert.equal(non429Policy.ok, false);
    assert.equal(non429Policy.status, st);
    assert.equal(non429Policy.error_code, "POLICY_LIMIT_EXCEEDED");
    assert.equal(non429Policy.error_message, msg);
  }

  const apiclay429Policy = await extractUrl(
    { url: "https://target.example.com/page" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      fetchImpl: async () =>
        mockResponse({ error: "POLICY_LIMIT_EXCEEDED", code: "POLICY_LIMIT_EXCEEDED", message: "Too many extracts" }, 429),
    }
  );
  assert.equal(apiclay429Policy.ok, false);
  assert.equal(apiclay429Policy.error_code, "POLICY_LIMIT_EXCEEDED");
  assert.match(apiclay429Policy.error_message, /ApiClay rate limit/i);

  const apiclay403Domain = await extractUrl(
    { url: "https://blocked.example.com/page" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      fetchImpl: async () =>
        mockResponse({ error: "DOMAIN_NOT_ALLOWED", code: "DOMAIN_NOT_ALLOWED", message: "Domain blocked by policy" }, 403),
    }
  );
  assert.equal(apiclay403Domain.ok, false);
  assert.equal(apiclay403Domain.error_code, "DOMAIN_NOT_ALLOWED");
  assert.match(apiclay403Domain.error_message, /ApiClay refused/i);

  const apiclay403Auth = await extractUrl(
    { url: "https://target.example.com/page" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_r2" },
      fetchImpl: async () =>
        mockResponse({ error: "AUTH_FAILED", code: "AUTH_FAILED", message: "Invalid key" }, 403),
    }
  );
  assert.equal(apiclay403Auth.ok, false);
  assert.equal(apiclay403Auth.error_code, "AUTH_FAILED");
  assert.match(apiclay403Auth.error_message, /ApiClay rejected/i);
});

test("auto_load calls only when the request changes, not on every Bubble update", async () => {
  const inst = makeBubbleInstance();
  let calls = 0;
  const client = { start() {}, stop() {}, async call() { calls++; return { results: [{ n: calls }], other: [{ o: calls }] }; } };
  const props = { app_id: "app_bubble_live_1", route: "recipeapi/search", params_json: '{"q":"a"}', items_path: "results", auto_load: true };
  initialize(inst, { client });
  await update(inst, props, { client });
  await Promise.all([update(inst, props, { client }), update(inst, { ...props }, { client })]);
  assert.equal(calls, 1);

  await update(inst, { ...props, items_path: "other" }, { client });
  assert.equal(calls, 1);
  assert.deepEqual(JSON.parse(inst.states.items_json), [{ o: 1 }]);

  await update(inst, { ...props, params_json: '{"q":"b"}' }, { client });
  assert.equal(calls, 2);
  await callRoute(inst, { route: "recipeapi/search" }, { client });
  assert.equal(calls, 3);
});

test("extract_url returns a binary answer as a file instead of broken text", async () => {
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00, 0xfe]);
  const context = {
    keys: { "ApiClay API Key": "apiclay_test" },
    fetchImpl: async () => mockResponse(bytes, 200, { "content-type": "image/png", "x-apiclay-extract-cost": "0.01" }),
  };
  const res = await extractUrl({ url: "https://example.com/a.png" }, context);
  assert.equal(res.ok, true);
  assert.equal(res.is_binary, true);
  assert.equal(res.content_type, "image/png");
  assert.equal(res.content, "");
  assert.equal(res.extract_cost, "0.01");
  assert.deepEqual(Buffer.from(res.file_base64, "base64"), bytes);

  context.fetchImpl = async () => mockResponse(Buffer.alloc(2 * 1024 * 1024 + 1), 200, { "content-type": "application/pdf" });
  const big = await extractUrl({ url: "https://example.com/a.pdf" }, context);
  assert.equal(big.ok, false);
  assert.equal(big.error_code, "BINARY_TOO_LARGE");
});

function compile(code, globals = {}) {
  return vm.runInNewContext(`(${code})`, { URL, URLSearchParams, Buffer, AbortController, setTimeout, clearTimeout, console, ...globals });
}

test("build writes one complete function per Bubble code box, and each runs without imports", async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "plugin.json"), "utf8"));
  const files = buildAll();
  const sharedNames = fs
    .readFileSync(path.join(__dirname, "..", "actions", "shared.js"), "utf8")
    .match(/^(?:export )?(?:async )?(?:function|const) [A-Za-z0-9_$]+/gm)
    .map((line) => line.split(" ").at(-1));

  for (const [name, code] of Object.entries(files)) {
    if (!name.endsWith(".js")) continue;
    assert.doesNotMatch(code, /^\s*(import|export) /m, name);
    for (const shared of sharedNames) {
      if (new RegExp(`\\b${shared}\\b`).test(code)) {
        assert.match(code, new RegExp(`^(async )?(function|const) ${shared}\\b`, "m"), `${name} lacks ${shared}`);
      }
    }
  }

  const inputs = {
    query: "recipe", vendor: "recipeapi", path: "search", method: "GET", url: "https://example.com", app_id: "app_demo", name: "Demo",
    routes_json: '[{"vendor":"recipeapi","method":"GET","path":"search"}]', web_origins_json: "https://example.com", content: "curl https://example.com",
    payload_json: '{"datasource_type":"custom_http_api"}', is_active: false, paused: true, run_id: "run_1", request_id: "",
  };
  for (const [name, action] of Object.entries(manifest.server_actions)) {
    let calls = 0;
    const fetch = async () => {
      calls++;
      return mockResponse({ jsonrpc: "2.0", id: 1, result: { structuredContent: {}, content: [] } });
    };
    const run = compile(files[`server_actions/${name}.js`], { fetch, require: createRequire(import.meta.url) });
    const out = await run(inputs, { keys: { "ApiClay API Key": "apiclay_test" } });
    assert.doesNotMatch(String(out.error_message), /is not defined/, name);
    assert.ok(calls > 0, `${name} reached the network: ${out.error_message}`);
    assert.deepEqual(Object.keys(out).filter((key) => !(key in action.return_values)), [], `${name} returns only declared values`);
  }
});

test("built element loads the SDK from the header, and a workflow action waits for it", async () => {
  const files = buildAll();
  const header = files["html_header.html"];
  const sdkPkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
  assert.ok(header.includes(`/@apiclay/web@${sdkPkg.dependencies["@apiclay/web"].replace("^", "")}/index.js`));

  let sdkLoaded;
  const routes = [];
  class FakeClient {
    start({ appId }) {
      this.appId = appId;
    }
    async call(route) {
      routes.push(`${this.appId}:${route}`);
      return { results: [{ route }] };
    }
  }
  const globals = { apiClayWebSdk: new Promise((resolve) => (sdkLoaded = () => resolve({ ApiClayClient: FakeClient }))) };
  const element = (name, extra = globals) => compile(files[`elements/apiclay_client_app/${name}.js`], extra);

  const inst = makeBubbleInstance();
  const props = { app_id: "app_live_1", route: "recipeapi/search", method: "GET", items_path: "results", auto_load: false };
  element("initialize")(inst, {});
  element("update")(inst, props, {});
  element("call_route")(inst, { route: "recipeapi/other" }, {});
  element("extract_url")(inst, { route: "myscraper/extract", url: "https://example.com" }, {});
  sdkLoaded();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(routes, ["app_live_1:recipeapi/other", "app_live_1:myscraper/extract"]);
  assert.equal(inst.states.status, "ready");

  const bare = makeBubbleInstance();
  element("initialize", {})(bare, {});
  element("update", {})(bare, props, {});
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.match(bare.states.error_message, /HTML header/);
});
