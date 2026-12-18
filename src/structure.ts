import ts from 'typescript';
import type { Site, Target } from './contracts.js';

export type StructureOperation =
  | { op: 'duplicate' | 'remove' | 'up' | 'down' | 'indent' | 'outdent' | 'group' | 'wrap' }
  | { op: 'append'; tag: 'div' | 'span' | 'p' | 'section' | 'strong' | 'h2'; text: string }
  | { op: 'attribute'; name: 'title' | 'aria-label' | 'alt' | 'data-testid'; text: string }
  | { op: 'extract' | 'variant'; name: string };

export function registerStructure(sites: Site[]) {
  for (const { targets, id, file, hash, start, end, line, column, tag } of sites) {
    if (!/\.[jt]sx$/.test(file) || !/^[a-zA-Z]\w*$/.test(tag)) continue;
    targets.push({
      file,
      hash,
      start,
      end,
      line,
      column,
      id: id + ':structure',
      field: 'Structure',
      kind: 'structure',
      value: '',
    });
  }
}

type Element = ts.JsxElement | ts.JsxSelfClosingElement;
const element = (node: ts.Node): node is Element =>
  ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node);
const opening = (node: Element) => (ts.isJsxElement(node) ? node.openingElement : node);
function reject(reason = 'UNSAFE_STRUCTURE'): never {
  throw Error(reason);
}

function visit(node: ts.Node, fn: (node: ts.Node) => void) {
  fn(node);
  ts.forEachChild(node, (child) => visit(child, fn));
}

function staticTree(node: Element) {
  visit(node, (child) => {
    if (
      ts.isJsxSpreadAttribute(child) ||
      (ts.isJsxExpression(child) && child.expression && !ts.isStringLiteral(child.expression)) ||
      (element(child) && !/^[a-z][a-z0-9]*$/.test(opening(child).tagName.getText())) ||
      (ts.isJsxAttribute(child) && /^(key|ref|dangerouslySetInnerHTML)$/.test(child.name.getText()))
    )
      reject('EXTRACTION_REQUIRES_STATIC_JSX');
  });
}

// Use only the current file, with no module resolution or disk access. Shadowed
// names and imported bindings must never be mistaken for the local definition.
function variant(tree: ts.SourceFile, node: Element, name: string) {
  const tag = opening(node).tagName;
  if (!ts.isIdentifier(tag) || !/^[A-Z]/.test(tag.text)) reject();
  const options = { noResolve: true, noLib: true, allowJs: true, jsx: ts.JsxEmit.Preserve };
  const program = ts.createProgram([tree.fileName], options, {
    fileExists: (file) => file === tree.fileName,
    getSourceFile: (file) => (file === tree.fileName ? tree : undefined),
    getDefaultLibFileName: () => '',
    getCurrentDirectory: () => '',
    getCanonicalFileName: (file) => file,
    getNewLine: () => '\n',
    readFile: () => undefined,
    useCaseSensitiveFileNames: () => true,
    writeFile: () => {},
  });
  const defs = program.getTypeChecker().getSymbolAtLocation(tag)?.declarations;
  const def = defs?.[0];
  if (
    !def ||
    defs?.length !== 1 ||
    !ts.isFunctionDeclaration(def) ||
    def.parent !== tree ||
    !def.body ||
    !def.name ||
    def.asteriskToken ||
    def.modifiers?.some(
      (m) => m.kind !== ts.SyntaxKind.ExportKeyword && m.kind !== ts.SyntaxKind.DefaultKeyword,
    ) ||
    (node.pos >= def.pos && node.end <= def.end)
  )
    reject('VARIANT_REQUIRES_LOCAL_FUNCTION');
  visit(def.body, (child) => {
    if (ts.isIdentifier(child) && child.text === tag.text) reject('RECURSIVE_VARIANT');
  });
  const close = ts.isJsxElement(node) ? node.closingElement.tagName : undefined;
  const original = tree.text;
  const suffix = close
    ? original.slice(tag.end, close.getStart()) + name + original.slice(close.end)
    : original.slice(tag.end);
  return (
    original.slice(0, tag.getStart()) +
    name +
    suffix +
    '\n\nfunction ' +
    name +
    original.slice(def.name.end, def.end) +
    '\n'
  );
}

function canContain(node: Element) {
  return (
    container(node) &&
    opening(node).attributes.properties.every(
      (a) =>
        ts.isJsxAttribute(a) && !['dangerouslySetInnerHTML', 'children'].includes(a.name.getText()),
    )
  );
}

const container = (node: Element) =>
  /^(div|section|article|main|header|footer|aside|nav|figure|blockquote)$/.test(
    opening(node).tagName.getText(),
  );

