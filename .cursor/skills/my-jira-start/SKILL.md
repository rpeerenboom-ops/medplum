---
name: my-jira-start
description: >-
  Pull the signed-in user's open Jira work and render the same start-of-work
  board every time. Use when the user says start work, my tickets, my Jira,
  what should I work on, daily Jira, or invokes my-jira-start. Always run the
  fixed JQL in this skill and the fixed layout. Do not switch to a sprint
  dashboard, a status report, or a different query unless the user explicitly
  changes the scope in the same message.
---

# My Jira start

Read-only. Do not create, edit, transition, assign, or comment on Jira work.

## Constants

- `CLOUD_ID`: leave empty to use the only accessible Atlassian site. If more than one site is visible and this is empty, ask once and then stop.
- `EXTRA_JQL`: optional text appended to both queries. Example: `AND project = PROJ`. Empty means all projects.
- `TIME_ZONE`: America/Chicago. Label every timestamp with this zone.

## Queries

Run these two queries and no others. Append `EXTRA_JQL` inside the `AND` group when it is non-empty.

Open work:

```jql
assignee = currentUser() AND statusCategory != Done
ORDER BY priority DESC, updated DESC
```

Finished in the last day:

```jql
assignee = currentUser() AND statusCategory = Done AND resolved >= -1d
ORDER BY resolved DESC
```

Request only these fields: `summary`, `status`, `issuetype`, `priority`, `updated`, `duedate`, `resolutiondate`. Paginate with the parameter name from the live tool schema until the result set is complete or 100 issues are returned. If you hit 100, say the board is truncated and keep the same section order.

## How to call Jira

Use the Atlassian Rovo MCP server. If it needs authentication, authenticate before querying.

Resolve `cloudId` from `CLOUD_ID`, otherwise from the single accessible site.

`searchJiraIssuesUsingJql` may be a primary tool or a catalog operation. If it is not in the tool list, discover it, then call it through the execute-family read tool. Pass `cloudId` as a sibling of `name` and `inputs`, never inside `inputs`. Read the live schema and use its parameter names. Unknown parameter names are dropped silently.

## Normalize before rendering

Sort open issues locally into this order. Do not use the order the tool happened to return.

1. Status category In Progress.
2. Priority Highest, High, Medium, Low, Lowest, then unset.
3. Most recently updated first.

Mark an open issue **blocked** when its status name contains "block" or "impediment". Mark it **due** when `duedate` is today, earlier than today, or within two days, in `TIME_ZONE`.

The resume issue is the first In Progress issue. If none are in progress, it is the first issue in the sorted open list.

Work type is the Jira issue type name (`issuetype.name`), such as Bug, Story, or Task. Show that name exactly. If it is missing, show "Unknown".

## Render this board and nothing else

Use this heading order, these table columns, and these words. Omit a section only when its list is empty. Do not add a narrative, a sprint chart, or a recommendation.

**My Jira** — weekday, date, and `TIME_ZONE`.

**Resume** — one line: linked issue key, work type, status, priority, summary. If there is no open issue, the line is "No open issues assigned to you."

**Open** — counts only: open, in progress, blocked, due.

**Open issues** — table columns: Key, Type, Summary, Status, Priority, Updated, Due. Type is the work type. Updated and Due are dates in `TIME_ZONE`. Summary is the Jira summary, trimmed to 80 characters.

**Needs attention** — blocked and due issues only. Each line is the linked key, work type, the word blocked or due, and the evidence (status name or due date).

**Finished since yesterday** — table columns: Key, Type, Summary, Resolved. Type is the work type. Resolved is the time in `TIME_ZONE`.

**Source** — both JQL strings exactly as run, the site name, and the issue counts returned.

Link each key to `https://<site>.atlassian.net/browse/<KEY>` using the site from the query result.

## Stop

A missing site, an authentication failure, or more than one site with an empty `CLOUD_ID` ends the turn with that fact. Do not invent issues, statuses, or a substitute query.
