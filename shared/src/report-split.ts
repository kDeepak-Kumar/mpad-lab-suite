/** Which tests go on which report when a customer wants the sets reported separately. */
export type SplitMode = 'one' | 'grade' | 'set' | 'sample';
export const REPORT_SPLITS: { value: 'one' | 'grade' | 'set'; label: string }[] = [
  { value: 'one', label: 'One report for all sets' }, { value: 'grade', label: 'One report per grade' }, { value: 'set', label: 'One report per set' },
];
export interface SplitTest { id: number; sample_id: number; template_code: string; grade?: string; /** Already issued on an earlier report and only repeated. */ repeated?: boolean }

/** Test ids of each report. Repeated results follow the new results they belong with: every report holds something new. */
export function splitReports(tests: SplitTest[], mode: SplitMode): number[][] {
  const fresh = tests.filter((t) => !t.repeated), repeated = tests.filter((t) => t.repeated);
  if (!fresh.length) return [];
  if (mode === 'one') return [tests.map((t) => t.id)];
  const key = (t: SplitTest) => (mode === 'set' ? `${t.id}` : mode === 'sample' ? `${t.sample_id}` : `${t.template_code}|${t.grade ?? ''}`);
  const groups = new Map<string, SplitTest[]>();
  for (const t of fresh) groups.set(key(t), [...(groups.get(key(t)) ?? []), t]);
  const out = [...groups.values()];
  for (const r of repeated) {
    const match = mode === 'set' ? out.filter((g) => g[0].sample_id === r.sample_id) : [groups.get(key(r)) ?? out.find((g) => g.some((t) => t.sample_id === r.sample_id)) ?? out[0]];
    for (const g of match) g.push(r);
  }
  return out.map((g) => g.map((t) => t.id));
}
