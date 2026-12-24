# agent-tool-errors

Sort tool and app failures into kinds an AI agent can act on.

When an agent's tool call fails, the model needs to know what to do next: ask the person to reconnect, wait and retry, give up until tomorrow, fix its own arguments, check whether a write happened, or say what went wrong. Raw error text doesn't tell it that, and logging raw error text leaks the person's data. This library turns a thrown value into one of 15 kinds, each with a retry rule and a hint for the model.

No runtime dependencies. Written in TypeScript, shipped as JavaScript with types.

## Install

It is not on npm. Install it from GitHub:

```bash
npm install github:arka6fx/agent-tool-errors
# npm 12 and later block git dependencies unless you allow them:
npm install --allow-git=root github:arka6fx/agent-tool-errors
```

There is no install script: the built `dist/` is committed.

## Example

Save as `example.mjs` and run `node example.mjs`:

```js
import { RepeatGuard, explain, logFields, retryDelay, retryable } from "agent-tool-errors"

const guard = new RepeatGuard()

async function runTool(call, run) {
  const verdict = guard.check(call)
  if (!verdict.run) return { ok: false, hint: verdict.note }

  const { write } = call
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await run()
      guard.record(call, { ok: true })
      return { ok: true, result }
    } catch (error) {
      const wait = retryDelay(error, { write, attempt })
      if (wait !== null) {
        await new Promise((done) => setTimeout(done, wait))
        continue
      }
      guard.record(call, { ok: false, retry: retryable(error, { write }) })
      console.warn("tool failed", logFields(error)) // { kind, status }: never the message
      const { kind, hint } = explain(error, { write })
      return { ok: false, kind, hint } // what the model sees
    }
  }
}

// A read that is rate limited once, then works.
let tries = 0
console.log(
  await runTool({ tool: "list_events" }, async () => {
    if (++tries === 1) throw { status: 429, headers: { "retry-after": "1" } }
    return ["standup"]
  }),
)

// A write that times out: it may have happened, so it is not sent again.
console.log(
  await runTool({ tool: "send_email", args: { to: "sam@example.com" }, write: true }, async () => {
    throw new DOMException("timed out", "TimeoutError")
  }),
)
```

## Kinds

| Kind | Retry | Typical cause |
| --- | --- | --- |
| `not_connected` | never | The app was never connected |
| `login` | never | Expired or revoked sign-in, 401 |
| `scope` | never | The connection lacks a permission |
| `plan` | never | Needs a paid plan, credit or storage; 402 |
| `quota` | tomorrow | A daily quota is used up |
| `rate_limit` | soon | 429, per-minute quotas, Meta Graph throttling codes |
| `too_large` | never | 413, an answer too big to pass |
| `bad_args` | never | Schema or validation errors |
| `not_found` | never | 404, wrong id |
| `forbidden` | never | 403 |
| `bad_request` | never | 400, 422 |
| `timeout` | soon | Timeouts and aborts (check before repeating a write) |
| `server` | soon | 5xx |
| `connection` | soon | Network errors, resets |
| `other` | never | Anything else |

Checks run from the most specific to the most general: "403 insufficient scope" is `scope`, not `forbidden`, and a 429 that names a daily quota is `quota`, not `rate_limit`.

`KINDS[kind].report` is true for the kinds worth an alert (timeouts, outages, unknowns); the rest are the person's setup or input.

The `soon` in this table is for reads. With `{ write: true }`, `timeout`, `server` and `connection` become `never` with a hint to check first, and a rate limit is retried only when the answer was a 429.

## Who has to act

`explain()` also returns a `cause`:

| Cause | Kinds | What has to happen |
| --- | --- | --- |
| `user` | `not_connected`, `login`, `scope`, `plan`, `forbidden` | The person connects, pays or allows |
| `agent` | `bad_args`, `bad_request`, `not_found`, `too_large` | The model changes its call |
| `environment` | `quota`, `rate_limit`, `timeout`, `server`, `connection`, `other` | An outage, a limit or the network |

For an `agent` cause there is also a `type`, otherwise it is `null`:

- `wrong_tool`: the error says the tool is unknown or not found.
- `wrong_argument`: every other agent failure.
- `partly_done`, `unintended_action`: no error says these. You pass them, `explain(error, { type })`, and the cause becomes `agent`. `kind`, `retry` and `hint` still describe the error alone.

This is a best guess from the error. A `not_found` may be an item someone else deleted, a `forbidden` may be the model picking the wrong item, and `other` is `environment` only because nothing shows it is anyone's fault. An unknown tool is recognised from wording such as "unknown tool", "no such tool" or "Tool 'x' not found"; other wording, or an unquoted one-word name ("Tool search not found"), comes out as `wrong_argument`.

## Reflect, then retry

`ReflectGuard` is for `agent` failures. Make one for each thing the model is trying to do.

```js
const reflect = new ReflectGuard()

// Before each call:
const verdict = reflect.check(call) // { action: "run" | "refuse" | "stop", note? }
// After a failed one:
const next = reflect.failed(call, error) // { action: "reflect" | "stop", note }, or null
```

- `failed` returns `null` when the agent didn't cause the failure. Otherwise give the model `note`, which asks what it will change. It never quotes the error.
- `check` refuses a call that already failed, unchanged (same tool and arguments, in any key order). It can't tell whether a change is a sensible one.
- At most 2 retries after the first agent failure. `maxRetries` can lower that (0 or 1), and nothing raises it. Every call checked after that failure counts, refused or not, so the loop always ends.

## API

- `classify(error): FailureKind`
- `explain(error, { write, type }?): { kind, retry, report, hint, cause, type }`
- `retryable(error, { write }?): boolean`: true when retrying soon can help and is safe
- `retryDelay(error, { write, attempt, maxAttempts, maxWaitMs }?): number | null`: ms to wait, or don't retry. Three tries and 20 s by default; a longer wait asked by the app gives `null`
- `retryAfterMs(error): number | null`: the wait the app asked for
- `mayHaveRun(error): boolean`: the call may have happened even though it failed
- `signedOut(error): boolean`: a strict test, for before you drop a stored connection
- `logFields(error): { kind, status }`: safe to log
- `messageOf(error)`, `statusOf(error)`: read common error shapes
- `new RepeatGuard({ refusalLimit, polls }?)`: `check(call)` before a call, `record(call, { ok, retry })` after it, with the same `call` object. Make one per turn
- `new ReflectGuard({ maxRetries }?)`: `check(call)` and `failed(call, error, { type }?)`, see above
- `KINDS`: the table of kinds, to change hints or add your own wording

## What it doesn't do

- It doesn't run, retry or time out your calls. It tells you what to do.
- It reads English error text with patterns. An unfamiliar message is `other`, and a message that quotes someone's words ("a file called Not Found") can be misread. A status on the error object helps.
- It doesn't know whether a call writes; you say so with `{ write: true }`. The default treats it as a read.
- Retrying a write after a 429 assumes the app refused before doing anything. Pass an idempotency key too if the API takes one.
- No kind for conflicts (409) or gone (410); they are `other` unless the text says more.
- `messageOf` and `explain` don't redact anything. Only `logFields` is made to be logged.
- Tested on Node. It uses only standard web APIs, but Workers, Deno and Bun are not tested.

## Tests

```bash
npm install
npm test        # Node 22.18+
npm run build   # after changing src/: commit dist/ with it
```

## License

MIT
