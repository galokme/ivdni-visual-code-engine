import path from 'node:path';
import { adapters } from './adapters.js';

interface Loader {
  rootContext: string;
  resourcePath: string;
  mode: string;
  callback(error: null, code: string, map: object): void;
}
// Use as a development pre-loader on both sides of hydration. IDs use the
// same relative path and original bytes as Engine.transform in the IDE.
export default function nextLoader(this: Loader, code: string) {
  const file = path.relative(this.rootContext, this.resourcePath).split(path.sep).join('/');
  if (
    this.mode !== 'development' ||
    !/\.[jt]sx$/.test(file) ||
    path.isAbsolute(file) ||
    file.split('/').some((part) => part.startsWith('.') || part === 'node_modules') ||
    Buffer.byteLength(code) > 1024 * 1024
  )
    return code;
  const transformed = adapters.next.instrument(file, code);
  this.callback(null, transformed.code, JSON.parse(transformed.map.toString()));
}
