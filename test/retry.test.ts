import assert from "node:assert/strict"
import { test } from "node:test"

import { explain, mayHaveRun, retryDelay, retryable } from "../src/index.ts"

const write = true
const mid = () => 0.5

test("a read is retried after a passing failure, with growing waits", () => {
  const error = { status: 503, message: "Service Unavailable" }
  assert.equal(retryDelay(error, { random: mid }), 1000)
  assert.equal(retryDelay(error, { attempt: 2, random: mid }), 2000)
  assert.equal(retryDelay(error, { attempt: 3, random: mid }), null)
})

test("a write that may have run is never retried", () => {
  for (const error of [
    new DOMException("timed out", "TimeoutError"),
    { status: 502, message: "Bad Gateway" },
    "socket hang up",
  ]) {
    assert.equal(mayHaveRun(error), true)
    assert.equal(retryDelay(error, { write }), null)
    assert.equal(retryable(error, { write }), false)
    assert.match(explain(error, { write }).hint, /Don't run it again/)
  }
})

test("a write refused with a 429 is safe to try again", () => {
  assert.equal(retryDelay({ status: 429, message: "slow down" }, { write, random: mid }), 1000)
})

test("a write with a rate limit and no 429 answer is not retried", () => {
  assert.equal(retryDelay("rate limit reached", { write }), null)
  assert.equal(retryDelay("rate limit reached", { random: mid }), 1000)
})

test("the app's own wait is used, and a long one ends the retries", () => {
  assert.equal(retryDelay({ status: 429, retryAfter: 4 }), 4000)
  assert.equal(retryDelay({ status: 429, retryAfter: 600 }), null)
  assert.equal(retryDelay({ status: 429, retryAfter: 600 }, { maxWaitMs: 900_000 }), 600_000)
})

test("what won't pass by itself is not retried", () => {
  assert.equal(retryDelay("invalid_grant"), null)
  assert.equal(retryDelay("429 dailyLimitExceeded"), null)
})

test("explain without options is unchanged for reads", () => {
  assert.equal(explain("timed out").retry, "soon")
})
