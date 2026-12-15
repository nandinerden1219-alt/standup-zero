// Standup Agent – backend functions for the Rovo agent's actions.
// Each exported function is called by Rovo when the agent decides to use an action.
// The action inputs (from manifest.yml) arrive as top-level fields on `payload`.

import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';

// Jira fields we need for a standup summary. Fewer fields = faster responses.
const JIRA_FIELDS =
  'summary,status,assignee,priority,labels,duedate,updated,created,issuetype,parent,issuelinks';

// By default, an "In Progress" issue with no update for this many days counts
// as stuck. Teams can change it per request with the stuckDays input.
const DEFAULT_STUCK_DAYS = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

// =====================================================================
// Action: get-recent-jira-activity
// Finds issues updated in the last N hours (optionally in one project).
// =====================================================================
export async function getRecentJiraActivity(payload) {
  const query = await fetchRecentIssues(payload);
  if (query.error) return query;

  return {
    today: query.today, // the user's local date, use it in page titles
    timeZone: query.timeZone,
    projectKey: query.projectKey,
    hours: query.hours,
    sprint: query.sprint, // active sprint goal and progress, or null
    issueCount: query.issues.length,
    issues: query.issues,
    stuckDays: query.stuckDays,
    stuckIssues: query.stuckIssues, // in progress, but no update for days
    risks: query.risks, // every blocker, risk and stuck issue, most urgent first
  };
}