/** Resolve the complete range server-side. Never accept user offsets or JSX. */
export function structuralEdit(t: Target, value: string, code: string) {
  if (typeof value !== 'string' || value.length > 4096 || !/\.[jt]sx$/.test(t.file)) reject();
  const op: StructureOperation = JSON.parse(value);
  if (!op || typeof op.op !== 'string') reject();
  const tree = ts.createSourceFile(
    t.file,
    code,
    ts.ScriptTarget.Latest,
    true,
    t.file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.JSX,
  );
  let found: Element | undefined;
  visit(tree, (n) => {
    if (element(n) && n.getStart() === t.start && n.end === t.end) found = n;
  });
  if (!found) reject('STALE_STRUCTURE');
  const node: Element = found;
  const open = opening(node);
  const raw = node.getText();
  const patch = (value: string, start = t.start, end = t.end) => ({
    target: { ...t, start, end },
    value,
  });
  const quoted = (text: string) => {
    if (typeof text !== 'string' || text.includes('\0')) reject();
    return '{' + JSON.stringify(text).replaceAll('<', '\\u003c') + '}';
  };
  switch (op.op) {
    case 'attribute': {
      if (
        !['title', 'aria-label', 'alt', 'data-testid'].includes(op.name) ||
        !/^[a-z]/.test(open.tagName.getText()) ||
        open.attributes.properties.some(ts.isJsxSpreadAttribute)
      )
        reject();
      const attrs = open.attributes.properties.filter(
        (a) => ts.isJsxAttribute(a) && a.name.getText() === op.name,
      );
      const attr = attrs[0];
      if (!attr)
        return patch(
          ' ' + op.name + '=' + quoted(op.text),
          open.attributes.end,
          open.attributes.end,
        );
      if (attrs.length !== 1 || !ts.isJsxAttribute(attr) || !attr.initializer) reject();
      const init = attr.initializer;
      if (
        !ts.isStringLiteral(init) &&
        !(ts.isJsxExpression(init) && init.expression && ts.isStringLiteral(init.expression))
      )
        reject('DYNAMIC_ATTRIBUTE');
      return patch(quoted(op.text), init.getStart(), init.end);
    }
    case 'append': {
      if (!canContain(node) || !['div', 'span', 'p', 'section', 'strong', 'h2'].includes(op.tag))
        reject();
      const child = '<' + op.tag + '>' + quoted(op.text) + '</' + op.tag + '>';
      if (ts.isJsxElement(node)) {
        const end = node.closingElement.getStart();
        return patch(child, end, end);
      }
      return patch(raw.slice(0, -2).trimEnd() + '>' + child + '</' + open.tagName.getText() + '>');
    }
    case 'extract':
    case 'variant': {
      if (
        typeof op.name !== 'string' ||
        !/^[A-Z][A-Za-z0-9_]{0,63}$/.test(op.name) ||
        !ts.isExternalModule(tree)
      )
        reject('INVALID_COMPONENT_NAME_OR_MODULE');
      visit(tree, (n) => {
        if (ts.isIdentifier(n) && n.text === op.name) reject('NAME_IN_USE');
      });
      if (op.op === 'variant') return patch(variant(tree, node, op.name), 0, code.length);
      staticTree(node);
      return patch(
        '<' +
          op.name +
          ' />' +
          code.slice(t.end) +
          '\n\nfunction ' +
          op.name +
          '() {\n  return (' +
          raw +
          ');\n}\n',
        t.start,
        code.length,
      );
    }
  }

  const parent = node.parent;
  if (!ts.isJsxElement(parent) && !ts.isJsxFragment(parent)) reject('REQUIRES_JSX_SIBLING_CONTEXT');
  const children = parent.children.filter(
    (child) => !ts.isJsxText(child) || child.getText().trim(),
  );
  const i = children.indexOf(node);
  if (i < 0) reject();
  switch (op.op) {
    case 'remove':
      return patch('');
    case 'duplicate': {
      visit(node, (n) => {
        if (
          ts.isCallExpression(n) ||
          ts.isNewExpression(n) ||
          ts.isAwaitExpression(n) ||
          ts.isPostfixUnaryExpression(n) ||
          ts.isPrefixUnaryExpression(n) ||
          ts.isBinaryExpression(n)
        )
          reject('DYNAMIC_DUPLICATION');
        if (
          ts.isJsxSpreadAttribute(n) ||
          (ts.isJsxAttribute(n) && ['key', 'ref', 'id'].includes(n.name.getText()))
        )
          reject('DUPLICATE_IDENTITY');
      });
      const indent = code.slice(code.lastIndexOf('\n', t.start - 1) + 1, t.start);
      return patch(raw + (/^\s*$/.test(indent) ? '\n' + indent : '') + raw);
    }
    case 'outdent': {
      if (
        !ts.isJsxElement(parent) ||
        !container(parent) ||
        !(ts.isJsxElement(parent.parent) || ts.isJsxFragment(parent.parent))
      )
        reject();
      return patch(code.slice(t.end, parent.end) + raw, t.start, parent.end);
    }
    case 'wrap':
      if (ts.isJsxElement(parent) && !container(parent)) reject();
      return patch('<div>' + raw + '</div>');
  }
  const previous = op.op === 'up' || op.op === 'indent';
  const other = children[i + (previous ? -1 : 1)];
  if (!other || !element(other)) reject('NO_ADJACENT_ELEMENT');
  const a = previous ? other : node,
    b = previous ? node : other;
  const between = code.slice(a.end, b.getStart());
  switch (op.op) {
    case 'group':
      if (ts.isJsxElement(parent) && !container(parent)) reject();
      return patch('<div>' + raw + between + other.getText() + '</div>', t.start, other.end);
    case 'up':
    case 'down':
      return patch(b.getText() + between + a.getText(), a.getStart(), b.end);
    case 'indent': {
      if (!ts.isJsxElement(other) || !canContain(other)) reject('PREVIOUS_NOT_CONTAINER');
      const start = other.closingElement.getStart();
      return patch(raw + code.slice(start, other.end), start, t.end);
    }
    default:
      reject();
  }
}
