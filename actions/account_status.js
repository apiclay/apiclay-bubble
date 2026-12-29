/**
 * Bubble Server-Side Action: account_status
 * Calls ApiClay's `/v1/account/status` REST endpoint (`GET https://api.apiclay.com/v1/account/status`).
 * Free; returns live credit balance, today's spend, and 30-day usage summary.
 */

import { callBridgeRest } from "./shared.js";

export async function accountStatus(properties = {}, context = {}) {
  try {
    const query = {};
    if (properties.tz && String(properties.tz).trim()) {
      query.tz = String(properties.tz).trim();
    }
    if (properties.include_analytics !== undefined && properties.include_analytics !== null && properties.include_analytics !== "") {
      query.include_analytics = properties.include_analytics ? "true" : "false";
    }

    const res = await callBridgeRest({
      context,
      method: "GET",
      path: "/v1/account/status",
      query,
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        balance: 0,
        data_json: "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const data = res.data && typeof res.data === "object" ? res.data : {};
    const bal = Number(data.balance ?? data.credits ?? 0);
    return {
      ok: true,
      status: res.status,
      balance: Number.isFinite(bal) ? bal : 0,
      data_json: JSON.stringify(data),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      balance: 0,
      data_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to fetch ApiClay account status",
    };
  }
}

export default accountStatus;
