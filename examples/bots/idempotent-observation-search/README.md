# Idempotent Observation Subscription Bot (Approach A)

Search-then-create/update bot for Observation Subscription events that may be
delivered more than once with the same business identifier.

## Behavior

1. Accept a bare `Observation` or a `Bundle` containing one.
2. Read the business identifier (`https://example.com/synthetic/observation-id`).
3. `searchOne('Observation', 'identifier=system|value')`.
4. Create when missing; otherwise update the matched resource in place.

## Race-condition limits

This pattern is **not race-safe under concurrency**:

- Two overlapping handler runs can both observe “no match” and both create.
- No `If-None-Exist`, conditional update, or transactional upsert is used.
- Suitable for **sequential** at-least-once / retry duplicate delivery.
- For concurrent safety, prefer server-side conditional create/upsert or a
  uniqueness constraint on the business identifier.

## Test

From this directory (resolves `@medplum/*` / `vitest` from the monorepo root):

```bash
npx vitest run
```

Or from the repo root:

```bash
npx vitest run --config examples/bots/idempotent-observation-search/vitest.config.ts examples/bots/idempotent-observation-search
```

Synthetic identifiers only (`SYN-…`). No real PHI.
