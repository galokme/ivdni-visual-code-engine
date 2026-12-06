import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';
import { chromium, type Page } from 'playwright';
import { selectByTextCoordinate, selectLasso, resolveWithManifest } from '../src/engine/selection.js';
import { propose } from '../src/engine/proposals.js';
import { applyProposal, revertTransaction } from '../src/engine/transaction.js';

const root = process.cwd();
const fixture = path.join(root, 'fixture');
const url = 'http://127.0.0.1:4173';
async function waitFor(page: Page, predicate: () => Promise<boolean>, label: string) { for (let i = 0; i < 80; i++) { if (await predicate()) return; await page.waitForTimeout(100); } throw new Error(`RECORD_ASSERT_TIMEOUT: ${label}`); }
async function show(page: Page, label: string, detail: string) { await page.evaluate(({ label, detail }) => { let el = document.getElementById('ivdni-record-overlay'); if (!el) { el = document.createElement('div'); el.id = 'ivdni-record-overlay'; Object.assign(el.style, { position: 'fixed', top: '18px', right: '18px', zIndex: '99999', width: '390px', padding: '16px 18px', borderRadius: '14px', background: '#142033', color: '#fff', font: '14px/1.45 ui-monospace,monospace', boxShadow: '0 14px 40px #14203355' }); document.body.append(el); } el.innerHTML = `<strong style="color:#8bd3ff">IVDNI VC-002</strong><br><b>${label}</b><br><span style="color:#cbd5e1">${detail}</span>`; }, { label, detail }); await page.waitForTimeout(850); }
async function main() {
  const server: ChildProcess = spawn('npm.cmd', ['run', 'dev'], { cwd: root, shell: true, stdio: 'ignore', env: { ...process.env, IVDNI_FIXTURE_ROOT: 'fixture', IVDNI_PORT: '4173' } });
  const context = await chromium.launchPersistentContext(path.join(root, '.record-profile-vc002'), { headless: true, viewport: { width: 1200, height: 820 }, recordVideo: { dir: path.join(root, 'evidence'), size: { width: 1200, height: 820 } } });
  try {
    const page = await context.newPage(); for (let i = 0; i < 80; i++) { try { if ((await fetch(url)).ok) break; } catch {} await new Promise(r => setTimeout(r, 200)); }
    await page.goto(url); await page.waitForSelector('[data-ivdni-source-id]');
    const selection = await selectByTextCoordinate(page, 'Visual to source'); const mapping = await resolveWithManifest(page, selection); if (mapping.status !== 'resolved') throw new Error(`RECORD_MAPPING_${mapping.status}`);
    await show(page, '1 · Real coordinate mapping', `resolved ${mapping.elements[0].source?.file} · instance ${mapping.elements[0].instanceId.slice(0, 16)}`);
    const proposal = await propose(fixture, mapping.elements[0], 'text', 'Visual-to-source engine', 'instance'); proposal.approved = true;
    await show(page, '2 · AST proposal + unified diff', `${proposal.file} · ${proposal.start}:${proposal.end} · ${proposal.diff.split('\n').length} diff lines`);
    const applied = await applyProposal(fixture, proposal); if (!applied.ok || !applied.transaction) throw new Error(`RECORD_APPLY_FAILED_${applied.error}`);
    await waitFor(page, async () => await page.locator('h1').textContent().then(v => v === 'Visual-to-source engine'), 'HMR text');
    await show(page, '3 · Real apply + HMR', `transaction ${applied.transaction.id.slice(0, 12)} · DOM text updated without reload`);
    const reverted = await revertTransaction(fixture, applied.transaction); if (!reverted.ok) throw new Error(`RECORD_REVERT_FAILED_${reverted.error}`);
    await waitFor(page, async () => await page.locator('h1').textContent().then(v => v === 'Visual to source'), 'rollback HMR');
    await show(page, '4 · Verified rollback', `${reverted.state} · inverse source restored and DOM reverted`);
    const box = await page.locator('article.card').first().boundingBox(); if (!box) throw new Error('RECORD_NO_CARD_BOX');
    const lasso = await selectLasso(page, [{ x: box.x - 10, y: box.y - 10 }, { x: box.x + box.width * 2 + 30, y: box.y - 10 }, { x: box.x + box.width * 2 + 30, y: box.y + box.height + 10 }, { x: box.x - 10, y: box.y + box.height + 10 }]);
    const lassoMap = await resolveWithManifest(page, lasso); if (lassoMap.status !== 'resolved' || lassoMap.elements.length < 2) throw new Error(`RECORD_LASSO_${lassoMap.status}`);
    await show(page, '5 · Real polygon lasso', `${lassoMap.elements.length} runtime instances · source IDs retained per instance`);
    await show(page, 'PASS · VC-002 real execution', 'mapping, AST mutation, HMR, rollback and lasso all returned verified results');
  } finally { await context.close(); server.kill(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
