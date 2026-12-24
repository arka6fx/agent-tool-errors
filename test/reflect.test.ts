import assert from "node:assert/strict"
import { test } from "node:test"

import { ReflectGuard, type Call, type ReflectOptions } from "../src/index.ts"

const bad: Call = { tool: "send", args: { to: "sam", subject: "hi" }, write: true }
const fixed: Call = { ...bad, args: { to: "sam@example.com", subject: "hi" } }
const invalid = { status: 422, message: "to is not an address" }

test("an agent failure asks what will change, without quoting the error", () => {
  const said = new ReflectGuard().failed(bad, invalid)
  assert.equal(said?.action, "reflect")
  assert.match(said?.note ?? "", /what you will change/)
  assert.doesNotMatch(said?.note ?? "", /address/)
})

test("an unchanged retry is refused, whatever the key order; a changed one runs", () => {
  const guard = new ReflectGuard()
  assert.equal(guard.check(bad).action, "run")
  guard.failed(bad, invalid)
  assert.equal(guard.check({ ...bad, args: { subject: "hi", to: "sam" } }).action, "refuse")
  assert.equal(guard.check(fixed).action, "run")
})

test("going back to an earlier failed call is refused", () => {
  const guard = new ReflectGuard()
  guard.failed(bad, invalid)
  guard.failed(fixed, invalid)
  assert.equal(guard.check(bad).action, "refuse")
})

test("stop once the cap is reached", () => {
  const guard = new ReflectGuard()
  guard.failed(bad, invalid)
  assert.equal(guard.check(fixed).action, "run")
  guard.failed(fixed, invalid)
  assert.equal(guard.check({ tool: "draft" }).action, "run")
  assert.equal(guard.failed({ tool: "draft" }, "Unknown tool: draft")?.action, "stop")
  assert.equal(guard.check({ tool: "other" }).action, "stop")
})

test("refusals count, so repeating an unchanged call ends too", () => {
  const guard = new ReflectGuard()
  guard.failed(bad, invalid)
  const actions = [1, 2, 3].map(() => guard.check(bad).action)
  assert.deepEqual(actions, ["refuse", "refuse", "stop"])
})

test("no option raises or removes the cap", () => {
  const retries = (options?: ReflectOptions) => {
    const guard = new ReflectGuard(options)
    guard.failed(bad, invalid)
    let n = 0
    while (n < 10 && guard.check({ tool: "send", args: n }).action === "run") n++
    return n
  }
  for (const maxRetries of [undefined, 3, 100, Infinity, -1, NaN]) {
    assert.equal(retries({ maxRetries }), 2, String(maxRetries))
  }
  assert.equal(retries(), 2)
  assert.equal(retries({ maxRetries: 1 }), 1)
  assert.equal(retries({ maxRetries: 0 }), 0)
})

test("a failure the agent didn't cause is left alone", () => {
  const guard = new ReflectGuard()
  assert.equal(guard.failed(bad, { status: 503 }), null)
  assert.equal(guard.failed(bad, "missing_scope"), null)
  assert.equal(guard.check(bad).action, "run")
})

test("a partly done call asks to check first", () => {
  const said = new ReflectGuard().failed(bad, { status: 503 }, { type: "partly_done" })
  assert.match(said?.note ?? "", /Check what changed first/)
})
