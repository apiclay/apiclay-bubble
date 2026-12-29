/**
 * Bubble Server-Side Action: account_status
 * Calls ApiClay's `/v1/account/status` REST endpoint (`GET https://api.apiclay.com/v1/account/status`).
 * Free; returns live credit balance, timezone, 30-day totals, and up to 7 days of daily spend.
 */

import { callBridgeRest, withIsoDates } from "./shared.js";

const MAX_DAYS = 7;

export async function accountStatus(properties = {}, context = {}) {
  try {
    const query = {};
    if (properties.tz && String(properties.tz).trim()) {
      query.tz = String(properties.tz).trim();
    }
    if (properties.days !== undefined && properties.days !== null && properties.days !== "") {
      if (typeof properties.days === "boolean") {
        throw new TypeError(`Number of days must be an integer from 1 to ${MAX_DAYS}`);
      }
      const d = Number(properties.days);
      if (!Number.isInteger(d) || d < 1 || d > MAX_DAYS) {
        throw new TypeError(`Number of days must be an integer from 1 to ${MAX_DAYS}`);
      }
      query.days = d;
    } else {
      query.days = MAX_DAYS;
    }
    if (properties.start_date !== undefined && properties.start_date !== null && String(properties.start_date).trim() !== "") {
      const rawStart = String(properties.start_date).trim();
      const m = /^(\d{4}-\d{2}-\d{2})(?:$|[T ])/.exec(rawStart);
      if (!m) {
        throw new TypeError("Start date must look like 2026-12-01");
      }
      query.start_date = m[1];
    }
    if (properties.include_analytics !== undefined && properties.include_analytics !== null && properties.include_analytics !== "") {
      query.include_analytics = properties.include_analytics === true || properties.include_analytics === "true" ? "true" : "false";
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
        timezone: "",
        data_json: "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const rawData = res.data && typeof res.data === "object" ? res.data : {};
    const data = withIsoDates(rawData);
    const bal = Number(data.balance ?? data.credits ?? 0);
    return {
      ok: true,
      status: res.status,
      balance: Number.isFinite(bal) ? bal : 0,
      timezone: String(data.timezone || ""),
      data_json: JSON.stringify(data),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      balance: 0,
      timezone: "",
      data_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to fetch ApiClay account status",
    };
  }
}

export default accountStatus;