// =====================================================================
// Action: list-confluence-spaces
// Lists spaces so the user can pick where the standup page goes.
// =====================================================================
export async function listConfluenceSpaces() {
  const response = await api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/spaces?limit=${50}`, {
      headers: { Accept: 'application/json' },
    });

  if (!response.ok) {
    const text = await response.text();
    console.error('Listing spaces failed', response.status, text);
    return { error: `Could not list Confluence spaces (${response.status}).` };
  }

  const data = await response.json();
  return {
    spaces: (data.results || []).map((s) => ({ key: s.key, name: s.name, type: s.type })),
  };
}

// =====================================================================
// Action: create-standup-page
// Re-reads Jira and builds a nicely formatted Confluence page from the
// real data (tables, status lozenges, risk panel). The agent only adds
// a short written summary in `notes`, so the page can never contain
// invented issues.
// =====================================================================
export async function createStandupPage(payload) {
  return publishStandup(api.asUser(), payload);
}

// =====================================================================
// Action: schedule-daily-standup
// Saves a schedule so the standup page is published automatically every
// day at the chosen hour, with no one having to ask.
// =====================================================================
export async function scheduleDailyStandup(payload) {
  const projectKey = (payload?.projectKey || '').trim().toUpperCase();
  const spaceKey = (payload?.spaceKey || '').trim();
  if (!/^[A-Z][A-Z0-9_]{0,49}$/.test(projectKey)) {
    return { error: 'A valid Jira project key is required, for example DEMO.' };
  }
  if (!spaceKey) return { error: 'A Confluence space key is required.' };

  const hour = clamp(Number.isFinite(Number(payload?.hour)) ? Math.round(Number(payload.hour)) : 9, 0, 23);
  const timeZone = await getUserTimeZone(api.asUser());

  const schedules = await loadSchedules();
  const schedule = {
    projectKey,
    spaceKey,
    hour,
    timeZone,
    stuckDays: payload?.stuckDays ? clamp(Number(payload.stuckDays), 1, 30) : DEFAULT_STUCK_DAYS,
    createdBy: payload?.context?.accountId || null,
    lastRunDate: null,
    lastResult: null,
  };
  // One schedule per project: replace an older one for the same project.
  const others = schedules.filter((s) => s.projectKey !== projectKey);
  await kvs.set(SCHEDULES_KEY, [...others, schedule]);

  return {
    scheduled: true,
    projectKey,
    spaceKey,
    time: `${String(hour).padStart(2, '0')}:00`,
    timeZone,
    note: 'The page is published within the first hour after this time, every day.',
  };
}

// =====================================================================
// Action: list-daily-standups
// =====================================================================
export async function listDailyStandups() {
  const schedules = await loadSchedules();
  return {
    schedules: schedules.map((s) => ({
      projectKey: s.projectKey,
      spaceKey: s.spaceKey,
      time: `${String(s.hour).padStart(2, '0')}:00`,
      timeZone: s.timeZone,
      lastRunDate: s.lastRunDate,
      lastResult: s.lastResult,
    })),
  };
}

// =====================================================================
// Action: cancel-daily-standup
// =====================================================================
export async function cancelDailyStandup(payload) {
  const projectKey = (payload?.projectKey || '').trim().toUpperCase();
  const schedules = await loadSchedules();
  const remaining = schedules.filter((s) => s.projectKey !== projectKey);
  if (remaining.length === schedules.length) {
    return { cancelled: false, message: `No daily standup is scheduled for ${projectKey}.` };
  }
  await kvs.set(SCHEDULES_KEY, remaining);
  return { cancelled: true, projectKey };
}

// =====================================================================
// Scheduled trigger: runs every hour and publishes each schedule whose
// local hour has come and that has not run yet today.
// There is no user here, so it acts as the app (asApp).
// =====================================================================
export async function runDailyStandups() {
  const schedules = await loadSchedules();
  if (!schedules.length) return;

  let changed = false;
  for (const schedule of schedules) {
    const today = localDate(schedule.timeZone);
    const hourNow = localHour(schedule.timeZone);
    if (schedule.lastRunDate === today || hourNow < schedule.hour) continue;

    try {
      const result = await publishStandup(api.asApp(), {
        projectKey: schedule.projectKey,
        spaceKey: schedule.spaceKey,
        stuckDays: schedule.stuckDays,
        timeZone: schedule.timeZone,
        notes: '',
      });
      schedule.lastResult = result.error ? `Error: ${result.error}` : result.url;
    } catch (e) {
      console.error('Scheduled standup failed', schedule.projectKey, e);
      schedule.lastResult = `Error: ${e.message}`;
    }
    // Mark the day as done even on error, so a broken setup does not retry every hour.
    schedule.lastRunDate = today;
    changed = true;
  }
  if (changed) await kvs.set(SCHEDULES_KEY, schedules);
}

// =====================================================================
// Shared helpers
// =====================================================================

const SCHEDULES_KEY = 'daily-standup-schedules';
const HISTORY_DAYS = 14;

export async function loadSchedules() {
  return (await kvs.get(SCHEDULES_KEY)) || [];
}

/**
 * Builds the standup from live Jira data and publishes it as a Confluence
 * page. Used by the chat action (as the user) and by the daily schedule
 * (as the app). Also remembers today's risks, so the next standup can say
 * "flagged in 3 standups in a row".
 */
export async function publishStandup(client, payload) {
  const spaceKey = (payload?.spaceKey || '').trim();
  if (!spaceKey) {
    return { error: 'spaceKey is required.' };
  }

  // 1. Get the standup data.
  const query = await fetchRecentIssues(payload, client);
  if (query.error) return query;

  // 2. The Confluence v2 API needs the space ID, so look it up from the key.
  const spaceRes = await client.requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}`, {
    headers: { Accept: 'application/json' },
  });

  if (!spaceRes.ok) {
    console.error('Space lookup failed', spaceRes.status, await spaceRes.text());
    return { error: `Could not find Confluence space "${spaceKey}" (${spaceRes.status}).` };
  }

  const space = (await spaceRes.json()).results?.[0];
  if (!space) {
    return { error: `No Confluence space with key "${spaceKey}" was found.` };
  }

  // 3. Build the page title and body.
  const projectLabel = query.projectKey === 'ALL' ? 'All projects' : query.projectKey;
  const baseTitle =
    (payload?.title || '').trim() || `Daily Standup - ${projectLabel} - ${query.today}`;
  const body = buildPageBody(query, payload?.notes || '');

  // 4. Create the page. If a page with this title already exists in the
  //    space, Confluence refuses it, so retry once with the time added.
  let page = await createPage(client, space.id, baseTitle, body);
  if (page.titleTaken) {
    page = await createPage(client, space.id, `${baseTitle} (${localTime(query.timeZone)})`, body);
  }
  if (page.error) return page;

  // 5. Remember which issues were risks today (only for a single project).
  if (query.projectKey !== 'ALL') {
    await saveRiskHistory(query.projectKey, query.today, query.risks.map((r) => r.key));
  }

  return {
    created: true,
    title: page.title,
    url: page.url,
    issueCount: query.issues.length,
  };
}

