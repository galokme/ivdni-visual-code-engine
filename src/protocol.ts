import type { Commands, History, Manifest, Plan, Edit } from './contracts.js';

export const CORE_PROTOCOL = 'ivdni.visual/1' as const;

export interface Transactions {
  manifest(): Manifest | Promise<Manifest>;
  history(): History | Promise<History>;
  plan(edits: Edit[]): Promise<Plan>;
  run(action: 'apply' | 'undo' | 'redo', id: string): Promise<Plan>;
}

export async function dispatch(
  engine: Transactions, action: unknown, data: unknown,
): Promise<Commands[keyof Commands][1]> {
  switch (action) {
    case 'manifest':
    case 'history':
      if (data != null) throw Error('INVALID_PAYLOAD');
      return engine[action]();
    case 'plan':
      if (!Array.isArray(data)) throw Error('INVALID_BATCH');
      return engine.plan(data);
    case 'apply':
    case 'undo':
    case 'redo':
      if (typeof data !== 'string') throw Error('INVALID_TRANSACTION');
      return engine.run(action, data);
    default:
      throw Error('UNKNOWN_ACTION');
  }
}
