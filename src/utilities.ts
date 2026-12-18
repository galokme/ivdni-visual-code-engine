// Recognize only static, single-property utilities. Never infer a project's theme scale.
// Recompile through Tailwind's arbitrary-value syntax to retain variants and importance.
const fields: Record<string, string> = {
  p: 'padding',
  pt: 'padding-top',
  pr: 'padding-right',
  pb: 'padding-bottom',
  pl: 'padding-left',
  m: 'margin',
  mt: 'margin-top',
  mr: 'margin-right',
  mb: 'margin-bottom',
  ml: 'margin-left',
  w: 'width',
  h: 'height',
  'min-w': 'min-width',
  'max-w': 'max-width',
  'min-h': 'min-height',
  'max-h': 'max-height',
  gap: 'gap',
  'gap-x': 'column-gap',
  'gap-y': 'row-gap',
  basis: 'flex-basis',
  grow: 'flex-grow',
  shrink: 'flex-shrink',
  left: 'left',
  right: 'right',
  top: 'top',
  bottom: 'bottom',
  opacity: 'opacity',
  rounded: 'border-radius',
  leading: 'line-height',
  tracking: 'letter-spacing',
  z: 'z-index',
  order: 'order',
  'grid-cols': 'grid-template-columns',
  'grid-rows': 'grid-template-rows',
};
const colors = /^(?:inherit|current|transparent|black|white|[a-z]+-\d{2,3})(?:\/\d+)?$/;
const sizes = /^(?:xs|sm|base|lg|xl|[2-9]xl)$/;
export function utilityStyle(token: string) {
  const match = /^((?:[a-z\d-]+:)*!?)(-?)([a-z]+(?:-[a-z]+)?)-(\[[^\[\]]+\]|[\w./%-]+)(!?)$/.exec(token);
  if (!match) return;
  let [, prefix, negative, key, raw, suffix] = match;
  // Greedy key may include the palette name in text-red-500.
  if (/^(?:bg|text|border)-/.test(key)) {
    const split = key.indexOf('-');
    raw = key.slice(split + 1) + '-' + raw;
    key = key.slice(0, split);
  }
  let field: string | undefined = Object.hasOwn(fields, key) ? fields[key] : undefined;
  const arbitrary = raw.startsWith('[');
  let value = arbitrary ? raw.slice(1, -1).replaceAll('_', ' ') : '';
  if (key === 'text' && (sizes.test(raw) || /^(?:length:|\d+(?:px|em|rem)$)/.test(value)))
    field = 'font-size';
  if (
    ['bg', 'text', 'border'].includes(key) &&
    (colors.test(raw) || /^(?:#|color:|rgba?\(|hsla?\(|oklch\()/.test(value))
  )
    field = key === 'bg' ? 'background-color' : key === 'text' ? 'color' : 'border-color';
  if (
    !field ||
    (!arbitrary &&
      !['bg', 'text', 'border'].includes(key) &&
      !/^(?:\d+(?:\.\d+|\/\d+)?|px|auto|full|screen|min|max|fit|none|xs|sm|md|lg|xl|[2-9]xl)$/.test(raw))
  )
    return;
  value = value.replace(/^(?:color|length):/, '');
  if (negative && value) value = '-' + value;
  return { prefix, key, suffix, field, value };
}
export function rewriteUtility(token: string, value: string) {
  const utility = utilityStyle(token);
  if (!utility || value.includes('_')) throw Error('UNSUPPORTED_UTILITY');
  const { prefix, key, suffix, field } = utility;
  const hint = field.endsWith('color') ? 'color:' : field === 'font-size' ? 'length:' : '';
  return prefix + key + '-[' + hint + value.trim().replaceAll(' ', '_') + ']' + suffix;
}