/** Stores today's risk keys for a project, keeping the last HISTORY_DAYS standups. */
async function saveRiskHistory(projectKey, today, riskKeys) {
  const key = `risk-history-${projectKey}`;
  const history = (await kvs.get(key)) || {};
  history[today] = riskKeys;
  const recentDates = Object.keys(history).sort().slice(-HISTORY_DAYS);
  const trimmed = Object.fromEntries(recentDates.map((d) => [d, history[d]]));
  await kvs.set(key, trimmed);
}

/**
 * For each issue key, how many earlier standups in a row (before today)
 * already flagged it as a risk. A blocker that keeps coming back is the
 * clearest sign that nobody is acting on it.
 */
async function loadRiskStreaks(projectKey, today) {
  try {
    const history = (await kvs.get(`risk-history-${projectKey}`)) || {};
    const pastDates = Object.keys(history)
      .filter((d) => d < today)
      .sort()
      .reverse(); // most recent first
    const streaks = {};
    const alive = new Set(pastDates.length ? history[pastDates[0]] : []);
    for (const key of alive) {
      let count = 0;
      for (const d of pastDates) {
        if ((history[d] || []).includes(key)) count += 1;
        else break;
      }
      streaks[key] = count;
    }
    return streaks;
  } catch (e) {
    console.warn('Could not read risk history', e);
    return {};
  }
}


/**
 * Collects everything a standup needs, in one place:
 *  - issues updated in the time window, with what changed (status moves),
 *    their epic and their "blocked by" dependencies
 *  - issues that are stuck: in progress, but untouched for days
 *  - the active sprint's goal and progress
 * Used by both the "get" action and the "create page" action.
 */
