export type Point = { x: number; y: number };
export type Bounds = { x: number; y: number; width: number; height: number };
export type CssMatch = { selector: string; href: string; cssFile?: string; ruleIndex: number };
export interface VisualSelection { mode: 'click' | 'lasso'; points: Point[]; bounds: Bounds; instanceIds: string[]; documentVersion: string; }
export interface RuntimeElementIdentity { instanceId: string; sourceId: string; tag: string; text: string; bounds: Bounds; className: string; cssMatches: CssMatch[]; frameUrl: string; sourceInstanceCount: number; }
export interface SourceLocation { sourceId: string; file: string; absoluteFile: string; start: number; end: number; fullStart: number; fullEnd: number; line: number; column: number; sourceHash: string; manifestRevision: string; nodeKind: string; }
export interface ComponentIdentity { definitionSourceId?: string; definition?: SourceLocation; invocationSites: SourceLocation[]; name?: string; }
export interface ElementIdentity extends RuntimeElementIdentity { source?: SourceLocation; component?: ComponentIdentity; manifestRevision: string; }
export interface MappingResult { status: 'resolved' | 'ambiguous' | 'unresolved' | 'stale' | 'unsupported'; selection: VisualSelection; elements: ElementIdentity[]; reasons: string[]; }
export type ModificationKind = 'foreground' | 'background' | 'spacing' | 'text' | 'remove';
export interface ModificationProposal { id: string; kind: ModificationKind; summary: string; scope: 'instance' | 'component' | 'unsupported'; file: string; start: number; end: number; oldText: string; newText: string; diff: string; preimageHash: string; manifestRevision: string; targetInstanceIds: string[]; affectedInstances: number; approved?: boolean; }
export interface PatchTransaction { id: string; proposal: ModificationProposal; preimageHash: string; postimageHash?: string; inverseText: string; journalPath: string; appliedAt: string; status: 'applied' | 'reverted' | 'conflicted'; }
export interface ApplyResult { ok: boolean; transaction?: PatchTransaction; error?: string; file?: string; state?: 'not_written' | 'written_verified' | 'written_unverified' | 'conflicted'; }
export interface RevertResult { ok: boolean; error?: string; file?: string; state?: 'not_written' | 'reverted_verified' | 'conflicted'; }
