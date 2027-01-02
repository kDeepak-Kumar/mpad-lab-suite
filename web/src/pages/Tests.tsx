import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ActionIcon, Alert, Button, Checkbox, Grid, Group, Menu, Paper, Select, SimpleGrid, Stack, Tabs, Text, TextInput, Textarea, Timeline, Modal, Badge, List, Tooltip } from '@mantine/core';
import { IconAlertTriangle, IconCopy, IconCheck, IconDots, IconPrinter, IconTemplate, IconTestPipe } from '@tabler/icons-react';
import { emptyInput, envApplies, evaluateObservation, splitCubeRows, normalizeObservation, parseNumberInput, reportParts, formatValue, chartSeries, allCharts, fillRefs, boreLogData, renderSampleCalc, TEST_STATUS_LABEL, type ObservationInput, type ObservationTemplate } from '@suite/shared';
import { api, dmy, fail, listTotal, ok, useApi, localToday } from '../api';
import { useMe, hasRole } from '../App';
import { useCan, isAdmin } from '../ctx';
import { ListView } from '../components/ListView';
import { PageHeader, Pill, SimpleTable, StatusBadge, TypeBadge, Loading } from '../components/ui';
import { LineChart } from '../doc/Chart';
import { BoreLog, SoilLegend } from '../doc/BoreLog';
import { AdminDelete, RecordInfo } from '../components/RecordAdmin';

const STEPS = ['returned', 'pending', 'in_progress', 'submitted', 'accepted', 'reported'];
/** One line per test of a sample: its sets are opened from the sheet, so several sets do not look like several tests. */
function groupSets(rows: any[] | null): any[] | null {
  if (!rows) return rows;
  const by = new Map<string, any[]>();
  for (const t of rows) { const k = `${t.sample_id}|${t.catalog_id ?? `t${t.id}`}`; by.set(k, [...(by.get(k) ?? []), t]); }
  return [...by.values()].map((g) => {
    if (g.length === 1) return { ...g[0], sets: 1 };
    const sets = [...g].sort((a, b) => a.id - b.id);
    // the line shows, and opens, the set that is furthest behind
    const next = [...sets].sort((a, b) => STEPS.indexOf(a.status) - STEPS.indexOf(b.status))[0];
    const open = sets.filter((t) => t.status === next.status && t.due_date).map((t) => t.due_date).sort();
    return { ...next, sets: sets.length, set_labels: [...new Set(sets.map((t) => t.set_label).filter(Boolean))], due_date: open[0] ?? next.due_date, assignee: [...new Set(sets.map((t) => t.assignee).filter(Boolean))].join(', ') || null };
  });
}

export function TestsPage() {
  const me = useMe();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') ?? (me.user.role === 'technician' ? 'mine' : ['reviewer', 'signatory'].includes(me.user.role) ? 'review' : 'open');
  const q = tab === 'mine' ? '?mine=1&status=pending,in_progress,returned' : tab === 'open' ? '?status=pending,in_progress,returned' : tab === 'review' ? '?status=submitted' : tab === 'accepted' ? '?status=accepted' : '';
  const [sq, setSq] = useState('');
  const path = `/tests${q}${sq ? `${q ? '&' : '?'}q=${encodeURIComponent(sq)}` : ''}`;
  const { data } = useApi<any[]>(path, [tab, sq]);
  const rows = useMemo(() => groupSets(data), [data]);
  const all = listTotal(data);
  const nav = useNavigate();
  const today = localToday();
  return (
    <>
      <PageHeader title="Tests & observation sheets" subtitle="Technicians enter observations; reviewers accept or return them" />
      <Tabs value={tab} onChange={(t) => setSp({ tab: t ?? 'open' })} mb="sm">
        <Tabs.List><Tabs.Tab value="mine">My tests</Tabs.Tab><Tabs.Tab value="open">All open</Tabs.Tab><Tabs.Tab value="review">To review</Tabs.Tab><Tabs.Tab value="accepted">Accepted</Tabs.Tab><Tabs.Tab value="all">All</Tabs.Tab></Tabs.List>
      </Tabs>
      <ListView id={`tests-${tab}`} rows={rows} total={data && all !== undefined && all > data.length ? all : undefined} onServerSearch={setSq} onRow={(t) => nav(`/tests/${t.id}`)} empty={({ mine: 'No tests are assigned to you right now.', open: 'No tests are open. New ones appear when samples are registered.', review: 'Nothing is waiting for review.', accepted: 'No accepted tests are waiting for a report.' } as Record<string, string>)[tab] ?? 'No tests yet.'} columns={[
        { key: 'test', label: 'Test', value: (t) => t.report_name || t.billing_name, render: (t) => <><Text size="sm" fw={550}>{t.report_name || t.billing_name}</Text>{t.sets > 1 ? <Text size="xs" c="dimmed">{t.sets} sets{t.set_labels.length ? `: ${t.set_labels.slice(0, 3).join(' | ')}${t.set_labels.length > 3 ? ' …' : ''}` : ''}</Text> : t.set_label && <Text size="xs" c="dimmed">{t.set_label}</Text>}</>, filter: 'select' },
        { key: 'sample_code', label: 'Job code' }, { key: 'accreditation', label: 'Type', type: 'badge' }, { key: 'client_name', label: 'Client', filter: 'select' },
        { key: 'assignee', label: 'Assigned', filter: 'select' }, { key: 'sets', label: 'Sets', type: 'number', hidden: true },
        { key: 'due_date', label: 'Due', type: 'date', render: (t) => (t.due_date && t.due_date < today && ['pending', 'in_progress', 'returned'].includes(t.status) ? <Pill tone="bad">Overdue · {dmy(t.due_date)}</Pill> : t.due_date === today && ['pending', 'in_progress', 'returned'].includes(t.status) ? <Pill tone="warn">Today</Pill> : <span className="tnum">{dmy(t.due_date)}</span>) },
        { key: 'status', label: 'Status', type: 'status' }]} />
    </>
  );
}

