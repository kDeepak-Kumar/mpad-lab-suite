import { describe, expect, it } from 'vitest';
import { splitReports } from '../src/index';

const t = (id: number, grade: string, o = {}) => ({ id, sample_id: 1, template_code: 'CUBE-COMP', grade, ...o });
describe('splitting tests into reports', () => {
  const sets = [t(1, 'M20'), t(2, 'M25'), t(3, 'M25')];
  it('one report, one per grade, one per set', () => {
    expect(splitReports(sets, 'one')).toEqual([[1, 2, 3]]);
    expect(splitReports(sets, 'grade')).toEqual([[1], [2, 3]]);
    expect(splitReports(sets, 'set')).toEqual([[1], [2], [3]]);
    expect(splitReports([...sets, t(4, 'M20', { sample_id: 2 })], 'sample')).toEqual([[1, 2, 3], [4]]);
  });
  it('results issued before never make a report of their own', () => {
    expect(splitReports([t(9, 'M25', { repeated: true }), ...sets], 'grade')).toEqual([[1], [2, 3, 9]]);
    expect(splitReports([t(9, 'M40', { repeated: true }), ...sets], 'grade')).toEqual([[1, 9], [2, 3]]);
    expect(splitReports([t(9, 'M25', { repeated: true })], 'grade')).toEqual([]);
  });
});
