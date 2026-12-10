---
name: terminology-coding-hygiene
description: Catches hardcoded display strings masquerading as clinical truth—checking that CodeableConcept / Coding logic matches on system + code (LOINC, SNOMED CT, RxNorm) rather than coding[0].display, and handles multiple codings cleanly.
---

# Terminology coding hygiene

## When this applies

Any change that reads, writes, filters, maps, or tests `CodeableConcept`, `Coding`, LOINC, SNOMED CT, or RxNorm values—in app code, UI, bots, server logic, or fixtures.

## Rules

1. **Match on `system` + `code`**, never on `display` (or `text`) as clinical truth.
2. **Do not use `coding[0]`** as “the” code. Scan `coding[]` for the entry whose `system` and `code` match.
3. **Prefer canonical systems** when comparing:
   - LOINC: `http://loinc.org`
   - SNOMED CT: `http://snomed.info/sct`
   - RxNorm: `http://www.nlm.nih.gov/research/umls/rxnorm`
4. **`display` / `text` are for humans only**—render them; never branch, filter, or assert equality on them for clinical meaning.
5. **Tests and fixtures** must include `system` + `code`. Use plainly synthetic displays if needed; do not invent real patient data.
6. **Reuse helpers** from `@medplum/core` when they already implement system+code matching (e.g. coding equality / concept helpers) instead of ad-hoc string compares.

## Checklist

- [ ] No `===` / `includes` / switch on `display` or `text` for clinical decisions
- [ ] No bare `coding[0]` without checking `system` + `code`
- [ ] Multiple codings handled (find matching system+code; ignore unrelated entries)
- [ ] Vitest asserts on `system` + `code`, not display strings as truth

## Bad / good

```ts
// Bad — display is not clinical identity
if (codeable.coding?.[0]?.display === 'Glucose') { ... }

// Good — system + code across all codings
const LOINC = 'http://loinc.org';
const glucose = codeable.coding?.find(
  (c) => c.system === LOINC && c.code === '2339-0'
);
if (glucose) { ... }
```
