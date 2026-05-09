# AI Workflow Rules

## Approach

Build ProxyMaze incrementally, chapter by chapter, following the spec in `ProxyMaze26_Challenge.md`. Context files define what to build and the current state of progress. Implement strictly against the contract — do not infer or invent behavior. The evaluation is black-box HTTP only, so API contract correctness is the only thing that matters. No UI, no auth, no persistence.

## Scoping Rules

- Work on one chapter or tightly coupled chapter group at a time
- Prefer small, verifiable increments — implement, then curl-test before moving on
- Do not combine route handling and background service logic in the same step
- Do not add features not required by the spec (no rate limiting, no auth, no UI)

## When to Split Work

Split an implementation step if it combines:

- Route handler changes AND monitor loop / alert engine changes
- Multiple unrelated endpoint groups (e.g. alerts and webhooks in one step)
- Behavior that requires the full monitor loop to be running to verify

If a change cannot be curl-tested in isolation, the scope is too broad — split it.

## Handling Missing Requirements

- Do not invent behavior not defined in the spec or context files
- If a requirement is ambiguous, resolve it in `progress-tracker.md` (Open Questions) before implementing
- The spec (`ProxyMaze26_Challenge.md`) is the source of truth — context files may not contradict it

## Protected Files

Do not modify the following unless explicitly instructed:

- `ProxyMaze26_Challenge.md` — source of truth spec; read-only
- `context/*.md` — update when relevant, never delete sections

## Keeping Docs in Sync

Update the relevant context file whenever implementation changes:

- System architecture or module boundaries changed → update `architecture.md`
- New code conventions established → update `code-standards.md`
- Chapter completed or open question resolved → update `progress-tracker.md`

## Before Moving to the Next Chapter

1. The chapter's endpoint(s) respond correctly to curl tests with exact status codes and JSON shapes
2. No invariant defined in `architecture.md` was violated
3. `progress-tracker.md` has the chapter marked as completed
4. TypeScript compiles without errors (`npx tsc --noEmit`)
