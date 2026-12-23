import assert from "node:assert/strict"
import { test } from "node:test"

import { RepeatGuard, type Call } from "../src/index.ts"

const search: Call = { tool: "search", args: { q: "invoices", page: 1 } }
const send: Call = { tool: "send", args: { to: "sam@example.com" }, write: true }

test("the same call twice is refused, whatever the key order", () => {
  const guard = new RepeatGuard()
  assert.equal(guard.check(search).run, true)
  guard.record(search, { ok: true })
  const again = guard.check({ tool: "search", args: { page: 1, q: "invoices" } })
  assert.equal(again.run, false)
  assert.match(again.run ? "" : again.note, /result is above/)
})

test("different arguments or a different tool run", () => {
  const guard = new RepeatGuard()
  guard.check(search)
  assert.equal(guard.check({ ...search, args: { q: "invoices", page: 2 } }).run, true)
  assert.equal(guard.check({ ...search, tool: "list" }).run, true)
})

test("a repeat of a failed call gets the failed note", () => {
  const guard = new RepeatGuard()
  guard.check(search)
  guard.record(search, { ok: false })
  const again = guard.check(search)
  assert.match(again.run ? "" : again.note, /it failed/)
})

test("a read runs again after a write that worked, the same write never", () => {
  const guard = new RepeatGuard()
  guard.check(search)
  guard.record(search, { ok: true })
  assert.equal(guard.check(send).run, true)
  guard.record(send, { ok: true })
  assert.equal(guard.check(search).run, true)
  assert.equal(guard.check(send).run, false)
})

test("a failed write changes nothing for reads", () => {
  const guard = new RepeatGuard()
  guard.check(search)
  guard.check(send)
  guard.record(send, { ok: false })
  assert.equal(guard.check(search).run, false)
})

test("a passing failure allows one more identical call, not two", () => {
  const guard = new RepeatGuard()
  guard.check(search)
  guard.record(search, { ok: false, retry: true })
  assert.equal(guard.check(search).run, true)
  guard.record(search, { ok: false, retry: true })
  assert.equal(guard.check(search).run, false)
})

test("a poll may repeat a few times", () => {
  const guard = new RepeatGuard({ polls: 2 })
  const status: Call = { tool: "export_status", args: { id: "job-1" }, poll: true }
  assert.equal(guard.check(status).run, true)
  assert.equal(guard.check(status).run, true)
  assert.equal(guard.check(status).run, true)
  assert.equal(guard.check(status).run, false)
})

test("stop is true once, at the refusal limit", () => {
  const guard = new RepeatGuard({ refusalLimit: 2 })
  guard.check(search)
  const stops = [1, 2, 3].map(() => {
    const verdict = guard.check(search)
    return !verdict.run && verdict.stop
  })
  assert.deepEqual(stops, [false, true, false])
})

test("a read recorded after a write still marks the read that was checked", () => {
  const guard = new RepeatGuard()
  guard.check(search)
  guard.check(send)
  guard.record(send, { ok: true })
  guard.record(search, { ok: false })
  assert.equal(guard.check(search).run, true)
})
