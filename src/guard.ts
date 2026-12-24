/**
 * Stops an agent making the same call again and again. One guard per turn (or per run):
 * the same call with nothing changed in between gets a note instead of running.
 */

export type Call = {
  tool: string
  args?: unknown
  /** The call changes something (sends, creates, deletes). Default false: a read. */
  write?: boolean
  /** The call checks on a running job, so asking again can answer differently. */
  poll?: boolean
}

export type Verdict =
  | { run: true }
  | {
      run: false
      /** Give this to the model in place of a result. */
      note: string
      /** True once, at the refusal limit: offer no more tools and let the model answer. */
      stop: boolean
    }

export type GuardOptions = {
  /** Refusals before `stop`. Default 3. */
  refusalLimit?: number
  /** Extra runs allowed for a `poll` call. Default 4. */
  polls?: number
}

const ANSWERED =
  "You already made this exact call and its result is above. Don't repeat it: answer from what you have, or ask for the missing piece differently."
const FAILED =
  "You already made this exact call and it failed; the error above says why. Change the arguments or use another tool, or tell the person what went wrong."

/** JSON with object keys sorted, so argument order doesn't make a new call. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  )
}

type Seen = { failed: boolean; again: boolean; retried: boolean; polls: number }

export class RepeatGuard {
  #limit: number
  #polls: number
  /** Moves on after every change, so an earlier read may run again. */
  #epoch = 0
  #refusals = 0
  #seen = new Map<string, Seen>()
  /** The key each call was checked under: a write may move the epoch before it is recorded. */
  #checked = new WeakMap<Call, string>()

  constructor(options: GuardOptions = {}) {
    this.#limit = options.refusalLimit ?? 3
    this.#polls = options.polls ?? 4
  }

  #key({ tool, args, write }: Call): string {
    return canonical([write ? null : this.#epoch, tool, args ?? null])
  }

  /** Ask before running a call. */
  check(call: Call): Verdict {
    const key = this.#key(call)
    this.#checked.set(call, key)
    const seen = this.#seen.get(key)
    if (!seen) {
      this.#seen.set(key, { failed: false, again: false, retried: false, polls: 0 })
      return { run: true }
    }
    if (seen.again) {
      seen.again = false
      seen.retried = true
      return { run: true }
    }
    if (call.poll && !call.write && seen.polls < this.#polls) {
      seen.polls++
      return { run: true }
    }
    this.#refusals++
    return { run: false, note: seen.failed ? FAILED : ANSWERED, stop: this.#refusals === this.#limit }
  }

  /**
   * Tell the guard how a call went. A write that worked lets earlier reads run again.
   * `retry: true` (say, `retryable(error, { write })`) allows one more identical call.
   */
  record(call: Call, outcome: { ok: boolean; retry?: boolean }): void {
    const seen = this.#seen.get(this.#checked.get(call) ?? this.#key(call))
    if (seen) {
      seen.failed = !outcome.ok
      seen.again = !outcome.ok && outcome.retry === true && !seen.retried
    }
    if (outcome.ok && call.write) this.#epoch++
  }
}
