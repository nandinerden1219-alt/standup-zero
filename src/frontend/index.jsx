// The "Standup" page inside a Jira project.
// It shows today's standup (sprint, ranked risks, what moved, work by person)
// and lets the team publish it to Confluence or schedule it every morning.
// Built with Forge UI Kit, so it looks like the rest of Jira.

import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Link,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  useProductContext,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const spacePicker = xcss({ width: '320px' });
const hourPicker = xcss({ width: '120px' });
const windowPicker = xcss({ width: '180px' });

const STATUS_APPEARANCE = { done: 'success', indeterminate: 'inprogress', new: 'default' };
const CATEGORY_ORDER = { indeterminate: 0, new: 1, done: 2 };

const HOURS = Array.from({ length: 24 }, (_, h) => ({
  label: `${String(h).padStart(2, '0')}:00`,
  value: h,
}));

const WINDOWS = [
  { label: 'Last 24 hours', value: 24 },
  { label: 'Last 3 days', value: 72 },
  { label: 'Last 7 days', value: 168 },
];

function IssueLink({ issue }) {
  return issue.url ? <Link href={issue.url}>{issue.key}</Link> : <Text>{issue.key}</Text>;
}

function SprintCard({ sprint }) {
  if (!sprint) return null;
  return (
    <Box padding="space.200" backgroundColor="color.background.neutral.subtle">
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center">
          <Heading size="small">{sprint.name}</Heading>
          <Lozenge appearance={sprint.atRisk ? 'removed' : 'success'} isBold>
            {sprint.atRisk ? 'At risk' : 'On track'}
          </Lozenge>
        </Inline>
        {sprint.goal ? <Text>Goal: {sprint.goal}</Text> : null}
        <ProgressBar
          value={sprint.total ? sprint.done / sprint.total : 0}
          appearance={sprint.atRisk ? 'default' : 'success'}
          ariaLabel="Sprint progress"
        />
        <Text>
          {sprint.done} of {sprint.total} issues done ({sprint.percentDone}%)
          {sprint.daysLeft !== null ? ` · ${sprint.daysLeft} days left` : ''}
          {sprint.percentTimeUsed !== null ? ` · ${sprint.percentTimeUsed}% of sprint time used` : ''}
        </Text>
      </Stack>
    </Box>
  );
}

function Risks({ risks }) {
  if (!risks.length) {
    return (
      <SectionMessage appearance="success" title="No blockers or risks">
        <Text>Nothing is blocked, overdue or stuck right now.</Text>
      </SectionMessage>
    );
  }
  return (
    <SectionMessage appearance="warning" title={`Fix first: ${risks.length} risk${risks.length === 1 ? '' : 's'}, most urgent on top`}>
      <Stack space="space.100">
        {risks.slice(0, 8).map((r, index) => (
          <Inline key={r.key} space="space.100" shouldWrap alignBlock="center">
            {index === 0 ? <Lozenge appearance="removed" isBold>Most urgent</Lozenge> : null}
            <IssueLink issue={r} />
            <Text>
              {r.summary} ({r.assignee}): {r.reasons.join(', ')}
              {r.waitingOn.length ? ` · waiting on ${r.waitingOn.map((b) => b.key).join(', ')}` : ''}
              {r.holdingUp.length ? ` · holding up ${r.holdingUp.map((b) => b.key).join(', ')}` : ''}
            </Text>
          </Inline>
        ))}
      </Stack>
    </SectionMessage>
  );
}

function WhatMoved({ issues }) {
  const moves = issues
    .flatMap((i) => (i.recentChanges || []).map((c) => ({ issue: i, ...c })))
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  if (!moves.length) return <Text>Nothing changed status in this period.</Text>;
  return (
    <Stack space="space.075">
      {moves.map((m, index) => (
        <Inline key={`${m.issue.key}-${index}`} space="space.100" alignBlock="center" shouldWrap>
          <IssueLink issue={m.issue} />
          <Text>{m.issue.summary}:</Text>
          <Lozenge>{m.from}</Lozenge>
          <Text>→</Text>
          <Lozenge appearance={/done/i.test(m.to || '') ? 'success' : 'inprogress'}>{m.to}</Lozenge>
          <Text>by {m.by}</Text>
        </Inline>
      ))}
    </Stack>
  );
}

function WorkTable({ issues }) {
  const sorted = [...issues].sort(
    (a, b) =>
      a.assignee.localeCompare(b.assignee) ||
      (CATEGORY_ORDER[a.statusCategoryKey] ?? 9) - (CATEGORY_ORDER[b.statusCategoryKey] ?? 9)
  );
  const head = {
    cells: [
      { key: 'person', content: 'Person', isSortable: true },
      { key: 'issue', content: 'Issue' },
      { key: 'summary', content: 'Summary' },
      { key: 'epic', content: 'Epic' },
      { key: 'status', content: 'Status' },
      { key: 'days', content: 'Days in status', isSortable: true },
    ],
  };
  const rows = sorted.map((i) => ({
    key: i.key,
    cells: [
      { key: 'person', content: i.assignee },
      { key: 'issue', content: <IssueLink issue={i} /> },
      { key: 'summary', content: i.summary },
      { key: 'epic', content: i.epic ? i.epic.summary || i.epic.key : '-' },
      {
        key: 'status',
        content: <Lozenge appearance={STATUS_APPEARANCE[i.statusCategoryKey] || 'default'}>{i.status}</Lozenge>,
      },
      { key: 'days', content: i.daysInStatus ?? '-' },
    ],
  }));
  return (
    <DynamicTable
      head={head}
      rows={rows}
      rowsPerPage={20}
      emptyView="No Jira activity in this period."
    />
  );
}

