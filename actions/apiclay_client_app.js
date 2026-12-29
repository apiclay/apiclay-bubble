/**
 * Bubble Client-Side Element: apiclay_client_app
 *
 * Powered by `@apiclay/web` using ONLY a public Web Client App ID (`app_...`).
 * NEVER accepts or stores secret `apiclay_*` API keys in visitor browsers.
 */

import {
  DEFAULT_BASE_URL,
  extractByPath,
  parseOptionalJson,
  validateBaseUrl,
  validateMethod,
  validatePublicAppId,
  validateRoute,
} from "./shared.js";

function publish(instance, key, value) {
  if (typeof instance?.publishState === "function") {
    instance.publishState(key, value);
  }
}

function trigger(instance, eventName) {
  if (typeof instance?.triggerEvent === "function") {
    instance.triggerEvent(eventName);
  }
}

function formatClientError(err) {
  const code = err?.code || "API_ERROR";
  if (code === "INSUFFICIENT_BALANCE" || code === "APP_PAUSED" || code === "ACCOUNT_INACTIVE") {
    return { code, message: "Service temporarily unavailable." };
  }
  if (code === "RATE_LIMIT_REACHED") {
    return { code, message: "Too many requests. Please wait a moment and try again." };
  }
  if (code === "ORIGIN_NOT_ALLOWED") {
    return {
      code,
      message:
        "This Bubble app origin is not registered for this Client App. Add your exact HTTPS origin at https://apiclay.com/dashboard/client-apps.",
    };
  }
  return { code, message: err?.message || "ApiClay client call failed." };
}

function ensureClient(instance, context) {
  if (instance.data?.client) return instance.data.client;
  if (context?.client) {
    instance.data.client = context.client;
    return context.client;
  }
  throw new Error("ApiClay Client App element requires an @apiclay/web ApiClayClient instance");
}

/**
 * Bubble element `initialize(instance, context)` lifecycle hook.
 */
export function initialize(instance, context = {}) {
  instance.data = instance.data || {};
  instance.data.initialized = false;
  instance.data.activeAppId = "";
  instance.data.client = context?.client || null;
  publish(instance, "is_loading", false);
  publish(instance, "status", "idle");
  publish(instance, "data_json", "");
  publish(instance, "items_json", "[]");
  publish(instance, "error_code", "");
  publish(instance, "error_message", "");
}

/**
 * Bubble element `update(instance, properties, context)` lifecycle hook.
 */
export async function update(instance, properties = {}, context = {}) {
  instance.data = instance.data || {};
  try {
    const cleanAppId = validatePublicAppId(properties.app_id);
    const baseUrl = validateBaseUrl(
      context?.keys?.["ApiClay Base URL"] || properties.base_url || DEFAULT_BASE_URL,
      Boolean(context?.allowInsecureHttp)
    );
    const client = ensureClient(instance, context);

    if (instance.data.activeAppId !== cleanAppId || !instance.data.initialized) {
      client.start({
        appId: cleanAppId,
        baseUrl,
        appVersion: String(properties.app_version || "1.0.0"),
        storage: context?.storage || "session",
        fetchImpl: context?.fetchImpl || null,
        allowInsecureHttp: Boolean(context?.allowInsecureHttp),
      });
      instance.data.activeAppId = cleanAppId;
      instance.data.initialized = true;
    }

    if (properties.auto_load && properties.route) {
      return await callRoute(
        instance,
        {
          route: properties.route,
          method: properties.method || "GET",
          params_json: properties.params_json,
          items_path: properties.items_path,
        },
        context
      );
    }
    return { ok: true };
  } catch (err) {
    const formatted = formatClientError(err);
    publish(instance, "is_loading", false);
    publish(instance, "status", "error");
    publish(instance, "error_code", formatted.code);
    publish(instance, "error_message", formatted.message);
    trigger(instance, "error_occurred");
    return { ok: false, error: formatted };
  }
}

/**
 * Bubble element action: `call_route`.
 */
