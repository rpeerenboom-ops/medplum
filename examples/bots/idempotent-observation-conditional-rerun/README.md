# Idempotent Observation Bot (Approach B rerun: conditionalCreate)

Subscription Bot that writes Observations keyed by a business identifier using FHIR
**conditional create** (`MedplumClient.createResourceIfNoneExist` → `If-None-Exist`).

Each successful write path also records an `AuditEvent` (type, agent, entity, outcome).
Audit persistence failures are surfaced, not swallowed.

## Why this approach

Duplicate subscription deliveries with the same business identifier should not create
two resources. Conditional create asks the server to create only when no match exists
for the identifier search query.

## Run tests

From this directory (resolves `@medplum/*` via the monorepo root `node_modules`):

```bash
npx vitest run
```

Or from the repo root:

```bash
npx vitest run --config examples/bots/idempotent-observation-conditional-rerun/vite.config.ts examples/bots/idempotent-observation-conditional-rerun
```

## Race-condition limits

- **Sequential retries / redeliveries:** conditional create returns the existing match → one resource (covered by Vitest).
- **Concurrent races:** two in-flight creates that both observe "no match" can both insert before either commit. FHIR does not require uniqueness from `If-None-Exist` alone.
- **Mitigations on a real Medplum server:** serializable conditional-create transactions reduce races; for a hard guarantee, add a unique constraint (or search-parameter uniqueness) on the business identifier.
- **MockClient:** unit tests prove sequential idempotency only; they do not prove concurrent race safety.
- **Stale payload:** conditional create does **not** update fields on redelivery — a later delivery with a different `valueQuantity` keeps the first resource unchanged. Use upsert (Approach C) when redelivery must refresh content.
