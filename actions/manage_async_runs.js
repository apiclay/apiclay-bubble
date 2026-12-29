/**
 * Bubble Server-Side Action: manage_async_runs
 * Polls, cancels, or approves ApiClay asynchronous runs started with `async_mode: true`.
 * Endpoints:
 *   - GET /v1/api/apiclay/runs/<run_id> (operation: "get" or "poll")
 *   - DELETE /v1/api/apiclay/runs/<run_id> (operation: "cancel")
 *   - POST /v1/api/apiclay/runs/<run_id>/approve (operation: "approve")
 */

import { callBridgeRest, parseOptionalJson, validateBridgeId, validatePathSegment, withIsoDates } from "./shared.js";

export async function manageAsyncRuns(properties = {}, context = {}) {
  try {
    const op = validatePathSegment(String(properties.operation || "get").toLowerCase(), "operation");
    const runId = validateBridgeId(properties.run_id, "run_id");

    let method = "GET";
    let path = `/v1/api/apiclay/runs/${runId}`;
    let query;
    let body;

    if (op === "get" || op === "poll") {
      method = "GET";
      path = `/v1/api/apiclay/runs/${runId}`;
    } else if (op === "cancel") {
      method = "DELETE";
      path = `/v1/api/apiclay/runs/${runId}`;
      if (properties.only_approving === true || properties.only_approving === "true") {
        query = { only_approving: "true" };
      }
    } else if (op === "approve") {
      method = "POST";
      path = `/v1/api/apiclay/runs/${runId}/approve`;
      const payload = parseOptionalJson(properties.payload_json, "Approval payload (JSON)");
      if (payload !== null) {
        if (typeof payload !== "object" || Array.isArray(payload)) {
          throw new TypeError("Approval payload (JSON) must be a JSON object");
        }
        body = payload;
      }
    } else {
      throw new TypeError(`Unsupported async run operation "${op}". Expected get, poll, cancel, or approve.`);
    }

    const res = await callBridgeRest({ context, method, path, query, body });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        run_id: runId,
        run_status: "",
        done: false,
        result_json: res.data ? JSON.stringify(res.data) : "{}",
        error_code: res.error_code,
        error_message: res.error_message,
      };
    }

    const formatted = res.data && typeof res.data === "object" ? withIsoDates(res.data) : res.data;
    const runStatus = String(formatted?.status || formatted?.run?.status || "");
    const done = Boolean(formatted?.done);
    return {
      ok: true,
      status: res.status,
      run_id: String(formatted?.run_id || runId),
      run_status: runStatus,
      done,
      result_json: JSON.stringify(formatted || {}),
      error_code: "",
      error_message: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      run_id: String(properties?.run_id || ""),
      run_status: "",
      done: false,
      result_json: "{}",
      error_code: "INVALID_INPUT",
      error_message: err?.message || "Failed to execute async run operation",
    };
  }
}

export default manageAsyncRuns;
