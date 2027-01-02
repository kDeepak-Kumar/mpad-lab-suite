import { ActionIcon, Button, Group, NumberInput, Paper, Select, SimpleGrid, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { addDaysIso, type ObservationTemplate } from '@suite/shared';
import { dmy, useApi } from '../api';

/** One line of the cube register: a grade, its casting details and how many sets of cubes came in. */
export interface CubeLine { grade: string | null; sets: number; cubes: number; casting_date: string; age: string; element: string; size: string | null }
export const CUBE_CODE = 'CUBE-COMP';
export const newCubeLine = (): CubeLine => ({ grade: null, sets: 1, cubes: 3, casting_date: '', age: '28', element: '', size: null });

const ageOk = (l: CubeLine) => /^\d{1,3}$/.test(l.age.trim()) && Number(l.age) >= 1;
/** What still has to be filled in before the sample can be registered. */
export function cubeLinesMissing(lines: CubeLine[], received?: string): string[] {
  const out: string[] = [];
  if (lines.some((l) => !l.grade)) out.push('Grade of each cube set');
  if (lines.some((l) => !ageOk(l))) out.push('Age at test of each cube set');
  if (lines.some((l) => l.casting_date && received && l.casting_date > received)) out.push('Casting date on or before the received date');
  return out;
}
/** One test (with its own observation sheet) per set. */
export const cubeTests = (catalogId: number, lines: CubeLine[]) => lines.flatMap((l) => Array.from({ length: l.sets }, () => ({
  catalog_id: catalogId, rows: l.cubes,
  header: Object.fromEntries(Object.entries({ grade: l.grade, casting_date: l.casting_date, age: Number(l.age), element: l.element.trim(), size: l.size }).filter(([, v]) => v !== null && v !== '')),
})));

export function CubeSets({ lines, onChange, received }: { lines: CubeLine[]; onChange: (l: CubeLine[]) => void; received?: string }) {
  const { data: templates } = useApi<ObservationTemplate[]>('/obs-templates');
  const tpl = templates?.find((t) => t.code === CUBE_CODE);
  const field = (k: string) => tpl?.headerFields.find((f) => f.key === k);
  const set = (i: number, patch: Partial<CubeLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const sets = lines.reduce((a, l) => a + l.sets, 0), cubes = lines.reduce((a, l) => a + l.sets * l.cubes, 0);
  const num = (x: string | number, max: number) => Math.max(1, Math.min(max, Math.round(Number(x)) || 1));
  return (
    <Stack gap="xs" role="group" aria-label="Cube sets">
      <div>
        <Text size="sm" fw={600}>Cube sets</Text>
        <Text size="xs" c="dimmed">Add a line for each grade, casting date or age. Each set gets its own observation sheet with these details filled in.</Text>
      </div>
      {lines.map((l, i) => {
        const due = l.casting_date && ageOk(l) ? addDaysIso(l.casting_date, Number(l.age)) : null;
        const late = !!l.casting_date && !!received && l.casting_date > received;
        return (
          <Paper key={i} withBorder p="sm" radius="md">
            <Group justify="space-between" mb={6}>
              <Text size="xs" fw={600}>{l.grade ?? `Line ${i + 1}`} – {l.sets} set{l.sets === 1 ? '' : 's'}, {l.sets * l.cubes} cubes{due ? ` · test on ${dmy(due)}` : ''}</Text>
              {lines.length > 1 && <Tooltip label="Remove this line"><ActionIcon variant="subtle" color="gray" size="sm" aria-label={`Remove line ${i + 1}`} onClick={() => onChange(lines.filter((_, j) => j !== i))}><IconTrash size={15} /></ActionIcon></Tooltip>}
            </Group>
            <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs" verticalSpacing="xs">
              <Select size="xs" label="Grade" required searchable data={field('grade')?.options ?? []} value={l.grade} onChange={(x) => set(i, { grade: x })} />
              <NumberInput size="xs" label="Number of sets" min={1} max={20} allowDecimal={false} value={l.sets} onChange={(x) => set(i, { sets: num(x, 20) })} />
              <TextInput size="xs" type="date" label="Date of casting" max={received} value={l.casting_date} error={late ? 'After the received date' : undefined} onChange={(e) => set(i, { casting_date: e.currentTarget.value })} />
              <TextInput size="xs" label="Age at test (days)" required inputMode="numeric" value={l.age} error={ageOk(l) ? undefined : 'Enter the days'} onChange={(e) => set(i, { age: e.currentTarget.value })} />
              <NumberInput size="xs" label="Cubes per set" min={1} max={12} allowDecimal={false} value={l.cubes} onChange={(x) => set(i, { cubes: num(x, 12) })} />
              {field('size') && <Select size="xs" label="Cube size" data={field('size')!.options ?? []} value={l.size ?? String(field('size')!.default ?? '')} allowDeselect={false} onChange={(x) => set(i, { size: x })} />}
              {field('element') && <TextInput size="xs" label="Structural element" style={{ gridColumn: 'span 2' }} placeholder="e.g. Slab, Tower A" value={l.element} onChange={(e) => set(i, { element: e.currentTarget.value })} />}
            </SimpleGrid>
          </Paper>
        );
      })}
      <Group justify="space-between">
        <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} disabled={lines.length >= 20} onClick={() => onChange([...lines, { ...lines[lines.length - 1], grade: null, sets: 1 }])}>Add another grade or date</Button>
        <Text size="xs" c="dimmed">Total: {sets} set{sets === 1 ? '' : 's'}, {cubes} cubes</Text>
      </Group>
    </Stack>
  );
}
