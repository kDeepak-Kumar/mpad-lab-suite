import { useEffect, useState } from 'react';
import { Alert, Button, Group, Modal, Paper, SegmentedControl, Select, Stack, Text } from '@mantine/core';
import { splitReports, type SplitMode } from '@suite/shared';
import { api, ok, useApi } from '../api';

/** A test that can go on a report, as the server lists it. */
export interface ReportTest { id: number; sample_id: number; sample_code: string; template_code: string; report_name?: string; billing_name?: string; set_label: string; grade: string; set_no: number; set_count: number; cubes: number; age?: string | null; reported_in?: string | null }
export type Choice = SplitMode | 'custom';
/** Report number (1, 2, 3 …) chosen by hand for each test. */
export type Placement = Record<number, number>;

const nameOf = (t: ReportTest) => t.report_name || t.billing_name || 'Test';
const setName = (t: ReportTest) => `${t.set_count > 1 ? `Set ${t.set_no} · ` : ''}${t.set_label || nameOf(t)}`;
const n = (x: number, one: string) => `${x} ${one}${x === 1 ? '' : 's'}`;

export function groupTests(tests: ReportTest[], choice: Choice, place: Placement): number[][] {
  if (choice !== 'custom') return splitReports(tests.map((t) => ({ ...t, repeated: !!t.reported_in })), choice);
  const by = new Map<number, number[]>();
  for (const t of tests) by.set(place[t.id] ?? 1, [...(by.get(place[t.id] ?? 1) ?? []), t.id]);
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, ids]) => ids);
}
/** What is on one report, in a few words: "M25 – 2 sets (6 cubes)". */
export function describe(tests: ReportTest[]): string {
  const by = new Map<string, ReportTest[]>();
  for (const t of tests) { const k = `${t.template_code}|${t.grade}`; by.set(k, [...(by.get(k) ?? []), t]); }
  return [...by.values()].map((g) => {
    const cubes = g.reduce((a, t) => a + t.cubes, 0), ages = [...new Set(g.map((t) => t.age).filter(Boolean))];
    const old = g.filter((t) => t.reported_in).length;
    return `${g[0].grade || nameOf(g[0])}${g[0].grade || g.length > 1 ? ` – ${n(g.length, 'set')}` : ''}${cubes ? ` (${n(cubes, 'cube')})` : ''}${ages.length ? `, ${ages.join(' and ')} days` : ''}${old ? `, ${old} issued earlier` : ''}`;
  }).join('; ');
}
/** Reports that would hold only results issued before. */
export const withoutNew = (groups: number[][], tests: ReportTest[]) => groups.some((g) => g.every((id) => tests.find((t) => t.id === id)?.reported_in));

/** The choice, and a plain list of the reports it gives. */
export function SplitChooser({ tests, choice, onChoice, place, onPlace }: { tests: ReportTest[]; choice: Choice; onChoice: (c: Choice) => void; place: Placement; onPlace: (p: Placement) => void }) {
  const groups = groupTests(tests, choice, place);
  const samples = new Set(tests.map((t) => t.sample_id)).size;
  const grades = tests.some((t) => t.grade);
  const options = [
    { value: 'one', label: 'One report' }, ...(grades ? [{ value: 'grade', label: 'One per grade' }] : []), { value: 'set', label: grades ? 'One per set' : 'One per test' },
    ...(samples > 1 || choice === 'sample' ? [{ value: 'sample', label: 'One per sample' }] : []), { value: 'custom', label: 'Choose myself' },
  ];
  // starting to choose by hand keeps the split that was on screen
  const pick = (c: Choice) => { if (c === 'custom') onPlace(Object.fromEntries(groups.flatMap((g, i) => g.map((id) => [id, i + 1])))); onChoice(c); };
  const max = Math.min(tests.length, 20);
  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>How does the customer want the reports?</Text>
      <div style={{ overflowX: 'auto' }}><SegmentedControl size="xs" aria-label="How to split the reports" value={choice} onChange={(v) => pick(v as Choice)} data={options} /></div>
      {choice === 'custom' && <Stack gap={6}>
        {tests.map((t) => (
          <Group key={t.id} justify="space-between" wrap="nowrap" gap="xs">
            <Text size="sm" style={{ minWidth: 0 }}>{samples > 1 ? `${t.sample_code} · ` : ''}{setName(t)}</Text>
            <Select size="xs" w={110} style={{ flexShrink: 0 }} aria-label={`Report for ${setName(t)}`} allowDeselect={false} data={Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: `Report ${i + 1}` }))}
              value={String(place[t.id] ?? 1)} onChange={(v) => onPlace({ ...place, [t.id]: Number(v) })} />
          </Group>))}
      </Stack>}
      <div role="list" aria-label="Reports to be created">
        {groups.map((g, i) => (
          <Paper key={i} withBorder px="sm" py={6} radius="md" mb={6} role="listitem"><Text size="sm"><b>Report {i + 1}:</b> {describe(tests.filter((t) => g.includes(t.id)))}</Text></Paper>))}
      </div>
      {withoutNew(groups, tests) && <Alert color="orange" variant="light" py={6}>Every report needs at least one result that was not issued before.</Alert>}
    </Stack>
  );
}

/** Split a report that is already prepared (up to signing), for a customer who asks late. */
export function SplitReportModal({ id, edited, checked, onClose, onDone }: { id: number; edited: boolean; checked: boolean; onClose: () => void; onDone: (ids: number[]) => void }) {
  const { data } = useApi<{ tests: ReportTest[]; choice?: 'one' | 'grade' | 'set' }>(`/reports/${id}/sets`, [id]);
  const [choice, setChoice] = useState<Choice>('set');
  const [place, setPlace] = useState<Placement>({});
  const [busy, setBusy] = useState(false);
  const tests = data?.tests ?? [];
  useEffect(() => { if (data) setChoice(data.choice && data.choice !== 'one' ? data.choice : new Set(data.tests.map((t) => t.grade)).size > 1 ? 'grade' : 'set'); }, [data]);
  const groups = groupTests(tests, choice, place);
  const split = async () => {
    setBusy(true);
    try { const r = await api<{ ids: number[] }>(`/reports/${id}/split`, { body: { groups } }); ok(`Split into ${r.ids.length} report drafts`); onDone(r.ids); }
    catch { /* shown */ } finally { setBusy(false); }
  };
  return (
    <Modal opened onClose={onClose} title="Split report" size="lg">
      <Stack>
        {data && <SplitChooser tests={tests} choice={choice} onChoice={setChoice} place={place} onPlace={setPlace} />}
        <Text size="xs" c="dimmed">This draft becomes Report 1 and the others are new drafts. Customer details, remarks and notes are copied to each.{checked ? ' Each one has to be verified again before signing.' : ''}</Text>
        {edited && <Alert color="orange" variant="light" py={6}>This report was edited by hand. The split reports are laid out again from the results, so those edits are lost.</Alert>}
        <Group justify="flex-end"><Button variant="default" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={groups.length < 2 || withoutNew(groups, tests)} onClick={split}>{groups.length < 2 ? 'Split report' : `Split into ${groups.length} reports`}</Button></Group>
      </Stack>
    </Modal>
  );
}
