/**
 * Bubble Server-Side Action: search_apis
 * Calls ApiClay's `/v1/catalog/search` REST endpoint (`GET https://api.apiclay.com/v1/catalog/search`).
 * Free; returns the exact same catalog data as `apiclay_search_apis` and calls no vendor API.
 */

import { callBridgeRest } from "./shared.js";

export async function searchApis(properties = {}, context = {}) {
  try {
    const query = {};
    if (properties.query !== undefined && properties.query !== null && String(properties.query).trim() !== "") {
      query.q = String(properties.query).trim();
    }
    if (properties.category !== undefined && properties.category !== null && String(properties.category).trim() !== "") {
      query.category = String(properties.category).trim();
    }
    if (properties.datasource_type !== undefined && properties.datasource_type !== null && String(properties.datasource_type).trim() !== "") {
      query.datasource_type = String(properties.datasource_type).trim();
    }
    if (properties.limit !== undefined && properties.limit !== null && properties.limit !== "") {
      if (typeof properties.limit === "boolean") {
        throw new TypeError("limit must be a positive integer");
      }
      const n = Number(properties.limit);
      if (!Number.isInteger(n) || n < 1) {
        throw new TypeError("limit must be a positive integer");
      }
      query.limit = n;
    }

    const res = await callBridgeRest({
      context,
      method: "GET",
      path: "/v1/catalog/search",
      query,
    });
    if (!res.ok) {
      return {
        ok: false,
        count: 0,
        results_json: "[]",
        vendors: [],
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const results = Array.isArray(res.data?.results) ? res.data.results : [];
    const vendors = results
      .map((item) => item?.vendor || item?.username)
      .filter((v) => typeof v === "string" && v.length > 0);

    return {
      ok: true,
      count: Number.isFinite(Number(res.data?.count)) ? Number(res.data.count) : results.length,
      results_json: JSON.stringify(results),
      vendors,
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      count: 0,
      results_json: "[]",
      vendors: [],
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to search ApiClay catalog",
    };
  }
}

export default searchApis;
