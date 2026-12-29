/**
 * Bubble Server-Side Action: pricing_catalog
 * Calls ApiClay's `/v1/pricing/catalog` REST endpoint (`GET https://api.apiclay.com/v1/pricing/catalog`).
 * Free; returns live proxy pools, supported countries, per-GB pricing, and browser/CAPTCHA fees.
 */

import { callBridgeRest } from "./shared.js";

export async function pricingCatalog(_properties = {}, context = {}) {
  try {
    const res = await callBridgeRest({
      context,
      method: "GET",
      path: "/v1/pricing/catalog",
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        catalog_json: "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    return {
      ok: true,
      status: res.status,
      catalog_json: typeof res.data === "string" ? res.data : JSON.stringify(res.data || {}),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      catalog_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to fetch ApiClay pricing catalog",
    };
  }
}

export default pricingCatalog;
