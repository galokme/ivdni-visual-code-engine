import ts from 'typescript';
import postcss from 'postcss';
import MagicString from 'magic-string';
import { createHash } from 'node:crypto';
import type { Site, Target } from './contracts.js';

export const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const properties = new Set(
  'color background background-color padding padding-top padding-left padding-right padding-bottom margin margin-top margin-left margin-right margin-bottom gap font-size font-weight line-height letter-spacing text-align border-radius border-color width height max-width min-height opacity display justify-content align-items flex-direction'.split(
    ' ',
  ),
);
const cssName = (key: string) => key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
function literal(n?: ts.Node) {
  if (n && ts.isJsxExpression(n)) n = n.expression;
  return n && ts.isStringLiteral(n) ? n : undefined;
}
function ownerOf(node: ts.Node) {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n)) {
      const name =
        n.name?.getText() ?? (ts.isVariableDeclaration(n.parent) ? n.parent.name.getText() : undefined);
      if (name && /^[A-Z]/.test(name)) return { name, node: n };
    }
  }
}
function directProp(expr: ts.Expression, owner: ReturnType<typeof ownerOf>) {
  if (!owner) return;
  // Never trace through a closure, local reassignment or a nested binding.
  let n: ts.Node = expr;
  while (n !== owner.node) {
    if (ts.isFunctionLike(n) || (ts.isBlock(n) && n.parent !== owner.node)) return;
    n = n.parent;
  }
  const param = owner.node.parameters[0]?.name;
  if (!param) return;
  if (ts.isObjectBindingPattern(param) && ts.isIdentifier(expr)) {
    const item = param.elements.find((e) => !e.dotDotDotToken && e.name.getText() === expr.text);
    return item ? (item.propertyName ?? item.name).getText() : undefined;
  }
  if (
    ts.isIdentifier(param) &&
    ts.isPropertyAccessExpression(expr) &&
    expr.expression.getText() === param.text
  )
    return expr.name.text;
}
function parse(file: string, code: string) {
  const tree = ts.createSourceFile(
    file,
    code,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.jsx') ? ts.ScriptKind.JSX : ts.ScriptKind.TSX,
  );
  if ((tree as ts.SourceFile & { parseDiagnostics: unknown[] }).parseDiagnostics.length)
    throw Error('INVALID_JSX: ' + file);
  return tree;
}
export function validate(file: string, code: string) {
  if (file.endsWith('.css')) postcss.parse(code);
  else parse(file, code);
}
export function instrument(file: string, code: string) {
  const hash = digest(code),
    sites: Site[] = [],
    ms = new MagicString(code);
  const prefix = digest(file + '\0' + hash).slice(0, 24);
  const lines = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') lines.push(i + 1);
  function at(start: number, end: number) {
    let a = 0,
      b = lines.length;
    while (a + 1 < b) {
      const mid = (a + b) >> 1;
      if (lines[mid] <= start) a = mid;
      else b = mid;
    }
    return { file, hash, start, end, line: a + 1, column: start - lines[a] + 1 };
  }
  function site(tag: string, start: number, end: number): Site {
    const s: Site = {
      id: prefix + '-' + start,
      tag,
      ...at(start, end),
      snippet: code.slice(start, Math.min(end, start + 360)),
      targets: [],
    };
    sites.push(s);
    return s;
  }
  function target(
    s: Site,
    kind: Target['kind'],
    field: string,
    start: number,
    end: number,
    value: string,
    important?: boolean,
  ) {
    s.targets.push({
      ...at(start, end),
      kind,
      field,
      id: s.id + ':' + s.targets.length,
      value,
      important,
    });
  }
  if (file.endsWith('.css')) {
    const sheet = postcss.parse(code),
      reserved = code.includes('--ivdni-rule');
    sheet.walkRules((rule) => {
      if (reserved || !rule.source?.end || rule.nodes.some((n) => n.type === 'rule')) return;
      for (let n = rule.parent; n; n = n.parent as typeof n)
        if (n.type === 'atrule' && /keyframes$/i.test(n.name)) return;
      const start = rule.source.start!.offset,
        end = rule.source.end.offset;
      if (code[end - 1] !== '}') return;
      const s = site(rule.selector, start, end);
      const seen = new Set<string>(),
        duplicates = new Set<string>();
      for (const d of rule.nodes)
        if (d.type === 'decl') {
          if (seen.has(d.prop)) duplicates.add(d.prop);
          seen.add(d.prop);
        }
      for (const d of rule.nodes) {
        if (d.type !== 'decl' || duplicates.has(d.prop) || !properties.has(d.prop) || !d.source?.start)
          continue;
        const p = d.source.start.offset + d.prop.length + d.raws.between!.length;
        if (code.slice(p, p + d.value.length) !== d.value || d.raws.value) continue;
        target(s, 'css', d.prop, p, p + d.value.length, d.value, d.important);
      }
      if (s.targets.length)
        ms.appendLeft(end - 1, (rule.raws.semicolon ? '' : ';') + '--ivdni-rule:' + s.id + ';');
      else sites.pop();
    });
  } else {
    const tree = parse(file, code);
    function visit(node: ts.Node) {
      if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
        const tag = node.tagName.getText(),
          full = ts.isJsxOpeningElement(node) ? node.parent : node;
        const host = /^[a-z][\w-]*$/.test(tag);
        const attr = node.attributes.properties;
        if (attr.some((a) => ts.isJsxAttribute(a) && a.name.getText() === 'data-ivdni-source-id'))
          throw Error('RESERVED_ATTRIBUTE: ' + file);
        const s = site(tag, full.getStart(), full.end),
          owner = ownerOf(node);
        s.component = owner?.name;
        if (host) {
          ms.appendLeft(
            node.end - (ts.isJsxOpeningElement(node) ? 1 : 2),
            ' data-ivdni-source-id="' + s.id + '"',
          );
          if (
            ts.isJsxElement(full) &&
            full.children.length === 1 &&
            !['script', 'style'].includes(tag)
          ) {
            const child = full.children[0];
            if (ts.isJsxText(child) && child.getText().trim()) {
              const start = child.pos,
                end = child.end;
              target(s, 'text', 'text', start, end, code.slice(start, end));
            } else if (ts.isJsxExpression(child) && child.expression) {
              const val = literal(child);
              if (val) target(s, 'text', 'text', child.getStart(), child.end, val.text);
              else s.binding = directProp(child.expression, owner);
            }
          }
          if (ts.isJsxElement(full.parent) || ts.isJsxFragment(full.parent))
            target(s, 'remove', 'remove', s.start, s.end, '');
        } else {
          // Retain React's element object, key and props exactly as created.
          const child = ts.isJsxElement(full.parent) || ts.isJsxFragment(full.parent);
          ms.appendLeft(
            s.start,
            (child ? '{' : '') +
              '((e)=>{(globalThis[Symbol.for("ivdni.sites")]??=new WeakMap()).set(e.props,"' +
              s.id +
              '");return e})(',
          );
          ms.appendLeft(s.end, ')' + (child ? '}' : ''));
        }
        if (!attr.some(ts.isJsxSpreadAttribute))
          for (const a of attr) {
            if (!ts.isJsxAttribute(a)) continue;
            const key = a.name.getText(),
              v = literal(a.initializer);
            if (!host && v && !/^(key|ref|on[A-Z]|dangerouslySetInnerHTML)/.test(key)) {
              target(s, 'prop', key, a.initializer!.getStart(), a.initializer!.end, v.text);
            }
            if (host && key === 'style' && a.initializer && ts.isJsxExpression(a.initializer)) {
              const obj = a.initializer.expression;
              if (
                obj &&
                ts.isObjectLiteralExpression(obj) &&
                obj.properties.every(ts.isPropertyAssignment)
              ) {
                for (const p of obj.properties) {
                  const prop = cssName(p.name.getText()),
                    str = literal(p.initializer);
                  if (str && properties.has(prop))
                    target(s, 'inline', prop, str.getStart(), str.end, str.text);
                }
              }
            }
          }
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  return {
    sites,
    code: ms.toString(),
    map: ms.generateMap({ source: file.split('/').at(-1), hires: true, includeContent: true }),
  };
}

export function replacement(t: Target, v: string) {
  if (typeof v !== 'string' || v.length > 4096 || v.includes('\0')) throw Error('INVALID_VALUE');
  if (t.kind === 'remove') {
    if (v !== '') throw Error('EXPECTED_EMPTY');
    return '';
  }
  const quoted = JSON.stringify(v).replaceAll('<', '\\u003c');
  if (t.kind === 'text' || t.kind === 'prop') return '{' + quoted + '}';
  if (v.length > 160 || !/^[-#%.,()\w ]+$/.test(v) || /url|expression|image-set|attr\s*\(/i.test(v))
    throw Error('UNSAFE_STYLE');
  let depth = 0;
  for (const c of v) {
    if (c === '(') depth++;
    if (c === ')' && --depth < 0) throw Error('UNBALANCED_STYLE');
  }
  if (depth || !v.trim()) throw Error('INVALID_STYLE');
  return t.kind === 'css' ? v : quoted;
}