export async function fetchRecentIssues(payload, client = api.asUser()) {
  // Default to the last 24 hours; keep the window between 1 hour and 30 days.
  const hours = clamp(Number(payload?.hours) || 24, 1, 720);

  // Different teams move at different speeds, so "stuck" is configurable.
  const stuckDays = clamp(Number(payload?.stuckDays) || DEFAULT_STUCK_DAYS, 1, 30);

  // Use the project the user named, or the project they are looking at in Jira.
  const rawKey = (payload?.projectKey || payload?.context?.jira?.projectKey || '').trim();

  // Only allow real project keys, so user text can never change the JQL query.
  if (rawKey && !/^[A-Za-z][A-Za-z0-9_]{0,49}$/.test(rawKey)) {
    return { error: `"${rawKey}" is not a valid Jira project key.` };
  }
  const projectKey = rawKey.toUpperCase();
  // Epics are containers, not daily work, so leave them out of the standup.
  const projectFilter = (projectKey ? `project = "${projectKey}" AND ` : '') + 'issuetype != Epic AND ';

  // 1. Issues updated in the window. expand=changelog gives us each issue's
  //    history, so we can show what actually moved (e.g. To Do -> Done).
  const recentJql = `${projectFilter}updated >= -${hours}h ORDER BY assignee ASC, updated DESC`;
  const recent = await searchJira(client, recentJql, true);
  if (recent.error) return recent;

  // 2. Stuck issues: still in progress, but nobody touched them for days.
  //    These are the "silent blockers" people forget to mention at standup.
  const stuckJql = `${projectFilter}statusCategory = "In Progress" AND updated <= -${stuckDays}d ORDER BY updated ASC`;
  const stuck = await searchJira(client, stuckJql, true);

  // 3. Open work that is risky even if nobody touched it recently:
  //    overdue, highest priority, labelled blocked, or part of a
  //    "blocks" dependency. Otherwise a quiet blocker would be missed.
  const openRiskJql =
    `${projectFilter}statusCategory != Done AND (duedate < now() OR priority = Highest ` +
    `OR labels = blocked OR issueLinkType in ("blocks", "is blocked by")) ORDER BY updated ASC`;
  const openRisk = await searchJira(client, openRiskJql, true);

  // A scheduled run passes the time zone it saved; a chat reads the user's.
  const timeZone = payload?.timeZone || (await getUserTimeZone(client));
  const today = localDate(timeZone);
  const since = Date.now() - hours * 60 * 60 * 1000;

  const issues = recent.issues.map((issue) => {
    const simplified = simplifyIssue(issue);
    simplified.recentChanges = statusChangesSince(issue, since);
    assessRisk(simplified, today, stuckDays);
    return simplified;
  });

  const stuckIssues = (stuck.issues || []).map((issue) => {
    const s = simplifyIssue(issue);
    s.daysSinceUpdate = Math.floor((Date.now() - new Date(s.updated).getTime()) / DAY_MS);
    assessRisk(s, today, stuckDays);
    // Being untouched for days is itself a risk, and the main one here.
    // It already says how long, so drop the separate "N days in status" reason.
    s.riskReasons = s.riskReasons.filter((r) => !/ days in /.test(r));
    s.riskReasons.unshift(`Stuck: no update for ${s.daysSinceUpdate} days`);
    s.riskScore += 2;
    return s;
  });

  const quietRisks = (openRisk.issues || []).map((issue) => {
    const s = simplifyIssue(issue);
    assessRisk(s, today, stuckDays);
    return s;
  });

  // One ranked list: every blocker, risk and stuck issue, most urgent first.
  const seen = new Set();
  const risks = [...stuckIssues, ...issues, ...quietRisks]
    .filter((i) => i.riskReasons.length && !seen.has(i.key) && seen.add(i.key))
    .sort((a, b) => b.riskScore - a.riskScore)
    .map((i) => ({
      key: i.key,
      url: i.url,
      summary: i.summary,
      assignee: i.assignee,
      status: i.status,
      daysInStatus: i.daysInStatus,
      riskScore: i.riskScore,
      reasons: i.riskReasons,
      waitingOn: (i.blockedBy || []).filter((b) => !b.isDone),
      holdingUp: (i.blocks || []).filter((b) => !b.isDone),
    }));

  // Risks that keep coming back, standup after standup, rise to the top.
  if (projectKey) {
    const streaks = await loadRiskStreaks(projectKey, today);
    for (const r of risks) {
      const earlier = streaks[r.key] || 0;
      r.standupsInARow = earlier + 1;
      if (earlier >= 1) {
        r.reasons.unshift(`Flagged in ${earlier + 1} standups in a row`);
        r.riskScore += 2 * Math.min(earlier, 3);
      }
    }
    risks.sort((a, b) => b.riskScore - a.riskScore);
  }

  // 3. The active sprint gives the "why": what the team is aiming for.
  const sprint = projectKey ? await getActiveSprint(client, projectKey) : null;

  return {
    today,
    timeZone,
    projectKey: projectKey || 'ALL',
    hours,
    sprint,
    issues,
    stuckDays,
    stuckIssues,
    risks,
  };
}

