import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import MagicString from 'magic-string';
import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import type { Site, Target } from './contracts.js';
import * as source from './source.js';

const requirePeer = createRequire(import.meta.url);
export const nextLoaderPath = fileURLToPath(new URL('./next-loader.js', import.meta.url));

interface Span {
  start: number;
  end: number;
}
type Emit = (tag: string, start: number, end: number, text?: Span, style?: Span) => void;

function html(code: string, emit: Emit) {
  function walk(n: DefaultTreeAdapterTypes.Node) {
    if ('tagName' in n) {
      const loc = n.sourceCodeLocation;
      if (loc?.startTag && n.namespaceURI === 'http://www.w3.org/1999/xhtml') {
        const child = n.childNodes.length === 1 && n.childNodes[0];
        const txt = child && 'value' in child && child.sourceCodeLocation;
        const style = loc.attrs?.style;
        emit(
          n.tagName,
          loc.startOffset,
          loc.endOffset,
          txt &&
            loc.endTag &&
            txt.startOffset === loc.startTag.endOffset &&
            txt.endOffset === loc.endTag.startOffset
            ? { start: txt.startOffset, end: txt.endOffset }
            : undefined,
          style && { start: style.startOffset, end: style.endOffset },
        );
      }
    }
    if ('childNodes' in n) n.childNodes.forEach(walk);
  }
  walk(parse(code, { sourceCodeLocationInfo: true }));
}

function vue(code: string, emit: Emit) {
  const compiler: typeof import('@vue/compiler-dom') = requirePeer('@vue/compiler-dom');
  const tree = compiler.parse(code, { parseMode: 'sfc' });
  function walk(n: import('@vue/compiler-dom').TemplateChildNode) {
    if (n.type !== 1) return;
    const child = n.children.length === 1 && n.children[0];
    const style = n.props.find((p) => p.type === 6 && p.name === 'style');
    if (n.tagType === 0 && !n.props.some((p) => p.type === 7 && ['html', 'text'].includes(p.name))) {
      emit(
        n.tag,
        n.loc.start.offset,
        n.loc.end.offset,
        child && child.type === 2 ? { start: child.loc.start.offset, end: child.loc.end.offset } : undefined,
        style && { start: style.loc.start.offset, end: style.loc.end.offset },
      );
    }
    n.children.forEach(walk);
  }
  for (const n of tree.children) {
    if (n.type === 1 && n.tag === 'template' && !n.props.some((p) => ['lang', 'src'].includes(p.name)))
      n.children.forEach(walk);
  }
}

function svelte(code: string, emit: Emit) {
  const compiler: typeof import('svelte/compiler') = requirePeer('svelte/compiler');
  const root = compiler.parse(code, { modern: true });
  function walk(n: import('svelte/compiler').AST.Fragment) {
    for (const node of n.nodes) {
      if (node.type === 'RegularElement') {
        const children = node.fragment.nodes;
        const child = children.length === 1 && children[0];
        const style = node.attributes.find((a) => a.type === 'Attribute' && a.name === 'style');
        emit(node.name, node.start, node.end, child && child.type === 'Text' ? child : undefined, style);
      }
      // Traverse template fragments only. Never interpret JS expressions as markup.
      for (const value of Object.values(node)) if (value?.type === 'Fragment') walk(value);
    }
  }
  walk(root.fragment);
}

