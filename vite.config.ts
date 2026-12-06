import path from 'node:path';
import ts from 'typescript';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';

const root = path.resolve('fixture');
const manifest = new Map<string, Record<string, unknown>>();
const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);
function visualSourcePlugin(): Plugin {
  return { name: 'ivdni-visual-source-manifest', apply: 'serve', enforce: 'pre', configureServer(server) { server.middlewares.use('/__ivdni/manifest', (_req,res) => { res.setHeader('content-type','application/json'); res.end(JSON.stringify({version:'dev-1',entries:[...manifest.values()]})); }); }, transform(code,id) {
    const normalizedId=path.resolve(id);
    if(!normalizedId.startsWith(root) || !/\.(tsx|jsx)$/.test(normalizedId) || id.includes('?')) return null;
    const source=ts.createSourceFile(normalizedId,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX); const edits:Array<{pos:number;text:string}>=[]; const rel=path.relative(root,normalizedId).split(path.sep).join('/');
    const visit=(node:ts.Node)=>{ if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){ const tag=node.tagName.getText(source); if(/^[a-z][a-z0-9-]*$/.test(tag)){ const pos=node.getStart(source), end=node.getEnd(), parent=node.parent; const full=ts.isJsxElement(parent)&&parent.openingElement===node?parent:node; const sourceId=`adox:${hash(`${rel}:${pos}:${tag}:${code.slice(pos,end)}`)}`; const line=source.getLineAndCharacterOfPosition(pos); manifest.set(sourceId,{id:sourceId,file:rel,absoluteFile:normalizedId,tag,start:pos,end,fullStart:full.getStart(source),fullEnd:full.getEnd(),line:line.line+1,column:line.character+1,sourceHash:hash(code),oldText:code.slice(pos,end),kind:ts.isJsxSelfClosingElement(node)?'self-closing':'paired-host'}); edits.push({pos:node.tagName.end,text:` data-ivdni-source-id="${sourceId}"`}); }} ts.forEachChild(node,visit);}; visit(source); if(!edits.length)return null; let transformed=code; for(const edit of edits.sort((a,b)=>b.pos-a.pos))transformed=transformed.slice(0,edit.pos)+edit.text+transformed.slice(edit.pos); return {code:transformed,map:null};
  }};
}
export default defineConfig({root,plugins:[visualSourcePlugin(),react()],server:{strictPort:true}});
