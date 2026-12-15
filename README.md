# Standup Zero

**The standup that writes itself.** Standup Zero is an Atlassian Forge app that reads your Jira project and writes the daily standup for you: what moved, what is stuck, who is blocked by whom, and what the team should fix first. No one has to type an update. It publishes the result to Confluence on demand or automatically every morning.

Built for **Codegeist 2026** · Category: **Apps for Software Teams** · Bonus: **Best Agents**, **Best app with Atlassian MCP**

---

## The problem

Daily standups are meant to surface progress and blockers. In practice:

- They turn into status reports, and reading ticket IDs aloud without context helps no one.
- Blockers repeat for days without anyone acting on them.
- Work quietly stalls because "nobody mentioned it at standup".
- Teams across time zones cannot all meet at the same time.

Jira already holds most of the answer. It shows *status*, but not *context* (why it matters, what it depends on) or *time* (how long it has been sitting there).

## What Standup Zero does

| | |
|---|---|
| **Zero input** | Everything comes from Jira data the team already keeps. Nobody writes a log. |
| **Sprint context** | Sprint goal, progress, days left, and an "at risk" flag when work done falls behind time used. |
| **What moved** | Every status change in the window ("DEMO-3 To Do → Done by Ada"): the real "yesterday" of a standup. |
| **Ranked risks** | Blockers, overdue work, stuck work and dependencies, ordered by a risk score. Work that is **holding up** other work rises to the top. |
| **Dependencies** | "DEMO-2 is waiting on DEMO-4. Mitch and Ryan should talk." |
| **Time in status** | "In Review for 6 days." Jira shows status; Standup Zero shows time. |
| **Repeat blockers** | Remembers past standups: "Flagged in 3 standups in a row" means nobody is acting on it. |
| **Stuck work** | In-progress issues with no update for N days (configurable per team). |
| **Confluence page** | One click (or a schedule) publishes a formatted page: sprint card, ranked risks, what moved, a table per person. |
| **Daily schedule** | "Post our standup to Confluence every morning at 9." Runs every day, no one has to ask. |

### Three ways to use it

1. **Rovo chat**: pick the *Standup Zero* agent and ask "Give me today's standup for DEMO", "What should the team fix first?" or "Post our standup to MD every morning at 9".
2. **Jira project page**: open the **Standup** tab in any Jira project to see today's standup and publish or schedule it with buttons.
3. **MCP tools**: the same six actions are exposed through the Atlassian MCP server (`rovo:mcp`), so custom agents in Rovo Studio and MCP-compatible AI clients can use them. See [`docs/skill/SKILL.md`](docs/skill/SKILL.md).

## How it works

```mermaid
flowchart LR
    subgraph Jira
      I[Issues + changelog]
      L[Issue links: blocks / is blocked by]
      S[Active sprint + goal]
      E[Epics]
    end
    I & L & S & E --> C[Standup Zero<br/>Forge functions]
    C --> R[Risk scoring<br/>holding up · blocked · overdue · stuck · repeat]
    KVS[(Forge storage<br/>schedules + risk history)] <--> C
    R --> A[Rovo agent<br/>chat answers]
    R --> P[Jira Standup page<br/>UI Kit]
    R --> M[MCP tools<br/>rovo:mcp]
    R --> CF[Confluence page]
    T[Hourly scheduled trigger] --> C
```

- **Forge modules**: `rovo:agent`, `action` (6), `rovo:mcp`, `jira:projectPage` (UI Kit), `scheduledTrigger`, `function`.
- **APIs**: Jira REST v3 (`/search/jql` with `expand=changelog`), Jira Software Agile API (boards, sprints), Confluence REST v2 (spaces, pages), Forge KVS.
- **Permissions**: the chat and the page act **as the user**, so people only see issues they can already see. The daily schedule acts **as the app**.
- **Risk score**: blocked (+3), holding up others (+2 each), overdue (+2), highest priority (+2), high (+1), stuck (+2), long time in status (+1), and up to +6 for repeat appearances in past standups.

## Project structure

```
manifest.yml            Forge modules, actions, scopes
src/index.js            Actions, scheduled trigger, Jira/Confluence logic, page builder
src/resolver.js         Backend for the Jira Standup page
src/frontend/index.jsx  Jira Standup page (Forge UI Kit)
docs/                   Testing guide, privacy policy, support, MCP skill
```

## Install and run (developers)

```bash
npm install -g @forge/cli
forge login
npm install
forge deploy
forge install            # choose Jira, then run again and choose Confluence
```

For judges and testers, see **[docs/TESTING.md](docs/TESTING.md)**.

## Privacy

Standup Zero stores only schedules (project key, space key, hour, time zone) and the issue keys flagged as risks in recent standups. It sends no data outside Atlassian. See [docs/PRIVACY.md](docs/PRIVACY.md).

## License

MIT