function markup(parser: (code: string, emit: Emit) => void) {
  return (file: string, code: string) => {
    if (/\bdata-ivdni-source-id\b/i.test(code)) throw Error('RESERVED_ATTRIBUTE: ' + file);
    const hash = source.digest(code);
    const prefix = source.digest(file + '\0' + hash).slice(0, 24);
    const sites: Site[] = [];
    const ms = new MagicString(code);
    const lines = [0];
    for (let i = 0; i < code.length; i++) if (code[i] === '\n') lines.push(i + 1);
    function loc(start: number, end: number) {
      let lo = 0,
        hi = lines.length;
      while (hi - lo > 1) {
        const mid = (hi + lo) >> 1;
        if (lines[mid] <= start) lo = mid;
        else hi = mid;
      }
      return { file, hash, start, end, line: lo + 1, column: start - lines[lo] + 1 };
    }
    parser(code, (tag, start, end, text, style) => {
      if (
        !/^[a-z][a-z0-9-]*$/.test(tag) ||
        /^(html|body|head|meta|link|base|title|style|script|template|noscript|textarea|iframe|xmp|plaintext|noembed|noframes|slot)$/.test(
          tag,
        )
      )
        return;
      const nameEnd = start + tag.length + 1;
      if (code.slice(start, nameEnd).toLowerCase() !== '<' + tag) return;
      const id = prefix + '-' + start;
      const targets: Target[] = [];
      ms.appendLeft(nameEnd, ' data-ivdni-source-id="' + id + '"');
      if (text) {
        const value = code.slice(text.start, text.end);
        if (value.trim() && !/[{}<>]/.test(value))
          targets.push({
            id: id + ':text',
            kind: 'text',
            field: 'text',
            value,
            ...loc(text.start, text.end),
          });
      }
      if (style) {
        const attr = code.slice(style.start, style.end);
        const raw = /^style\s*=\s*(["'])([^{}&<>]*?)\1$/i.exec(attr)?.[2];
        if (raw) {
          const offset = style.end - raw.length - 1 - 2;
          try {
            const rule = source.instrument(file + '.css', 'x{' + raw + '}').sites[0];
            for (const t of rule?.targets ?? []) {
              if (t.kind !== 'css' || t.start >= t.end) continue;
              targets.push({
                ...t,
                id: id + ':' + targets.length,
                kind: 'inline',
                ...loc(t.start + offset, t.end + offset),
              });
            }
          } catch {
            /* Invalid style attributes are inspection only. */
          }
        }
      }
      sites.push({
        id,
        tag,
        targets,
        snippet: code.slice(start, Math.min(start + 360, end)),
        ...loc(start, end),
      });
    });
    return {
      sites,
      code: ms.toString(),
      map: ms.generateMap({ source: file.split('/').at(-1), hires: true, includeContent: true }),
    };
  };
}

function markupReplacement(target: Target, value: string) {
  if (target.kind === 'text') {
    source.replacement(target, value);
    return value.replace(/[&<>{}]/g, (c) => '&#' + c.charCodeAt(0) + ';');
  }
  if (target.kind !== 'inline' || typeof value !== 'string' || /[<>&"'{}]/.test(value))
    throw Error('UNSAFE_STYLE');
  return source.replacement({ ...target, kind: 'css' }, value);
}

interface SourceAdapter {
  instrument: (file: string, code: string) => ReturnType<typeof source.instrument>;
  validate: typeof source.validate;
  replacement: typeof source.replacement;
}
function template(parser: (code: string, emit: Emit) => void): SourceAdapter {
  return Object.freeze({
    instrument: markup(parser),
    validate(_file: string, code: string) {
      parser(code, () => {});
    },
    replacement: markupReplacement,
  });
}
const react: SourceAdapter = Object.freeze({
  instrument: source.instrument,
  replacement: source.replacement,
  validate: source.validate,
});
export const adapters = Object.freeze({
  react,
  css: react,
  vue: template(vue),
  svelte: template(svelte),
  html: template(html),
  next: Object.freeze({
    ...react,
    instrument: (file: string, code: string) => source.instrument(file, code, true),
  }),
});
export function adapterFor(file: string): SourceAdapter {
  switch (file.split('.').pop()) {
    case 'tsx':
    case 'jsx':
      return adapters.react;
    case 'html':
      return adapters.html;
    case 'vue':
      return adapters.vue;
    case 'svelte':
      return adapters.svelte;
    case 'css':
      return adapters.css;
    default:
      throw Error('UNSUPPORTED_SOURCE');
  }
}
export const instrument = (file: string, code: string) => adapterFor(file).instrument(file, code);
export const replacement = (target: Target, value: string) =>
  adapterFor(target.file).replacement(target, value);
export const validate = (file: string, code: string) => adapterFor(file).validate(file, code);
