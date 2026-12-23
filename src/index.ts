/**
 * Sort a tool or app failure into one kind an agent can act on: ask the person to
 * reconnect, retry soon, retry tomorrow, fix its own arguments, or tell the person.
 *
 * The kind is safe to log. The error text often carries the person's data (a file
 * name, an address, a subject line), so log the kind, never the message.
 */

export type FailureKind =
  | "not_connected"
  | "login"
  | "scope"
  | "quota"
  | "plan"
  | "rate_limit"
  | "too_large"
  | "bad_args"
  | "not_found"
  | "forbidden"
  | "bad_request"
  | "timeout"
  | "server"
  | "connection"
  | "other"

/** When trying the same call again can work. */
export type Retry = "never" | "soon" | "tomorrow"

export type KindInfo = {
  /** Whether a retry can help, and when. */
  retry: Retry
  /** Whether the failure is yours to look at (a bug or an outage), not the person's. */
  report: boolean
  /** A short note for the model on what to do next. */
  hint: string
}

export const KINDS: Record<FailureKind, KindInfo> = {
  not_connected: {
    retry: "never",
    report: false,
    hint: "The app isn't connected. Ask the person to connect it, then try again.",
  },
  login: {
    retry: "never",
    report: false,
    hint: "The app's sign-in has expired or was revoked. Ask the person to reconnect it.",
  },
  scope: {
    retry: "never",
    report: false,
    hint: "The connection lacks a permission this call needs. Ask the person to reconnect and allow it.",
  },
  quota: {
    retry: "tomorrow",
    report: false,
    hint: "The app's daily quota is used up. Retrying today will fail again; say when it resets.",
  },
  plan: {
    retry: "never",
    report: false,
    hint: "The app needs a paid plan or more credit for this. Tell the person; reconnecting won't help.",
  },
  rate_limit: {
    retry: "soon",
    report: false,
    hint: "The app is rate limiting. Wait a little, then try once more.",
  },
  too_large: {
    retry: "never",
    report: false,
    hint: "The request or answer is too large. Ask for less (a smaller page, fewer items).",
  },
  bad_args: {
    retry: "never",
    report: false,
    hint: "The app rejected the arguments. Check the tool's schema and fix the call.",
  },
  not_found: {
    retry: "never",
    report: false,
    hint: "The item doesn't exist or isn't visible to this account. Check the id.",
  },
  forbidden: {
    retry: "never",
    report: false,
    hint: "This account isn't allowed to do that. Tell the person.",
  },
  bad_request: {
    retry: "never",
    report: false,
    hint: "The app refused the request as invalid. Change the request, don't repeat it.",
  },
  timeout: {
    retry: "soon",
    report: true,
    hint: "The call timed out. It may or may not have happened: check before repeating a write.",
  },
  server: {
    retry: "soon",
    report: true,
    hint: "The app had a server error. Try once more, then tell the person.",
  },
  connection: {
    retry: "soon",
    report: true,
    hint: "The app couldn't be reached. Try once more, then tell the person.",
  },
  other: {
    retry: "never",
    report: true,
    hint: "The call failed. Tell the person what you tried.",
  },
}

/** The text of a thrown value or an error field, whatever its shape. */
export function messageOf(error: unknown): string {
  if (error == null) return ""
  if (typeof error === "string") return error
  if (error instanceof Error) {
    const cause = error.cause === undefined ? "" : ` ${messageOf(error.cause)}`
    return `${error.name}: ${error.message}${cause}`
  }
  if (typeof error === "object") {
    const record = error as Record<string, unknown>
    for (const key of ["message", "error", "detail", "error_description"]) {
      const value = record[key]
      if (value != null && value !== error) return messageOf(value)
    }
    try {
      return JSON.stringify(error)
    } catch {
      return String(error)
    }
  }
  return String(error)
}

/** A property of an object, or undefined for anything else. */
function field(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined
}

/** The error, then the places HTTP libraries tuck the response and the upstream error. */
function layers(error: unknown): unknown[] {
  return [error, ...["response", "error", "cause", "$metadata"].map((key) => field(error, key))]
}

