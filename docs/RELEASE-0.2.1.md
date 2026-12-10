# FlowKit 0.2.1 — simpler execution

## Changes
- Quick tools and templates open directly in an input/settings/results view. Edit workflow opens the original visual editor; Simple view returns to the simplified screen.
- Output text and tables are visible immediately, images have inline previews, and individual outputs have clearly labeled downloads. Errors and zero-result runs are explicit.
- Small deterministic text operations and basic input/output nodes execute directly without a worker. Other nodes use a worker readiness handshake and timeout. If worker startup fails, bounded small tasks can use the same processor directly. User-supplied regular expressions always require an isolated worker. Processing failures are not silently retried.
- Results no longer depend on successful IndexedDB history writes. Changing input clears prior output. No new dependencies or workflow schema changes.
- The Content Security Policy is unchanged: no unsafe-eval, no eval calls, no dynamic Function constructors. The reported warning could originate outside the app; its exact source has not been reproduced.

## Running
Stop the old server, extract the new package, enter FlowKit, and run `npm run preview`. Open http://localhost:4173. If an old service-worker cache remains, click Update available or use `PORT=4174 npm run preview` to try a fresh origin. A new port has separate local workflow storage; keep a backup and import it if needed. No need to weaken CSP or delete saved data.

## Verification
- `npm run lint`: passed.
- `npm run test`: 54/54 passed, including new runner tests (simulated blocked workers, worker handshake, output, errors and zero-result branches). Build passed.
- Browser suite: attempted; Chromium navigation failed with `net::ERR_BLOCKED_BY_ADMINISTRATOR`. The UI and browser-specific processors remain unverified in a real browser; user-reported failure is not confirmed resolved. Browser test suite updated for the simple views.
