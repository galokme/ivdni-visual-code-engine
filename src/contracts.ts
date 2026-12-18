export interface Location {
  file: string;
  hash: string;
  start: number;
  end: number;
  line: number;
  column: number;
}
export interface Target extends Location {
  id: string;
  field: string;
  kind: 'text' | 'prop' | 'css' | 'inline' | 'remove' | 'structure';
  value: string;
  utility?: string;
  context?: string[];
  insert?: 'jsx' | 'object';
  media?: string;
  blocked?: string[];
  important?: boolean;
}
export interface Site extends Location {
  id: string;
  tag: string;
  component?: string;
  binding?: string;
  snippet: string;
  targets: Target[];
  override?: Target;
  dynamic?: string[];
}
export interface Manifest {
  version: 2;
  writable: boolean;
  sites: Site[];
}
export interface Instance {
  name: string;
  key?: string;
  call?: Site;
}
export interface Control extends Target {
  matches: number;
  selector?: string;
  scope?: 'call' | 'definition' | 'rule' | 'site';
  evidence?: 'runtime-call' | 'matched-rule' | 'literal' | 'utility' | 'insertion';
  cascade?: 'different' | 'consistent' | 'unknown';
  computed?: string;
}
export interface Selection {
  site: Site;
  instance: number;
  count: number;
  owners: Instance[];
  text: string;
  bounds: { x: number; y: number; width: number; height: number };
  controls: Control[];
}
export interface Edit {
  target: string;
  value: string;
}
export interface Change {
  file: string;
  beforeHash: string;
  afterHash: string;
  diff: string;
}
export interface Plan {
  id: string;
  changes: Change[];
}
export interface History {
  undo: Plan[];
  redo: Plan[];
}
export interface Commands {
  manifest: [null, Manifest];
  plan: [Edit[], Plan];
  apply: [string, Plan];
  history: [null, History];
  undo: [string, Plan];
  redo: [string, Plan];
}
export type Requester = <K extends keyof Commands>(
  action: K,
  data: Commands[K][0],
) => Promise<Commands[K][1]>;
