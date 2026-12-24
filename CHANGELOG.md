# Changelog

## Unreleased

### Added

- `explain()` returns `cause` (`user`, `agent` or `environment`) and, for agent causes, `type`.
- `ReflectGuard`: after an agent failure, asks what will change, refuses an unchanged retry and
  stops after at most 2 retries.

## 0.2.0

### Added

- `plan` kind: the app needs a paid plan, more credit or more storage. Never retried.
- `retryDelay(error, { write, attempt })`: how long to wait, or `null` when you shouldn't try again.
- `{ write: true }` on `explain` and `retryable`: a write that may have run is never retried.
- `retryAfterMs(error)`: the wait the app asked for, from headers, fields or the text.
- `mayHaveRun(error)` and `signedOut(error)`.
- `RepeatGuard`: stops the same call being made again with nothing changed.

### Fixed

- Installing from GitHub gave a package Node could not import. It now ships JavaScript and types.
- A per-minute "quota exceeded" was read as a daily quota.
- DNS failures (`ENOTFOUND`) were read as `not_found`.
- Numbers in ids, paths and counts were read as statuses ("at most 500 characters" was `server`).
- A status under `response`, `error` or `cause` was missed.
- Missed sign-in, scope, validation, size and connection errors, gRPC-style codes and
  `snake_case` codes such as `channel_not_found`.
- A 401 that names a missing scope was `login`; it is `scope`.

### Changed

- `FailureKind` has a new member, `plan`. A `switch` that must cover every kind needs it.
- An answer with a 5xx status is `server` (or `timeout`) even when its text says "not found".
