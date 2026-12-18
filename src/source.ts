import ts from 'typescript';
import postcss from 'postcss';
import MagicString from 'magic-string';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { Site, Target } from './contracts.js';

import { properties } from './style-properties.js';
import { utilityStyle, rewriteUtility } from './utilities.js';
export const digest = (s: string) => bytesToHex(sha256(new TextEncoder().encode(s)));
const tokenName = /^--[a-zA-Z_][a-zA-Z0-9_-]*$/;
const cssName = (key: string) => key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
function literal(n?: ts.Node) {
  if (n && ts.isJsxExpression(n)) n = n.expression;
  return n && ts.isStringLiteral(n) ? n : undefined;
}
function ownerOf(node: ts.Node) {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n)) {
      const name =
        n.name?.getText() ??
        (ts.isVariableDeclaration(n.parent) ? n.parent.name.getText() : undefined);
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
export function instrument(file: string, code: string, hostOnly = false) {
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
    return s.targets.at(-1)!;
  }
  if (file.endsWith('.css')) {
    const sheet = postcss.parse(code),
      reserved = code.includes('--ivdni-rule');
    function declarations(rule: postcss.Rule | postcss.AtRule) {
      if (!rule.nodes) return;
      const theme = rule.type === 'atrule';
      const context: string[] = [];
      if (reserved || !rule.source?.end || rule.nodes.some((n) => n.type === 'rule')) return;
      for (let n = rule.parent; n; n = n.parent as typeof n)
        if (n.type === 'atrule') {
          if (/keyframes$/i.test(n.name)) return;
          context.unshift(('@' + n.name + ' ' + n.params).trim());
        } else if (n.type === 'rule') return;
      const start = rule.source.start!.offset,
        end = rule.source.end.offset;
      if (code[end - 1] !== '}') return;
      const selector = theme ? '@theme' : rule.selector;
      const s = site(selector, start, end);
      const seen = new Set<string>(),
        duplicates = new Set<string>();
      for (const d of rule.nodes)
        if (d.type === 'decl') {
          if (seen.has(d.prop)) duplicates.add(d.prop);
          seen.add(d.prop);
        }
      for (const d of rule.nodes) {
        if (
          d.type !== 'decl' ||
          duplicates.has(d.prop) ||
          (!properties.has(d.prop) && !tokenName.test(d.prop)) ||
          !d.source?.start
        )
          continue;
        const p = d.source.start.offset + d.prop.length + d.raws.between!.length;
        if (code.slice(p, p + d.value.length) !== d.value || d.raws.value) continue;
        target(s, 'css', d.prop, p, p + d.value.length, d.value, d.important).context = context;
      }
      if (s.targets.length) {
        if (theme) return;
        if (!context.some((c) => c.startsWith('@media')) && !selector.includes('&')) {
          const media = target(s, 'css', '@media', end, end, '');
          media.media = selector;
          media.context = context;
        }
        ms.appendLeft(end - 1, (rule.raws.semicolon ? '' : ';') + '--ivdni-rule:' + s.id + ';');
      } else sites.pop();
    }
    sheet.walkRules(declarations);
    sheet.walkAtRules('theme', declarations);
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
        const dynamic = (name: string) => {
          (s.dynamic ??= []).push(name);
        };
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
              else {
                s.binding = directProp(child.expression, owner);
                if (!s.binding) dynamic('text expression');
              }
            }
          }
          if (ts.isJsxElement(full.parent) || ts.isJsxFragment(full.parent))
            target(s, 'remove', 'remove', s.start, s.end, '');
        } else if (!hostOnly) {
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
        if (attr.some(ts.isJsxSpreadAttribute)) dynamic('spread');
        else {
          if (attr.filter((a) => ts.isJsxAttribute(a) && a.name.getText() === 'style').length > 1)
            throw Error('DUPLICATE_STYLE');
          let insertion: Target['insert'] = 'jsx',
            position = node.tagName.end;
          const blocked = new Set<string>();
          for (const a of attr) {
            if (!ts.isJsxAttribute(a)) continue;
            const key = a.name.getText(),
              v = literal(a.initializer);
            if (!host && v && !/^(key|ref|on[A-Z]|dangerouslySetInnerHTML)/.test(key)) {
              target(s, 'prop', key, a.initializer!.getStart(), a.initializer!.end, v.text);
            }
            if (!host) continue;
            if (key === 'className') {
              if (!v || code.slice(v.getStart() + 1, v.end - 1) !== v.text || v.text.includes('&'))
                dynamic(key);
              else
                for (const match of v.text.matchAll(/\S+/g)) {
                  const utility = utilityStyle(match[0]);
                  if (!utility) continue;
                  const start = v.getStart() + 1 + match.index;
                  target(
                    s,
                    'inline',
                    utility.field,
                    start,
                    start + match[0].length,
                    utility.value,
                  ).utility = match[0];
                }
            }
            if (key === 'css') dynamic('css-in-js');
            if (key !== 'style') continue;
            insertion = undefined;
            const obj =
              a.initializer && ts.isJsxExpression(a.initializer) && a.initializer.expression;
            if (
              !obj ||
              !ts.isObjectLiteralExpression(obj) ||
              !obj.properties.every(ts.isPropertyAssignment) ||
              obj.properties.some(
                (p) => !p.name || (!ts.isIdentifier(p.name) && !ts.isStringLiteral(p.name)),
              )
            ) {
              dynamic('style');
              continue;
            }
            insertion = 'object';
            position = obj.properties.at(-1)?.end ?? obj.getStart() + 1;
            for (const p of obj.properties) {
              const raw = (p.name as ts.Identifier | ts.StringLiteral).text;
              const prop = raw.startsWith('--') ? raw : cssName(raw);
              const str = literal(p.initializer);
              if (blocked.has(prop)) throw Error('DUPLICATE_STYLE: ' + prop);
              blocked.add(prop);
              if (!properties.has(prop) && !tokenName.test(prop)) continue;
              if (str) target(s, 'inline', prop, str.getStart(), str.end, str.text);
              else if (ts.isNumericLiteral(p.initializer)) {
                const unitless =
                  /^(opacity|order|z-index|font-weight|line-height|flex|flex-grow|flex-shrink|grid-.*|scale|aspect-ratio|--.*)$/;
                target(
                  s,
                  'inline',
                  prop,
                  p.initializer.getStart(),
                  p.initializer.end,
                  p.initializer.text + (unitless.test(prop) ? '' : 'px'),
                );
              } else dynamic('style.' + prop);
            }
          }
          if (host && insertion && !['style', 'script', 'meta', 'link', 'title'].includes(tag))
            s.override = {
              ...at(position, position),
              id: s.id + ':override',
              kind: 'inline',
              insert: insertion,
              blocked: [...blocked],
              field: '',
              value: '',
            };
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

export function replacement(t: Target, v: string): string {
  if (typeof v !== 'string' || v.length > 4096 || v.includes('\0')) throw Error('INVALID_VALUE');
  if (t.kind === 'remove') {
    if (v !== '') throw Error('EXPECTED_EMPTY');
    return '';
  }
  const quoted = JSON.stringify(v).replaceAll('<', '\\u003c');
  if (t.kind === 'text' || t.kind === 'prop') return '{' + quoted + '}';
  if (t.media) {
    const { mode, px, field, value } = JSON.parse(v);
    if (
      !['min', 'max'].includes(mode) ||
      !Number.isInteger(px) ||
      px < 1 ||
      px > 16384 ||
      !properties.has(field)
    )
      throw Error('INVALID_BREAKPOINT');
    const css = replacement({ ...t, media: undefined, field }, value);
    return (
      '\n@media (' +
      mode +
      '-width: ' +
      px +
      'px) {\n  ' +
      t.media +
      ' { ' +
      field +
      ': ' +
      css +
      '; }\n}'
    );
  }
  if (
    v.length > 320 ||
    !/^[-+#%.,()\w /]+$/.test(v) ||
    /\/\/|url|expression|image-set|attr\s*\(/i.test(v)
  )
    throw Error('UNSAFE_STYLE');
  let depth = 0;
  for (const c of v) {
    if (c === '(') depth++;
    if (c === ')' && --depth < 0) throw Error('UNBALANCED_STYLE');
  }
  if (depth || !v.trim()) throw Error('INVALID_STYLE');
  if (t.utility) return rewriteUtility(t.utility, v);
  return t.kind === 'css' ? v : quoted;
}

// All edits for one opening tag must share a single style attribute.
export function insertStyles(items: { target: Target; value: string }[]) {
  const seen = new Set<string>();
  const pairs = items
    .map(({ target: t, value }) => {
      if (
        !t.insert ||
        !properties.has(t.field) ||
        t.blocked?.includes(t.field) ||
        seen.has(t.field)
      )
        throw Error('INVALID_OVERRIDE');
      seen.add(t.field);
      const key = t.field.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      return key + ': ' + replacement(t, value);
    })
    .join(', ');
  return items[0].target.insert === 'jsx'
    ? ' style={{ ' + pairs + ' }}'
    : (items[0].target.blocked?.length ? ', ' : '') + pairs;
}
