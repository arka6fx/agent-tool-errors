import assert from "node:assert/strict"
import { test } from "node:test"

import { classify, statusOf } from "../src/index.ts"

test("statusOf finds the status where HTTP libraries put it", () => {
  assert.equal(statusOf({ message: "Request failed", response: { status: 429 } }), 429)
  assert.equal(statusOf({ $metadata: { httpStatusCode: 503 } }), 503)
  assert.equal(statusOf({ error: { code: 403, status: "PERMISSION_DENIED" } }), 403)
  assert.equal(statusOf({ error: { code: 404, errors: [] } }), 404)
  assert.equal(statusOf(new Error("x", { cause: { statusCode: 502 } })), 502)
})

test("statusOf does not read an API's own error number as a status", () => {
  assert.equal(statusOf({ error: { code: 506, message: "Duplicate post" } }), null)
  assert.equal(statusOf({ code: 190, status: "x" }), null)
  assert.equal(statusOf(new DOMException("stopped", "AbortError")), null)
})

const CASES: Array<[unknown, string]> = [
  ["getaddrinfo ENOTFOUND api.example.com", "connection"],
  ["ResourceNotFoundException: table", "not_found"],
  ["Text must be at most 500 characters", "other"],
  ["Imported 503 rows, then stopped", "other"],
  ["Could not read /items/401/notes", "other"],
  ["Skipped msg-404-a", "other"],
  ["503: upstream", "server"],
  ["Error code: 500 - {}", "server"],
  [new Error("Request failed with status code 502"), "server"],
  ["HTTP 503", "server"],
  ["Request failed: 503", "server"],
  ["got status 401.", "login"],
  [{ status: 500, message: "user not found in cache" }, "server"],
  [{ status: 504, message: "Gateway Timeout" }, "timeout"],
  [{ message: "Request failed", response: { status: 429 } }, "rate_limit"],
]

for (const [input, kind] of CASES) {
  test(`${JSON.stringify(input instanceof Error ? input.message : input)} is ${kind}`, () => {
    assert.equal(classify(input), kind)
  })
}
