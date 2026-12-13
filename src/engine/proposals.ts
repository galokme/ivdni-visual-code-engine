import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { makeDiff, sha256, safePath } from './transaction.js';
import type { ElementIdentity, ModificationKind, ModificationProposal } from '../shared/contracts.js';
const id = () => `patch-${Date.now().toString(36)}`;
const hash = (v:string) => createHash('sha256').update(v).digest('hex').slice(0,16);
function cssEdit(source:string, selector:string, property:string, value:string) {
  const rule = new RegExp(`(\\${selector}\\s*\\{[\\s\\S]*?)(\\b${property}\\s*:\\s*)([^;]+)(;)`);
  const m = source.match(rule); if(!m || m.index===undefined) throw new Error(`UNRESOLVED_CSS: ${selector} ${property}`);
  const start = m.index + m[1].length + m[2].length; const end = start + m[3].length; return {start,end,oldText:m[3],newText:value};
}
export async function propose(root:string, element:ElementIdentity, kind:ModificationKind, value:string, scope:'instance'|'component'='instance'):Promise<ModificationProposal> {
  if(!element.source) throw new Error('UNRESOLVED: element has no source');
  const file = element.source.file; const abs = safePath(root, file); const source = await fs.readFile(abs,'utf8'); if (shortHash(source) !== element.source.sourceHash) throw new Error('STALE_SOURCE'); let start=element.source.start,end=element.source.end,oldText=source.slice(start,end),newText=oldText;
  if(kind==='foreground' || kind==='background' || kind==='spacing') {
    const selector = element.tag==='article' ? '.card' : element.tag==='h2' ? '.card-title' : element.tag==='button' ? '.card-button' : `.${element.tag}`;
    const property = kind==='foreground'?'color':kind==='background'?'background':'padding'; const target = cssEdit(await fs.readFile(path.join(root,'src/styles.css'),'utf8'), selector, property, value);
    const cssFile='src/styles.css'; const css=await fs.readFile(path.join(root,cssFile),'utf8'); return { id:id(), kind, summary:`Change ${property} on ${selector}`, scope, file:cssFile, start:target.start, end:target.end, oldText:target.oldText, newText:target.newText, diff:makeDiff(cssFile,target.oldText,target.newText), preimageHash:sha256(css), affectedInstances:scope==='component'?2:1 };
  }
  if(kind==='text') {
    const openEnd=source.indexOf('>',start); const close=source.indexOf(`</${element.tag}>`,openEnd+1); if(openEnd<0||close<0) throw new Error('UNRESOLVED_TEXT: closing tag not found'); start=openEnd+1; end=close; oldText=source.slice(start,end); newText=value;
  } else if(kind==='remove') {
    const fullStart=source.lastIndexOf('<',start); const openEnd=source.indexOf('>',start); const close=source.indexOf(`</${element.tag}>`,openEnd+1); if(openEnd<0||close<0) throw new Error('UNRESOLVED_REMOVE: paired element required'); end=close+(`</${element.tag}>`).length; start=fullStart; oldText=source.slice(start,end); newText='';
  }
  return { id:id(), kind, summary:`${kind} ${element.tag} at ${file}:${element.source.line}`, scope, file, start,end,oldText,newText,diff:makeDiff(file,oldText,newText),preimageHash:sha256(source),affectedInstances:scope==='component'?2:1 };
}
export function ambiguous(reason:string): never { throw new Error(`AMBIGUOUS: ${reason}`); }
export const shortHash = hash;
