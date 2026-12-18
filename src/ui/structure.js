function element(tag, text, cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function menu(label, pairs) {
  const select = element('select');
  select.setAttribute('aria-label', label);
  select.style.cssText =
    'width:100%;min-width:0;padding:7px;border:1px solid var(--line);border-radius:7px;background:transparent;color:inherit;font:inherit';
  for (const [key, name] of pairs) select.add(new Option(name, key));
  return select;
}

export function structurePanel(selection, stage) {
  const panel = element('details', '', 'group');
  const summary = element('summary', 'Structure');
  summary.style.cssText = 'cursor:pointer;font-weight:600';
  panel.append(summary);
  const entries = [selection.site, ...selection.owners.map((o) => o.call)].filter((site) =>
    site?.targets.some((t) => t.kind === 'structure'),
  );
  if (!entries.length) {
    panel.hidden = true;
    return panel;
  }
  const scope = menu(
    'Structure scope',
    entries.map((s, i) => [String(i), (i ? 'Call · ' : 'Definition · ') + s.tag + ' : ' + s.line]),
  );
  const controls = element('form');
  const row = (...items) => {
    const r = element('div', '', 'row');
    r.append(...items);
    return r;
  };
  panel.append(row(scope), controls);
  scope.onchange = () => {
    const site = entries[+scope.value];
    const target = site.targets.find((t) => t.kind === 'structure');
    const call = site !== selection.site;
    const operations = [
      ['duplicate', 'Duplicate'],
      ['up', 'Move earlier'],
      ['down', 'Move later'],
      ['indent', 'Nest in previous container'],
      ['outdent', 'Move after parent'],
      ['wrap', 'Wrap in a div'],
      ['group', 'Group with next element'],
    ];
    if (call) {
      operations.push(['variant', 'Fork local component'], ['remove', 'Remove call']);
    } else {
      if (/^(div|section|article|main|header|footer|aside|nav|figure|blockquote)$/.test(site.tag))
        operations.unshift(['append', 'Add child']);
      operations.push(['attribute', 'Set attribute'], ['extract', 'Extract static component']);
    }
    const op = menu('Structure operation', operations);
    const fields = element('div');
    const button = element('button', 'Review structure', 'outline');
    button.type = 'submit';
    const help = element(
      'p',
      site.file +
        ' · ' +
        (call
          ? 'Affects all renders of this call.'
          : 'Affects all ' + selection.count + ' rendered instances.'),
      'sub',
    );
    controls.replaceChildren(help, row(op), fields, row(button));
    op.onchange = () => {
      fields.replaceChildren();
      const data = { op: op.value };
      if (op.value === 'append' || op.value === 'attribute') {
        const append = op.value === 'append';
        const names = append
          ? ['div', 'span', 'p', 'section', 'strong', 'h2']
          : ['title', 'aria-label', 'alt', 'data-testid'];
        const kind = menu(
          append ? 'Child tag' : 'Attribute name',
          names.map((n) => [n, n]),
        );
        const input = element('input');
        input.placeholder = append ? 'Child text' : 'Attribute value';
        input.setAttribute('aria-label', input.placeholder);
        input.maxLength = 1000;
        fields.append(row(kind), row(input));
        input.oninput = kind.onchange = () => {
          data[append ? 'tag' : 'name'] = kind.value;
          data.text = input.value;
        };
        input.oninput();
      }
      if (op.value === 'extract' || op.value === 'variant') {
        const name = element('input');
        name.placeholder = 'New component name';
        name.setAttribute('aria-label', name.placeholder);
        name.required = true;
        name.pattern = '[A-Z][A-Za-z0-9_]{0,63}';
        name.oninput = () => {
          data.name = name.value;
        };
        fields.append(row(name));
      }
      controls.onsubmit = (event) => {
        event.preventDefault();
        stage(
          {
            ...target,
            field: op.selectedOptions[0].textContent,
            matches: call ? 'Call site' : selection.count,
          },
          JSON.stringify(data),
        );
      };
    };
    op.onchange();
  };
  scope.onchange();
  return panel;
}
