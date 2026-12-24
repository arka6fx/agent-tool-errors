import assert from "node:assert/strict"
import { test } from "node:test"

import { KINDS, explain, type FailureKind } from "../src/index.ts"

const who = (error: unknown) => {
  const { cause, type } = explain(error)
  return [cause, type]
}

test("an unknown tool is agent / wrong_tool", () => {
  for (const error of [
    "Unknown tool: send_mail",
    "MCP error -32602: Unknown tool: send_mail",
    "Tool 'search' not found",
    "Tool list_events does not exist",
    "no such tool",
  ]) {
    assert.deepEqual(who(error), ["agent", "wrong_tool"], error)
  }
})

test("a validation error is agent / wrong_argument", () => {
  for (const error of [
    "1 validation error for SendEmail\nto\n  Field required",
    { status: 422, message: "nope" },
    "The file does not exist",
    "the tool file was not found",
  ]) {
    assert.deepEqual(who(error), ["agent", "wrong_argument"])
  }
})

test("a 503 is environment, with no type", () => {
  assert.deepEqual(who({ status: 503 }), ["environment", null])
})

test("limits and unknowns are environment; connect, pay and allow are the user's", () => {
  assert.deepEqual(who("429 Too Many Requests"), ["environment", null])
  assert.deepEqual(who("something odd happened"), ["environment", null])
  for (const error of ["No connected account", { status: 402 }, "missing_scope", "403 Forbidden"]) {
    assert.deepEqual(who(error), ["user", null])
  }
})

test("every kind has a cause", () => {
  const samples: Record<FailureKind, unknown> = {
    not_connected: "not connected",
    login: { status: 401 },
    scope: "missing_scope",
    quota: "daily limit exceeded",
    plan: { status: 402 },
    rate_limit: { status: 429 },
    too_large: { status: 413 },
    bad_args: { status: 422 },
    not_found: { status: 404 },
    forbidden: { status: 403 },
    bad_request: { status: 400 },
    timeout: { status: 408 },
    server: { status: 500 },
    connection: "ECONNRESET",
    other: "odd",
  }
  for (const kind of Object.keys(KINDS) as FailureKind[]) {
    const info = explain(samples[kind])
    assert.equal(info.kind, kind)
    assert.ok(["user", "agent", "environment"].includes(info.cause), kind)
    assert.equal(info.type === null, info.cause !== "agent", kind)
  }
})

test("the caller supplies partly_done and unintended_action", () => {
  for (const type of ["partly_done", "unintended_action"] as const) {
    const info = explain({ status: 503 }, { type })
    assert.deepEqual([info.kind, info.cause, info.type], ["server", "agent", type])
  }
})
