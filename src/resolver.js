// Backend for the "Standup" page inside Jira (src/frontend/index.jsx).
// The page calls these functions with invoke('<name>', payload).
// They reuse the same logic as the Rovo agent's actions, so the page and
// the chat always show the same standup.

import Resolver from '@forge/resolver';
import api from '@forge/api';
import {
  fetchRecentIssues,
  publishStandup,
  listConfluenceSpaces,
  scheduleDailyStandup,
  cancelDailyStandup,
  loadSchedules,
} from './index';

const resolver = new Resolver();

// Today's standup for the project the user is looking at.
resolver.define('getStandup', async ({ payload }) => {
  return fetchRecentIssues(
    { projectKey: payload.projectKey, hours: payload.hours, stuckDays: payload.stuckDays },
    api.asUser()
  );
});

// Confluence spaces for the "Publish to" picker.
resolver.define('getSpaces', async () => listConfluenceSpaces());

// Publish the standup to Confluence right now.
resolver.define('publish', async ({ payload }) => {
  return publishStandup(api.asUser(), {
    projectKey: payload.projectKey,
    spaceKey: payload.spaceKey,
    hours: payload.hours,
    stuckDays: payload.stuckDays,
    notes: '',
  });
});

// The daily schedule for this project, if there is one.
resolver.define('getSchedule', async ({ payload }) => {
  const schedules = await loadSchedules();
  return schedules.find((s) => s.projectKey === payload.projectKey) || null;
});

resolver.define('schedule', async ({ payload, context }) => {
  return scheduleDailyStandup({
    projectKey: payload.projectKey,
    spaceKey: payload.spaceKey,
    hour: payload.hour,
    stuckDays: payload.stuckDays,
    context: { accountId: context.accountId },
  });
});

resolver.define('cancelSchedule', async ({ payload }) => {
  return cancelDailyStandup({ projectKey: payload.projectKey });
});

export const handler = resolver.getDefinitions();
