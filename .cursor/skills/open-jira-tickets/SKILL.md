---
name: open-jira-tickets
description: Fetch and list the user's unresolved Jira issues assigned to them across all accessible Atlassian sites. Use when the user names this skill or asks to run open-jira-tickets.
disable-model-invocation: true
---
# Open Jira Tickets
Fetch and list the user's unresolved Jira issues assigned to them. Present results in chat only (do not open browser tabs).
## Workflow
1. **Resolve Atlassian cloud sites** with `getAccessibleAtlassianResources` (resource including Jira scopes). Prefer using the site URL or UUID as `cloudId`. When multiple sites are available, run the search for **each** site that includes Jira scopes and present results per site.
2. **Search with Atlassian MCP** `searchJiraIssuesUsingJql` using:
   - JQL: `assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC`
3. **Request fields:** `summary`, `status`, `issuetype`, `priority`, `project`, `updated`
4. Cap at `maxResults: 50` unless the user explicitly asks for more.
## Output format
- Lead with the count of open tickets (total, and per site when more than one site returned results).
- Group by project name (include project key). When listing multiple sites, group under each site first, then by project within that site.
- For each group, use a markdown table with columns: `Key`, `Type`, `Summary`, `Priority`, `Status`.
- Each key must be a markdown link to `{siteUrl}/browse/{KEY}` (example: `https://chloe-fe-demo.atlassian.net/browse/EC-2`).
- If there are no results across all sites, say there are no open tickets assigned to them.
- End with a short offer to pull details for a specific ticket; do not auto-fetch details.
## Notes
- Prefer Atlassian MCP over web scraping or CLI.
- If authentication fails, tell the user to reconnect the Atlassian MCP server in Cursor Settings → Tools & MCP.
- Do not modify any issues unless the user explicitly asks.
