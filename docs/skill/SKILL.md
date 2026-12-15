---
name: standup-zero
description: Write a team's daily standup from Jira using the Standup Zero MCP tools, rank what to fix first, and publish or schedule it in Confluence. Use when asked for a standup, what changed, what is blocked, or to post a standup page.
---

# Standup Zero skill

Use the **Standup Zero** MCP tools (from the Forge app's `rovo:mcp` server) to replace a standup meeting with a short, accurate written summary built only from Jira data.

## Tools

| Tool | Use it to |
|---|---|
| `get-recent-jira-activity` | Get the standup data: issues updated in the last `hours` (default 24) with status changes, epic, blockers and days in status; `stuckIssues`; a ranked `risks` list; the active `sprint`; and `today`. Inputs: `projectKey`, `hours`, `stuckDays`. |
| `list-confluence-spaces` | List spaces the user can publish to. |
| `create-standup-page` | Publish a formatted standup page. Inputs: `spaceKey` (required), `projectKey`, `hours`, `stuckDays`, `notes` (2–3 sentences), `title` (only if asked). |
| `schedule-daily-standup` | Publish automatically every day. Inputs: `projectKey`, `spaceKey`, `hour` (0–23, user's local time), `stuckDays`. |
| `list-daily-standups` | Show schedules and the result of their last run. |
| `cancel-daily-standup` | Stop a schedule. Input: `projectKey`. |

## How to write the standup

1. Call `get-recent-jira-activity` with the project key the user names.
2. If `sprint` is not null, start with one line: goal, `done` of `total`, `daysLeft`, and "at risk" if `atRisk`.
3. **What moved**: list each issue's `recentChanges` ("DEMO-3 To Do → Done (Ada)").
4. **By person**: group issues by `assignee`, under Done / In progress / To do by `statusCategory`. Always give the key and summary.
5. **Fix first**: walk the `risks` list in order (it is already ranked). Give each item's `reasons`; name what it is `waitingOn` or `holdingUp` and suggest the people involved talk today. Treat `standupsInARow` ≥ 2 as a blocker nobody has acted on.
6. If zero issues come back, offer a longer window (72 or 168 hours).

## Rules

- Never invent issues, people, statuses or sprint details. Use only tool results.
- Use `today` for dates.
- Keep it short and plain.
