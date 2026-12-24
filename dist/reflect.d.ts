/**
 * Reflect, then retry: after a failure the agent caused, ask the model what it will change,
 * let the call run only if it did change, and give up after a fixed number of tries.
 */
import { type Call } from "./guard.ts";
import { type ExplainOptions } from "./index.ts";
export type ReflectOptions = {
    /** Retries before `stop`: 0 to 2, default 2. Anything higher is 2. */
    maxRetries?: number;
};
export type Reflection = {
    /** `reflect`: give the model the note and take its next call. `stop`: no more tries. */
    action: "reflect" | "stop";
    note: string;
};
export type ReflectVerdict = {
    action: "run";
} | {
    action: "refuse";
    note: string;
} | {
    action: "stop";
    note: string;
};
/** Make one per thing the model is trying to do: the count covers every tool it tries. */
export declare class ReflectGuard {
    #private;
    constructor(options?: ReflectOptions);
    /**
     * Tell it about a failed call. Null when the agent didn't cause the failure: there is
     * nothing to reflect on, so handle it with `retryDelay` or tell the person.
     */
    failed(call: Call, error: unknown, options?: Pick<ExplainOptions, "type">): Reflection | null;
    /**
     * Ask before running a call. Until something has failed, every call runs. After that each
     * one asked about uses up a retry, refused or not, so the loop always ends.
     */
    check(call: Call): ReflectVerdict;
}