function PublishPanel({ projectKey, hours, spaces }) {
  const [space, setSpace] = useState(null);
  const [hour, setHour] = useState(HOURS[9]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [schedule, setSchedule] = useState(null);

  useEffect(() => {
    invoke('getSchedule', { projectKey }).then(setSchedule);
  }, [projectKey]);

  const spaceOptions = spaces.map((s) => ({ label: `${s.name} (${s.key})`, value: s.key }));

  const publish = async () => {
    setBusy(true);
    setMessage(null);
    const result = await invoke('publish', { projectKey, spaceKey: space.value, hours });
    setBusy(false);
    setMessage(result.error ? { error: result.error } : { url: result.url, title: result.title });
  };

  const scheduleDaily = async () => {
    setBusy(true);
    await invoke('schedule', { projectKey, spaceKey: space.value, hour: hour.value });
    setSchedule(await invoke('getSchedule', { projectKey }));
    setBusy(false);
  };

  const cancel = async () => {
    setBusy(true);
    await invoke('cancelSchedule', { projectKey });
    setSchedule(null);
    setBusy(false);
  };

  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Box xcss={spacePicker}>
          <Select
            options={spaceOptions}
            value={space}
            onChange={setSpace}
            placeholder="Choose a Confluence space"
          />
        </Box>
        <Button appearance="primary" isDisabled={!space || busy} onClick={publish}>
          Publish now
        </Button>
        <Text>or every day at</Text>
        <Box xcss={hourPicker}>
          <Select options={HOURS} value={hour} onChange={setHour} />
        </Box>
        <Button isDisabled={!space || busy} onClick={scheduleDaily}>
          Schedule
        </Button>
      </Inline>

      {message?.url ? (
        <SectionMessage appearance="success" title="Published">
          <Link href={message.url}>{message.title}</Link>
        </SectionMessage>
      ) : null}
      {message?.error ? (
        <SectionMessage appearance="error" title="Could not publish">
          <Text>{message.error}</Text>
        </SectionMessage>
      ) : null}

      {schedule ? (
        <SectionMessage appearance="information" title="Daily standup is on">
          <Stack space="space.100">
            <Text>
              Published to {schedule.spaceKey} every day at {String(schedule.hour).padStart(2, '0')}:00 (
              {schedule.timeZone}).
              {schedule.lastRunDate ? ` Last run: ${schedule.lastRunDate}.` : ' It has not run yet.'}
            </Text>
            {schedule.lastResult && schedule.lastResult.startsWith('http') ? (
              <Link href={schedule.lastResult}>Open the latest page</Link>
            ) : schedule.lastResult ? (
              <Text>{schedule.lastResult}</Text>
            ) : null}
            <Inline>
              <Button appearance="subtle" isDisabled={busy} onClick={cancel}>
                Turn off
              </Button>
            </Inline>
          </Stack>
        </SectionMessage>
      ) : null}
    </Stack>
  );
}

function App() {
  const context = useProductContext();
  const projectKey = context?.extension?.project?.key;

  const [range, setRange] = useState(WINDOWS[0]);
  const [data, setData] = useState(null);
  const [spaces, setSpaces] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!projectKey) return;
    setLoading(true);
    const result = await invoke('getStandup', { projectKey, hours: range.value });
    setData(result);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [projectKey, range]);

  useEffect(() => {
    invoke('getSpaces').then((r) => setSpaces(r.spaces || []));
  }, []);

  if (!projectKey || (loading && !data)) return <Spinner label="Reading Jira" />;
  if (data?.error) {
    return (
      <SectionMessage appearance="error" title="Could not read Jira">
        <Text>{data.error}</Text>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Stack space="space.050">
          <Heading size="large">Today's standup</Heading>
          <Text>
            Written from Jira for {projectKey} on {data.today}. No one had to type anything.
          </Text>
        </Stack>
        <Inline space="space.100" alignBlock="center">
          <Box xcss={windowPicker}>
            <Select options={WINDOWS} value={range} onChange={setRange} />
          </Box>
          <Button onClick={load} isDisabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </Button>
        </Inline>
      </Inline>

      <SprintCard sprint={data.sprint} />

      <Risks risks={data.risks || []} />

      <Stack space="space.100">
        <Heading size="medium">What moved</Heading>
        <WhatMoved issues={data.issues} />
      </Stack>

      <Stack space="space.100">
        <Heading size="medium">Work by person</Heading>
        <WorkTable issues={data.issues} />
      </Stack>

      <Stack space="space.100">
        <Heading size="medium">Share it</Heading>
        <PublishPanel projectKey={projectKey} hours={range.value} spaces={spaces} />
      </Stack>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