/** Runs one JQL search. Returns { issues } or { error }. */
async function searchJira(client, jql, withChangelog) {
  const expand = withChangelog ? 'changelog' : '';
  // As the user, people only see issues they already have permission to see.
  const response = await client
    .requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&fields=${JIRA_FIELDS}&expand=${expand}&maxResults=${100}`,
      { headers: { Accept: 'application/json' } }
    );

  if (!response.ok) {
    const text = await response.text();
    console.error('Jira search failed', response.status, jql, text);
    return { error: `Jira search failed (${response.status}).`, details: text.slice(0, 500) };
  }
  const data = await response.json();
  return { issues: data.issues || [] };
}

/** Flattens a Jira issue into a small, easy-to-read object. */
function simplifyIssue(issue) {
  const f = issue.fields || {};
  const origin = issue.self ? new URL(issue.self).origin : null;
  const browse = (key) => (origin ? `${origin}/browse/${key}` : null);

  // The parent of a story or task is usually its epic.
  const parent = f.parent;
  const epic =
    parent && parent.fields?.issuetype?.name === 'Epic'
      ? { key: parent.key, summary: parent.fields?.summary }
      : null;

  // "is blocked by" links: other issues that must be finished first.
  // From this issue's point of view, a link with an inwardIssue of type
  // "Blocks" reads as "this issue is blocked by <inwardIssue>".
  const linked = (other) => ({
    key: other.key,
    url: browse(other.key),
    summary: other.fields?.summary,
    status: other.fields?.status?.name,
    isDone: other.fields?.status?.statusCategory?.key === 'done',
  });
  const blockLinks = (f.issuelinks || []).filter((link) => link.type?.name === 'Blocks');
  const blockedBy = blockLinks.filter((l) => l.inwardIssue).map((l) => linked(l.inwardIssue));
  // The other direction: issues that are waiting for THIS issue.
  const blocks = blockLinks.filter((l) => l.outwardIssue).map((l) => linked(l.outwardIssue));

  // How long the issue has sat in its current status. Jira shows status,
  // not time, so this is often the missing piece at standup.
  const lastMove = lastStatusChange(issue) || f.created;
  const daysInStatus = lastMove ? Math.floor((Date.now() - new Date(lastMove).getTime()) / DAY_MS) : null;

  return {
    key: issue.key,
    url: browse(issue.key),
    summary: f.summary,
    type: f.issuetype?.name,
    status: f.status?.name,
    statusCategory: f.status?.statusCategory?.name, // "To Do", "In Progress" or "Done"
    statusCategoryKey: f.status?.statusCategory?.key, // "new", "indeterminate" or "done"
    assignee: f.assignee?.displayName || 'Unassigned',
    priority: f.priority?.name,
    labels: f.labels || [],
    dueDate: f.duedate || null,
    updated: f.updated,
    epic,
    blockedBy,
    blocks,
    daysInStatus,
  };
}

/** When the issue last changed status (from its changelog), or null. */
function lastStatusChange(issue) {
  let latest = null;
  for (const h of issue.changelog?.histories || []) {
    if ((h.items || []).some((item) => item.field === 'status')) {
      if (!latest || new Date(h.created) > new Date(latest)) latest = h.created;
    }
  }
  return latest;
}

/** Status moves inside the time window, oldest first, e.g. To Do -> Done. */
function statusChangesSince(issue, sinceMs) {
  const histories = issue.changelog?.histories || [];
  const changes = [];
  for (const h of histories) {
    if (new Date(h.created).getTime() < sinceMs) continue;
    for (const item of h.items || []) {
      if (item.field === 'status') {
        changes.push({
          from: item.fromString,
          to: item.toString,
          by: h.author?.displayName || 'Someone',
          at: h.created,
        });
      }
    }
  }
  return changes.sort((a, b) => new Date(a.at) - new Date(b.at));
}

/**
 * Works out why an issue is a risk and how urgent it is, and stores
 * riskReasons (empty = no risk) and riskScore (higher = more urgent).
 * Stale work that other work depends on scores highest, because that is
 * where delays spread to the rest of the team.
 */
function assessRisk(issue, today, stuckDays) {
  issue.riskReasons = [];
  issue.riskScore = 0;
  if (issue.statusCategoryKey === 'done') return issue;

  const add = (reason, points) => {
    issue.riskReasons.push(reason);
    issue.riskScore += points;
  };
  const mentionsBlock = (text) => /block/i.test(text || '');
  const keys = (list) => list.map((i) => i.key).join(', ');

  const waitingOn = (issue.blockedBy || []).filter((b) => !b.isDone);
  const holdingUp = (issue.blocks || []).filter((b) => !b.isDone);

  if (waitingOn.length) add(`Blocked by ${keys(waitingOn)}`, 3);
  else if (issue.labels.some(mentionsBlock) || mentionsBlock(issue.status)) add('Blocked', 3);

  if (holdingUp.length) add(`Holding up ${keys(holdingUp)}`, 2 * holdingUp.length);

  if (issue.dueDate && issue.dueDate < today) add(`Overdue (due ${issue.dueDate})`, 2);

  if (issue.statusCategoryKey === 'indeterminate' && issue.daysInStatus >= stuckDays) {
    add(`${issue.daysInStatus} days in ${issue.status}`, 1);
  }

  if (issue.priority === 'Highest') add('Highest priority', 2);
  else if (issue.priority === 'High') add('High priority', 1);

  return issue;
}

/**
 * The project's active sprint: name, goal, days left and how much is done.
 * Returns null if the project has no scrum board or no active sprint, so
 * the standup still works for kanban teams.
 */
async function getActiveSprint(client, projectKey) {
  try {
    const boardsRes = await client
      .requestJira(route`/rest/agile/1.0/board?projectKeyOrId=${projectKey}&type=${'scrum'}`, {
        headers: { Accept: 'application/json' },
      });
    if (!boardsRes.ok) return null;
    const board = (await boardsRes.json()).values?.[0];
    if (!board) return null;

    const sprintRes = await client
      .requestJira(route`/rest/agile/1.0/board/${board.id}/sprint?state=${'active'}`, {
        headers: { Accept: 'application/json' },
      });
    if (!sprintRes.ok) return null;
    const sprint = (await sprintRes.json()).values?.[0];
    if (!sprint) return null;

    // Count done vs total issues in the sprint with a normal JQL search.
    const counted = await searchJira(client, `sprint = ${Number(sprint.id)}`, false);
    const sprintIssues = counted.issues || [];
    const done = sprintIssues.filter(
      (i) => i.fields?.status?.statusCategory?.key === 'done'
    ).length;
    const total = sprintIssues.length;

    const start = sprint.startDate ? new Date(sprint.startDate).getTime() : null;
    const end = sprint.endDate ? new Date(sprint.endDate).getTime() : null;
    const now = Date.now();
    const daysLeft = end ? Math.max(0, Math.ceil((end - now) / 86400000)) : null;

    // "At risk" when the share of work done is clearly behind the share of time used.
    const timeUsed = start && end && end > start ? (now - start) / (end - start) : null;
    const workDone = total ? done / total : 0;
    const atRisk = timeUsed !== null && total > 0 && workDone + 0.15 < timeUsed;

    return {
      name: sprint.name,
      goal: sprint.goal || null,
      daysLeft,
      done,
      total,
      percentDone: total ? Math.round(workDone * 100) : 0,
      percentTimeUsed: timeUsed !== null ? Math.round(Math.min(1, Math.max(0, timeUsed)) * 100) : null,
      atRisk,
    };
  } catch (e) {
    console.warn('Could not read the active sprint', e);
    return null;
  }
}

/** Reads the user's time zone from their Jira profile (falls back to UTC). */
async function getUserTimeZone(client = api.asUser()) {
  try {
    const res = await client.requestJira(route`/rest/api/3/myself`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const me = await res.json();
      if (me.timeZone) return me.timeZone;
    }
  } catch (e) {
    console.warn('Could not read the user time zone', e);
  }
  return 'UTC';
}

/** Today's date (YYYY-MM-DD) in the given time zone. */
function localDate(timeZone) {
  try {
    // The "en-CA" locale formats dates as YYYY-MM-DD.
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** The current hour (0-23) in the given time zone. */
function localHour(timeZone) {
  try {
    const h = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date());
    return Number(h);
  } catch {
    return new Date().getUTCHours();
  }
}

/** A time (HH:MM, default now) in the given time zone. */
function localTime(timeZone, when = new Date()) {
  const date = new Date(when);
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

/** Creates a Confluence page. Returns { url, title }, { titleTaken } or { error }. */
async function createPage(client, spaceId, title, storageBody) {
  const res = await client.requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spaceId,
      status: 'current',
      title,
      body: { representation: 'storage', value: storageBody },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    if ((res.status === 400 || res.status === 409) && /title/i.test(text)) {
      return { titleTaken: true };
    }
    console.error('Page creation failed', res.status, text);
    return { error: `Could not create the page (${res.status}).`, details: text.slice(0, 500) };
  }

  const page = await res.json();
  const url = page._links?.base && page._links?.webui ? page._links.base + page._links.webui : null;
  return { title: page.title, url };
}

// ---------------------------------------------------------------------
// Page building (Confluence "storage" format, which is HTML-like XML)
// ---------------------------------------------------------------------

const STATUS_COLOURS = { done: 'Green', indeterminate: 'Blue', new: 'Grey' };
const CATEGORY_ORDER = { indeterminate: 0, new: 1, done: 2 }; // In progress first

function buildPageBody(query, notes) {
  const { issues, risks, sprint, projectKey, hours, today, timeZone } = query;
  const parts = [];

  // Header panel: where the data came from.
  const scope = projectKey === 'ALL' ? 'all projects' : `project ${projectKey}`;
  parts.push(
    panel(
      'info',
      `<p>Generated by <strong>Standup Agent</strong> from Jira (${escapeHtml(scope)}, ` +
        `last ${hours} hours) on ${escapeHtml(today)}. ` +
        `${issues.length} issue${issues.length === 1 ? '' : 's'} updated.</p>`
    )
  );

  // Sprint context: what the team is aiming for and whether it is on track.
  if (sprint) {
    const goal = sprint.goal ? `<p><strong>Goal:</strong> ${escapeHtml(sprint.goal)}</p>` : '';
    const days = sprint.daysLeft !== null ? ` &#183; ${sprint.daysLeft} day${sprint.daysLeft === 1 ? '' : 's'} left` : '';
    const health = sprint.atRisk ? lozenge('At risk', 'Red') : lozenge('On track', 'Green');
    parts.push(
      `<h2>Sprint: ${escapeHtml(sprint.name)} ${health}</h2>`,
      goal,
      `<p>${sprint.done} of ${sprint.total} issues done (${sprint.percentDone}%)${days}` +
        (sprint.percentTimeUsed !== null ? ` &#183; ${sprint.percentTimeUsed}% of sprint time used` : '') +
        '</p>'
    );
  }

  // At-a-glance counts.
  const count = (key) => issues.filter((i) => i.statusCategoryKey === key).length;
  parts.push(
    `<p>${lozenge('Done', 'Green')} ${count('done')} &#160; ` +
      `${lozenge('In progress', 'Blue')} ${count('indeterminate')} &#160; ` +
      `${lozenge('To do', 'Grey')} ${count('new')}</p>`
  );

  // The agent's short written summary, if it gave one.
  if (notes.trim()) {
    parts.push('<h2>Summary</h2>', markdownToStorage(notes));
  }

  // Blockers, risks and stuck work, most urgent first.
  parts.push('<h2>Blockers and risks</h2>');
  if (risks.length) {
    const items = risks.map((r, index) => {
      const waiting = r.waitingOn
        .map((b) => `${issueLink(b)} ${escapeHtml(b.summary || '')} (${escapeHtml(b.status || '')})`)
        .join(', ');
      const holding = r.holdingUp.map((b) => issueLink(b)).join(', ');
      const urgent = index === 0 ? `${lozenge('Most urgent', 'Red')} ` : '';
      return (
        `<li>${urgent}${issueLink(r)} ${escapeHtml(r.summary)} (${escapeHtml(r.assignee)}): ` +
        `<strong>${escapeHtml(r.reasons.join(', '))}</strong>` +
        (waiting ? `<br/>Waiting on: ${waiting}` : '') +
        (holding ? `<br/>Holding up: ${holding}` : '') +
        '</li>'
      );
    });
    parts.push(panel('warning', `<ol>${items.join('')}</ol>`));
  } else {
    parts.push(panel('tip', '<p>No blockers or risks right now.</p>'));
  }

  // What actually moved in the window: the real "yesterday" of a standup.
  const moves = issues
    .flatMap((i) => (i.recentChanges || []).map((c) => ({ issue: i, ...c })))
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  if (moves.length) {
    parts.push(
      '<h2>What moved</h2>',
      '<ul>' +
        moves
          .map(
            (m) =>
              `<li>${issueLink(m.issue)} ${escapeHtml(m.issue.summary)}: ` +
              `${lozenge(m.from, 'Grey')} &#8594; ${lozenge(m.to, m.to && /done/i.test(m.to) ? 'Green' : 'Blue')} ` +
              `by ${escapeHtml(m.by)} at ${escapeHtml(localTime(timeZone, m.at))}</li>`
          )
          .join('') +
        '</ul>'
    );
  }

  // One table per person.
  parts.push('<h2>By person</h2>');
  if (!issues.length) {
    parts.push('<p>No Jira activity in this period.</p>');
  }

  const byPerson = groupBy(issues, (i) => i.assignee);
  const people = Object.keys(byPerson).sort((a, b) =>
    a === 'Unassigned' ? 1 : b === 'Unassigned' ? -1 : a.localeCompare(b)
  );

  for (const person of people) {
    const rows = byPerson[person]
      .sort((a, b) => (CATEGORY_ORDER[a.statusCategoryKey] ?? 9) - (CATEGORY_ORDER[b.statusCategoryKey] ?? 9))
      .map(
        (i) =>
          '<tr>' +
          `<td>${issueLink(i)}</td>` +
          `<td>${escapeHtml(i.summary)}</td>` +
          `<td>${i.epic ? escapeHtml(i.epic.summary || i.epic.key) : '-'}</td>` +
          `<td>${lozenge(i.status, STATUS_COLOURS[i.statusCategoryKey] || 'Grey')}</td>` +
          `<td>${i.daysInStatus ?? '-'}</td>` +
          `<td>${escapeHtml(i.priority || '-')}</td>` +
          '</tr>'
      )
      .join('');

    parts.push(
      `<h3>${escapeHtml(person)}</h3>`,
      '<table><tbody>' +
        '<tr><th>Issue</th><th>Summary</th><th>Epic</th><th>Status</th><th>Days in status</th><th>Priority</th></tr>' +
        rows +
        '</tbody></table>'
    );
  }

  return parts.join('');
}

