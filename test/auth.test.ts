import assert from "node:assert/strict"
import { test } from "node:test"

import { classify, signedOut } from "../src/index.ts"

const CASES: Array<[unknown, string]> = [
  [{ ok: false, error: "not_authed" }, "login"],
  ["invalid_auth", "login"],
  ["invalid_token", "login"],
  ["jwt expired", "login"],
  ["Your session has expired", "login"],
  ["connection expired", "login"],
  ["ExpiredToken: The provided token has expired.", "login"],
  ["Invalid API key provided", "login"],
  ["Authentication is required", "login"],
  ["Please reconnect your account", "login"],
  ["Connection lost, reconnecting", "connection"],
  [{ status: 401, message: "OAUTH_SCOPE_MISMATCH" }, "scope"],
  ["ACCESS_TOKEN_SCOPE_INSUFFICIENT", "scope"],
  ["403 Request had insufficient authentication scopes.", "scope"],
]

for (const [input, kind] of CASES) {
  test(`${JSON.stringify(input)} is ${kind}`, () => {
    assert.equal(classify(input), kind)
  })
}

test("signedOut is true only for unambiguous signs", () => {
  assert.equal(signedOut({ status: 401, message: "nope" }), true)
  assert.equal(signedOut("invalid_grant: Token has been expired or revoked."), true)
  assert.equal(signedOut("Unauthorized"), false)
  assert.equal(signedOut("The upload session has expired"), false)
  assert.equal(signedOut("invalid_token"), false)
  assert.equal(signedOut({ status: 401, message: "insufficient scope" }), false)
  assert.equal(signedOut("503 Service Unavailable"), false)
})
