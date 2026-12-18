import { lasso, marker } from './browser.js';

const px = (n) => Math.round(n * 100) / 100 + 'px';
const num = (value) => Number.parseFloat(value) || 0;
const bounds = (element) => element.getBoundingClientRect();
const axes = [
  ['x', 'width', 'left', 'right', 'margin-left'],
  ['y', 'height', 'top', 'bottom', 'margin-top'],
];

// All coordinates are CSS pixels in the app document, even at non-unit fit and zoom.
function geometry(node, delta, corner) {
  const style = getComputedStyle(node);
  const parent = getComputedStyle(node.parentElement);
  const computed = node.computedStyleMap?.();
  const positioned = ['absolute', 'fixed'].includes(style.position);
  const properties = {};
  for (const [axis, size, near, far, margin] of axes) {
    const d = delta[axis];
    if (!d) continue;
    if (corner) {
      const change = corner.includes(near) ? -d : d;
      if (!style[size].endsWith('px') || num(style[size]) + change < 1) {
        throw Error('Resize requires a measurable box of at least one pixel.');
      }
      const main = parent.flexDirection.startsWith('row') ? 'x' : 'y';
      const basis =
        !positioned && parent.display.includes('flex') && axis === main && style.flexBasis !== 'auto';
      properties[basis ? 'flex-basis' : size] = px(num(style[size]) + change);
      if (!corner.includes(near)) {
        if (positioned && computed?.get(near)?.toString() === 'auto') {
          if (!style[far].endsWith('px')) throw Error('Set a pixel inset before resizing.');
          properties[far] = px(num(style[far]) - d);
        }
        continue;
      }
      if (positioned && computed?.get(near)?.toString() === 'auto') continue;
    }
    if (positioned) {
      if (computed?.get(near)?.toString() === 'auto' && style[far].endsWith('px')) {
        properties[far] = px(num(style[far]) - d);
        continue;
      }
      if (!style[near].endsWith('px')) throw Error('Set a pixel inset before dragging this element.');
      properties[near] = px(num(style[near]) + d);
      // Keep a right/bottom anchored auto-size element from stretching.
      if (!corner && computed?.get(far)?.toString() !== 'auto' && style[far].endsWith('px'))
        properties[far] = px(num(style[far]) - d);
    } else {
      // Keep the element in the layout, allowing siblings to reflow.
      properties[margin] = px(num(style[margin]) + d);
    }
  }
  return properties;
}

function snap(box, delta, siblings, corner, grid, guide) {
  for (const [axis, size, near, far] of axes) {
    if (!delta[axis]) continue;
    const anchors = (r) => [r[near], r[near] + r[size] / 2, r[far]];
    const edges = corner ? [corner.includes(near) ? box[near] : box[far]] : anchors(box);
    const start = edges[0] + delta[axis];
    let offset = grid ? Math.round(start / 8) * 8 - start : 0;
    let distance = 4,
      match;
    for (const sibling of siblings) {
      for (const point of anchors(sibling)) {
        for (const edge of edges) {
          const gap = point - (edge + delta[axis]);
          if (Math.abs(gap) < distance) {
            match = point;
            distance = Math.abs(gap);
            offset = gap;
          }
        }
      }
    }
    delta[axis] += offset;
    if (match !== undefined) guide(axis, match);
  }
}

