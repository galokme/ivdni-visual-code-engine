import { homedir } from 'node:os';
import path from 'node:path';
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  linkSync,
  unlinkSync,
  writeFileSync,
  renameSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { digest } from './source.js';
import type { Plan } from './contracts.js';

export interface Image {
  file: string;
  before: string;
  after: string;
}
export interface RecordSet {
  plan: Plan;
  images: Image[];
}
export interface Snapshot {
  past: RecordSet[];
  future: RecordSet[];
  // The old stacks remain authoritative until the final snapshot replaces this one.
  inflight?: Image[];
}

// Source images must never be served by the project's dev server or committed to git.
export class Journal {
  readonly file: string;
  constructor(root: string) {
    const stat = lstatSync(root, { bigint: true });
    if (stat.isSymbolicLink()) throw Error('SYMLINK_ROOT');
    const key = digest(
      JSON.stringify([realpathSync(root), String(stat.dev), String(stat.ino), String(stat.birthtimeNs)]),
    );
    this.file = path.join(homedir(), '.ivdni-history', key + '.json');
  }

  read(): Snapshot {
    let raw: string;
    try {
      if (!lstatSync(this.file).isFile()) throw Error('UNSAFE_JOURNAL');
      raw = readFileSync(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { past: [], future: [] };
      throw error;
    }
    const { payload, hash } = JSON.parse(raw);
    if (digest(payload) !== hash) throw Error('CORRUPT_JOURNAL');
    return JSON.parse(payload);
  }

  save(state: Snapshot) {
    const payload = JSON.stringify(state);
    const tmp = this.file + '.' + randomUUID();
    writeFileSync(tmp, JSON.stringify({ payload, hash: digest(payload) }), {
      flag: 'wx',
      mode: 0o600,
      flush: true,
    });
    try {
      renameSync(tmp, this.file);
    } catch (error) {
      unlinkSync(tmp);
      throw error;
    }
  }

  async exclusive<T>(task: () => Promise<T>): Promise<T> {
    const dir = path.dirname(this.file);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!lstatSync(dir).isDirectory()) throw Error('UNSAFE_JOURNAL');
    const lock = this.file + '.lock';
    const tmp = lock + '.' + randomUUID();
    writeFileSync(tmp, String(process.pid), { flag: 'wx', mode: 0o600 });
    try {
      try {
        linkSync(tmp, lock);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        if (!lstatSync(lock).isFile()) throw Error('UNSAFE_LOCK');
        const pid = Number(readFileSync(lock, 'utf8'));
        if (!Number.isSafeInteger(pid) || pid <= 0) throw Error('INVALID_LOCK');
        try {
          process.kill(pid, 0);
          throw Error('WRITER_BUSY');
        } catch (reason) {
          if ((reason as NodeJS.ErrnoException).code !== 'ESRCH') throw reason;
        }
        unlinkSync(lock);
        linkSync(tmp, lock);
      }
    } finally {
      unlinkSync(tmp);
    }
    try {
      return await task();
    } finally {
      unlinkSync(lock);
    }
  }
}
