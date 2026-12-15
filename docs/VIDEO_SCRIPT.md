# Demo video script (target: 3:30, hard limit: under 5:00)

Record the screen in 1080p. Keep the browser zoom at 110–125% so text is readable. Use no copyrighted music. Upload to YouTube as **Public** (the rules require it to be publicly visible) and paste the link in Devpost.

| Time | On screen | Voice-over (English) |
|---|---|---|
| 0:00–0:20 | Title card: **Standup Zero: the standup that writes itself** | "Every morning, software teams spend 15 minutes reading ticket numbers to each other. Blockers repeat for days. Work goes quiet and nobody notices. Jira already knows what happened. It just doesn't tell you what matters." |
| 0:20–0:35 | Jira board of DEMO project | "This is a normal Jira project. Standup Zero reads it, and nobody has to type an update. Zero input." |
| 0:35–1:20 | Rovo chat → choose **Standup Zero** → `Give me today's standup summary for DEMO` | "I ask the Standup Zero agent for today's standup. It starts with the sprint goal and whether we're on track, then what actually moved since yesterday, then each person's work." Scroll to risks: "And here is the part standups usually miss: a ranked list of what to fix first." |
| 1:20–1:50 | Ask `What should the team fix first?` | "DEMO-4 is on top. It's overdue, and it's holding up DEMO-2. Standup Zero tells Mitch and Ryan to talk today. Jira shows status. Standup Zero shows context and time." |
| 1:50–2:30 | Jira project → **Standup** tab | "The same standup lives inside Jira. Sprint progress, Fix first, What moved, work by person, with days in status for every item." Change window to 7 days. |
| 2:30–3:00 | Choose a space → **Publish now** → open the Confluence page | "One click publishes a clean Confluence page: sprint card, ranked risks, what moved, and a table per person, every link going back to Jira." |
| 3:00–3:20 | Click **Schedule** at 09:00 → show "Daily standup is on" → show a page created by the schedule | "Or let it run by itself. Every morning at nine, the page is already there. No meeting needed." |
| 3:20–3:35 | Show "Flagged in 2 standups in a row" on a page or in chat | "And it remembers. A blocker that shows up standup after standup moves to the top, because that's the one nobody is fixing." |
| 3:35–3:50 | Rovo Studio agent using Standup Zero MCP tools (or the manifest `rovo:mcp` section) | "All six actions are also MCP tools, so any agent can use them." |
| 3:50–4:00 | End card: name, Forge modules, GitHub link | "Standup Zero. Built on Forge with Rovo, Jira, Confluence and MCP. The standup that writes itself." |

## Before recording

- Make the DEMO data look real: move a few items with **different people's accounts** if possible, so "What moved" shows different names.
- Publish once the day before recording (or run the schedule twice) so the **repeat blocker** line appears.
- Close notifications, hide bookmarks, use a clean browser profile.
- Record in short clips and join them; it is easier than one take.
