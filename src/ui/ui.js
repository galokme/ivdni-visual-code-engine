import { createCanvas } from './canvas.js';
import { structurePanel } from './structure.js';
import { agentContext } from './browser.js';
import { connect, marker, createInspector, hasCall } from './browser.js';
const icons = {
  layers: 'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',
  cursor: 'M4 3l16 8-7 2-3 7z',
  play: 'M6 4l13 8-13 8z',
  undo: 'M9 5L3 11l6 6M3 11h11q7 0 7 8',
  redo: 'M15 5l6 6-6 6M21 11H10q-7 0-7 8',
  copy: 'M9 8h11v13H9zM15 5V3H4v13h2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  panel: 'M3 4h18v16H3zM9 4v16',
  desktop: 'M2 4h20v13H2zM12 17v3M8 20h8',
  tablet: 'M5 2h14v20H5zM11 19h2',
  phone: 'M7 2h10v20H7zM11 19h2',
  reload: 'M20 5v6h-6M20 11a8 8 0 1 0-2 7',
  diff: 'M4 3h16v18H4zM9 9h6M12 6v6M9 16h6',
  text: 'M4 7V4h16v3M12 4v16M8 20h8',
  box: 'M4 4h16v16H4z',
  frame: 'M7 2v20M17 2v20M2 7h20M2 17h20',
  code: 'M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18',
  component: 'M12 2l4 4-4 4-4-4zM6 8l4 4-4 4-4-4zM18 8l4 4-4 4-4-4zM12 14l4 4-4 4-4-4z',
};
const $ = (id) => document.getElementById(id);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function icon(name) {
  const i = el('i', '');
  i.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    icons[name] +
    '"/></svg>';
  return i;
}
document.querySelectorAll('[data-icon]').forEach((i) => i.replaceWith(icon(i.dataset.icon)));
const frame = document.querySelector('iframe'),
  modal = document.querySelector('dialog');
let api,
  manifest,
  inspector,
  node,
  selection,
  history,
  plan,
  observer,
  live = false,
  tab = 'inspect',
  width = 0,
  epoch = 0,
  saveTimer;
let selected = [],
  view = 'DOM',
  comparison;
let edits = new Map(),
  restores = [],
  rows = new Map();
const loc = (s) => s.file + ':' + s.line + ':' + s.column;
const kind = (n) =>
  n.matches('h1,h2,h3,p,span,strong,label,a')
    ? 'text'
    : n.matches('main,section,header,footer,article')
      ? 'frame'
      : 'box';
