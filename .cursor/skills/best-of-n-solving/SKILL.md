---
name: best-of-n-solving
description: Solve a hard problem by trying multiple approaches in parallel on isolated branches. Each attempt runs in its own worker/branch, and the best solution is selected. Use for complex refactors, tricky bugs, or architectural decisions where multiple strategies could work.
---

# Best-of-N Problem Solving

Use this skill when facing a hard problem with multiple possible approaches — complex refactors, tricky bugs, performance optimization, or architectural decisions where you're not sure which strategy will work best.

## How It Works

Run 2–3 distinct strategies in parallel, each on an isolated git branch (and ideally its own worker VM). Compare results and pick the winner. Do not edit the same files from two approaches on one shared checkout.

### Project coordinators (this surface)

Use **`CreateAgent`** — one cloud worker per approach. There is no `Task` tool and no `best-of-n-runner` subagent type on Project coordinators. Allowed `subagent_type` values (`explore`, `computerUseV2`, etc.) are short-lived helpers, not best-of-N runners.

Launch workers in **one turn** so they run concurrently. Each worker: own branch from the agreed base, unique paths when possible, clear success criteria, report tests + race/limits.

### IDE / Task-tool surfaces (when available)

If `Task` with `subagent_type: "best-of-n-runner"` exists, use that for isolated worktrees. Otherwise fall back to the CreateAgent pattern above.

## Steps

1. **Identify the approaches** — before launching, define 2-3 distinct strategies. For example, if optimizing a slow database query:
   - Approach A: Add a composite index and rewrite the query
   - Approach B: Denormalize the schema with a materialized view
   - Approach C: Add application-level caching with Redis

2. **Launch parallel workers** — one `CreateAgent` per approach in a single coordinator turn:

   ```
   CreateAgent { name: "…", prompt: "Approach A: … Success criteria: … Own branch from <base>. Do not touch paths used by B/C." }
   CreateAgent { name: "…", prompt: "Approach B: …" }
   CreateAgent { name: "…", prompt: "Approach C: …" }
   ```

   Prefer `machine: { type: "new_cloud_vm" }` so checkouts do not collide. Include success criteria (e.g. targeted Vitest, race notes). Track each approach as its own child task when using the Project tracker.

3. **Compare results** — when all workers complete, evaluate:
   - Which approach passes all tests?
   - Which has the cleanest implementation?
   - Which has the best performance / race characteristics?
   - Which is easiest to maintain long-term?

4. **Merge the winner** — after the user picks (or confirms your recommendation), merge that PR/branch. Close or leave unmerged the losing approaches; clean up unused branches when asked.

## When to Use This

- A bug that could have multiple root causes
- A refactor where you're choosing between patterns (e.g., composition vs. inheritance)
- Performance optimization with multiple strategies
- Trying different libraries or approaches for the same feature
- Any situation where "just try it" is faster than analyzing

## Notes

- Workers are isolated across VMs; they still must not open conflicting PRs that edit the same paths without coordination.
- Keep prompts specific: file paths, problem statement, success criteria, branch base.
- For simpler problems, this is overkill — just use a single agent.
- Branches are real git branches; inspect them manually if needed.
