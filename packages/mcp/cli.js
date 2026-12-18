#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { serveStdio } from './dist/server.js';
const { values } = parseArgs({ options: {
  url: { type: 'string', default: 'http://127.0.0.1:5173/' },
  write: { type: 'boolean' },
} });
await serveStdio(values.url, values.write);