export async function callRoute(instance, properties = {}, context = {}) {
  publish(instance, "is_loading", true);
  publish(instance, "status", "loading");
  publish(instance, "error_code", "");
  publish(instance, "error_message", "");

  try {
    if (!instance?.data?.initialized) {
      throw new Error("ApiClay Client App element is not initialized with a valid public app_... ID");
    }
    const client = ensureClient(instance, context);
    const cleanRoute = validateRoute(properties.route);
    const cleanMethod = validateMethod(properties.method || "GET");
    const params = parseOptionalJson(properties.params_json, "params_json") || {};

    const result = await client.call(cleanRoute, params, { method: cleanMethod });
    const dataJson = typeof result === "string" ? result : JSON.stringify(result);

    let items = [];
    if (properties.items_path && result && typeof result === "object") {
      const target = extractByPath(result, properties.items_path);
      items = Array.isArray(target) ? target : target != null ? [target] : [];
    } else if (Array.isArray(result)) {
      items = result;
    } else if (result && typeof result === "object") {
      const candidate = ["items", "results", "data", "records"].find((k) => Array.isArray(result[k]));
      items = candidate ? result[candidate] : [result];
    }

    publish(instance, "data_json", dataJson);
    publish(instance, "items_json", JSON.stringify(items));
    publish(instance, "is_loading", false);
    publish(instance, "status", "ready");
    trigger(instance, "data_loaded");
    return { ok: true, data: result, items };
  } catch (err) {
    const formatted = formatClientError(err);
    publish(instance, "is_loading", false);
    publish(instance, "status", "error");
    publish(instance, "error_code", formatted.code);
    publish(instance, "error_message", formatted.message);
    trigger(instance, "error_occurred");
    return { ok: false, error: formatted };
  }
}

/**
 * Bubble element action: `extract_url` via a configured route on the Client App.
 *
 * Note: The gateway enforces which routes each Client App can call (vendor routes are
 * permitted per the app's permission group; direct `/v1/api/apiclay/extract` calls are
 * evaluated authoritatively by the gateway and typically require the server-side
 * `extract_url` SSA with the private `ApiClay API Key`).
 */
export async function extractUrlClient(instance, properties = {}, context = {}) {
  const rawRoute = String(properties.route || "").trim();
  if (!rawRoute) {
    const formatted = {
      code: "INVALID_INPUT",
      message: "Specify a route (vendor/path) to extract with",
    };
    publish(instance, "status", "error");
    publish(instance, "error_code", formatted.code);
    publish(instance, "error_message", formatted.message);
    trigger(instance, "error_occurred");
    return { ok: false, error: formatted };
  }

  let urls = null;
  try {
    urls = parseOptionalJson(properties.urls_json, "urls_json");
  } catch (err) {
    const formatted = {
      code: "INVALID_INPUT",
      message: err?.message || "urls_json must be a valid JSON array",
    };
    publish(instance, "status", "error");
    publish(instance, "error_code", formatted.code);
    publish(instance, "error_message", formatted.message);
    trigger(instance, "error_occurred");
    return { ok: false, error: formatted };
  }
  const params = Array.isArray(urls) && urls.length > 0 ? { urls } : { url: String(properties.url || "").trim() };
  if (!params.urls && !params.url) {
    const formatted = { code: "INVALID_INPUT", message: "Provide url or urls_json to extract" };
    publish(instance, "status", "error");
    publish(instance, "error_code", formatted.code);
    publish(instance, "error_message", formatted.message);
    trigger(instance, "error_occurred");
    return { ok: false, error: formatted };
  }
  return callRoute(
    instance,
    {
      route: rawRoute,
      method: properties.method || (params.urls ? "POST" : "GET"),
      params_json: JSON.stringify(params),
      items_path: properties.items_path,
    },
    context
  );
}

export function destroy(instance) {
  if (instance?.data?.client && typeof instance.data.client.stop === "function") {
    instance.data.client.stop();
  }
}
