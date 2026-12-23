import assert from "node:assert/strict"
import { test } from "node:test"

import { classify, retryAfterMs } from "../src/index.ts"

const NOW = Date.parse("Wed, 18 Nov 2026 12:00:00 GMT")

const CASES: Array<[unknown, number | null]> = [
  [{ status: 429, headers: { "Retry-After": "7" } }, 7000],
  [{ response: { status: 429, headers: new Headers({ "retry-after": "2" }) } }, 2000],
  [{ headers: { "retry-after": "Wed, 18 Nov 2026 12:00:30 GMT" } }, 30_000],
  [{ headers: { "retry-after-ms": "250" } }, 250],
  [{ retryAfter: 3 }, 3000],
  [{ parameters: { retry_after: 5 } }, 5000],
  [{ data: { retry_after: 0.5 } }, 500],
  [{ headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(NOW / 1000 + 60) } }, 60_000],
  ["429: retry after 7 seconds", 7000],
  ["Rate limited. Please try again in 1.5s", 1500],
  ["Try again in 200ms", 200],
  ["try again in 2 minutes", 120_000],
  ["429 Too Many Requests", null],
  [{ headers: { "retry-after": "soon" } }, null],
  [{ retryAfter: -1 }, null],
]

CASES.forEach(([input, ms], i) => {
  test(`wait ${i} is ${ms}`, () => {
    assert.equal(retryAfterMs(input, NOW), ms)
  })
})

test("a 403 with a spent allowance is a rate limit, not forbidden", () => {
  const error = { status: 403, message: "Forbidden", headers: { "x-ratelimit-remaining": "0" } }
  assert.equal(classify(error), "rate_limit")
  assert.equal(classify({ status: 403, message: "Forbidden" }), "forbidden")
})
