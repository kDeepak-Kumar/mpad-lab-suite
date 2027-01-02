import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Badge, Button, Checkbox, Group, Paper, Stack, Switch, Text } from '@mantine/core';
import { api, dmy, ok, useApi } from '../api';
import { groupTests, SplitChooser, withoutNew, type Choice, type Placement } from '../components/ReportSplit';
import { TEST_STATUS_LABEL } from '@suite/shared';
import { PageHeader, Empty } from '../components/ui';

/**
 * Pick accepted tests (one or more samples of the same client) and draft reports: one combined report, one per
 * grade, set or sample, or placed by hand. The customer's choice from registration is selected to start with. Results already issued
 * on an earlier report can be repeated on a new one (e.g. 7-day results on the 28-day report); the earlier
 * report is not changed.
 */
export function PrepareReport() {
  const [withReported, setWithReported] = useState(false);
  const { data } = useApi<any[]>(`/reports/pending-tests${withReported ? '?withReported=1' : ''}`, [withReported]);
  const { data: onDrafts } = useApi<any[]>('/reports/on-drafts', []);
  const [sel, setSel] = useState<number[]>([]);
  const { data: waiting } = useApi<any[]>('/reports/waiting-tests', []);
  const [choice, setChoice] = useState<Choice>('one');
  const [place, setPlace] = useState<Placement>({});
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const rows = data ?? [];
  const bySample = new Map<number, any[]>();
  for (const r of rows) bySample.set(r.sample_id, [...(bySample.get(r.sample_id) ?? []), r]);
  const selRow = rows.find((r) => sel.includes(r.id));
  const selClient = selRow?.client_id;
  const selType = selRow?.accreditation;
  const toggle = (ids: number[], on: boolean) => {
    // the first sample picked brings the customer's choice from registration
    if (on && !sel.length) { setChoice(rows.find((r) => ids.includes(r.id))?.report_split ?? 'one'); setPlace({}); }
    setSel((s) => (on ? [...new Set([...s, ...ids])] : s.filter((x) => !ids.includes(x))));
  };
  const chosen = rows.filter((r) => sel.includes(r.id));
  const groups = groupTests(chosen, choice, place);
  const fresh = sel.filter((id) => !rows.find((r) => r.id === id)?.reported_in);
  const nReports = groups.length;
  const asked = chosen.find((r) => r.report_split)?.report_split;
  // nothing per sample or per grade to choose between any more
  useEffect(() => { if ((choice === 'sample' && new Set(chosen.map((r) => r.sample_id)).size < 2 && chosen.length) || (choice === 'grade' && chosen.length && !chosen.some((r) => r.grade))) setChoice('one'); }, [sel.join()]);
  const create = async () => {
    setBusy(true);
    try {
      const r = await api<any>('/reports', { body: { testIds: sel, groups } });
      if (r.ids?.length > 1) { ok(`${r.ids.length} report drafts created`); nav('/reports'); } else nav(`/documents/${r.id}`);
    } finally { setBusy(false); }
  };
  const label = (t: any) => `${t.set_count > 1 ? `Set ${t.set_no}: ` : ''}${t.report_name || t.billing_name}${t.set_label ? ` – ${t.set_label}` : ''}${t.completed_at ? ` (tested ${dmy(t.completed_at)})` : ''}`;
  return (
    <>
      <PageHeader title="Prepare test report" subtitle="Only observation sheets accepted by a reviewer appear here. Tick the parameters for the report – pending results (e.g. 28-day cubes) can follow on a later report."
        actions={<Button disabled={!fresh.length || withoutNew(groups, chosen)} loading={busy} onClick={create}>Create {nReports > 1 ? `${nReports} report drafts` : 'report draft'} ({sel.length} test{sel.length === 1 ? '' : 's'})</Button>} />
      <Paper withBorder p="sm" mb="sm">
        <Switch label="Show results already issued (to repeat them on a new report)" checked={withReported} onChange={(e) => { setWithReported(e.currentTarget.checked); setSel([]); }} />
      </Paper>
      {!rows.length && <Empty>{withReported
        ? 'Earlier results are offered only for samples that still have a result waiting for a report (for example the 28-day cubes after the 7-day report).'
        : 'No accepted tests waiting for a report. Tests appear here after a reviewer accepts their observation sheets.'}{(onDrafts ?? []).length ? ' Tests already on a report draft are listed below – open the draft to continue.' : ''}</Empty>}
      {sel.length > 0 && <Alert variant="light" mb="sm">You can add other {selType ?? ''} samples of the same client to this report; each sample becomes a result column. NABL and Non-NABL samples always go on separate reports.{sel.length > fresh.length ? ' Results issued earlier are repeated as they are – the earlier report is not changed.' : ''}</Alert>}
      {chosen.length > 1 && (
        <Paper withBorder p="sm" mb="sm">
          <SplitChooser tests={chosen} choice={choice} onChoice={setChoice} place={place} onPlace={setPlace} />
          {asked && <Text size="xs" c="dimmed">Chosen at registration: {{ one: 'one report for all sets', grade: 'one report per grade', set: 'one report per set' }[asked as 'one']}.</Text>}
        </Paper>
      )}
      <Stack>
        {[...bySample.entries()].map(([sid, tests]) => {
          const ids = tests.filter((t) => !t.reported_in).map((t) => t.id); const all = ids.length > 0 && ids.every((i) => sel.includes(i));
          const disabled = !!selClient && (selClient !== tests[0].client_id || (selType ?? '') !== (tests[0].accreditation ?? ''));
          return (
            <Paper key={sid} withBorder p="sm" opacity={disabled ? 0.5 : 1}>
              <Group justify="space-between">
                <Checkbox disabled={disabled || !ids.length} checked={all} indeterminate={!all && ids.some((i) => sel.includes(i))} onChange={(e) => toggle(ids, e.currentTarget.checked)}
                  label={<Text fw={600}>{tests[0].sample_code} <Text span size="sm" c="dimmed">· {tests[0].client_name} · {tests[0].material} · {tests[0].accreditation ?? ''}</Text></Text>} />
              </Group>
              <Group mt={6} ml={30} gap="lg">
                {tests.map((t) => <Checkbox key={t.id} disabled={disabled} size="xs" checked={sel.includes(t.id)} onChange={(e) => toggle([t.id], e.currentTarget.checked)}
                  label={<Group gap={6}><span>{label(t)}</span>{t.reported_in && <Badge size="xs" variant="light" color="gray">issued in {t.reported_in}</Badge>}</Group>} />)}
              </Group>
              {(waiting ?? []).some((w) => w.sample_id === sid) && <Text size="xs" c="dimmed" mt={6} ml={30}>Waiting, not ready for a report yet: {(waiting ?? []).filter((w) => w.sample_id === sid).map((w) => `${w.set_count > 1 ? `Set ${w.set_no} ` : ''}${w.set_label || w.report_name || w.billing_name} (${TEST_STATUS_LABEL[w.status as keyof typeof TEST_STATUS_LABEL].toLowerCase()})`).join('; ')}</Text>}
            </Paper>
          );
        })}
      </Stack>
      {(onDrafts ?? []).length > 0 && (
        <Paper withBorder p="sm" mt="md">
          <Text fw={600} size="sm">Already on a report draft</Text>
          <Text size="xs" c="dimmed" mb={6}>These results are on a report that has not been issued yet. Open the draft to edit, refresh or send it for verification; cancel the draft to prepare them again.</Text>
          <Stack gap={4}>
            {[...new Map((onDrafts ?? []).map((t) => [t.report_id, t])).values()].map((t) => {
              const tests = (onDrafts ?? []).filter((x) => x.report_id === t.report_id);
              return (
                <Group key={t.report_id} justify="space-between" wrap="nowrap">
                  <Text size="sm">{t.client_name} · {tests.map((x) => `${x.sample_code} ${x.report_name || x.billing_name}`).join(', ')} <Badge size="xs" variant="light" color="gray">{t.report_status}</Badge></Text>
                  <Button size="compact-xs" variant="light" onClick={() => nav(`/documents/${t.report_id}`)}>Open draft</Button>
                </Group>
              );
            })}
          </Stack>
        </Paper>
      )}
    </>
  );
}
