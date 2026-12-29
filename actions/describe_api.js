/**
 * Bubble Server-Side Action: describe_api
 * Calls ApiClay's `/v1/catalog/<vendor>` REST endpoint (`GET https://api.apiclay.com/v1/catalog/<vendor>`).
 * Free; returns public routes, parameters, delivery hints, and pricing without private values.
 */

import { callBridgeRest, validateVendor } from "./shared.js";

export async function describeApi(properties = {}, context = {}) {
  try {
    const vendor = validateVendor(properties.vendor);
    const res = await callBridgeRest({
      context,
      method: "GET",
      path: `/v1/catalog/${vendor}`,
    });

    if (!res.ok) {
      return {
        ok: false,
        vendor,
        title: "",
        call_path_prefix: "",
        routes_json: "[]",
        raw_json: "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const data = res.data || {};
    const routes = Array.isArray(data.routes) ? data.routes : [];
    return {
      ok: true,
      vendor: String(data.vendor || vendor),
      title: String(data.title || ""),
      call_path_prefix: String(data.call_path_prefix || `/v1/api/${vendor}`),
      routes_json: JSON.stringify(routes),
      raw_json: JSON.stringify(data),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      vendor: String(properties?.vendor || ""),
      title: "",
      call_path_prefix: "",
      routes_json: "[]",
      raw_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to describe ApiClay API",
    };
  }
}

export default describeApi;