const isStatus = (value: unknown, from: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= from && value <= 599

/**
 * The HTTP status carried on the error, when there is one: `status`, `statusCode`,
 * `httpStatus` or `httpStatusCode`, on the error or under `response`, `error`, `cause` or
 * `$metadata`. A numeric `code` counts only in Google's error shape (beside a `status`
 * name or an `errors` list), because other APIs number their own errors in the same range.
 */
export function statusOf(error: unknown): number | null {
  for (const layer of layers(error)) {
    for (const key of ["status", "statusCode", "httpStatus", "httpStatusCode"]) {
      const value = field(layer, key)
      if (isStatus(value, 100)) return value
    }
    const code = field(layer, "code")
    const googleShape =
      typeof field(layer, "status") === "string" || Array.isArray(field(layer, "errors"))
    if (googleShape && isStatus(code, 400)) return code
  }
  return null
}

/** Symbolic codes ("PERMISSION_DENIED", "ECONNRESET"), which messageOf leaves out. */
function codesOf(error: unknown): string {
  const codes: string[] = []
  for (const layer of layers(error)) {
    for (const key of ["code", "status"]) {
      const value = field(layer, key)
      if (typeof value === "string" && /^[A-Za-z][\w.-]{2,60}$/.test(value)) codes.push(value)
    }
  }
  return codes.join(" ")
}

// A number in the text is a status only when it stands alone: not part of an id, a path,
// an address or a decimal (/items/401/, msg-404-a, 2.429).
const bare = (codes: string) => String.raw`(?<![\w./-])(?:${codes})(?![\w/-]|\.\w)`

// Meta's Graph API throttling codes: (#4) app, (#17) user, (#341) application limit.
const GRAPH_THROTTLED = /\(#(?:4|17|341)\)/
// Limits that last the day (Google, YouTube and others): retrying soon only fails again.
const DAILY_QUOTA =
  /daily[ _]?(?:\w+[ _]){0,2}(?:limit|quota|cap\b)|quota[ _]?exceeded|exceeded your quota|uploadlimitexceeded/
// The same words for a limit that lifts in seconds: "quota exceeded … per minute".
const SHORT_WINDOW = /per[ _]?(?:user[ _]per[ _])?(?:\d+[ _])?(?:second|minute)/
// The account's money or plan, which no amount of waiting fixes.
const PLAN =
  /storage[ _]?quota|insufficient storage|insufficient[_ ](?:quota|credits?)|exceeded your current quota|plan and billing|credit balance is too low|payment required|upgrade your plan|requires? a (?:paid|pro|premium|higher) plan|does not have an active [\w ]{0,20}plan|upgrade[^\n]{0,60}to (?:access|use) this/
// Signs of a dead sign-in that can't mean anything else (see signedOut).
const LOGIN_DEAD = new RegExp(
  [
    bare("401"),
    "http_401",
    "invalid[^\\n]?grant",
    String.raw`(?:token|credentials?|jwt)[_ ]?(?:has |have |was |is )?(?:been )?(?:expired|revoked)`,
    "expired[_ ]?token",
    "access (?:was |has been )?revoked",
  ].join("|"),
)
// Also a refused login, but vaguer: enough to ask for a reconnect, not to drop a connection.
const LOGIN = new RegExp(
  [
    LOGIN_DEAD.source,
    "unauthori[sz]ed",
    "unauthenticated",
    "bad credentials",
    // Also said of upload and checkout sessions, so never proof on its own.
    "(?:session|connection)[_ ]?(?:has |was |is )?(?:been )?(?:expired|revoked)",
    "invalid[_ ]?token",
    "invalid_auth",
    "not_authed",
    "invalid[_ ]api[_ ]?key",
    "incorrect api key",
    "api key (?:not valid|is invalid|expired)",
    "re-?authenticat",
    "(?:authentication|authorization|login) (?:is )?required",
    "please (?:reconnect|sign in again|log in again)",
    String.raw`reconnect (?:your|the|this) (?:\w+ )?(?:account|app|integration)`,
  ].join("|"),
)
const SCOPE =
  /insufficient[a-z _]*scope|scope_insufficient|scope_mismatch|scope does not match|missing_scope|required scope|insufficientpermissions/
const NOT_CONNECTED = /not connected|no connected account|no connection found/
const RATE = new RegExp(
  `rate[ _-]?limit|resource[ _]exhausted|${bare("429")}|too many requests|slow down`,
)
const TOO_LARGE = new RegExp(
  `${bare("413")}|payload too large|entity too large|content too large|(?:file|request|response|message)(?: is)? too large|request_too_large|context_length_exceeded|maximum context length`,
)
const BAD_ARGS = new RegExp(
  [
    "invalid[ _-]?(?:params?\\b|parameter|argument|type\\b|value\\b|enum)",
    "-32602",
    "validation ?(?:errors?|failed)",
    "zoderror",
    "field required",
    "input should be",
    "extra inputs are not permitted",
    "must have required property",
    "missing required",
    "required (?:parameter|argument|field|property)",
    String.raw`(?:parameter|argument|field|property|['"\x60][\w.]+['"\x60])[^\n]{0,30}is required`,
    String.raw`expected \w+, received`,
    "is too long",
    "must be one of",
  ].join("|"),
)
// ENOTFOUND is a DNS failure, not a missing item.
const NOT_FOUND = new RegExp(
  `${bare("404")}|(?<!\\be)not[ _]?found|does not exist|no such|unknown tool`,
)
const BAD_REQUEST = new RegExp(
  `${bare("400|422")}|bad request|malformed|unable to parse|not supported`,
)
const FORBIDDEN = new RegExp(
  `${bare("403")}|forbidden|permission[ _]denied|access[ _]denied|not allowed`,
)
const TIMEOUT = /timed? ?out|timeout|deadline[ _]exceeded|(?:request|operation)(?: was)? aborted|aborted a request/
// A 5xx number needs something that marks it as a status ("503: …", "HTTP 503",
// "status code 502"): on its own it is as likely a count ("at most 500 characters").
const SERVER = new RegExp(
  String.raw`^\W*5\d\d\b|(?:status(?: code)?|http(?:\/[\d.]+)?|error(?: code)?|code|api|returned|replied|responded(?: with)?|failed(?: with)?)\W{0,4}5\d\d\b|internal[ _](?:server[ _])?error|server[ _]error|service[ _]unavailable|temporarily unavailable|^unavailable\b|overloaded|bad gateway`,
)
const CONNECTION =
  /connection (?:error|lost|reset|refused|closed)|econnreset|econnrefused|econnaborted|enotfound|eai_again|epipe|ehostunreach|enetunreach|fetch failed|socket (?:hang up|disconnected|closed)|disconnect\/reset|other side closed|could not resolve host|could not connect|network ?error/

const BY_STATUS: Record<number, FailureKind> = {
  401: "login",
  403: "forbidden",
  404: "not_found",
  408: "timeout",
  413: "too_large",
  422: "bad_args",
  429: "rate_limit",
}

/**
 * One kind for a failure. The checks run from the most specific to the most general, so
 * "403 insufficient scope" is `scope`, not `forbidden`, and a 429 that names a daily
 * quota is `quota`, not `rate_limit`.
 */
export function classify(error: unknown): FailureKind {
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return "timeout"
  }
  const low = `${messageOf(error)} ${codesOf(error)}`.toLowerCase().trim()
  if (NOT_CONNECTED.test(low)) return "not_connected"
  if (SCOPE.test(low)) return "scope"
  // Before the limits: "insufficient_quota" arrives as a 429 and never lifts by itself.
  if (PLAN.test(low) || statusOf(error) === 402) return "plan"
  const daily = DAILY_QUOTA.test(low)
  if (daily && !SHORT_WINDOW.test(low)) return "quota"
  if (daily || RATE.test(low) || GRAPH_THROTTLED.test(low)) return "rate_limit"
  if (TOO_LARGE.test(low)) return "too_large"
  // Before the argument checks: "authentication is required" is not about an argument.
  if (LOGIN.test(low)) return "login"
  if (BAD_ARGS.test(low)) return "bad_args"
  const status = statusOf(error)
  if (status !== null && BY_STATUS[status]) return BY_STATUS[status]
  // A 5xx answer is the app's failure, whatever words its body uses.
  if (status !== null && status >= 500) return TIMEOUT.test(low) ? "timeout" : "server"
  if (NOT_FOUND.test(low)) return "not_found"
  if (FORBIDDEN.test(low)) return "forbidden"
  if (BAD_REQUEST.test(low) || status === 400) return "bad_request"
  if (TIMEOUT.test(low)) return "timeout"
  if (SERVER.test(low) || /\bunavailable\b/i.test(codesOf(error))) return "server"
  if (CONNECTION.test(low)) return "connection"
  return "other"
}

/**
 * Whether the failure by itself proves the sign-in is dead (a 401, a refused grant, an
 * expired or revoked token). Use this before marking a connection broken or deleting its
 * tokens: `login` also covers vaguer refusals that can come from one bad call.
 */
export function signedOut(error: unknown): boolean {
  if (classify(error) !== "login") return false
  return statusOf(error) === 401 || LOGIN_DEAD.test(messageOf(error).toLowerCase())
}

/** The kind with what to do about it. */
export function explain(error: unknown): KindInfo & { kind: FailureKind } {
  const kind = classify(error)
  return { kind, ...KINDS[kind] }
}

/** Whether retrying soon can help. */
export function retryable(error: unknown): boolean {
  return KINDS[classify(error)].retry === "soon"
}

/** Fields that are safe to log: the kind and status, never the error's text. */
export function logFields(error: unknown): { kind: FailureKind; status: number | null } {
  return { kind: classify(error), status: statusOf(error) }
}