/** A Confluence status lozenge, e.g. a green "DONE" label. */
function lozenge(title, colour) {
  return (
    '<ac:structured-macro ac:name="status">' +
    `<ac:parameter ac:name="colour">${colour}</ac:parameter>` +
    `<ac:parameter ac:name="title">${escapeHtml(title || '')}</ac:parameter>` +
    '</ac:structured-macro>'
  );
}

/** A Confluence panel macro: "info", "tip", "note" or "warning". */
function panel(type, innerHtml) {
  return (
    `<ac:structured-macro ac:name="${type}">` +
    `<ac:rich-text-body>${innerHtml}</ac:rich-text-body>` +
    '</ac:structured-macro>'
  );
}

function issueLink(issue) {
  const key = escapeHtml(issue.key);
  return issue.url ? `<a href="${escapeHtml(issue.url)}">${key}</a>` : key;
}

function groupBy(list, keyFn) {
  return list.reduce((acc, item) => {
    (acc[keyFn(item)] ||= []).push(item);
    return acc;
  }, {});
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

// Escape characters that would break Confluence's storage format.
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Inline formatting: **bold** only (kept simple on purpose).
function inline(text) {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

// Converts simple markdown (headings, bullets, paragraphs) into storage format.
function markdownToStorage(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };

  for (const raw of lines) {
    const line = raw.trim();

    if (!line) {
      closeList();
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      closeList();
      // Notes sit under an h2, so shift their headings down one level.
      const level = Math.min(heading[1].length + 2, 6);
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    const bullet = line.match(/^[-*]\s+(.*)$/);
    if (bullet) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${inline(bullet[1])}</li>`);
      continue;
    }

    closeList();
    html.push(`<p>${inline(line)}</p>`);
  }

  closeList();
  return html.join('');
}