const status = (s, err = false) => {
  $('status').textContent = s;
  document.querySelector('footer').classList.toggle('error', err);
};
function report(error) {
  status(error.message, true);
}
window.addEventListener('unhandledrejection', (e) => report(e.reason));
function place(id, n) {
  const box = $(id);
  box.hidden = live || !n?.isConnected;
  if (box.hidden) return;
  const { x, y, width, height } = n.getBoundingClientRect();
  if (y + height < 0 || y > frame.clientHeight || !width || !height) {
    box.hidden = true;
    return;
  }
  Object.assign(box.style, {
    left: x + 'px',
    top: y + 'px',
    width: width + 'px',
    height: height + 'px',
  });
  if (id === 'highlight') {
    const label = box.querySelector('small');
    label.textContent = n.localName + '  ' + Math.round(width) + ' × ' + Math.round(height);
    label.style.top = y < 25 ? '1px' : '-24px';
  }
}
function layout() {
  const w = Math.max(
      100,
      $('stage').clientWidth - 44 - (comparison ? comparison.offsetWidth + 22 : 0),
    ),
    h = Math.max(100, $('stage').clientHeight - 82);
  const wide = width || Math.max(360, w);
  const scale = Math.min(w / wide, 1);
  const high = Math.round(h / scale);
  Object.assign($('window').style, {
    marginBottom: '38px',
    marginRight: comparison ? comparison.offsetWidth + 22 + 'px' : '',
    width: wide + 'px',
    height: high + 'px',
    transform: 'scale(' + scale + ')',
  });
  $('size').textContent = wide + ' × ' + high;
  place('highlight', node);
}
new ResizeObserver(layout).observe($('stage'));
function tree() {
  const doc = frame.contentDocument,
    frag = document.createDocumentFragment(),
    depth = new Map();
  rows.clear();
  const sections = new Map();
  let sectionNode = frag;
  for (const n of doc.querySelectorAll(marker)) {
    const s = inspector.source(n);
    if (!s) continue;
    const parent = n.parentElement?.closest(marker);
    const d = (depth.get(parent) ?? -1) + 1;
    depth.set(n, d);
    const label = n.classList[0]?.replace(/^_([^_]+)_.*/, '$1') || s.tag;
    const name =
      view === 'Files' ? s.tag + ' · ' + s.line : label[0].toUpperCase() + label.slice(1);
    if (view !== 'DOM') {
      const section =
        view === 'Files'
          ? s.file
          : inspector
              .inspect(n)
              .owners.map((x) => x.name)
              .reverse()
              .join(' › ') ||
            s.component ||
            'Document';
      if (!sections.has(section)) {
        const part = el('details', 'branch');
        part.open = true;
        part.append(el('summary', '', section));
        sections.set(section, part);
        frag.append(part);
      }
      sectionNode = sections.get(section);
    }
    const row = el('button', 'layer');
    row.style.paddingLeft = 9 + Math.min(d, 7) * 13 + 'px';
    row.append(icon(kind(n)), el('span', '', name));
    row.title = s.tag + ' · ' + loc(s);
    row.onclick = (event) => {
      n.scrollIntoView({ block: 'nearest' });
      pick(n, event);
      if (innerWidth <= 980) document.body.classList.add('fold');
    };
    row.onmouseenter = () => place('hover', n);
    row.onmouseleave = () => place('hover');
    row.hidden = !(name + ' ' + s.tag + ' ' + s.component)
      .toLowerCase()
      .includes($('filter').value.toLowerCase());
    row.classList.toggle('active', selected.includes(n));
    rows.set(n, row);
    sectionNode.append(row);
  }
  $('total').textContent = rows.size;
  $('tree').replaceChildren(frag);
}
function discard() {
  for (const restore of restores.reverse()) restore();
  restores = [];
  edits.clear();
  plan = null;
  $('review').disabled = true;
  $('reset').hidden = true;
}
function pick(n, e) {
  chooseMany(
    e.shiftKey || e.metaKey || e.ctrlKey
      ? selected.includes(n)
        ? selected.filter((x) => x !== n)
        : [...selected, n]
      : [n],
  );
}
function choose(n) {
  chooseMany(n ? [n] : []);
}
function chooseMany(nodes) {
  const n = nodes.at(-1);
  selected = [...new Set(nodes)];
  for (const [item, row] of rows) row.classList.toggle('active', selected.includes(item));
  discard();

  node = n;
  rows.get(node)?.classList.add('active');
  place('hover');
  place('highlight', node);
  showImpact(selected);
  selection = undefined;
  if (n)
    try {
      selection = inspector.inspect(n);
    } catch (e) {
      report(e);
    }
  $('copy').disabled = !selection;
  $('location').textContent = selection ? loc(selection.site) : '';
  render();
}
function preview() {
  for (const restore of restores.reverse()) restore();
  restores = [];
  const invalid = [...edits.values()].some((e) => e.invalid);
  const requiresBuild = [...edits.values()].some(({ target }) => target.utility);
  $('review').disabled = !edits.size || invalid;
  $('reset').hidden = !edits.size;
  for (const doc of [frame.contentDocument, comparison?.firstChild?.contentDocument]) {
    if (doc?.documentElement) previewDocument(doc);
  }
  status(
    invalid
      ? 'Check the CSS value'
      : edits.size
        ? (requiresBuild ? 'Utility preview after rebuild · ' : 'Local preview · ') +
          edits.size +
          ' pending'
        : 'Connected',
    invalid,
  );
  place('highlight', node);
}
// Resolve the actual rule in each viewport, including inactive media and inherited tokens.
function* sourceRules(container, id) {
  let rules;
  try {
    rules = container.cssRules;
  } catch {
    return;
  }
  for (const rule of rules ?? []) {
    if (rule.style?.getPropertyValue('--ivdni-rule').trim() === id) yield rule;
    if (rule.cssRules) yield* sourceRules(rule, id);
  }
}
function previewDocument(doc) {
  for (const { target: t, value, invalid } of edits.values()) {
    if (invalid || t.kind === 'structure' || t.utility) continue;
    if (t.kind === 'css') {
      const rules = [...doc.styleSheets].flatMap((sheet) => [
        ...sourceRules(sheet, t.id.split(':')[0]),
      ]);
      if (t.token && !rules.length && t.theme) {
        const style = doc.documentElement.style,
          old = style.cssText;
        restores.push(() => {
          style.cssText = old;
        });
        style.setProperty(t.field, value);
      }
      for (const rule of rules) {
        if (t.media) {
          const { mode, px, field, value: css } = JSON.parse(value);
          const owner = rule.parentRule || rule.parentStyleSheet;
          const index = [...owner.cssRules].indexOf(rule) + 1;
          owner.insertRule(
            '@media (' + mode + '-width:' + px + 'px){' + rule.selectorText + '{}}',
            index,
          );
          const inserted = owner.cssRules[index];
          restores.push(() => {
            const pos = [...owner.cssRules].indexOf(inserted);
            if (pos >= 0) owner.deleteRule(pos);
          });
          inserted.cssRules[0].style.setProperty(field, css);
        } else {
          const old = rule.style.cssText;
          restores.push(() => {
            rule.style.cssText = old;
          });
          rule.style.setProperty(t.field, value, t.important ? 'important' : '');
        }
      }
      continue;
    }
    const peers = doc.querySelectorAll(
      '[data-ivdni-source-id="' +
        (t.kind === 'inline' ? t.id.split(':')[0] : selection.site.id) +
        '"]',
    );
    for (const n of peers) {
      if (t.kind === 'prop' && !hasCall(n, t.id.split(':')[0])) continue;
      if (t.kind === 'text' || t.kind === 'prop') {
        const text = n.firstChild;
        if (text?.nodeType !== 3 || n.childNodes.length !== 1) continue;
        const old = text.data;
        restores.push(() => {
          if (text.data === value) text.data = old;
        });
        text.data = value;
      } else {
        const old = n.getAttribute('style');
        restores.push(() =>
          old === null ? n.removeAttribute('style') : n.setAttribute('style', old),
        );
        n.style.setProperty(
          t.kind === 'remove' ? 'visibility' : t.field,
          t.kind === 'remove' ? 'hidden' : value,
          '',
        );
      }
    }
  }
}
function validStyle(field, value) {
  return (
    value.length <= 320 &&
    /^[-+#%.,()\w /]+$/.test(value) &&
    !/\/\/|url|expression|image-set|attr\s*\(/i.test(value) &&
    CSS.supports(field, value)
  );
}
function field(group, t, isText = false) {
  const input = el('input', '');
  input.value = edits.get(t.id)?.value ?? t.value;
  input.placeholder = t.computed || '';
  if (t.cascade === 'different') input.className = 'different';
  input.setAttribute('aria-label', t.field);
  const row = el('label', 'row');
  row.title = loc(t) + (t.computed ? ' · Computed: ' + t.computed : '');
  if (!isText) row.append(el('span', '', t.field));
  if (!isText && /^#[a-f0-9]{6}$/i.test(t.value)) {
    const color = el('input', '');
    color.type = 'color';
    color.value = t.value;
    color.setAttribute('aria-label', t.field + ' picker');
    color.oninput = () => {
      input.value = color.value;
      input.oninput();
    };
    input.addEventListener('input', () => {
      if (/^#[a-f0-9]{6}$/i.test(input.value)) color.value = input.value;
    });
    row.append(color);
  }
  input.oninput = () => {
    const value = input.value,
      invalid = !isText && !validStyle(t.field, value);
    input.setCustomValidity(invalid ? 'Unsupported CSS value' : '');
    if (value === t.value) edits.delete(t.id);
    else edits.set(t.id, { target: t, value, invalid });
    preview();
  };
  row.append(input);
  row.onmouseenter = () => showImpact(affected(t));
  row.onmouseleave = () => showImpact(selected);
  group.append(row);
  if (t.cascade === 'different')
    group.append(el('div', 'sub warning', 'Computed ' + t.computed + ' · check cascade'));
}
function group(label, ico, extra) {
  const g = el('div', 'group'),
    h = el('div', 'heading');
  if (ico) h.append(icon(ico));
  h.append(el('span', 'clip', label));
  if (extra) h.append(el('span', 'pill', extra));
  g.append(h);
  $('panel').append(g);
  return g;
}
function render() {
  $('panel').replaceChildren();
  if (tab === 'history') {
    for (const item of [...(history?.undo ?? [])].reverse()) {
      const g = group(item.id.slice(0, 8), 'diff');
      for (const c of item.changes) g.append(el('pre', '', c.diff));
    }
    if (!history?.undo.length)
      group('No applied changes').append(el('p', 'sub', 'Applied diffs are saved locally.'));
    return;
  }
  if (!selection) {
    group('Select an element').append(
      el('p', 'sub', 'Pick a mapped element on the canvas or in Layers.'),
    );
    return;
  }
  const { site, controls, count, instance, owners } = selection;
  const g = group(
    (site.component ? site.component + ' / ' : '') + site.tag,
    'component',
    instance + ' of ' + count,
  );
  g.append(el('div', 'sub mono', loc(site)));
  if (tab === 'source') {
    g.append(
      el('pre', '', site.snippet),
      el('div', 'sub', 'UTF-16 [' + site.start + ', ' + site.end + ')'),
    );
    for (const { name, key, call } of owners) {
      const b = group(name, 'component', key);
      if (call) b.append(el('div', 'sub mono', loc(call)), el('pre', '', call.snippet));
    }
    for (const c of controls.filter((c) => !c.insert)) {
      const b = group(c.field, 'code', c.kind);
      b.append(
        el('div', 'sub mono', loc(c)),
        el(
          'div',
          'sub',
          (c.selector ?? '') +
            ' ' +
            c.value +
            (c.important ? ' !important' : '') +
            (c.computed ? ' → ' + c.computed : ''),
        ),
      );
    }
    return;
  }
  if (site.dynamic?.length)
    g.append(el('div', 'sub warning', 'Proposal only · ' + site.dynamic.join(', ')));
  if (selected.length > 1) {
    g.append(el('div', 'sub', selected.length + ' selected · edit common properties'));
    localPanel();
    return;
  }
  const groups = new Map();
  const media = [];
  let localShown = false;
  for (const t of controls) {
    if (t.insert || (t.kind === 'css' && t.field.startsWith('--'))) continue;
    if (t.media) {
      media.push(t);
      continue;
    }
    const matches = t.matches + ' match' + (t.matches === 1 ? '' : 'es');
    if (t.kind === 'text' || t.kind === 'prop') {
      const b = group('Content', 'text', matches);
      field(b, t, true);
      if (t.kind === 'prop') b.append(el('div', 'sub mono', t.field + ' · ' + loc(t)));
    } else if (t.kind !== 'remove') {
      if (!localShown) {
        localPanel();
        localShown = true;
      }
      const key = t.id.split(':')[0] + (t.utility || '');
      if (!groups.has(key)) {
        const b = group(
          t.utility ? 'Utility? · ' + t.utility : t.selector || 'Inline style',
          'code',
          matches,
        );
        b.append(el('div', 'sub mono', t.file + ':' + t.line + (t.matches > 1 ? ' · Shared' : '')));
        if (t.utility)
          b.append(el('div', 'sub', 'Review the class rewrite, then check the compiled result.'));
        if (t.context?.length) b.append(el('div', 'sub', t.context.join(' / ')));
        groups.set(key, b);
      }
      field(groups.get(key), t);
    }
  }
  if (!localShown) localPanel();
  for (const t of media) mediaPanel(t);
  const tokens = manifest.sites.flatMap((s) =>
    s.targets
      .filter((t) => t.kind === 'css' && t.field.startsWith('--'))
      .map((t) => ({ ...t, theme: s.tag === '@theme', origin: s.tag })),
  );
  if (tokens.length) {
    const b = group('Project tokens', 'layers', 'Global');
    for (const t of tokens) {
      b.append(el('div', 'sub mono', t.origin + ' · ' + loc(t)));
      field(b, { ...t, matches: 'global', token: true });
    }
  }
  const tools = structurePanel(selection, (target, value) => {
    discard();
    edits.set(target.id, { target: { ...target, matches: target.matches ?? count }, value });
    preview();
    $('review').click();
  });
  if (tools) $('panel').append(tools);
  const remove = controls.find((c) => c.kind === 'remove');
  if (remove) {
    const btn = el(
      'button',
      'danger',
      'Remove element' + (count > 1 ? ' · ' + count + ' instances' : ''),
    );
    btn.onclick = () => {
      discard();
      edits.set(remove.id, { target: remove, value: '' });
      preview();
      $('review').click();
    };
    const box = el('div', 'group');
    box.append(btn);
    $('panel').append(box);
  }
  if (!controls.length)
    g.append(
      el('p', 'sub', 'No safe literal edits. Inspect the source or select another element.'),
    );
}
async function syncHistory() {
  history = await api.history();
  for (const k of ['undo', 'redo']) $(k).disabled = !manifest.writable || !history[k].length;
  if (tab === 'history') render();
}
async function sync() {
  const token = ++epoch;
  const data = await api.manifest();
  if (epoch !== token) return;
  manifest = data;
  inspector = createInspector(data);
  $('access').textContent = manifest.writable ? 'Local · Read & write' : 'Local · Read only';
  tree();
  // A delayed HMR notification may arrive while the next edit is already staged.
  const hashes = new Map(data.sites.map((site) => [site.file, site.hash]));
  if (
    edits.size &&
    selected.every((element) => rows.has(element)) &&
    [...edits.values()].every(({ target }) => hashes.get(target.file) === target.hash)
  ) {
    preview();
    await syncHistory();
    return;
  }
  const retained = selected.filter((element) => rows.has(element));
  if (retained.length || node) chooseMany(retained);
  else choose(frame.contentDocument.querySelector('h1' + marker) ?? rows.keys().next().value);
  await syncHistory();
}
function refresh() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => sync().catch(report), 120);
}
async function run(action, id) {
  discard();
  status('Writing…');
  try {
    await api[action](id);
    status('Source updated');
  } catch (e) {
    report(e);
  }
  await syncHistory();
  refresh();
}
for (const k of ['undo', 'redo']) $(k).onclick = () => run(k, history[k].at(-1).id);
$('review').onclick = async () => {
  const pending = [...edits.values()];
  const proposal = await api.plan(pending.map((e) => ({ target: e.target.id, value: e.value })));
  if (pending.length !== edits.size || pending.some((e) => edits.get(e.target.id) !== e))
    return status('Selection changed. Review again.', true);
  plan = proposal;
  $('summary').textContent =
    pending.map(({ target: t }) => t.field + ' · ' + t.matches + ' matched').join('    /    ') +
    (manifest.writable ? '' : ' · Read only');
  $('diff').replaceChildren();
  for (const change of plan.changes) {
    const pre = el('pre', '');
    for (const line of change.diff.split('\n'))
      pre.append(
        el('span', line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : '', line),
      );
    $('diff').append(pre);
  }
  $('apply').disabled = !manifest.writable;
  modal.showModal();
};
$('apply').onclick = () => {
  modal.close();
  if (plan) run('apply', plan.id);
  else status('Source changed. Review again.', true);
};
$('back').onclick = $('close').onclick = () => modal.close();
$('reset').onclick = () => {
  choose(node);
  status('Preview discarded');
};
$('copy').onclick = async () => {
  await navigator.clipboard.writeText(
    JSON.stringify(
      selected.length === 1
        ? agentContext(selection)
        : selected.map((n) => agentContext(inspector.inspect(n))),
      null,
      2,
    ),
  );
  status('Agent context copied');
};
for (const k of ['inspect', 'source', 'history'])
  $(k).onclick = () => {
    tab = k;
    for (const b of $('tabs').children) b.classList.toggle('active', b.id === k);
    discard();
    render();
  };
$('filter').oninput = tree;
$('layers').onclick = () => document.body.classList.toggle('fold');
if (innerWidth <= 980) document.body.classList.add('fold');
$('reload').onclick = () => frame.contentWindow.location.reload();
for (const b of document.querySelectorAll('[data-size]'))
  b.onclick = () => {
    width = +b.dataset.size;
    for (const x of document.querySelectorAll('[data-size]')) x.classList.toggle('active', x === b);
    layout();
    requestAnimationFrame(() => {
      if (edits.size) preview();
      else chooseMany(selected);
    });
  };
for (const k of ['design', 'preview'])
  $(k).onclick = () => {
    live = k === 'preview';
    document.body.classList.toggle('live', live);
    $('preview').classList.toggle('active', live);
    $('design').classList.toggle('active', !live);
    place('hover');
    place('highlight', node);
    if (!live) sync();
  };
function attach() {
  const doc = frame.contentDocument;
  if (!doc) {
    status('App left this origin', true);
    return;
  }
  canvas.attach(doc);
  doc.addEventListener('keydown', shortcut, true);
  doc.addEventListener('contextmenu', contextMenu, true);
  observer?.disconnect();
  observer = new MutationObserver((records) => {
    if (live) return;
    const changed = records.some(
      (r) =>
        r.type === 'attributes' ||
        [...r.addedNodes, ...r.removedNodes].some(
          (n) => n.nodeType === 1 && (n.matches(marker) || n.querySelector(marker)),
        ),
    );
    if (changed) refresh();
  });
  observer.observe(doc.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-ivdni-source-id'],
  });
  doc.addEventListener(
    'pointerover',
    (e) => {
      if (!live) place('hover', e.target.closest(marker));
    },
    true,
  );
  doc.addEventListener('pointerout', () => place('hover'), true);
  doc.addEventListener(
    'click',
    (e) => {
      if (live) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const n = e.target.closest(marker);
      if (n) {
        if (tab === 'history') $('inspect').click();
        pick(n, e);
      }
    },
    true,
  );
  doc.addEventListener(
    'scroll',
    () => {
      place('hover');
      place('highlight', node);
      showImpact(selected);
    },
    true,
  );
  frame.contentWindow.addEventListener('ivdni:updated', () => {
    status('HMR update received');
    refresh();
  });
  sync()
    .then(() => status('Connected'))
    .catch(report);
}
const canvas = createCanvas({
  frame,
  selected: () => node,
  live: () => live,
  select: chooseMany,
  update: stageProperties,
  status,
});
try {
  api = await connect(location.href);
  frame.onload = attach;
  const route = new URL(new URLSearchParams(location.search).get('path') || '/', location.origin);
  if (route.origin !== location.origin || route.pathname.startsWith('/__ivdni'))
    throw Error('Invalid application route');
  layout();
  frame.src = route.href;
} catch (e) {
  report(e);
}

