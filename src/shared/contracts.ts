export type Point = { x: number; y: number };
export type Bounds = { x: number; y: number; width: number; height: number };
export interface VisualSelection { mode: 'click' | 'lasso'; points: Point[]; bounds: Bounds; elementIds: string[]; screenshotPath?: string; }
export interface SourceLocation { file: string; absoluteFile: string; start: number; end: number; line: number; column: number; sourceHash: string; }
export interface ElementIdentity { id: string; tag: string; text: string; bounds: Bounds; source?: SourceLocation; component?: string; }
export interface MappingResult { status: 'resolved' | 'ambiguous' | 'unresolved' | 'stale'; selection: VisualSelection; elements: ElementIdentity[]; reasons: string[]; }
export type ModificationKind = 'foreground' | 'background' | 'spacing' | 'text' | 'remove';
export interface ModificationProposal { id: string; kind: ModificationKind; summary: string; scope: 'instance' | 'component'; file: string; start: number; end: number; oldText: string; newText: string; diff: string; preimageHash: string; affectedInstances: number; }
export interface PatchTransaction { id: string; proposal: ModificationProposal; preimageHash: string; postimageHash?: string; inverseText: string; appliedAt: string; }
export interface ApplyResult { ok: boolean; transaction?: PatchTransaction; error?: string; file?: string; }
export interface RevertResult { ok: boolean; error?: string; file?: string; }
