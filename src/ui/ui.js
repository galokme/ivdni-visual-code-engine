import { connect, marker, createInspector, matchedRules, hasCall } from './browser.js';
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
  const w = Math.max(100, $('stage').clientWidth - 44),
    h = Math.max(100, $('stage').clientHeight - 44);
  const wide = width || Math.max(360, w);
  const scale = Math.min(w / wide, 1);
  const high = Math.round(h / scale);
  Object.assign($('window').style, {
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
  for (const n of doc.querySelectorAll(marker)) {
    const s = inspector.source(n);
    if (!s) continue;
    const parent = n.parentElement?.closest(marker);
    const d = (depth.get(parent) ?? -1) + 1;
    depth.set(n, d);
    const label = n.classList[0]?.replace(/^_([^_]+)_.*/, '$1') || s.tag;
    const name = label[0].toUpperCase() + label.slice(1);
    const row = el('button', 'layer');
    row.style.paddingLeft = 9 + Math.min(d, 7) * 13 + 'px';
    row.append(icon(kind(n)), el('span', '', name));
    row.title = s.tag + ' · ' + loc(s);
    row.onclick = () => {
      n.scrollIntoView({ block: 'nearest' });
      choose(n);
      if (innerWidth <= 980) document.body.classList.add('fold');
    };
    row.onmouseenter = () => place('hover', n);
    row.onmouseleave = () => place('hover');
    row.hidden = !(name + ' ' + s.tag + ' ' + s.component)
      .toLowerCase()
      .includes($('filter').value.toLowerCase());
    row.classList.toggle('active', n === node);
    rows.set(n, row);
    frag.append(row);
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
function choose(n) {
  discard();
  rows.get(node)?.classList.remove('active');
  node = n;
  rows.get(node)?.classList.add('active');
  place('hover');
  place('highlight', node);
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
  const doc = frame.contentDocument;
  const invalid = [...edits.values()].some((e) => e.invalid);
  $('review').disabled = !edits.size || invalid;
  $('reset').hidden = !edits.size;
  for (const { target: t, value, invalid } of edits.values()) {
    if (invalid) continue;
    if (t.kind === 'css') {
      for (const rule of matchedRules(node)) {
        if (rule.style.getPropertyValue('--ivdni-rule').trim() !== t.id.split(':')[0]) continue;
        const old = rule.style.cssText;
        restores.push(() => {
          rule.style.cssText = old;
        });
        rule.style.setProperty(t.field, value, t.important ? 'important' : '');
      }
      continue;
    }
    const peers = doc.querySelectorAll('[data-ivdni-source-id="' + selection.site.id + '"]');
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
        restores.push(() => (old === null ? n.removeAttribute('style') : n.setAttribute('style', old)));
        n.style.setProperty(
          t.kind === 'remove' ? 'visibility' : t.field,
          t.kind === 'remove' ? 'hidden' : value,
          'important',
        );
      }
    }
  }
  status(
    invalid
      ? 'Check the CSS value'
      : edits.size
        ? 'Local preview · ' + edits.size + ' pending'
        : 'Connected',
    invalid,
  );
  place('highlight', node);
}
function field(group, t, isText = false) {
  const input = el('input', '');
  input.value = t.value;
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
      invalid = !isText && !CSS.supports(t.field, value);
    input.setCustomValidity(invalid ? 'Unsupported CSS value' : '');
    if (value === t.value) edits.delete(t.id);
    else edits.set(t.id, { target: t, value, invalid });
    preview();
  };
  row.append(input);
  group.append(row);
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
      group('No applied changes').append(
        el('p', 'sub', 'Applied diffs appear here until the server stops.'),
      );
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
    for (const c of controls) {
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
  const groups = new Map();
  for (const t of controls) {
    const matches = t.matches + ' match' + (t.matches === 1 ? '' : 'es');
    if (t.kind === 'text' || t.kind === 'prop') {
      const b = group('Content', 'text', matches);
      field(b, t, true);
      if (t.kind === 'prop') b.append(el('div', 'sub mono', t.field + ' · ' + loc(t)));
    } else if (t.kind !== 'remove') {
      const key = t.id.split(':')[0];
      if (!groups.has(key)) {
        const b = group(t.selector || 'Inline style', 'code', matches);
        b.append(el('div', 'sub mono', t.file + ':' + t.line + (t.matches > 1 ? ' · Shared' : '')));
        groups.set(key, b);
      }
      field(groups.get(key), t);
    }
  }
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
    g.append(el('p', 'sub', 'No safe literal edits. Inspect the source or select another element.'));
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
  const next = rows.has(node)
    ? node
    : node
      ? null
      : (frame.contentDocument.querySelector('h1' + marker) ?? rows.keys().next().value);
  choose(next);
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
  plan = await api.plan(pending.map((e) => ({ target: e.target.id, value: e.value })));
  $('summary').textContent =
    pending.map(({ target: t }) => t.field + ' · ' + t.matches + ' matched').join('    /    ') +
    (manifest.writable ? '' : ' · Read only');
  $('diff').replaceChildren();
  for (const change of plan.changes) {
    const pre = el('pre', '');
    for (const line of change.diff.split('\n'))
      pre.append(el('span', line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : '', line));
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
  await navigator.clipboard.writeText(JSON.stringify(selection, null, 2));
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
    requestAnimationFrame(() => choose(node));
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
        choose(n);
      }
    },
    true,
  );
  doc.addEventListener(
    'scroll',
    () => {
      place('hover');
      place('highlight', node);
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
