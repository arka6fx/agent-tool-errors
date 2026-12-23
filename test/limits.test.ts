import assert from "node:assert/strict"
import { test } from "node:test"

import { classify, retryable } from "../src/index.ts"

const CASES: Array<[unknown, string]> = [
  [
    "Quota exceeded for quota metric 'Read requests' and limit 'Read requests per minute'",
    "rate_limit",
  ],
  ["quotaExceeded: limit of 100 per 100 seconds per user", "rate_limit"],
  ["Daily user sending limit exceeded", "quota"],
  ["403 dailyLimitExceeded", "quota"],
  ["403 storageQuotaExceeded: The user has exceeded their storage quota", "plan"],
  ["429 insufficient_quota: You exceeded your current quota, please check your plan and billing details", "plan"],
  [{ status: 402, message: "Payment Required" }, "plan"],
  ["Your credit balance is too low to access this API", "plan"],
  ["This publication does not have an active Pro plan.", "plan"],
  ["Exports require a paid plan", "plan"],
]

for (const [input, kind] of CASES) {
  test(`${JSON.stringify(input).slice(0, 70)} is ${kind}`, () => {
    assert.equal(classify(input), kind)
  })
}

test("a plan problem is not retried", () => {
  assert.equal(retryable("429 insufficient_quota"), false)
})
