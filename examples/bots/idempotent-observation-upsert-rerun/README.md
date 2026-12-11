# Idempotent Observation upsert bot (Approach C — rerun)

Subscription bot that handles Observation events which may be delivered twice with the same
business identifier. Idempotency uses `MedplumClient.upsertResource` (FHIR conditional update /
upsert with an identifier search query).

## How it works

1. Read the inbound Observation (subscription notification payload).
2. Require a stable business `identifier` (system + value). Prefer
   `https://example.com/synthetic/observation-id`.
3. Call `medplum.upsertResource(observation, { identifier: "system|value" })`.
4. Record an `AuditEvent` for the write; surface audit failures instead of dropping them.

Duplicate delivery with the same identifier resolves to **one** Observation resource id.
A second delivery updates the existing resource in place rather than creating another.

## Race-condition limits

- Prefer upsert over search-then-create. Concurrent search-then-create can both observe "no match"
  and insert duplicates.
- Medplum server `conditionalUpdate` runs in a **serializable** transaction for matched resource
  types, which closes the common create race for a unique identifier query.
- Limits that remain:
  - The search query must uniquely identify the business key. Multiple matches → error.
  - Missing or unstable identifiers defeat idempotency.
  - Upsert **overwrites** the matched resource with the new payload (update-or-create), so a
    late/stale duplicate delivery can replace newer fields unless callers add version/`meta`
    checks.
  - MockClient unit tests prove sequential duplicate delivery; they do not fully simulate
    multi-writer database races under load.
  - Uniqueness is only as strong as the identifier you key on—two different identifiers still
    create two resources.

## Access control

Grant the bot membership an AccessPolicy that allows only Observation (and AuditEvent) create/
update needed for this flow—not broader patient-chart write access.

## Test

Isolated package (not a root workspace member). From this directory:

```bash
cd examples/bots/idempotent-observation-upsert-rerun
npx vitest run
```
