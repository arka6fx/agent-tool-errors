/**
 * Stops an agent making the same call again and again. One guard per turn (or per run):
 * the same call with nothing changed in between gets a note instead of running.
 */
export type Call = {
    tool: string;
    args?: unknown;
    /** The call changes something (sends, creates, deletes). Default false: a read. */
    write?: boolean;
    /** The call checks on a running job, so asking again can answer differently. */
    poll?: boolean;
};
export type Verdict = {
    run: true;
} | {
    run: false;
    /** Give this to the model in place of a result. */
    note: string;
    /** True once, at the refusal limit: offer no more tools and let the model answer. */
    stop: boolean;
};
export type GuardOptions = {
    /** Refusals before `stop`. Default 3. */
    refusalLimit?: number;
    /** Extra runs allowed for a `poll` call. Default 4. */
    polls?: number;
};
/** JSON with object keys sorted, so argument order doesn't make a new call. */
export declare function canonical(value: unknown): string;
export declare class RepeatGuard {
    #private;
    constructor(options?: GuardOptions);
    /** Ask before running a call. */
    check(call: Call): Verdict;
    /**
     * Tell the guard how a call went. A write that worked lets earlier reads run again.
     * `retry: true` (say, `retryable(error, { write })`) allows one more identical call.
     */
    record(call: Call, outcome: {
        ok: boolean;
        retry?: boolean;
    }): void;
}
