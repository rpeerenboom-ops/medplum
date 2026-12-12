---
name: work-item-program
description: Runs the work-item program for one MP Jira work item by planning the smallest complete unit, implementing that unit test first, and checking the evidence independently. Use when the user names work-item-program or asks to run the work-item program.
disable-model-invocation: true
---

# Work item program

Run this program for one work item key in the MP space. If the key is missing, ask for it and stop.

Read these component files before the phase that uses them, and follow their wording:

- [secrets-and-logging.mdc](secrets-and-logging.mdc)
- [phi-and-test-data.mdc](phi-and-test-data.mdc)
- [work-item-planner.md](work-item-planner.md)
- [work-item-implementer.md](work-item-implementer.md)
- [compliance-validator.md](compliance-validator.md)

Apply the secrets and logging rules and the patient data rules in every phase.

Work in `examples/medplum-provider`. If a file tool cannot open a path under `examples/`, read that path with the shell.

If the work item names a branch, inspect that branch when it exists. If the named branch does not exist, say so and inspect the current checkout.

## Phase 1: Plan

Stay read-only during planning. Do not edit code, create files, or write to Jira.

1. Follow [work-item-planner.md](work-item-planner.md) for the given key.
2. Follow [compliance-validator.md](compliance-validator.md) in preflight mode for the proposed unit.
3. If the planner reports that the work item is already satisfied on main, say so first and stop.
4. If the work item contradicts the code, or asks for a Jira comment instead of a code change, report that and stop for a decision.
5. Present the planner result and the preflight findings, then stop for approval.

After approval, write the approved unit, the planner result, and the preflight findings to `work-notes/<KEY>/plan.md`. Do not put patient names, identifiers, dates of birth, or resource contents in that file. Describe a reported problem by type and position.

## Phase 2: Implement

Start only after the plan is approved and `work-notes/<KEY>/plan.md` exists.

Follow [work-item-implementer.md](work-item-implementer.md) for that one unit. Do not commit, push, or open a pull request.

## Phase 3: Validate

Follow [compliance-validator.md](compliance-validator.md) in postflight mode. Run the checks yourself. Do not accept the implementer's report as evidence.

Return the validator verdict: ship, do not ship, or inconclusive.

- ship: report the verdict and point to `work-notes/<KEY>/validate.md`. Stop. Do not commit, push, open a pull request, or write to Jira unless the user asks.
- do not ship: return to Phase 2 only for the failed checks, still limited to the planned unit, then run Phase 3 again.
- inconclusive: report the missing evidence and stop.

## Stop conditions

Stop and report when the key is missing, the named file cannot be read, the failing test fails for a reason other than the one the work item gives, or the change would touch files outside the approved plan.