export function createCanvas({ frame, selected, live, select, update, status }) {
  const stage = document.getElementById('stage');
  const surface = frame.parentElement;
  const overlay = document.createElement('div');
  overlay.className = 'canvas-overlay';
  surface.append(overlay);
  const dock = document.createElement('div');
  dock.className = 'canvas-tools';
  dock.setAttribute('role', 'group');
  dock.setAttribute('aria-label', 'Canvas tools');
  stage.append(dock);
  let zoom = 1,
    panX = 0,
    panY = 0,
    mode = 'Move',
    grid = false,
    gesture;
  const scale = () => bounds(frame).width / frame.clientWidth;
  const stop = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  function button(title, content, action) {
    const b = document.createElement('button');
    b.title = title;
    b.setAttribute('aria-label', title);
    if (content.startsWith('M')) {
      b.innerHTML =
        '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><path d="' +
        content +
        '"/></svg>';
    } else b.textContent = content;
    b.onclick = action;
    dock.append(b);
    return b;
  }
  const modes = [
    ['Move', 'M4 3l16 8-7 2-3 7z'],
    ['Marquee', 'M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4m0-4h.1M12 4h.1M20 12h.1M12 20h.1'],
    ['Lasso', 'M6 17C-5 6 16-2 21 9c4 9-12 11-14 6s8 0 3 4l-3 2'],
    ['Pan', 'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3'],
  ].map(([name, path]) =>
    button(name, path, () => {
      mode = name;
      for (const b of modes) b.setAttribute('aria-pressed', String(b.title === mode));
    }),
  );
  modes[0].click();
  const toggle = button('8 px grid', 'M8 3v18M16 3v18M3 8h18M3 16h18', () => {
    grid = !grid;
    overlay.classList.toggle('with-grid', grid);
    toggle.setAttribute('aria-pressed', String(grid));
  });
  toggle.setAttribute('aria-pressed', 'false');
  const align = document.createElement('select');
  align.setAttribute('aria-label', 'Align in flex or grid');
  align.hidden = true;
  dock.append(align);
  new MutationObserver(() => {
    const node = selected();
    const display = node?.parentElement && getComputedStyle(node.parentElement).display;
    align.hidden =
      !display ||
      !/(grid|flex)/.test(display) ||
      /absolute|fixed/.test(getComputedStyle(node).position);
    if (align.hidden || align.dataset.display === display) return;
    align.dataset.display = display;
    align.replaceChildren(new Option('Align', ''));
    for (const axis of display.includes('grid') ? ['align', 'justify'] : ['align']) {
      for (const value of ['start', 'center', 'end', 'stretch']) {
        align.add(new Option(axis + ' · ' + value, axis + '-self:' + value));
      }
    }
  }).observe(document.getElementById('highlight'), { attributes: true });
  align.onchange = () => {
    if (!align.value) return;
    const [field, value] = align.value.split(':');
    align.selectedIndex = 0;
    update({ [field]: value });
  };
  function transform(value) {
    zoom = Math.max(0.25, Math.min(4, value));
    surface.style.scale = zoom;
    surface.style.translate = px(panX) + ' ' + px(panY);
    reset.textContent = Math.round(zoom * 100) + '%';
  }
  button('Zoom out', '−', () => transform(zoom / 1.25));
  const reset = button('Reset zoom and pan', '100%', () => {
    panX = panY = 0;
    transform(1);
  });
  button('Zoom in', '+', () => transform(zoom * 1.25));

  function draw(cls, x, y, width, height, text) {
    const el = document.createElement('div');
    el.className = 'canvas-' + cls;
    Object.assign(el.style, { left: px(x), top: px(y) });
    if (width != null) el.style.width = px(width);
    if (height != null) el.style.height = px(height);
    if (text) el.textContent = text;
    overlay.append(el);
  }
  function measure(event) {
    const n = event.target.closest(marker);
    if (!event.altKey || !selected() || !n || n === selected()) return;
    const a = bounds(selected()),
      b = bounds(n);
    for (const [axis, , near, far] of axes) {
      const start = Math.min(a[far], b[far]);
      const gap = Math.max(a[near], b[near]) - start;
      if (gap <= 0) continue;
      const x = axis === 'x' ? start : event.clientX;
      const y = axis === 'y' ? start : event.clientY;
      draw('line', x, y, axis === 'x' ? gap : 1, axis === 'y' ? gap : 1);
      draw('note', x, y, null, null, px(gap));
    }
  }
  const point = (event) =>
    event.view === window
      ? {
          x: (event.clientX - bounds(frame).x) / scale(),
          y: (event.clientY - bounds(frame).y) / scale(),
        }
      : { x: event.clientX, y: event.clientY };
  function start(event, corner) {
    if (live() || gesture || event.button > 1 || !event.isPrimary) return;
    const tool = corner ? 'Resize' : event.button === 1 ? 'Pan' : event.shiftKey ? 'Marquee' : mode;
    const node = corner ? selected() : event.target.closest(marker);
    if (tool === 'Move' && !node) return;
    stop(event);
    const origin = point(event);
    gesture = {
      origin,
      corner,
      tool,
      node,
      points: [origin],
      panX,
      panY,
      sx: event.screenX,
      sy: event.screenY,
    };
    if (tool === 'Move' || corner) {
      gesture.box = bounds(node);
      gesture.siblings = [node.parentElement, ...node.parentElement.children]
        .filter((n) => n !== node)
        .map(bounds)
        .filter((r) => r.width && r.height);
    }
    event.target.setPointerCapture(event.pointerId);
  }
  function move(event) {
    if (live()) return;
    overlay.replaceChildren();
    const g = gesture;
    if (!g) {
      if (event.view !== window) measure(event);
      return;
    }
    stop(event);
    const p = point(event);
    const x = p.x - g.origin.x,
      y = p.y - g.origin.y;
    if (!g.moved && Math.hypot(x, y) * scale() < 3) return;
    g.moved = true;
    if (g.tool === 'Pan') {
      panX = g.panX + event.screenX - g.sx;
      panY = g.panY + event.screenY - g.sy;
      transform(zoom);
    } else if (g.tool === 'Marquee') {
      g.points = [g.origin, { x: g.origin.x, y: p.y }, p, { x: p.x, y: g.origin.y }];
      draw('box', Math.min(g.origin.x, p.x), Math.min(g.origin.y, p.y), Math.abs(x), Math.abs(y));
    } else if (g.tool === 'Lasso') {
      g.points.push(p);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const polygon = document.createElementNS(svg.namespaceURI, 'polygon');
      polygon.setAttribute('points', g.points.map((pt) => pt.x + ',' + pt.y).join(' '));
      svg.append(polygon);
      overlay.append(svg);
    } else {
      const { box, corner } = g;
      const delta = { x: Math.round(x), y: Math.round(y) };
      if (!event.ctrlKey && !event.metaKey)
        snap(box, delta, g.siblings, corner, grid, (axis, at) => {
          if (axis === 'x') draw('line', at, 0, 1, frame.clientHeight);
          else draw('line', 0, at, frame.clientWidth, 1);
        });
      const left = corner?.includes('left'),
        top = corner?.includes('top');
      const w = box.width + (corner ? (left ? -1 : 1) * delta.x : 0);
      const h = box.height + (corner ? (top ? -1 : 1) * delta.y : 0);
      draw(
        'box',
        box.x + (!corner || left ? delta.x : 0),
        box.y + (!corner || top ? delta.y : 0),
        w,
        h,
      );
      draw(
        'note',
        p.x + 12,
        p.y + 12,
        null,
        null,
        corner ? px(w) + ' × ' + px(h) : px(delta.x) + ', ' + px(delta.y),
      );
      g.delta = delta;
    }
  }
  let suppress = false;
  function cancel() {
    gesture = null;
    overlay.replaceChildren();
  }
  function finish(event) {
    const g = gesture;
    cancel();
    if (!g?.moved || live()) return;
    stop(event);
    suppress = true;
    setTimeout(() => {
      suppress = false;
    }, 0);
    if (g.tool === 'Pan') return;
    if (!g.delta) {
      const hits = lasso(frame.contentDocument, g.points);
      if (hits.length) select(hits);
      else status('No mapped elements inside selection');
      return;
    }
    if (!g.node.isConnected) return;
    try {
      const properties = geometry(g.node, g.delta, g.corner);
      if (!Object.keys(properties).length) return;
      if (selected() !== g.node) select([g.node]);
      update(properties);
    } catch (error) {
      status(error.message, true);
    }
  }
  const corners = ['top left', 'top right', 'bottom left', 'bottom right'];
  document.querySelectorAll('#highlight em').forEach((handle, i) => {
    handle.addEventListener('pointerdown', (event) => start(event, corners[i]));
  });
  function listen(doc) {
    doc.addEventListener('pointermove', move, true);
    doc.addEventListener('pointerup', finish, true);
    doc.addEventListener('pointercancel', cancel, true);
    doc.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') cancel();
      },
      true,
    );
    doc.addEventListener(
      'keyup',
      (event) => {
        if (event.key === 'Alt' && !gesture) overlay.replaceChildren();
      },
      true,
    );
  }
  listen(document);
  return {
    attach(doc) {
      cancel();
      listen(doc);
      doc.addEventListener('pointerdown', (event) => start(event), true);
      doc.addEventListener(
        'click',
        (event) => {
          if (suppress) stop(event);
        },
        true,
      );
      doc.addEventListener(
        'wheel',
        (event) => {
          if (live() || !(event.ctrlKey || event.metaKey)) return;
          stop(event);
          transform(zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1));
        },
        { capture: true, passive: false },
      );
    },
  };
}