export function TestSheetPage() {
  const { id } = useParams();
  const me = useMe();
  const can = useCan();
  const admin = isAdmin(me as never);
  const nav = useNavigate();
  const { data: t, reload } = useApi<any>(`/tests/${id}`, [id]);
  const [obs, setObs] = useState<ObservationInput | null>(null);
  const [dates, setDates] = useState<{ started_at: string; completed_at: string; env_temp: string; env_rh: string }>({ started_at: '', completed_at: '', env_temp: '', env_rh: '' });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);

  useEffect(() => {
    if (!t) return;
    const tpl = t.template as ObservationTemplate;
    const base = emptyInput(tpl);
    const saved = t.observation as ObservationInput | null;
    setObs(saved ? { ...base, ...saved, grids: { ...base.grids, ...(saved.grids ?? {}) } } : base);
    setDates({ started_at: t.started_at ?? localToday(), completed_at: t.completed_at ?? '', env_temp: t.env_temp ?? '', env_rh: t.env_rh ?? '' });
    setDirty(false);
  }, [t]);

  const tpl = t?.template as ObservationTemplate | undefined;
  const result = useMemo(() => {
    if (!tpl || !obs) return null;
    // use the selected equipment's calibration data live
    const eq: ObservationInput['equipment'] = {};
    for (const slot of tpl.equipment ?? []) {
      const sel = obs.equipment?.[slot.key]; const e = t.equipment.find((x: any) => x.id === sel?.id);
      // locked sheets keep the calibration values they were saved with
      const locked = !['pending', 'in_progress', 'returned'].includes(t.status) && sel?.data && Object.keys(sel.data).length;
      eq[slot.key] = locked ? sel! : e ? { id: e.id, name: e.name, data: e.data ?? {} } : null;
    }
    return evaluateObservation(tpl, { ...obs, equipment: eq });
  }, [tpl, obs, t]);

  if (!t || !obs || !tpl || !result) return <Loading />;
  const editable = (['pending', 'in_progress', 'returned'].includes(t.status) && can('enterObservations')) || (admin && t.status !== 'reported');
  const canReview = (t.status === 'submitted' || (admin && ['in_progress', 'returned'].includes(t.status))) && can('reviewTests');
  const setHeader = (k: string, v: any) => { setObs({ ...obs, header: { ...obs.header, [k]: v } }); setDirty(true); };
  // keep exactly what is typed ("12.", "0.0", "-") – numbers are read when calculating and saving
  const setConst = (k: string, v: string) => { const c = { ...(obs.constants ?? {}) }; if (v === '') delete c[k]; else c[k] = v as never; setObs({ ...obs, constants: c }); setDirty(true); };
  const setCell = (g: string, i: number, k: string, v: string, text = false) => {
    const rows = [...(obs.grids[g] ?? [])]; rows[i] = { ...rows[i], [k]: v === '' ? null : v };
    void text;
    setObs({ ...obs, grids: { ...obs.grids, [g]: rows } }); setDirty(true);
  };
  const save = async (reason?: string) => {
    setBusy(true);
    try {
      const r = await api<any>(`/tests/${t.id}/observation`, { method: 'PUT', body: { observation: normalizeObservation(tpl!, obs).input, started_at: dates.started_at || null, completed_at: dates.completed_at || null, env_temp: dates.env_temp || null, env_rh: dates.env_rh || null, reason } });
      setDirty(false); ok('Observation sheet saved'); await reload(); return r;
    } finally { setBusy(false); }
  };
  const submit = async () => {
    if (dirty || t.status === 'pending') await save();
    await api(`/tests/${t.id}/submit`, { method: 'POST' }); ok('Submitted for review'); reload();
  };
  const splitSets = async () => {
    setBusy(true);
    try {
      if (dirty) await save('Cubes split into sets of 3');
      const r = await api<{ ids: number[]; report: { id: number; layoutKept: boolean } | null }>(`/tests/${t.id}/split-sets`, { body: { reason: 'Cubes split into sets of 3' } });
      ok(`Split into ${r.ids.length} sets – each has its own average.${r.report ? r.report.layoutKept ? ' Open the report draft and press “Rebuild layout”.' : ' The report draft is updated.' : ''}`);
      await reload();
    } finally { setBusy(false); }
  };
  const useNewSheet = async () => {
    setBusy(true);
    try {
      if (dirty) await save('Moved to the new observation sheet');
      await api(`/tests/${t.id}/upgrade-sheet`, { method: 'POST' });
      ok('New sheet opened – check the readings that were carried over'); await reload();
    } finally { setBusy(false); }
  };
  const review = async (action: 'accept' | 'return', note?: string) => {
    if (dirty) await save();
    await api(`/tests/${t.id}/review`, { body: { action, note } }); ok(action === 'accept' ? 'Accepted – ready for the report' : 'Returned to the technician'); reload();
  };
  const inputIssues = normalizeObservation(tpl, obs).issues;
  const errors = [...result.checks.filter((c) => c.level === 'error'), ...inputIssues.map((m) => ({ level: 'error' as const, message: m }))];
  const s = t.sample;
  const cubeSets = tpl.code === 'CUBE-COMP' ? splitCubeRows(obs.grids.cubes ?? []) : null;

  return (
    <>
      <header className="ws-head ws-sticky no-print">
        <div className="ws-id">
          <div className="rec-eyebrow"><span className="tnum">{s.code}</span> · {tpl.method}</div>
          <div className="rec-title-row"><h1 className="rec-title">{t.catalog?.report_name || tpl.name}</h1><StatusBadge status={t.status} /><TypeBadge value={s.accreditation} />{tpl.simplified && <Pill tone="warn">Simplified sheet</Pill>}</div>
          <div className="rec-meta"><span>{t.client?.name}{t.site ? ` · ${t.site.name}` : ''}</span>{t.due_date && <span className="tnum">Due {dmy(t.due_date)}</span>}{dirty && editable && <span className="ws-saving">Unsaved changes</span>}</div>
        </div>
        <div className="ws-actions">
          {t.report_id && <Button variant="default" onClick={() => nav(`/documents/${t.report_id}`)}>Open report</Button>}
          {canReview && <Button variant="default" color="red" onClick={() => setReturnOpen(true)}>Return for correction</Button>}
          {canReview && <Button color="accent" leftSection={<IconCheck size={16} />} onClick={() => review('accept')}>Accept</Button>}
          {editable && <Button variant="default" loading={busy} disabled={!dirty} onClick={() => (t.status === 'returned' ? setReasonOpen(true) : save())}>Save</Button>}
          {editable && ['pending', 'in_progress', 'returned'].includes(t.status) && <Tooltip label={errors.length && !admin ? 'Fix the highlighted entries first' : 'Locks the sheet and sends it to the reviewer'}><Button loading={busy} disabled={errors.length > 0 && !admin} onClick={async () => { if (t.status === 'returned' && dirty) setReasonOpen(true); else await submit(); }}>Submit for review</Button></Tooltip>}
          {t.status === 'accepted' && can('prepareReports') && <Button color="accent" onClick={() => nav('/reports/prepare')}>Prepare report</Button>}
          <Menu position="bottom-end" width={220}>
            <Menu.Target><Tooltip label="More actions"><ActionIcon variant="default" size={36} aria-label="More actions"><IconDots size={16} /></ActionIcon></Tooltip></Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconPrinter size={15} />} onClick={() => window.print()}>Print sheet</Menu.Item>
              {can('manageTemplates') && <Menu.Item leftSection={<IconTemplate size={15} />} onClick={() => nav(`/settings/templates/obs/${encodeURIComponent(tpl.code)}`)}>Edit sheet template</Menu.Item>}
              <Menu.Item leftSection={<IconTestPipe size={15} />} onClick={() => nav(`/samples?open=${s.id}`)}>Open sample {s.code}</Menu.Item>
              {can('samples') && <Menu.Item leftSection={<IconCopy size={15} />} onClick={async () => {
                // another set of the same test on this sample (second set of cubes, another diameter / brand of steel)
                try { const r = await api<{ id: number }>(`/samples/${s.id}/tests`, { method: 'POST', body: { from_test: t.id } }); ok('Another set added – grade, dates and brand carried over; enter its readings.'); nav(`/tests/${r.id}`); }
                catch (e) { fail((e as Error).message); }
              }}>Add another set of this test</Menu.Item>}
            </Menu.Dropdown>
          </Menu>
          <AdminDelete object="test" id={t.id} compact onDeleted={() => nav('/tests')} />
        </div>
      </header>
      {t.status === 'returned' && t.review_note && <Alert color="red" mb="sm" title={`Returned by ${t.reviewedBy ?? 'reviewer'}`}>{t.review_note}</Alert>}
      {t.status === 'submitted' && !canReview && <Alert mb="sm">Submitted on {new Date(t.submitted_at).toLocaleString('en-IN')} – waiting for review. The sheet is locked.</Alert>}
      {t.newer_sheet && editable && <Alert variant="light" mb="sm" className="no-print" title="There is a newer version of this observation sheet">
        <Group justify="space-between" gap="xs"><Text size="sm">Your readings are carried over. Check them on the new sheet before you submit.</Text><Button size="xs" loading={busy} onClick={useNewSheet}>Use the new sheet</Button></Group>
      </Alert>}
      {tpl.instructions && editable && <Alert variant="light" mb="sm">{tpl.instructions}</Alert>}
      {t.sets?.length > 1 && (
        <Group gap={6} mb="sm" className="no-print" role="group" aria-label="Sets on this sample">
          <Text size="sm" fw={600}>Sets on this sample</Text>
          {t.sets.map((x: any, i: number) => <Button key={x.id} size="compact-sm" variant={x.id === t.id ? 'filled' : 'default'} aria-current={x.id === t.id ? 'page' : undefined}
            leftSection={['submitted', 'accepted', 'reported'].includes(x.status) ? <IconCheck size={13} /> : undefined}
            onClick={async () => { if (x.id === t.id) return; if (dirty && editable) { if (t.status === 'returned') { if (!window.confirm('Leave this sheet without saving your changes?')) return; } else await save(); } nav(`/tests/${x.id}`); }}>Set {i + 1}{x.set_label ? ` · ${x.set_label.split(' · ').slice(0, 2).join(' · ')}` : ''}</Button>)}
        </Group>
      )}
      <Grid>
        <Grid.Col span={{ base: 12, xl: 8 }}>
          <div className="print-root">
            <Paper withBorder p="md" radius="md">
              <Stack gap="sm">
                <Group justify="space-between" align="flex-start">
                  <div><Text fw={700}>OBSERVATION SHEET – {tpl.name.toUpperCase()}</Text><Text size="sm">{tpl.method}</Text></div>
                  {tpl.docControl && <Text size="xs" c="dimmed" ta="right">Doc: {tpl.docControl.docNo} · Issue {tpl.docControl.issueNo}{tpl.docControl.issueDate ? ` · ${tpl.docControl.issueDate}` : ''} · Amd {tpl.docControl.amendmentNo}</Text>}
                </Group>
                <SimpleGrid cols={{ base: 2, md: 4 }} spacing={6}>
                  <Info k="Job code" v={s.code} /><Info k="Sample ID" v={s.sample_label || s.code.split('/').slice(-3, -2)[0]} /><Info k="Received" v={dmy(s.received_date)} /><Info k="Quantity" v={s.quantity} />
                  <Info k="Condition" v={s.condition} /><Info k="ULR" v={s.ulr} /><Info k="Due date" v={dmy(t.due_date)} />
                  <Info k="Template" v={`${tpl.code} v${tpl.version}`} />
                </SimpleGrid>
                <SimpleGrid cols={{ base: 2, md: 4 }}>
                  <TextInput size="xs" type="date" label="Test started" min={s?.received_date ?? undefined} max={localToday()} value={dates.started_at} disabled={!editable} onChange={(e) => { setDates({ ...dates, started_at: e.currentTarget.value }); setDirty(true); }} />
                  <TextInput size="xs" type="date" label="Test completed" min={dates.started_at || undefined} max={localToday()} value={dates.completed_at} disabled={!editable} onChange={(e) => { setDates({ ...dates, completed_at: e.currentTarget.value }); setDirty(true); }} />
                  {envApplies(s?.material) && !tpl.headerFields.some((f) => f.key === 'temp') && <TextInput size="xs" label="Lab temperature (°C)" inputMode="decimal" placeholder="27" description="Printed under Environmental conditions" value={dates.env_temp} disabled={!editable} onChange={(e) => { setDates({ ...dates, env_temp: e.currentTarget.value }); setDirty(true); }} />}
                  {envApplies(s?.material) && !tpl.headerFields.some((f) => f.key === 'rh') && <TextInput size="xs" label="Relative humidity (%)" inputMode="decimal" placeholder="65" value={dates.env_rh} disabled={!editable} onChange={(e) => { setDates({ ...dates, env_rh: e.currentTarget.value }); setDirty(true); }} />}
                  {tpl.headerFields.map((f) => f.type === 'select'
                    ? <Select key={f.key} size="xs" label={`${f.label}${f.unit ? ` (${f.unit})` : ''}`} required={f.required} data={f.options ?? []} value={(obs.header[f.key] as string) ?? (f.default !== undefined ? String(f.default) : null)} disabled={!editable} onChange={(v) => setHeader(f.key, v)} description={f.help} />
                    : <TextInput key={f.key} size="xs" label={`${f.label}${f.unit ? ` (${f.unit})` : ''}`} required={f.required} type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'number' ? 'decimal' : undefined}
                        placeholder={f.default !== undefined ? String(f.default) : undefined} description={f.help}
                        error={f.type === 'number' && parseNumberInput(obs.header[f.key]) === undefined ? 'Enter a number' : undefined}
                        value={(obs.header[f.key] as string) ?? ''} disabled={!editable} onChange={(e) => setHeader(f.key, f.type === 'number' ? (e.currentTarget.value === '' ? null : e.currentTarget.value) : e.currentTarget.value)} />)}
                  {(tpl.equipment ?? []).map((slot) => {
                    const sel = obs.equipment?.[slot.key]?.id; const e = t.equipment.find((x: any) => x.id === sel);
                    return <Select key={slot.key} size="xs" label={slot.label} required disabled={!editable} value={sel ? String(sel) : null}
                      description={e ? `Cert ${e.cert_no ?? '—'} · due ${dmy(e.due_date)}` : undefined}
                      data={t.equipment.filter((x: any) => x.category === slot.category).map((x: any) => ({ value: String(x.id), label: `${x.name}${x.due_date && x.due_date < localToday() ? ' (calibration expired)' : ''}`, disabled: x.due_date && x.due_date < localToday() }))}
                      onChange={(v) => { setObs({ ...obs, equipment: { ...(obs.equipment ?? {}), [slot.key]: v ? { id: Number(v), name: '', data: {} } : null } }); setDirty(true); }} />;
                  })}
                </SimpleGrid>
                {(tpl.constants.length > 0 || tpl.derived.length > 0) && (
                  <Paper withBorder p="xs" bg="#fafbfc">
                    <Text size="xs" fw={600} mb={4}>Constants (from calibration or entered) and derived values</Text>
                    <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing={6} verticalSpacing={4}>
                      {tpl.constants.map((c) => {
                        const manual = obs.constants?.[c.key] !== undefined && obs.constants?.[c.key] !== null;
                        const src = c.fromEquipment ? 'calibration value' : 'standard value';
                        return c.locked || !editable
                          ? <Text key={c.key} size="xs">{c.label}: <b>{formatValue(result.scalars[c.key] as never) || '—'}</b> {c.unit} <Text span c="dimmed">({manual ? 'entered' : src})</Text></Text>
                          : <TextInput key={c.key} size="xs" label={`${c.label}${c.unit ? ` (${c.unit})` : ''}`} inputMode="decimal"
                              description={manual ? 'Entered manually – clear to use the ' + src : c.note ?? `Using the ${src}`}
                              placeholder={formatValue(result.scalars[c.key] as never) || (c.fromEquipment ? 'select equipment or enter' : '')}
                              styles={manual ? { input: { borderColor: '#eda100', background: '#fffaf0' } } : undefined}
                              error={manual && parseNumberInput(obs.constants![c.key]) === undefined ? 'Enter a number' : undefined}
                              value={manual ? String(obs.constants![c.key]) : ''} onChange={(e) => setConst(c.key, e.currentTarget.value)} />;
                      })}
                      {tpl.derived.map((c) => <Text key={c.key} size="xs" style={{ alignSelf: 'end' }}>{c.label}: <b>{formatValue(result.scalars[c.key] as never, c.decimals) || '—'}</b> {c.unit}</Text>)}
                    </SimpleGrid>
                  </Paper>
                )}
                {tpl.grids.map((g) => (
                  <div key={g.key} style={{ overflowX: 'auto' }}>
                    <Text size="sm" fw={600} mb={4}>{g.label}</Text>
                    <table className="grid-input">
                      <thead><tr><th style={{ width: 36, minWidth: 36 }}>#</th>{g.columns.filter((c) => !c.hidden).map((c) => <th key={c.key} style={{ minWidth: c.width ? c.width * 10 : c.text || c.options ? 150 : /^r\d+$/.test(c.key) ? 44 : 72 }}>{c.label}{c.unit ? <><br /><span style={{ fontWeight: 400 }}>({c.unit})</span></> : null}</th>)}</tr></thead>
                      <tbody>
                        {(obs.grids[g.key] ?? []).map((row, i) => (
                          <tr key={i}>
                            <td className="fixed">{i + 1}</td>
                            {g.columns.filter((c) => !c.hidden).map((c) => c.input
                              ? <td key={c.key} style={c.text ? { minWidth: 120 } : undefined}>{c.options
                                  ? <select value={row[c.key] === null || row[c.key] === undefined ? '' : String(row[c.key])} disabled={!editable} onChange={(e) => setCell(g.key, i, c.key, e.currentTarget.value, true)}><option value="" />{c.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
                                  : <input inputMode={c.text || c.key === 'id' ? 'text' : 'decimal'} className={!c.text && parseNumberInput(row[c.key]) === undefined ? 'bad' : undefined} title={!c.text && parseNumberInput(row[c.key]) === undefined ? 'Not a number' : undefined}
                                      placeholder={c.defaultFrom ? formatValue(result.scalars[c.defaultFrom] as never) : undefined}
                                      value={row[c.key] === null || row[c.key] === undefined ? '' : String(row[c.key])} disabled={!editable} onChange={(e) => setCell(g.key, i, c.key, e.currentTarget.value, c.text)} />}</td>
                              : <td key={c.key} className={c.formula ? 'calc' : 'fixed'}>{formatValue(result.grids[g.key]?.[i]?.[c.key] as never, c.decimals)}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {editable && !g.fixedRows && <Group gap={6} mt={4} className="no-print">
                      <Button size="compact-xs" variant="subtle" onClick={() => { setObs({ ...obs, grids: { ...obs.grids, [g.key]: [...(obs.grids[g.key] ?? []), {}] } }); setDirty(true); }}>+ Add row</Button>
                      {(obs.grids[g.key]?.length ?? 0) > (g.rows ?? 1) && <Button size="compact-xs" variant="subtle" color="gray" onClick={() => { setObs({ ...obs, grids: { ...obs.grids, [g.key]: (obs.grids[g.key] ?? []).slice(0, -1) } }); setDirty(true); }}>Remove last row</Button>}
                    </Group>}
                  </div>
                ))}
                <section className="res-card" aria-label="Calculated results">
                  <div className="res-h">Results <span>calculated as you type</span></div>
                  <div className="res-grid">
                    {tpl.results.filter((r) => !r.hidden).map((r) => { const v = formatValue(result.results[r.key] as never, r.decimals); return <div key={r.key} className="res-item"><div className="res-l">{r.label}</div><div className={`res-v${v ? '' : ' empty'}`}>{v || '—'}{v && r.unit ? <small> {r.unit}</small> : null}</div></div>; })}
                  </div>
                </section>
                {inputIssues.length > 0 && <Alert color="red" icon={<IconAlertTriangle size={16} />} py={6} title="Fix these entries before saving">{inputIssues.slice(0, 6).map((m, i) => <div key={i}>{m}</div>)}</Alert>}
                {result.checks.map((c, i) => <Alert key={i} color={c.level === 'error' ? 'red' : 'orange'} icon={<IconAlertTriangle size={16} />} py={6}>{c.message}</Alert>)}
                {cubeSets && <Alert color="orange" icon={<IconAlertTriangle size={16} />} py={6} title={`${cubeSets.length} sets in one sheet`}>
                  <Text size="sm">IS 516 reports the average of 3 cubes. As it is, all {cubeSets.flat().length} cubes get one average.</Text>
                  {editable && <Button className="no-print" size="xs" mt={6} loading={busy} disabled={inputIssues.length > 0} onClick={splitSets}>Split into sets of 3</Button>}
                </Alert>}
                {setHints(tpl, result).map((m, i) => <Alert key={`set${i}`} color="orange" icon={<IconAlertTriangle size={16} />} py={6} title="More than one set in this sheet?">{m} Use <b>⋯ → Add another set of this test</b> and move those readings there; each set then gets its own lines on the report.</Alert>)}
                {allCharts(tpl).map((ch, i) => {
                  const series = chartSeries(tpl, result, ch);
                  return (series[0]?.points.length ?? 0) > 1 ? <div key={i} style={{ textAlign: 'center', breakInside: 'avoid' }}><LineChart series={series} xLog={ch.xLog} yLog={ch.yLog} yReverse={ch.yReverse} xTop={ch.xTop} xMin={ch.xMin} xMax={ch.xMax} yMin={ch.yMin} yMax={ch.yMax} fit={ch.fit} title={ch.title} xLabel={ch.xLabel} yLabel={ch.yLabel} note={ch.note ? fillRefs(ch.note, result) : undefined} /></div> : null;
                })}
                {(() => { const bl = boreLogData(tpl, result); return bl && bl.strata.length ? <div style={{ breakInside: 'avoid' }}><Text size="sm" fw={600} mb={4}>Borehole log {bl.title}</Text><BoreLog data={bl} /><SoilLegend soils={bl.strata.map((x) => x.soil)} /></div> : null; })()}
                <Group justify="space-between" mt="sm">
                  <Text size="sm">Tested by: <b>{t.enteredBy ?? '—'}</b></Text>
                  <Text size="sm">Checked by: <b>{t.reviewedBy && ['accepted', 'reported'].includes(t.status) ? t.reviewedBy : '—'}</b></Text>
                </Group>
              </Stack>
            </Paper>
          </div>
        </Grid.Col>
        <Grid.Col span={{ base: 12, xl: 4 }} className="no-print">
          <ReportOptions t={t} tpl={tpl} obs={obs} onSaved={(show) => setObs({ ...obs, show })} />
          <TestGuide tpl={tpl} />
          <Paper withBorder p="md">
            <Text fw={600} mb="xs">History and corrections</Text>
            <Timeline bulletSize={12}>
              {t.history.map((h: any) => (
                <Timeline.Item key={h.id} title={<Text size="sm">{h.action}</Text>}>
                  <Text size="xs" c="dimmed">{h.user} · {new Date(h.at).toLocaleString('en-IN')}</Text>
                  {h.detail?.note && <Text size="xs">“{h.detail.note}”</Text>}
                  {h.detail?.reason && <Text size="xs">Reason: {h.detail.reason}</Text>}
                  {Array.isArray(h.detail?.changes) && h.detail.changes.slice(0, 8).map((c: any, i: number) => <Text key={i} size="xs" c="red">{c.field}: <s>{String(c.from ?? '')}</s> → {String(c.to ?? '')}</Text>)}
                </Timeline.Item>
              ))}
            </Timeline>
            {!t.history.length && <Text size="sm" c="dimmed">No entries yet.</Text>}
            <Text size="xs" c="dimmed" mt="sm">Status: {TEST_STATUS_LABEL[t.status as keyof typeof TEST_STATUS_LABEL]}. Corrections after return keep the old value and a reason.</Text>
          </Paper>
        </Grid.Col>
      </Grid>
      <ReasonModal opened={returnOpen} title="Return for correction – what needs fixing?" onClose={() => setReturnOpen(false)} onSubmit={async (n) => { setReturnOpen(false); await review('return', n); }} />
      <ReasonModal opened={reasonOpen} title="Reason for correction" onClose={() => setReasonOpen(false)} onSubmit={async (n) => { setReasonOpen(false); await save(n); }} />
      <RecordInfo object="test" id={t.id} />
    </>
  );
}

/** Switch report rows, tables and graphs on or off for this test (customers need different parameters). */
function ReportOptions({ t, tpl, obs, onSaved }: { t: any; tpl: ObservationTemplate; obs: ObservationInput; onSaved: (show: Record<string, boolean>) => void }) {
  const can = useCan();
  const parts = reportParts(tpl);
  const [show, setShow] = useState<Record<string, boolean>>(obs.show ?? {});
  useEffect(() => { setShow(obs.show ?? {}); }, [t.id]);
  if (!parts.length) return null;
  const allowed = t.status !== 'reported' && (can('enterObservations') || can('reviewTests') || can('reportPrepare'));
  const toggle = async (key: string, on: boolean) => {
    const next = { ...show, [key]: on };
    const def = parts.find((p) => p.key === key)?.on;
    if (on === def) delete next[key];
    setShow(next);
    await api(`/tests/${t.id}/report-options`, { method: 'PUT', body: { show: next } });
    ok(t.report_id ? 'Saved – use “Refresh results” on the report draft' : 'Saved for this test'); onSaved(next);
  };
  return (
    <Paper withBorder p="md" mb="md">
      <Text fw={600} mb={2}>Show on the report</Text>
      <Text size="xs" c="dimmed" mb="xs">Untick what this customer does not need. Everything is still calculated; the template sets the defaults.</Text>
      <Stack gap={4}>
        {parts.map((p) => <Checkbox key={p.key} size="xs" label={p.label} disabled={!allowed} checked={show[p.key] ?? p.on} onChange={(e) => toggle(p.key, e.currentTarget.checked)} />)}
      </Stack>
    </Paper>
  );
}

/** Procedure, worked example and references for testers learning the test. */
function TestGuide({ tpl }: { tpl: ObservationTemplate }) {
  const calc = useMemo(() => renderSampleCalc(tpl), [tpl]);
  if (!tpl.procedure?.length && !calc.length && !tpl.references?.length) return null;
  const first = tpl.procedure?.length ? 'procedure' : calc.length ? 'calc' : 'refs';
  return (
    <Paper withBorder p="md" mb="md">
      <Text fw={600} mb={6}>How to test – {tpl.method}</Text>
      <Tabs defaultValue={first} keepMounted={false}>
        <Tabs.List mb="xs">
          {!!tpl.procedure?.length && <Tabs.Tab value="procedure">Procedure</Tabs.Tab>}
          {!!calc.length && <Tabs.Tab value="calc">Sample calculation</Tabs.Tab>}
          {!!tpl.references?.length && <Tabs.Tab value="refs">IS references</Tabs.Tab>}
        </Tabs.List>
        <Tabs.Panel value="procedure"><List type="ordered" size="sm" spacing={4}>{tpl.procedure?.map((p, i) => <List.Item key={i}>{p}</List.Item>)}</List></Tabs.Panel>
        <Tabs.Panel value="calc">
          <Stack gap={6}>{calc.map((c, i) => <Text key={i} size="sm">{c}</Text>)}</Stack>
          <Tooltip label="These numbers come from the template's worked example and are recalculated by the same formulas as this sheet." multiline w={260}><Text size="xs" c="dimmed" mt={6}>Worked example – not this sample's data</Text></Tooltip>
        </Tabs.Panel>
        <Tabs.Panel value="refs"><List size="sm" spacing={4}>{tpl.references?.map((r, i) => <List.Item key={i}>{r}</List.Item>)}</List></Tabs.Panel>
      </Tabs>
    </Paper>
  );
}

const Info = ({ k, v }: { k: string; v?: string | null }) => <Text size="xs"><Text span c="dimmed">{k}: </Text>{v || '—'}</Text>;

function ReasonModal({ opened, title, onClose, onSubmit }: { opened: boolean; title: string; onClose: () => void; onSubmit: (n: string) => void }) {
  const [n, setN] = useState('');
  return (
    <Modal opened={opened} onClose={onClose} title={title}>
      <Textarea autosize minRows={3} value={n} onChange={(e) => setN(e.currentTarget.value)} data-autofocus />
      <Group justify="flex-end" mt="sm"><Button disabled={n.trim().length < 3} onClick={() => { onSubmit(n.trim()); setN(''); }}>Submit</Button></Group>
    </Modal>
  );
}

/**
 * Several diameters or brands of steel typed into one sheet: one sheet is one set, so the report would average them together.
 */
function setHints(tpl: ObservationTemplate, result: { grids: Record<string, Record<string, unknown>[]> }): string[] {
  const out: string[] = [];
  const rows = (k: string) => (result.grids[k] ?? []) as Record<string, unknown>[];
  const n = (v: unknown) => (v === '' || v === null || v === undefined ? NaN : Number(v));
  if (/^STEEL/i.test(tpl.code)) {
    const far = rows('b').map((r, i) => ({ i: i + 1, id: String(r.id ?? ''), dev: n(r.dev) })).filter((r) => Number.isFinite(r.dev) && Math.abs(r.dev) > 15);
    if (far.length) out.push(`${far.map((r) => `Bar ${r.i}${r.id ? ` (${r.id})` : ''}`).join(', ')} ${far.length > 1 ? 'are' : 'is'} more than 15 % off the nominal mass for this diameter – ${far.length > 1 ? 'they look' : 'it looks'} like a different diameter. One sheet is one diameter and brand.`);
  }
  return out;
}
