# Devpost submission text (copy into the form)

**Project name:** Standup Zero

**Elevator pitch (≤200 chars):**
The standup that writes itself. Standup Zero reads Jira, ranks what to fix first, and posts your daily standup to Confluence every morning. No one types a thing.

**Category:** Apps for Software Teams
**Bonus prizes:** Best Agents (Rovo) · Best app with Atlassian MCP (· Best Marketplace published app, if submitted)

---

## Inspiration

Before building, we studied developer discussions about daily standups on the Atlassian Community, dev.to and other forums. The same complaints kept coming up:

- Standups turn into status reports, and reading ticket IDs aloud without context helps no one.
- Blockers repeat for days without anyone acting on them.
- Work quietly stalls because "nobody mentioned it at standup", and one forgotten ticket can delay a release.
- Distributed teams can't all meet at the same time.

Async standup tools exist, but they still ask every developer to write an update. We asked: what if nobody had to write anything? Jira already knows what moved. What it doesn't show is **context** (why it matters, what it depends on) and **time** (how long work has been sitting still). That gap is what Standup Zero fills.

<!-- If you interview developers, add: "We also asked N developers what frustrates them most about standups: ..." with 1–2 short quotes. -->

## What it does

Standup Zero writes the daily standup from Jira data the team already keeps. **Zero manual input.**

- **Sprint context**: goal, progress, days left, and an *at risk* flag when work done falls behind time used.
- **What moved**: every status change in the window, the real "yesterday" of a standup.
- **Fix first**: one ranked list of blockers, overdue work, stuck work and dependencies. Work that is **holding up** other work rises to the top ("DEMO-4 is holding up DEMO-2; Mitch and Ryan should talk").
- **Time in status**: "In Review for 6 days". Jira shows status; Standup Zero shows time.
- **Repeat blockers**: it remembers past standups and calls out "flagged in 3 standups in a row".
- **Stuck work**: in-progress items with no update for N days, configurable per team.
- **Confluence page**: one click, or a daily schedule, publishes a formatted page with a sprint card, ranked risks, what moved and a table per person.

Three ways to use it:
1. **Rovo agent**: "Give me today's standup for DEMO", "What should we fix first?", "Post our standup every morning at 9".
2. **Jira Standup tab**: a project page with the standup and Publish / Schedule buttons.
3. **MCP tools**: the same six actions exposed through `rovo:mcp` for Rovo Studio agents and MCP clients.

## How we built it

Standup Zero is built entirely on **Atlassian Forge** (main technology requirement):

- **Modules**: `rovo:agent` with 6 `action`s, `rovo:mcp` (exposes the actions as MCP tools), `jira:projectPage` built with **UI Kit**, `scheduledTrigger` (hourly), and `function`s.
- **Jira REST v3** `/search/jql` with `expand=changelog` for status history; issue links for dependencies; the parent field for epics.
- **Jira Software Agile API** for the active sprint and its goal.
- **Confluence REST v2** to publish pages in storage format (status lozenges, panels, tables).
- **Forge KVS** for daily schedules and risk history.
- The chat and the page act **as the user**, so people only see what they already can. The schedule acts **as the app**.
- A transparent **risk score** (blocked, holding up others, overdue, priority, stuck, time in status, repeat appearances) orders the "fix first" list, so the output is deterministic and explainable. The Confluence page is built in code from live Jira data, so it can never contain invented issues; the AI only writes a short summary.

## Challenges we ran into

- Turning raw changelogs into "what moved" and "days in status" for every item, across projects that use different workflows (we rely on status *categories*, not names).
- Ranking risks in a way people trust. We chose a simple, visible scoring model instead of letting the model guess.
- Running a daily job with no user present: scheduled triggers run as the app, so we store each schedule's time zone and publish once per local day.
- Making the agent never invent issues: all facts come from actions; the agent only arranges them.

## Accomplishments that we're proud of

- A standup that needs **zero input** from developers.
- Surfacing the risks standups usually miss: work that is holding others up, and blockers that keep coming back.
- One engine behind three surfaces: Rovo chat, a native Jira page, and MCP tools.

## What we learned

- Context and time matter more than status.
- Forge makes it possible to combine Jira, Confluence, Rovo and MCP in one small app.

## What's next for Standup Zero

- A short "manager view" (sprint health and top risks only).
- Optional one-line check-ins: comment on a stuck item to ask its owner for an update.
- Teamwork Graph integration to pull in linked PRs, goals and decisions.
- Publishing to the Atlassian Marketplace.

## Built with

atlassian-forge · rovo · forge-ui-kit · jira-rest-api · jira-software-api · confluence-rest-api · forge-kvs · mcp · javascript · react

## Links

- Installation link: `<paste from developer console>`
- Repository: `https://github.com/nandinerden1219-alt/standup-zero`
- Testing instructions: `docs/TESTING.md` in the repository
- Privacy policy: `docs/PRIVACY.md` · Support: `docs/SUPPORT.md`
- Demo video: `<YouTube link>`

---

## Bonus write-ups

**Best Agents.** Standup Zero ships a `rovo:agent` with six `action`s: get recent Jira activity (with sprint, changelog, dependencies, ranked risks), list Confluence spaces, create a standup page, and schedule / list / cancel daily standups. The agent uses only action results, never invented data.

**Best app with Atlassian MCP.** The same six actions are exposed as tools through a `rovo:mcp` module ("Standup Zero"), so custom agents in Rovo Studio and MCP-compatible clients can write, publish and schedule standups. The repository includes an open `SKILL.md` (`docs/skill/SKILL.md`) that tells third-party agents how to use the tools.
