# ApiClay Plugin for Bubble.io: External API Connector, Web Scraping, and Client Apps

Connect Bubble.io apps to APIs and HTML-to-Markdown scraping via encrypted Server-Side Actions and a browser-safe Client App element.

## Why Use ApiClay with Bubble.io

Configuring dozens of separate calls in Bubble's API Connector quickly becomes hard to maintain, especially when each vendor uses different authentication, rate limits, and billing rules. ApiClay brings discovery, execution, web scraping, and browser-direct calls into one Bubble plugin:

- **One private key for every API**: Store a single `ApiClay API Key` in Bubble's private plugin keys and call any marketplace route with automatic refunds when upstream calls fail.
- **Free API catalog discovery inside Bubble**: Search marketplace APIs and inspect route schemas through ApiClay's `/v1/catalog/*` REST endpoints (`GET /v1/catalog/search` and `GET /v1/catalog/<vendor>`) at zero credit cost.
- **Built-in URL extraction**: Scrape public web pages into Markdown, `page_json`, plain text, or links via `/v1/api/apiclay/extract`, with single-URL `GET`, batch `POST` NDJSON, a built-in US residential proxy default, and optional private own-proxy credentials.
- **Fast browser-side calls with no secret keys**: Use the `apiclay_client_app` element with a public `app_...` Client App ID to fetch live vendor data directly from visitor browsers without burning Bubble server-side workflow units.

## Key Features

### Server-Side Actions (Node 18+ SSA v4)

All Server-Side Actions read `context.keys["ApiClay API Key"]` on Bubble's backend so secret keys never reach the browser:

| Action | Module | Endpoint | Purpose |
|---|---|---|---|
| `search_apis` | `actions/search_apis.js` | `GET https://api.apiclay.com/v1/catalog/search` | Free catalog search by query, category, or datasource type |
| `describe_api` | `actions/describe_api.js` | `GET https://api.apiclay.com/v1/catalog/<vendor>` | Free inspection of public routes, parameters, and pricing |
| `call_api` | `actions/call_api.js` | `https://api.apiclay.com/v1/api/<vendor>/<path>` | Call any marketplace route with optional JSON path extraction, HTML transforms, async mode, binary Base64 support (`screenshot`/`pdf`), and own-proxy routing |
| `call_api_mcp` | `actions/call_api_mcp.js` | `POST https://api.apiclay.com/v1/mcp` (`apiclay_call_api`) | Call any marketplace route or `/extract` via MCP with structured metadata |
| `extract_url` | `actions/extract_url.js` | `https://api.apiclay.com/v1/api/apiclay/extract` | Extract one URL (`GET`) or a batch of URLs (`POST` NDJSON) with default US residential proxy, `extract_cost`, `eval_js`, `intercept_url`, and `extract_json` |
| `list_client_apps` | `actions/list_client_apps.js` | `POST https://api.apiclay.com/v1/mcp` (`apiclay_client_apps_list`) | Free list of Client Apps or single-app detail, SDK code, and daily usage |
| `create_client_app` | `actions/create_client_app.js` | `POST https://api.apiclay.com/v1/mcp` (`apiclay_client_app_create`) | Free creation of a domain-locked web, iOS, or Android Client App |
| `add_client_app` | `actions/add_client_app.js` | `POST https://api.apiclay.com/v1/mcp` (`apiclay_client_app_add`) | Free addition of routes or HTTPS origins to an existing Client App |
| `update_client_app` | `actions/update_client_app.js` | `POST https://api.apiclay.com/v1/mcp` (`apiclay_client_app_update`) | Free pause/resume, route or origin removal, localhost cap, or spend alert update |
| `call_client_app` | `actions/call_client_app.js` | `POST https://api.apiclay.com/v1/mcp` (`apiclay_client_app_call`) | Billed test call executed under a Client App's permission group and limits |
| `account_status` | `actions/account_status.js` | `GET https://api.apiclay.com/v1/account/status` | Free live credit balance, `timezone`, and analytics window (`days` 1-7, `start_date`) |
| `pricing_catalog` | `actions/pricing_catalog.js` | `GET https://api.apiclay.com/v1/pricing/catalog` | Free live proxy pool rates, optional `country` filter, and browser/CAPTCHA fees |
| `manage_monitors` | `actions/manage_monitors.js` | `/v1/monitors...` | List, inspect, create, update (or toggle `active` safely), delete (permanent), run now, and inspect deliveries for scheduled monitors |
| `manage_websets` | `actions/manage_websets.js` | `/v1/websets...` | Create, poll, read rows (`offset`/`limit`), get presigned JSONL/CSV `export_url`, pause, resume (with optional `max_cost_credits`), cancel, or delete (permanent) Websets |
| `manage_automations` | `actions/manage_automations.js` | `/v1/automations...` | List automations, create an automation, or inspect recent automation execution runs (`automation_id`, `limit`) |
| `manage_async_runs` | `actions/manage_async_runs.js` | `/v1/api/apiclay/runs/<run_id>` | Poll (`get`), cancel (`cancel`), or approve (`approve`) background runs started with `async_mode: true` |
| `import_spec` | `actions/import_spec.js` | `POST https://api.apiclay.com/v1/import` | Free conversion of pasted cURL, OpenAPI, Postman, HAR, or Recorder text into route drafts |
| `create_api` | `actions/create_api.js` | `POST https://api.apiclay.com/v1/apis` | Create a public or private API listing (include `datasource_type`, e.g. `custom_http_api`, plus `status` and `is_active`) |

