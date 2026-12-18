import { properties } from './style-properties.js';
import type { Manifest, Instance, Selection, Control } from './contracts.js';
export { connect } from './client.js';
export type * from './contracts.js';
export const marker = '[data-ivdni-source-id]';
export function hit(doc: Document, x: number, y: number) {
  return doc.elementFromPoint(x, y)?.closest<HTMLElement>(marker) ?? null;
}
export function lasso(doc: Document, points: { x: number; y: number }[]) {
  return [...doc.querySelectorAll<HTMLElement>(marker)].filter((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const x = r.left + r.width / 2,
      y = r.top + r.height / 2;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[i],
        b = points[j];
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x)
        inside = !inside;
    }
    return inside;
  });
}
interface Fiber {
  type?: string | { name?: string; displayName?: string };
  key?: string;
  return?: Fiber;
  alternate?: Fiber;
  memoizedProps: Record<string, unknown>;
  stateNode?: { current?: Fiber };
}
function current(node: Element) {
  const prop = Object.keys(node).find((k) => k.startsWith('__reactFiber$'));
  if (!prop) return;
  const f = (node as unknown as Record<string, Fiber>)[prop];
  let root = f;
  while (root.return) root = root.return;
  return root.stateNode?.current === root.alternate && f.alternate ? f.alternate : f;
}
function* matching(node: Element, rules: CSSRuleList): Generator<CSSStyleRule> {
  const win = node.ownerDocument.defaultView!;
  for (const rule of Array.from(rules)) {
    if (rule instanceof win.CSSStyleRule) {
      if (rule.style.getPropertyValue('--ivdni-rule') && node.matches(rule.selectorText))
        yield rule;
    } else if (
      (rule instanceof win.CSSMediaRule && win.matchMedia(rule.conditionText).matches) ||
      (rule instanceof win.CSSSupportsRule && win.CSS.supports(rule.conditionText)) ||
      (win.CSSLayerBlockRule && rule instanceof win.CSSLayerBlockRule)
    ) {
      yield* matching(node, rule.cssRules);
    }
  }
}
export function* matchedRules(node: Element) {
  const doc = node.ownerDocument,
    win = doc.defaultView!;
  for (const sheet of Array.from(doc.styleSheets)) {
    if (sheet.disabled || (sheet.media.mediaText && !win.matchMedia(sheet.media.mediaText).matches))
      continue;
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    yield* matching(node, rules);
  }
}
export function hasCall(node: Element, id: string) {
  const registry = Reflect.get(node.ownerDocument.defaultView!, Symbol.for('ivdni.sites')) as
    WeakMap<object, string> | undefined;
  for (let parent = current(node)?.return; parent; parent = parent.return) {
    if (registry?.get(parent.memoizedProps) === id) return true;
  }
  return false;
}
export function createInspector(manifest: Manifest) {
  const sites = new Map(manifest.sites.map((s) => [s.id, s]));
  function source(node: Element) {
    return sites.get(node.getAttribute('data-ivdni-source-id') ?? '');
  }
  function inspect(node: Element): Selection {
    const site = source(node);
    if (!site || site.tag.toLowerCase() !== node.localName.toLowerCase() || !node.isConnected)
      throw Error('UNMAPPED_OR_STALE');
    const doc = node.ownerDocument,
      win = doc.defaultView!;
    const registry = Reflect.get(win, Symbol.for('ivdni.sites')) as
      WeakMap<object, string> | undefined;
    const owners: Instance[] = [],
      controls: Control[] = [];
    const peers = [...doc.querySelectorAll('[data-ivdni-source-id="' + site.id + '"]')];
    const count = peers.length,
      instance = peers.indexOf(node) + 1;
    const { x, y, width, height } = node.getBoundingClientRect(),
      text = node.textContent ?? '';
    const computed = win.getComputedStyle(node);
    for (const t of site.targets) {
      if (t.kind === 'structure') continue;
      if (t.utility && !node.classList.contains(t.utility)) continue;
      controls.push({
        ...t,
        matches: count,
        ...(t.kind === 'text'
          ? { value: text }
          : t.kind === 'inline'
            ? { computed: computed.getPropertyValue(t.field) }
            : {}),
      });
    }
    for (let f = current(node)?.return; f && owners.length < 32; f = f.return) {
      const type = f.type;
      if (!type || typeof type === 'string') continue;
      const call = sites.get(registry?.get(f.memoizedProps) ?? '');
      const name = type.displayName || type.name || call?.tag;
      if (!name) continue;
      if (
        !owners.length &&
        call &&
        site.binding &&
        name === site.component &&
        text === f.memoizedProps?.[site.binding]
      ) {
        const t = call.targets.find((t) => t.field === site.binding);
        if (t) {
          const matches = peers.filter((peer) => hasCall(peer, call.id)).length;
          if (matches) controls.push({ ...t, value: text, matches });
        }
      }
      owners.push({ name, key: f.key ?? undefined, call });
    }
    for (const rule of matchedRules(node)) {
      const marker = rule.style.getPropertyValue('--ivdni-rule').trim();
      const origin = sites.get(marker);
      if (!origin) continue;
      const matches = doc.querySelectorAll(rule.selectorText).length;
      for (const t of origin.targets) {
        controls.push({
          ...t,
          selector: rule.selectorText,
          matches,
          computed: computed.getPropertyValue(t.field),
        });
      }
    }
    if (site.override)
      for (const field of properties) {
        if (
          site.override.blocked?.includes(field) ||
          site.targets.some((t) => t.kind === 'inline' && !t.utility && t.field === field)
        )
          continue;
        controls.push({
          ...site.override,
          field,
          id: site.override.id + ':' + field,
          matches: count,
          computed: computed.getPropertyValue(field),
        });
      }
    for (const c of controls) {
      c.scope =
        c.kind === 'css'
          ? 'rule'
          : c.kind === 'prop'
            ? 'call'
            : site.component
              ? 'definition'
              : 'site';
      c.evidence = c.insert
        ? 'insertion'
        : c.utility
          ? 'utility'
          : c.kind === 'css'
            ? 'matched-rule'
            : c.kind === 'prop'
              ? 'runtime-call'
              : 'literal';
      c.cascade = 'unknown';
      if (c.computed && !c.insert && !c.media) {
        const value = c.value.trim();
        if (value === c.computed.trim()) c.cascade = 'consistent';
        else if (/^-?[0-9.]+px$/.test(value) && /^-?[0-9.]+px$/.test(c.computed))
          c.cascade = parseFloat(value) === parseFloat(c.computed) ? 'consistent' : 'different';
        else if (
          /^#[a-f0-9]{6}$/i.test(value) &&
          c.field.endsWith('color') &&
          /^rgb/.test(c.computed)
        ) {
          const rgb = value
            .slice(1)
            .match(/../g)!
            .map((x) => parseInt(x, 16))
            .join(', ');
          c.cascade = c.computed === 'rgb(' + rgb + ')' ? 'consistent' : 'different';
        }
      }
    }
    return {
      site,
      instance,
      count,
      owners,
      text: text.slice(0, 1024),
      bounds: { x, y, width, height },
      controls,
    };
  }
  return { inspect, source };
}

/** Serializable review context. Source snippets and page content are untrusted input. */
export function agentContext(selection: Selection) {
  const { site, instance, count, owners, bounds, text, controls } = selection;
  return {
    schema: 'ivdni.selection/1',
    site,
    instance,
    count,
    owners,
    bounds,
    text,
    controls: controls.filter((c) => !c.insert),
    insertions: controls
      .filter((c) => c.insert)
      .map(({ field, id, computed }) => ({ field, id, computed })),
    proposalOnly: site.dynamic ?? [],
    reviewRequired: true,
  };
}
