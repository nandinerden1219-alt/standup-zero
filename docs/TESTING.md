# Testing instructions (for judges)

Testing takes about 10 minutes. You need a Jira + Confluence Cloud site with Rovo (the Codegeist demo sites qualify).

## 1. Install

1. Open the **installation link** from the Devpost submission.
2. Choose your site and install for **Jira**.
3. Open the installation link again and install for **Confluence** (needed to publish pages).
4. Approve the requested permissions.

## 2. Prepare a little test data (3 minutes)

Standup Zero reads real Jira activity, so it needs a project with some recent changes. Any **Scrum** software project works. To create one quickly:

1. In Jira, create a space/project: **Software development → Scrum**, key `DEMO`.
2. Create 6–8 work items and assign them to different people.
3. Move two to **In Progress** and two to **Done**.
4. Give one item the label `blocked` and priority **Highest**.
5. Link two items: open item A → **Link work item → is blocked by** → item B. (This shows the dependency feature.)
6. Optional: start a sprint with a **sprint goal** and add the items to it. (This shows the sprint card.)

> Already have a busy project? Skip this step and use it instead. Standup Zero works on any project; the sprint card appears only for Scrum boards with an active sprint.

## 3. Try the Rovo agent

1. Open **Rovo** chat (top right **Ask Rovo**), start a new chat, and choose the **Standup Zero** agent.
2. Ask:
   - `Give me today's standup summary for DEMO`
     → Sprint line, **What moved**, work by person, and **Blockers and risks** ranked with the most urgent first.
   - `What should the team fix first?`
     → The top-ranked risk; an item that is *holding up* another item appears above the item it blocks.
   - `Publish it to Confluence`
     → The agent lists spaces, you pick one, and it returns a link to the new page.
   - `Post the DEMO standup to <SPACE KEY> every day at <next hour>`
     → Schedules a daily page. Ask `What's scheduled?` after the hour to see the page it created on its own.
   - `Stop the DEMO daily standup` → cancels it.

## 4. Try the Jira Standup page

1. Open the `DEMO` project in Jira and click the **Standup** tab (or the Apps menu in the project).
2. You will see the sprint card, **Fix first** risks, **What moved**, and **Work by person**.
3. Change the time window to **Last 7 days**.
4. Choose a Confluence space and click **Publish now**, then open the link.
5. Choose an hour and click **Schedule** to turn on the daily page. Click **Turn off** to stop it.

## 5. Repeat blockers (optional)

Standup Zero remembers which items were risks each time a standup is published. Publish on two different days (or let the schedule run twice) and the next standup will show **"Flagged in 2 standups in a row"** and move that item up the list.

## 6. MCP tools (bonus: Best app with Atlassian MCP)

The six actions are exposed through the `rovo:mcp` module as the **Standup Zero** MCP server.

1. In Rovo Studio, create a custom agent and add the **Standup Zero** tools.
2. Ask it for today's standup for `DEMO`.
3. Third-party MCP clients: a site admin must enable external MCP exposure for the app in Atlassian Administration. See [`skill/SKILL.md`](skill/SKILL.md) for how an agent should use the tools.

## Troubleshooting

| What you see | Why / what to do |
|---|---|
| "No Jira activity in this period" | Nothing was updated in the last 24 hours. Ask for "the last 7 days" or change an item. |
| No sprint card | The project has no Scrum board with an active sprint. Everything else still works. |
| "Could not create the page" | You may lack permission to add pages in that space, or the app is not installed for Confluence (step 1.3). |
| Scheduled page error in `What's scheduled?` | The daily run acts as the app; give the app permission to add pages in that space, or choose another space. |
