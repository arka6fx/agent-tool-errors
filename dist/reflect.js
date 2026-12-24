/**
 * Reflect, then retry: after a failure the agent caused, ask the model what it will change,
 * let the call run only if it did change, and give up after a fixed number of tries.
 */
import { canonical } from "./guard.js";
import { explain } from "./index.js";
/** Retries after the first agent failure. No option raises it. */
const CAP = 2;
const ASK = "Before you try again, say what you will change. The same call will be refused.";
const CHECK_FIRST = "Check what changed first, so nothing is done twice.";
const NOTES = {
    wrong_tool: "There is no such tool. Pick one you were given.",
    wrong_argument: "The call was wrong.",
    partly_done: `Only part of this was done. ${CHECK_FIRST}`,
    unintended_action: `This did something that wasn't intended. ${CHECK_FIRST}`,
};
const UNCHANGED = "This is a call that already failed, unchanged, so it was not run. Change the tool or the arguments.";
const STOP = "No more retries. Don't call it again: tell the person what you tried and what went wrong.";
const keyOf = ({ tool, args }) => canonical([tool, args ?? null]);
/** Make one per thing the model is trying to do: the count covers every tool it tries. */
export class ReflectGuard {
    #left;
    #failed = new Set();
    constructor(options = {}) {
        const asked = Math.floor(options.maxRetries ?? CAP);
        this.#left = asked >= 0 ? Math.min(asked, CAP) : CAP;
    }
    /**
     * Tell it about a failed call. Null when the agent didn't cause the failure: there is
     * nothing to reflect on, so handle it with `retryDelay` or tell the person.
     */
    failed(call, error, options = {}) {
        const { cause, type, hint } = explain(error, options);
        if (cause !== "agent" || type === null)
            return null;
        this.#failed.add(keyOf(call));
        if (this.#left === 0)
            return { action: "stop", note: STOP };
        // The kind's own hint says more about a bad argument than one line of ours can.
        const what = type === "wrong_argument" ? `${NOTES[type]} ${hint}` : NOTES[type];
        return { action: "reflect", note: `${what} ${ASK}` };
    }
    /**
     * Ask before running a call. Until something has failed, every call runs. After that each
     * one asked about uses up a retry, refused or not, so the loop always ends.
     */
    check(call) {
        if (this.#failed.size === 0)
            return { action: "run" };
        if (this.#left === 0)
            return { action: "stop", note: STOP };
        this.#left--;
        return this.#failed.has(keyOf(call)) ? { action: "refuse", note: UNCHANGED } : { action: "run" };
    }
}
