/**
 * Bubble Server-Side Action: create_api
 * Calls ApiClay's `/v1/apis` REST endpoint (`POST https://api.apiclay.com/v1/apis`).
 * Creates a new API listing in your ApiClay account with explicit required `status`
 * (`"public"` or `"private"`) and boolean `is_active` (`true` = Publish, `false` = Draft).
 */

import { callBridgeRest, parseOptionalJson } from "./shared.js";

export async function createApi(properties = {}, context = {}) {
  try {
    const payload = parseOptionalJson(properties.payload_json, "payload_json");
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new TypeError("payload_json must be a JSON object describing the API listing");
    }

    const rawStatus = properties.status !== undefined && properties.status !== null && String(properties.status).trim() !== ""
      ? String(properties.status).trim()
      : typeof payload.status === "string" && payload.status.trim() !== ""
        ? payload.status.trim()
        : "";

    const hasExplicitActive =
      properties.is_active !== undefined && properties.is_active !== null && properties.is_active !== "";
    const hasPayloadActive =
      payload.is_active !== undefined && payload.is_active !== null && payload.is_active !== "";
    const rawActiveVal = hasExplicitActive ? properties.is_active : hasPayloadActive ? payload.is_active : undefined;
    let activeVal;
    if (rawActiveVal !== undefined) {
      if (typeof rawActiveVal === "boolean") {
        activeVal = rawActiveVal;
      } else if (typeof rawActiveVal === "string" && rawActiveVal.trim().toLowerCase() === "true") {
        activeVal = true;
      } else if (typeof rawActiveVal === "string" && rawActiveVal.trim().toLowerCase() === "false") {
        activeVal = false;
      } else {
        throw new TypeError("is_active must be a boolean (true to publish, false for draft)");
      }
    }

    const body = { ...payload };
    if (rawStatus) body.status = rawStatus;
    if (activeVal !== undefined) body.is_active = activeVal;
    const res = await callBridgeRest({
      context,
      method: "POST",
      path: "/v1/apis",
      body,
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        username: "",
        result_json: res.data ? JSON.stringify(res.data) : "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const data = res.data && typeof res.data === "object" ? res.data : {};
    const merged = {
      ...(rawStatus ? { status: rawStatus } : {}),
      ...(activeVal !== undefined ? { is_active: activeVal } : {}),
      ...data,
    };
    return {
      ok: true,
      status: res.status,
      username: String(merged.username || merged.company?.username || ""),
      result_json: JSON.stringify(merged),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      username: "",
      result_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to create ApiClay API listing",
    };
  }
}

export default createApi;