### Client-Side Element (`apiclay_client_app`)

Implemented in `actions/apiclay_client_app.js` and declared in `plugin.json`:

- **Public App ID only (`app_...`)**: Refuses `apiclay_*` secret keys with a `SECURITY ERROR`.
- **Exposed Bubble states**: `data_json`, `items_json`, `is_loading`, `status`, `error_code`, `error_message`.
- **Exposed Bubble events**: `data_loaded`, `error_occurred`.
- **Element workflow actions**: `call_route` (call any permitted vendor route) and `extract_url` (call a permitted vendor extraction/wrapper route).

## Common Use Cases

- **No-code AI and research workflows**: Run `extract_url` in a Bubble Backend Workflow to turn customer-submitted URLs into clean Markdown before storing them or sending them to an LLM.
- **Live search pages without WU overhead**: Place `apiclay_client_app` on a Bubble page to fetch recipe, travel, finance, or product data directly from the browser using a domain-locked public App ID.
- **Dynamic API explorer and internal tools**: Combine `search_apis`, `describe_api`, and `call_api` to build internal operations dashboards or dynamic data enrichment tools in Bubble.
- **Batch URL scraping into Bubble Data Types**: Submit a batch of URLs in one `extract_url` call (or use `manage_websets` for large async jobs beyond Bubble's 30-second SSA timeout) and iterate over the results in a Bubble Backend Workflow.

## Quick Start and Installation

### 1. Configure Plugin Keys in Bubble

In the Bubble **Plugins** tab for ApiClay:

- **ApiClay API Key** (Private, required): Paste your server-side API key from [ApiClay Dashboard (API Keys)](https://apiclay.com/dashboard/keys). Used only by Server-Side Actions.
- **ApiClay Proxy Host**, **ApiClay Proxy Username**, **ApiClay Proxy Password** (Private, optional): Store your own proxy credentials once if you want `call_api` or `extract_url` to route through your own proxy when `use_own_proxy` is enabled. Credentials are kept encrypted on Bubble's backend and are only attached when no conflicting proxy host is set in `proxy_config_json`.

### 2. Configure a Client App for Browser Calls (Optional)

1. Create a Web Client App at [ApiClay Dashboard (Client Apps)](https://apiclay.com/dashboard/client-apps).
2. Add your exact Bubble HTTPS origins (for example `https://yourapp.bubbleapps.io` and `https://www.yourdomain.com`; no wildcards and no `localhost`).
3. Assign a Permission Group containing only the vendor routes and HTTP methods your Bubble page needs.
4. Drop the **ApiClay Client App** element onto a page and set `app_id` to your public `app_...` ID.

## Configuration and Working Examples

### Search and Inspect APIs (Free)

```js
import { searchApis } from "./actions/search_apis.js";
import { describeApi } from "./actions/describe_api.js";

const catalog = await searchApis(
  { query: "recipe", limit: 10 },
  { keys: { "ApiClay API Key": process.env.APICLAY_API_KEY } }
);

const spec = await describeApi(
  { vendor: "recipeapi" },
  { keys: { "ApiClay API Key": process.env.APICLAY_API_KEY } }
);
```

### Call Any Marketplace Route (`call_api`)

```js
import { callApi } from "./actions/call_api.js";

const res = await callApi(
  {
    vendor: "recipeapi",
    path: "search",
    method: "GET",
    params_json: '{"q":"paneer"}',
    extract_path: "data.top.name",
    request_id: "bubble-step-101",
  },
  { keys: { "ApiClay API Key": process.env.APICLAY_API_KEY } }
);
```

### Extract One URL or a Batch of URLs (`extract_url`)

```js
import { extractUrl } from "./actions/extract_url.js";

// Single URL (GET)
const page = await extractUrl(
  {
    url: "https://example.com/article",
    output_mode: "markdown",
    render_mode: "auto",
    html_selector: "article",
    proxy_config_json: '{"apiclay":"residential","country":"US","cap_bytes":2000000}',
  },
  { keys: { "ApiClay API Key": process.env.APICLAY_API_KEY } }
);

// Batch URLs (POST NDJSON)
const batch = await extractUrl(
  {
    urls_json: '["https://example.com/1","https://example.com/2"]',
    output_mode: "page_json",
    render_mode: "static",
    proxy_config_json: '{"apiclay":"datacenter"}',
  },
  { keys: { "ApiClay API Key": process.env.APICLAY_API_KEY } }
);
```

For `extract_url`, leaving `proxy_config_json` blank automatically uses ApiClay's US residential proxy default (`{"apiclay":"residential","country":"US","cap_bytes":2000000}`), or set `use_own_proxy: true` to use your saved private proxy keys. If the answer is a file, `extract_url` returns it like `call_api` does: `is_binary: true`, `content_type`, and `file_base64`. The `extract_cost` return value reports the `X-ApiClay-Extract-Cost` header when returned by the gateway. For slow JavaScript scrapes or large batches that may exceed Bubble's 30-second SSA timeout, set `async_mode: true` on `call_api` or create a Webset via `manage_websets`.

For `call_api`, non-text responses such as `screenshot`, `screenshot_full`, `pdf`, or binary vendor files are returned safely with `is_binary: true`, `content_type`, and `file_base64` (capped at 2 MiB inline to stay safely within Bubble's 6 MB Lambda SSA payload ceiling, never corrupted by UTF-8 decoding). All SSA HTTP requests enforce a 25-second timeout so Bubble workflows receive structured `REQUEST_TIMEOUT` results rather than silent 30-second SSA kills. Sending a non-empty `body_json` with `GET` or `HEAD` returns a clear validation error instead of silently dropping the body.

For `manage_monitors`, pass `operation: "update"` with `active: true` or `active: false` (leaving `payload_json` empty) to pause or resume a monitor without overwriting its schedule, target, or webhook settings. With `payload_json`, write only the parts you change (for example `{"name":"New name"}`); every other part, and the webhook signing secret, stays as it is. For `manage_websets`, `export_csv` and `export_jsonl` return a temporary presigned download URL in `export_url` (or `retry_after` seconds while the export is preparing), and Unix-second `*_at` timestamps in account, monitor, and webset metadata are converted to ISO 8601 strings automatically.

For `create_client_app`, `add_client_app`, and `update_client_app`, `web_origins_json` and `remove_web_origins_json` accept either a JSON array or a simple newline/comma-separated list of HTTPS origins.

### Provision and Manage Client Apps from Bubble Workflows

```js
import { createClientApp } from "./actions/create_client_app.js";
import { updateClientApp } from "./actions/update_client_app.js";
import { callClientApp } from "./actions/call_client_app.js";

const ctx = { keys: { "ApiClay API Key": process.env.APICLAY_API_KEY } };

const app = await createClientApp(
  {
    name: "Bubble Storefront",
    platform: "web",
    routes_json: '[{"vendor":"recipeapi","method":"GET","path":"search"}]',
    web_origins_json: '["https://yourapp.bubbleapps.io"]',
  },
  ctx
);

const testCall = await callClientApp(
  {
    app_id: app.app_id,
    vendor: "recipeapi",
    path: "search",
    method: "GET",
    query_json: '{"q":"paneer"}',
  },
  ctx
);

await updateClientApp({ app_id: app.app_id, paused: false, spend_alert_credits_per_day: 5 }, ctx);
```

## Security and Privacy

- **Private vs. public credentials**: `ApiClay API Key` is declared as a Bubble `private` key in `plugin.json` and read only inside Server-Side Actions. Passing a public `app_...` ID into the private key slot is rejected, and passing a secret `apiclay_*` key into `apiclay_client_app` is refused with a `SECURITY ERROR`.
- **Client App route enforcement**: ApiClay Client Apps can call permitted vendor APIs only. Direct `/v1/api/apiclay/extract` calls must run through the server-side `extract_url` SSA with your private API key. The browser element's `extract_url` action rejects `apiclay/*` platform routes and requires a permitted vendor wrapper route.
- **Strict input validation**: Vendor names, route paths, custom headers, and JSON paths are validated against path traversal (`..`, `%2e`, `%2f`), header spoofing (`authorization`, `host`, CRLF characters), and prototype pollution (`__proto__`, `constructor`, `prototype`).

## FAQ

**When should I use a Server-Side Action vs. the `apiclay_client_app` element in Bubble?**
Use Server-Side Actions (`call_api`, `extract_url`, `search_apis`, `describe_api`) for backend workflows, direct `/v1/api/apiclay/extract` web scraping, or workflows that write directly to your Bubble database. Use `apiclay_client_app` on frontend pages for fast read-heavy lookups without consuming server-side workflow units.

**Do `search_apis` and `describe_api` cost ApiClay credits?**
No. Both actions call ApiClay's `/v1/catalog/*` REST endpoints (`GET /v1/catalog/search` and `GET /v1/catalog/<vendor>`), which are free and never call upstream vendor APIs.

**Do I need to fill in `proxy_config_json` for `extract_url`?**
No. If you leave `proxy_config_json` blank, `extract_url` defaults to ApiClay's US residential proxy (`{"apiclay":"residential","country":"US","cap_bytes":2000000}`). You can override it with another ApiClay pool JSON or enable `use_own_proxy` after saving your private own-proxy keys in the Bubble Plugins tab.

**Does the plugin work in both Bubble `version-test` and `live` environments?**
Yes. For Server-Side Actions, configure your private `ApiClay API Key` for both Dev and Live in the Plugins tab. For `apiclay_client_app`, register both your `https://yourapp.bubbleapps.io` origin and your custom `https://www.yourdomain.com` origin in ApiClay Dashboard.

**How are `401`, `402`, `403`, and `429` errors handled?**
Server-Side Actions return structured fields (`ok: false`, `error_code`, `error_message`) so Bubble workflows can branch cleanly without crashing. `call_api` distinguishes ApiClay account errors (where ApiClay returns matching `code` and `error` fields, such as `AUTH_FAILED` or `INSUFFICIENT_BALANCE`) from upstream vendor API `401`/`402`/`403` errors so upstream errors are never misreported as ApiClay key or balance problems. The browser element maps `INSUFFICIENT_BALANCE` to "Service temporarily unavailable." and triggers the `error_occurred` event.

## Local Development and Testing

Install dependencies and run the test suite:

```bash
npm install
npm test
```

Or run tests directly with Node:

```bash
node --test ./test/*.test.js
```

### Paste the Code into Bubble's Plugin Editor

Bubble's code boxes take one complete function and cannot import files. Build those functions from `actions/` with:

```bash
npm run build
```

Then copy from `dist/` (change `actions/` and build again, never edit `dist/`):

| File in `dist/` | Where it goes in the plugin editor |
|---|---|
| `html_header.html` | **Shared** tab, **HTML header**. Loads the ApiClay web SDK (`@apiclay/web` 1.0.3) for the page element. |
| `server_actions/<name>.js` | The code box of the server-side action with that name. Set **Bubble plugin API version** to 4. |
| `elements/apiclay_client_app/initialize.js` and `update.js` | The element's `initialize` and `update` code boxes. |
| `elements/apiclay_client_app/call_route.js` and `extract_url.js` | The code boxes of the element's two actions. |

Create the fields, return values, states, and events with the names listed in `plugin.json`.

## Resources and License

- Maintainer: **ApiClay Team**
- Support Email: [hello@apiclay.com](mailto:hello@apiclay.com)
- Plugin Privacy Policy: [PRIVACY.md](PRIVACY.md)
- Website: [https://apiclay.com](https://apiclay.com)
- API Marketplace: [https://apiclay.com/discover](https://apiclay.com/discover)
- API Keys: [https://apiclay.com/dashboard/keys](https://apiclay.com/dashboard/keys)
- Client Apps: [https://apiclay.com/dashboard/client-apps](https://apiclay.com/dashboard/client-apps)
- LLM & Agent Docs: [https://apiclay.com/llms.txt](https://apiclay.com/llms.txt)
- Platform Privacy Policy: [https://apiclay.com/privacy](https://apiclay.com/privacy)
- Terms of Service: [https://apiclay.com/terms](https://apiclay.com/terms)
- Contact & Support: [https://apiclay.com/contact](https://apiclay.com/contact)

Licensed under the MIT License ([LICENSE](LICENSE)).
