import assert from "node:assert/strict"
import { test } from "node:test"

import { classify, messageOf } from "../src/index.ts"

const CASES: Array<[unknown, string]> = [
  [{ error: { status: "PERMISSION_DENIED", message: "The caller cannot do that" } }, "forbidden"],
  [{ error: { status: "RESOURCE_EXHAUSTED", message: "Resource has been exhausted" } }, "rate_limit"],
  ["DEADLINE_EXCEEDED", "timeout"],
  [{ code: "UNAVAILABLE", message: "try later" }, "server"],
  [Object.assign(new Error("read failed"), { code: "ECONNRESET" }), "connection"],
  ["channel_not_found", "not_found"],
  ["Unknown tool: search_x", "not_found"],
  ["ZodError: invalid_type expected string, received number", "bad_args"],
  ["data must have required property 'title'", "bad_args"],
  ["MCP error -32602: Invalid params", "bad_args"],
  ["`to` is required", "bad_args"],
  [{ status: 422, message: "Validation Failed" }, "bad_args"],
  ["request_too_large", "too_large"],
  ["context_length_exceeded", "too_large"],
  ["getaddrinfo EAI_AGAIN api.example.com", "connection"],
  ["write EPIPE", "connection"],
  ["upstream connect error or disconnect/reset before headers", "connection"],
  ["socket disconnected", "connection"],
  ["Overloaded", "server"],
  ["GitHub API: 503", "server"],
  ["Bad credentials", "login"],
  ["Could not connect to server", "connection"],
  ["The user aborted a request.", "timeout"],
]

for (const [input, kind] of CASES) {
  test(`${JSON.stringify(messageOf(input)).slice(0, 70)} is ${kind}`, () => {
    assert.equal(classify(input), kind)
  })
}

test("an everyday \"unavailable\" is not a server error", () => {
  assert.equal(classify("This content is unavailable"), "other")
  assert.equal(classify("Authorization is required"), "login")
})
