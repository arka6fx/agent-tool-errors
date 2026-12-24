/**
 * Sort a tool or app failure into one kind an agent can act on: ask the person to
 * reconnect, retry soon, retry tomorrow, fix its own arguments, or tell the person.
 *
 * The kind is safe to log. The error text often carries the person's data (a file
 * name, an address, a subject line), so log the kind, never the message.
 */
export { RepeatGuard, type Call, type GuardOptions, type Verdict } from "./guard.ts";
export { ReflectGuard, type Reflection, type ReflectOptions, type ReflectVerdict } from "./reflect.ts";
export type FailureKind = "not_connected" | "login" | "scope" | "quota" | "plan" | "rate_limit" | "too_large" | "bad_args" | "not_found" | "forbidden" | "bad_request" | "timeout" | "server" | "connection" | "other";
/** When trying the same call again can work. */
export type Retry = "never" | "soon" | "tomorrow";
export type KindInfo = {
    /** Whether a retry can help, and when. */
    retry: Retry;
    /** Whether the failure is yours to look at (a bug or an outage), not the person's. */
    report: boolean;
    /** A short note for the model on what to do next. */
    hint: string;
};
export declare const KINDS: Record<FailureKind, KindInfo>;
/** The text of a thrown value or an error field, whatever its shape. */
export declare function messageOf(error: unknown): string;
/**
 * The HTTP status carried on the error, when there is one: `status`, `statusCode`,
 * `httpStatus` or `httpStatusCode`, on the error or under `response`, `error`, `cause` or
 * `$metadata`. A numeric `code` counts only in Google's error shape (beside a `status`
 * name or an `errors` list), because other APIs number their own errors in the same range.
 */
export declare function statusOf(error: unknown): number | null;
/**
 * How long the app asked you to wait, in ms, or null when it didn't say. Reads the
 * `Retry-After` header (seconds or a date), `retryAfter` / `retry_after` (seconds),
 * `retryAfterMs`, an exhausted `x-ratelimit-reset`, and "retry after 7 seconds" in the text.
 */
export declare function retryAfterMs(error: unknown, now?: number): number | null;
/**
 * One kind for a failure. The checks run from the most specific to the most general, so
 * "403 insufficient scope" is `scope`, not `forbidden`, and a 429 that names a daily
 * quota is `quota`, not `rate_limit`.
 */
export declare function classify(error: unknown): FailureKind;
/**
 * Whether the failure by itself proves the sign-in is dead (a 401, a refused grant, an
 * expired or revoked token). Use this before marking a connection broken or deleting its
 * tokens: `login` also covers vaguer refusals that can come from one bad call.
 */
export declare function signedOut(error: unknown): boolean;
export type CallOptions = {
    /** The call changes something (sends, creates, deletes, pays). Default false: a read. */
    write?: boolean;
};
/**
 * Whether a failed call may still have happened: no answer (a timeout, a dropped
 * connection) or the app failing part way (a 5xx). Check before repeating a write.
 */
export declare function mayHaveRun(error: unknown): boolean;
/** Who has to change something: the person, the agent, or neither (an outage, a limit). */
export type Cause = "user" | "agent" | "environment";
/** What the agent got wrong. Only the first two can be read from an error. */
export type AgentType = "wrong_tool" | "wrong_argument" | "partly_done" | "unintended_action";
export type ExplainOptions = CallOptions & {
    /** What you found the call did, which no error says. Makes the cause `agent`. */
    type?: "partly_done" | "unintended_action";
};
export type Explanation = KindInfo & {
    kind: FailureKind;
    cause: Cause;
    /** Set when the cause is `agent`, else null. */
    type: AgentType | null;
};
/**
 * The kind with what to do about it, and who has to act. Say `{ write: true }` for a call
 * that changes something: when it may have run, the answer is to check, never to retry.
 */
export declare function explain(error: unknown, options?: ExplainOptions): Explanation;
/** Whether retrying the same call soon can help, and is safe. */
export declare function retryable(error: unknown, options?: CallOptions): boolean;
export type RetryOptions = CallOptions & {
    /** How many tries have failed so far. Default 1. */
    attempt?: number;
    /** Tries in all, the first included. Default 3. */
    maxAttempts?: number;
    /** The longest you will wait, in ms. Default 20 000. */
    maxWaitMs?: number;
    /** For tests. */
    random?: () => number;
};
/**
 * How long to wait before trying the same call again, in ms, or null when you shouldn't:
 * the failure won't pass by itself, a write may have run, the tries are used up, or the
 * app asks for longer than `maxWaitMs` (coming back early only fails again). Uses the
 * app's own wait when it names one, else exponential backoff from 1s with jitter.
 */
export declare function retryDelay(error: unknown, options?: RetryOptions): number | null;
/** Fields that are safe to log: the kind and status, never the error's text. */
export declare function logFields(error: unknown): {
    kind: FailureKind;
    status: number | null;
};
