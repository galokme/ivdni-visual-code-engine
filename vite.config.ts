import path from 'node:path';
import fs from 'node:fs/promises';
import ts from 'typescript';
import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const fixtureRoot = path.resolve(process.env.IVDNI_FIXTURE_ROOT || 'fixture');
const port = Number(process.env.IVDNI_PORT || 4173);
const manifest = new Map<string, Record<string, unknown>>();
const fileVersions = new Map<string, string>();
const observedHashes = new Map<string, string>();
let revision = createHash('sha256').update(fixtureRoot).digest('hex');
const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
const sourceId = (rel: string, start: number, tag: string) => `jsx:${sha256(`${rel}:${start}:${tag}`).slice(0, 24)}`;

function invalidateFile(file: string) { for (const [key, entry] of manifest) if (entry.absoluteFile === file) manifest.delete(key); fileVersions.delete(file); revision = sha256(`${revision}:${file}:${Date.now()}`); for (const entry of manifest.values()) entry.manifestRevision = revision; }
function visualSourcePlugin(): Plugin { return {
  name: 'ivdni-visual-source-manifest', apply: 'serve', enforce: 'pre',
  configureServer(server) { server.middlewares.use('/__ivdni/manifest', (_req, res) => { res.setHeader('content-type','application/json'); res.end(JSON.stringify({ revision, documentVersion: revision, entries: [...manifest.values()] })); }); },
  transform(code, id) {
    const normalizedId = path.resolve(id);
    if (!normalizedId.startsWith(fixtureRoot + path.sep) || !/\.(tsx|jsx)$/.test(normalizedId) || id.includes('?')) return null;
    const source = ts.createSourceFile(normalizedId, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const edits: Array<{ pos: number; text: string }> = [];
    const rel = path.relative(fixtureRoot, normalizedId).split(path.sep).join('/');
    const fileHash = sha256(code);
    observedHashes.set(normalizedId, fileHash);
    if (fileVersions.has(normalizedId) && fileVersions.get(normalizedId) !== fileHash) invalidateFile(normalizedId);
    fileVersions.set(normalizedId, fileHash);
    const visit = (node: ts.Node) => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText(source);
        if (/^[a-z][a-z0-9-]*$/.test(tag)) {
          const start = node.getStart(source); const end = node.getEnd(); const parent = node.parent;
          const full = ts.isJsxElement(parent) && parent.openingElement === node ? parent : node;
          const idValue = sourceId(rel, start, tag); const lc = source.getLineAndCharacterOfPosition(start);
          manifest.set(idValue, { sourceId: idValue, file: rel, absoluteFile: normalizedId, tag, start, end, fullStart: full.getStart(source), fullEnd: full.getEnd(), line: lc.line + 1, column: lc.character + 1, sourceHash: fileHash, manifestRevision: revision, nodeKind: ts.SyntaxKind[full.kind], oldText: code.slice(start, end), kind: ts.isJsxSelfClosingElement(node) ? 'self-closing' : 'paired-host' });
          edits.push({ pos: node.tagName.end, text: ` data-ivdni-source-id="${idValue}"` });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source); if (!edits.length) return null;
    let transformed = code; for (const edit of edits.sort((a, b) => b.pos - a.pos)) transformed = transformed.slice(0, edit.pos) + edit.text + transformed.slice(edit.pos);
    return { code: transformed, map: null };
  },
  async handleHotUpdate(ctx) { const file = path.resolve(ctx.file); const content = await fs.readFile(file, 'utf8').catch(() => ''); const hash = sha256(content); if (observedHashes.get(file) === hash) return undefined; observedHashes.set(file, hash); invalidateFile(file); return undefined; }
}; }
export default defineConfig({ root: fixtureRoot, plugins: [visualSourcePlugin(), react()], server: { strictPort: true, port, watch: { usePolling: true, interval: 100 } } });
