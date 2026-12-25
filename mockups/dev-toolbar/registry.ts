export type Choice = { value: string; label: string };
export type Toggle = { id: string; label: string; defaultValue?: boolean };
type MockupManifest = {
  label: string;
  revision: string;
  status: 'in-review' | 'approved' | 'superseded';
  approvedVariant?: string;
  variants: Choice[];
  states: Choice[];
  options?: { id: string; label: string; choices: Choice[] }[];
  toggles: Toggle[];
};

type MockupPage = MockupManifest & { id: string; path: string };
const pages = new Map<string, MockupPage>();
const manifests = import.meta.glob<MockupManifest>('../*/*.mockup.json', { eager: true, import: 'default' });
for (const [file, manifest] of Object.entries(manifests)) {
  const match = /^\.\.\/([a-z0-9-]+)\/([a-z0-9-]+)\.mockup\.json$/.exec(file);
  if (!match) throw new Error(`Invalid mockup manifest path: ${file}`);
  const [, folder, id] = match;
  if (pages.has(id)) throw new Error(`Duplicate mockup ID: ${id}`);
  if (!manifest.variants.length || !manifest.states.length) throw new Error(`Missing choices for mockup: ${id}`);
  pages.set(id, { ...manifest, id, path: `/${folder}/` });
}
export const mockupPages = [...pages.values()].sort((a, b) => a.label.localeCompare(b.label));

export type Selection = { page: string; variant: string; state: string; options: Record<string, string>; toggles: Record<string, boolean> };
function choice(value: string | null, choices: Choice[]) {
  return choices.find(item => item.value === value)?.value ?? choices[0]!.value;
}
export function readSelection(search: string): Selection {
  const params = new URLSearchParams(search);
  const page = pages.get(params.get('page') ?? '') ?? pages.get('replay-prompt-metrics') ?? mockupPages[0]!;
  return {
    page: page.id, variant: choice(params.get('variant'), page.variants), state: choice(params.get('state'), page.states),
    options: Object.fromEntries((page.options ?? []).map(option => [option.id, choice(params.get(option.id), option.choices)])),
    toggles: Object.fromEntries(page.toggles.map(toggle => [toggle.id, params.has(toggle.id) ? params.get(toggle.id) === '1' : !!toggle.defaultValue])),
  };
}
export function selectionParams(selection: Selection) {
  return new URLSearchParams({ page: selection.page, variant: selection.variant, state: selection.state, ...selection.options, ...Object.fromEntries(Object.entries(selection.toggles).map(([id, value]) => [id, value ? '1' : '0'])) });
}
export function previewUrl(selection: Selection) {
  const page = mockupPages.find(item => item.id === selection.page)!;
  const params = selectionParams(selection);
  params.delete('page'); params.delete('variant');
  params.set('concept', selection.variant);
  params.set('embed', '1');
  return `${page.path}?${params}`;
}
