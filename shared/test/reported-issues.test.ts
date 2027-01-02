import { describe, expect, it } from 'vitest';
import { buildLayout, carryObservation, CIVIL_LAB_TEMPLATES, emptyInput, evaluateObservation, htmlToText, LATEST_TEMPLATES, snapTest, splitCubeRows, validateTemplate, type ObservationInput, type ObservationTemplate, type TableSection } from '../src';

const tpl = (code: string) => LATEST_TEMPLATES.find((t) => t.code === code)!;
const GRADATION_SOIL_V2 = CIVIL_LAB_TEMPLATES.find((t) => t.code === 'GRADATION-SOIL' && t.version === 2)!, CORE_CUTTER = CIVIL_LAB_TEMPLATES.find((t) => t.code === 'SOIL-FDD-CC' && t.version === 1)!;
const errors = (t: ObservationTemplate, i: ObservationInput) => evaluateObservation(t, i).checks.filter((c) => c.level === 'error').map((c) => c.message);

describe('soil sieve analysis in two parts', () => {
  const t = tpl('GRADATION-SOIL');
  const sheet = (total: number, sub: number | null = null): ObservationInput => ({ header: { total, sub }, grids: { ...emptyInput(t).grids, cg: [0, 0, 0, 240].map((ret) => ({ ret })), fg: [62.6, 186.9, 78.8].map((ret) => ({ ret })) } });
  it('counts 2.00 mm to 75 µm against the 500 g washed and never goes negative', () => {
    expect(validateTemplate(t)).toEqual([]);
    const r = evaluateObservation(t, sheet(1000));
    expect(r.checks).toEqual([]);
    expect(r.grids.sv.map((x) => Math.round(Number(x.pass) * 10) / 10)).toEqual([100, 100, 100, 76, 66.5, 38.1, 26.1]);
    expect(Number(r.results.gravel) + Number(r.results.sand) + Number(r.results.fines)).toBeCloseTo(100, 9);
  });
  it('gives the same result as one long sieving when everything passing 4.75 mm is washed', () => {
    const old = evaluateObservation(GRADATION_SOIL_V2, { header: { total: 1000 }, grids: { ...emptyInput(GRADATION_SOIL_V2).grids, sv: emptyInput(GRADATION_SOIL_V2).grids.sv.map((r, i) => ({ ...r, ret: [0, 0, 0, 240, 62.6, 186.9, 78.8, null][i] })) } });
    const now = evaluateObservation(t, sheet(1000, 760));
    for (const k of ['p475', 'p2', 'p425', 'fines', 'd30', 'd60']) expect(Number(now.results[k])).toBeCloseTo(Number(old.results[k]), 6);
  });
  it('stops a total that cannot be right, and masses above what was weighed', () => {
    expect(errors(t, sheet(328.3))[0]).toMatch(/more than the soil passing 4.75 mm/);
    expect(errors(t, sheet(1000, 300))[0]).toMatch(/Part 2/);
    expect(errors(t, sheet(200))[0]).toMatch(/Part 1/);
  });
  it('carries the readings of an old sheet over', () => {
    const old: ObservationInput = { header: { total: 1000 }, show: { info: false }, grids: { sv: [0, 0, 0, 240, 62.6, 186.9, 78.8, 1].map((ret) => ({ sieve: 'x', size: 1, ret })) } };
    const n = carryObservation(t, old);
    expect(n.grids.cg.map((r) => r.ret)).toEqual([0, 0, 0, 240]);
    expect(n.grids.fg.map((r) => [r.sieve, r.ret])).toEqual([['2.00 mm', 62.6], ['425 µm', 186.9], ['75 µm', 78.8]]);
    expect(n.grids.sv.length).toBe(7);
    expect(n.show).toEqual({ info: false });
  });
});

describe('core cutter: volume and mass per location', () => {
  const t = tpl('SOIL-FDD-CC');
  const rows = [{ loc: '1', m: 2214, c1: 33.8, c2: 142.8, c3: 137.2 }, { loc: '2', v: 1020, mc: 900, m: 2232, c1: 27.5, c2: 115.3, c3: 110.3 }];
  const report = (tp: ObservationTemplate, i: ObservationInput) => {
    const res = evaluateObservation(tp, i);
    const s = snapTest({ id: 1, template_code: tp.code }, tp, res, i, { name: tp.name, method: tp.method, sample: 0, sampleCode: 'S', sampleLabel: '' });
    const layout = buildLayout({ data: { accreditation: 'NABL', material: 'Soil', samples: [{ label: '', code: 'S' }], tests: [s] } as never });
    return (layout.sections.find((x) => x.type === 'table' && x.role === 'results') as TableSection).rows.map((r) => r.map((c) => htmlToText(c.h)));
  };
  it('uses the cutter of the row, or the one above when the row is blank', () => {
    expect(validateTemplate(t)).toEqual([]);
    const r = evaluateObservation(t, { header: { mdd: 2.021 }, constants: { v: 863.93, mc: 893.93 }, grids: { t: rows } });
    expect(Number(r.grids.t[0].bd)).toBeCloseTo((2214 - 893.93) / 863.93, 9);
    expect(Number(r.grids.t[1].bd)).toBeCloseTo((2232 - 900) / 1020, 9);
  });
  it('asks for the cutter when a location has none', () => {
    expect(errors(t, { header: {}, grids: { t: rows } })[0]).toMatch(/for every location/);
    expect(errors(t, { header: {}, grids: { t: rows.slice(1) } })).toEqual([]);
  });
  it('prints volume and mass for every location, also for older sheets', () => {
    const line = (x: string[][], re: RegExp) => x.find((r) => re.test(r[0]))!.slice(1);
    const now = report(t, { header: {}, constants: { v: 863.93, mc: 893.93 }, grids: { t: rows } });
    expect(line(now, /^Volume of Core Cutter/)).toEqual(['863.93', '1020']);
    expect(line(now, /^Empty Wt/)).toEqual(['893.93', '900']);
    expect(line(now, /^Weight of soil/)).toEqual(['1320.1', '1332.0']);
    expect(line(report(CORE_CUTTER, { header: {}, constants: { v: 863.93, mc: 893.93 }, grids: { t: rows } }), /^Volume of Core Cutter/)).toEqual(['863.93', '863.93']);
  });
});

describe('cube sets', () => {
  it('splits a sheet with six cubes into two sets and leaves a single set alone', () => {
    const rows = [697.6, 728.8, 712.1, 676.4, 738.9, 814.7].map((load) => ({ load }));
    expect(splitCubeRows([...rows, { load: null }])!.map((p) => p.map((r) => r.load))).toEqual([[697.6, 728.8, 712.1], [676.4, 738.9, 814.7]]);
    expect(splitCubeRows([...rows.slice(0, 3), { load: '' }])).toBeNull();
  });
  it('old versions of the changed sheets stay available', () => {
    for (const [c, v] of [['GRADATION-SOIL', 2], ['SOIL-FDD-CC', 1]] as const) expect(CIVIL_LAB_TEMPLATES.some((t) => t.code === c && t.version === v)).toBe(true);
  });
});
