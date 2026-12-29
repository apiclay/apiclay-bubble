import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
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
import { importSpec } from "../actions/import_spec.js";
import { createApi } from "../actions/create_api.js";
import {
  callRoute,
  destroy,
  extractUrlClient,
  initialize,
  update,
} from "../actions/apiclay_client_app.js";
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
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    async text() {
      return raw;
    },
    async json() {
      return JSON.parse(raw);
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

test("plugin.json declares private API key, 16 SSAs covering ApiClay REST + MCP Client Apps, LICENSE, PRIVACY.md, ApiClay Team metadata, and browser-safe client element", () => {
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
    keys: { "ApiClay API Key": "apiclay_bubble_secret_2" },
    fetchImpl: async (url, init) => {
      seen.push({ url, init });
      if (url.includes("/empty")) {
        return mockResponse({ code: "INSUFFICIENT_BALANCE", message: "Out of credits" }, 402);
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
    },
    context
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.status, 200);
  assert.equal(okRes.extracted_value, "Paneer Tikka");
  assert.equal(seen[0].url, "https://api.apiclay.com/v1/api/recipeapi/search?q=paneer");
  assert.equal(seen[0].init.headers["X-Request-ID"], "req-bubble-1");

  const badTraversal = await callApi({ vendor: "recipeapi", path: "../secret" }, context);
  assert.equal(badTraversal.ok, false);
  assert.equal(badTraversal.error_code, "INVALID_INPUT");

  const emptyCredits = await callApi({ vendor: "recipeapi", path: "empty" }, context);
  assert.equal(emptyCredits.ok, false);
  assert.equal(emptyCredits.error_code, "INSUFFICIENT_BALANCE");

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
        return mockResponse("# Extracted Markdown", 200, { "content-type": "text/markdown" });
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

  // Server 400 propagates cleanly when proxy_config_json is omitted
  const serverErr = await extractUrl(
    { url: "https://example.com/blog" },
    {
      keys: { "ApiClay API Key": "apiclay_bubble_extract" },
      fetchImpl: async () => mockResponse({ code: "PROXY_REQUIRED", message: "Proxy required" }, 400),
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

  // Direct callRoute check
  const routeRes = await callRoute(inst, { route: "recipeapi/search", params_json: '{"q":"dal"}' }, { client });
  assert.equal(routeRes.ok, true);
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
    { app_id: "app_bb_created_1", web_origins_json: '["https://www.myapp.com"]' },
    context
  );
  assert.equal(added.ok, true);
  assert.deepEqual(JSON.parse(added.app_json).web_origins, ["https://www.myapp.com"]);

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

  // Server 403 error propagates cleanly when calling disallowed vendor="apiclay"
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
        return mockResponse({ balance: 123.45, today_spend: 1.2 });
      }
      if (url === "https://api.apiclay.com/v1/pricing/catalog") {
        return mockResponse({ proxies: [{ type: "residential", price_per_gb: 2.5 }] });
      }
      if (url === "https://api.apiclay.com/v1/monitors" && init.method === "POST") {
        return mockResponse({ id: "mon789", name: "Price Watch" }, 201);
      }
      if (url === "https://api.apiclay.com/v1/websets" && init.method === "POST") {
        return mockResponse({ id: "ws789", status: "queued" }, 201);
      }
      if (url.endsWith("/export.csv")) {
        return mockResponse("url,title\nhttps://example.com,Hi\n", 200, { "content-type": "text/csv" });
      }
      if (url === "https://api.apiclay.com/v1/import") {
        return mockResponse({ kind_detected: "curl", drafts: [{ name: "Get Items", method: "GET" }] });
      }
      if (url === "https://api.apiclay.com/v1/apis") {
        return mockResponse({ username: "mynewapi", status: "private", is_active: true }, 201);
      }
      return mockResponse({ ok: true, url });
    },
  };

  const acct = await accountStatus({ tz: "UTC", include_analytics: true }, context);
  assert.equal(acct.ok, true);
  assert.equal(acct.balance, 123.45);

  const pricing = await pricingCatalog({}, context);
  assert.equal(pricing.ok, true);
  assert.ok(pricing.catalog_json.includes("residential"));

  assert.equal((await manageMonitors({ operation: "list" }, context)).ok, true);
  const createdMon = await manageMonitors(
    { operation: "create", payload_json: '{"name":"Price Watch","target":{"vendor":"recipeapi","path":"search","method":"GET"}}' },
    context
  );
  assert.equal(createdMon.ok, true);
  assert.equal(createdMon.monitor_id, "mon789");
  assert.equal((await manageMonitors({ operation: "get", monitor_id: "mon789" }, context)).ok, true);
  assert.equal((await manageMonitors({ operation: "update", monitor_id: "mon789", payload_json: '{"name":"Price Watch 2"}' }, context)).ok, true);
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
  assert.equal((await manageWebsets({ operation: "rows", webset_id: "ws789", offset: 0, limit: 25 }, context)).ok, true);
  assert.equal((await manageWebsets({ operation: "export_jsonl", webset_id: "ws789" }, context)).ok, true);
  const csvExp = await manageWebsets({ operation: "export_csv", webset_id: "ws789" }, context);
  assert.equal(csvExp.ok, true);
  assert.ok(csvExp.raw_content.includes("url,title"));
  assert.equal((await manageWebsets({ operation: "pause", webset_id: "ws789" }, context)).ok, true);
  assert.equal((await manageWebsets({ operation: "resume", webset_id: "ws789" }, context)).ok, true);
  assert.equal((await manageWebsets({ operation: "cancel", webset_id: "ws789" }, context)).ok, true);
  assert.equal((await manageWebsets({ operation: "delete", webset_id: "ws789" }, context)).ok, true);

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
      payload_json: '{"name":"My New API","short_title":"Demo","version":"1.0","about":"Demo API listing","category":"Food","tags":["demo"],"pay_as_you_go_price":0.01}',
      status: "private",
      is_active: true,
    },
    context
  );
  assert.equal(createdApi.ok, true);
  assert.equal(createdApi.username, "mynewapi");

  // Forward-compatibility: future status passes through; non-boolean is_active rejected (Guard #3)
  const futureStatusApi = await createApi({ payload_json: '{"name":"X"}', status: "unlisted", is_active: true }, context);
  assert.equal(futureStatusApi.ok, true);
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