function affected(t) {
  const doc = frame.contentDocument;
  if (t.token) return [doc.documentElement];
  if (t.selector) return [...doc.querySelectorAll(t.selector)];
  return [...rows.keys()].filter(
    (n) =>
      inspector.source(n)?.id === selection.site.id &&
      (t.kind !== 'prop' || hasCall(n, t.id.split(':')[0])),
  );
}
function showImpact(nodes) {
  const layer = $('impact');
  layer.replaceChildren();
  for (const n of nodes) {
    if (n === node) continue;
    const { x, y, width, height } = n.getBoundingClientRect();
    if (y + height < 0 || y > frame.clientHeight) continue;
    const box = el('div', '');
    Object.assign(box.style, {
      left: x + 'px',
      top: y + 'px',
      width: width + 'px',
      height: height + 'px',
    });
    layer.append(box);
  }
}
function localControls() {
  return selected.map(
    (n) =>
      new Map(
        inspector
          .inspect(n)
          .controls.filter((t) => t.kind === 'inline' && !t.utility)
          .map((t) => [t.field, t]),
      ),
  );
}
function stageProperties(properties) {
  const changes = new Map();
  for (const controls of localControls())
    for (const [key, value] of Object.entries(properties)) {
      const target = controls.get(key);
      if (!target || !validStyle(key, value)) {
        status('No safe local edit for ' + key + '. Copy for AI to propose a change.', true);
        return false;
      }
      changes.set(target.id, { target, value });
    }
  if (new Set([...edits.keys(), ...changes.keys()]).size > 32) {
    status('Select fewer elements · maximum 32 edits', true);
    return false;
  }
  for (const [id, edit] of changes) edits.set(id, edit);
  preview();
  return true;
}
function options(label, values) {
  const select = el('select', '');
  select.setAttribute('aria-label', label);
  for (const v of values) select.add(new Option(v, v));
  return select;
}
function localPanel() {
  const lists = localControls();
  const fields = [...lists[0].keys()].filter((k) => lists.every((m) => m.has(k)));
  if (!fields.length) {
    if (selected.length > 1) group('No common editable styles');
    return;
  }
  const g = group(
    'Local style',
    'box',
    new Set(selected.map((n) => inspector.source(n).id)).size +
      (new Set(selected.map((n) => inspector.source(n).id)).size === 1 ? ' site' : ' sites'),
  );
  const row = el('div', 'row');
  const select = options('Local property', fields.sort());
  const input = el('input', '');
  input.setAttribute('aria-label', 'Local value');
  const update = () => {
    const controls = lists.map((m) => m.get(select.value));
    const values = new Set(controls.map((c) => edits.get(c.id)?.value ?? c.computed));
    input.value =
      values.size === 1 && edits.has(controls[0].id) ? edits.get(controls[0].id).value : '';
    input.placeholder = values.size === 1 ? [...values][0] || 'CSS value' : 'Mixed';
    input.setCustomValidity('');
    const peers = new Map(controls.map((t) => [t.id, t.matches]));
    hint.textContent =
      'Inline · ' +
      [...peers.values()].reduce((a, b) => a + b, 0) +
      ' rendered · includes shared definitions';
  };
  const hint = el('div', 'sub');
  select.value = fields.includes('width') ? 'width' : fields[0];
  select.onchange = update;
  update();
  input.oninput = () => {
    const valid = validStyle(select.value, input.value);
    input.setCustomValidity(valid ? '' : 'Invalid value');
    if (valid) stageProperties({ [select.value]: input.value });
    else {
      for (const list of lists) edits.delete(list.get(select.value).id);
      preview();
    }
  };
  row.append(select, input);
  g.append(row, hint);
  const presets = el('div', 'quick');
  for (const key of [
    'width',
    'height',
    'padding',
    'color',
    'font-size',
    'display',
    'gap',
    'opacity',
    'background',
    'border-radius',
    'box-shadow',
  ]) {
    if (!fields.includes(key)) continue;
    const button = el('button', '', key);
    button.onclick = () => {
      select.value = key;
      update();
      input.focus();
    };
    presets.append(button);
  }
  g.append(presets);
}
function mediaPanel(t) {
  const g = group('Breakpoint', 'phone');
  g.dataset.selector = t.media;
  const line = el('div', 'row');
  const mode = options('Breakpoint mode', ['max', 'min']);
  const px = el('input', '');
  px.type = 'number';
  px.value = '768';
  px.setAttribute('aria-label', 'Breakpoint pixels');
  line.append(mode, px, el('span', '', 'px'));
  const row = el('div', 'row');
  const property = el('input', ''),
    value = el('input', '');
  property.placeholder = 'font-size';
  value.placeholder = '24px';
  property.setAttribute('aria-label', 'Responsive property');
  value.setAttribute('aria-label', 'Responsive value');
  row.append(property, value);
  const btn = el('button', 'outline', 'Stage rule');
  btn.onclick = () => {
    if (
      !validStyle(property.value, value.value) ||
      !Number.isInteger(+px.value) ||
      +px.value < 1 ||
      +px.value > 16384
    )
      return status('Invalid breakpoint or declaration', true);
    const data = { mode: mode.value, px: +px.value, field: property.value, value: value.value };
    edits.set(t.id, { target: t, value: JSON.stringify(data) });
    preview();
    status('Breakpoint preview · ' + t.media + ' · ' + data.mode + ' ' + data.px + 'px');
  };
  g.append(el('div', 'sub mono', t.media), line, row, btn);
}
function shortcut(e) {
  if (live || modal.open || e.target.closest?.('input,textarea,select,[contenteditable]')) return;
  const id =
    e.key === 'Escape'
      ? 'reset'
      : e.ctrlKey || e.metaKey
        ? { z: e.shiftKey ? 'redo' : 'undo', y: 'redo', Enter: 'review' }[e.key]
        : null;
  if (id) {
    e.preventDefault();
    e.stopPropagation();
    $(id).click();
  }
}
document.addEventListener('keydown', shortcut);
function contextMenu(e) {
  if (live) return;
  const n = e.target.closest(marker);
  if (!n) return;
  e.preventDefault();
  if (!selected.includes(n)) choose(n);
  const menu = el('div', 'context');
  const rect = frame.getBoundingClientRect();
  menu.style.left =
    Math.min(innerWidth - 170, rect.x + (e.clientX * rect.width) / frame.clientWidth) + 'px';
  menu.style.top =
    Math.min(innerHeight - 210, rect.y + (e.clientY * rect.height) / frame.clientHeight) + 'px';
  for (const id of ['source', 'copy', 'review', 'undo', 'redo']) {
    const button = el('button', '', $(id).textContent || $(id).title);
    button.disabled = $(id).disabled;
    button.onclick = () => {
      close();
      $(id).click();
    };
    menu.append(button);
  }
  document.body.append(menu);
  const close = () => {
    menu.remove();
    document.removeEventListener('pointerdown', outside);
    frame.contentDocument?.removeEventListener('pointerdown', outside);
  };
  function outside(ev) {
    if (!menu.contains(ev.target)) close();
  }
  document.addEventListener('pointerdown', outside);
  frame.contentDocument.addEventListener('pointerdown', outside);
}
for (const button of $('views').children)
  button.onclick = () => {
    view = button.textContent;
    for (const b of $('views').children) b.classList.toggle('active', b === button);
    tree();
  };
$('compare').onclick = () => {
  if (comparison) {
    comparison.remove();
    comparison = null;
  } else {
    comparison = el('div', 'phone');
    const phone = el('iframe', '');
    phone.title = '390px comparison';
    phone.onload = () => {
      if (edits.size) preview();
    };
    phone.src = frame.contentWindow.location.href;
    comparison.append(phone);
    $('stage').append(comparison);
  }
  $('compare').setAttribute('aria-pressed', String(!!comparison));
  layout();
};
