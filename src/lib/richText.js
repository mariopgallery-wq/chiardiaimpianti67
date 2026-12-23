const ALLOWED_TAGS = new Set(['div', 'p', 'br', 'span', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li']);
const STYLE_RULES = {
  'font-size': value => `${Math.max(8, Math.min(32, Number.parseFloat(value) || 11))}px`,
  'font-weight': value => /^(?:bold|700|800|900)$/i.test(value) ? '700' : (/^(?:normal|400)$/i.test(value) ? '400' : ''),
  'font-style': value => /^italic$/i.test(value) ? 'italic' : (/^normal$/i.test(value) ? 'normal' : ''),
  'text-decoration': value => /underline/i.test(value) ? 'underline' : (/^none$/i.test(value) ? 'none' : ''),
  'text-align': value => /^(left|center|right|justify)$/i.test(value) ? value.toLowerCase() : '',
  'line-height': value => { const number = Number.parseFloat(value); return Number.isFinite(number) ? String(Math.max(1, Math.min(2, number))) : ''; },
  'margin-bottom': value => { const number = Number.parseFloat(value); return Number.isFinite(number) ? `${Math.max(0, Math.min(16, number))}px` : ''; },
  'list-style-type': value => /^(disc|circle|square|decimal|lower-alpha|upper-alpha)$/i.test(value) ? value.toLowerCase() : '',
};

function safeStyle(value = '') {
  return String(value).split(';').map(part => {
    const colon = part.indexOf(':');
    if (colon < 1) return '';
    const property = part.slice(0, colon).trim().toLowerCase();
    const clean = STYLE_RULES[property]?.(part.slice(colon + 1).trim());
    return clean ? `${property}: ${clean}` : '';
  }).filter(Boolean).join('; ');
}

function cleanNode(node) {
  if (node.nodeType === 8) { node.remove(); return; }
  if (node.nodeType !== 1) return;
  const tag = node.tagName.toLowerCase();
  if (['script', 'style', 'iframe', 'object', 'svg', 'math'].includes(tag)) { node.remove(); return; }
  for (const child of [...node.childNodes]) cleanNode(child);
  if (!ALLOWED_TAGS.has(tag)) { node.replaceWith(...node.childNodes); return; }
  for (const attribute of [...node.attributes]) {
    if (attribute.name.toLowerCase() !== 'style') node.removeAttribute(attribute.name);
    else {
      const style = safeStyle(attribute.value);
      if (style) node.setAttribute('style', style);
      else node.removeAttribute('style');
    }
  }
}

export function sanitizeRichHtml(value = '') {
  const source = String(value ?? '').slice(0, 100000);
  if (!source) return '';
  if (typeof DOMParser !== 'undefined') {
    const parsed = new DOMParser().parseFromString(`<body>${source}</body>`, 'text/html');
    for (const child of [...parsed.body.childNodes]) cleanNode(child);
    return parsed.body.innerHTML;
  }
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(\/?)\s*([a-z0-9-]+)([^>]*)>/gi, (whole, close, rawTag, rawAttributes) => {
      const tag = String(rawTag).toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return '';
      if (close) return `</${tag}>`;
      const styleMatch = String(rawAttributes).match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const style = safeStyle(styleMatch?.[1] ?? styleMatch?.[2] ?? styleMatch?.[3] ?? '');
      return `<${tag}${style ? ` style="${style}"` : ''}>`;
    });
}

export function escapeRichText(value = '') {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function plainTextToRichHtml(value = '') {
  const lines = String(value ?? '').replace(/\r\n?/g, '\n').split('\n');
  return lines.map(line => `<div>${line ? escapeRichText(line) : '<br>'}</div>`).join('');
}

function decodeEntities(value) {
  if (typeof document !== 'undefined') {
    const element = document.createElement('textarea');
    element.innerHTML = value;
    return element.value;
  }
  return value.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'");
}

export function richHtmlToPlainText(value = '') {
  const source = sanitizeRichHtml(value);
  const plain = source
    .replace(/<\/(ul|ol)>\s*<\/(div|p)>/gi, '</$1>')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(?:div|p|li)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/\u00a0/g, ' ');
  return decodeEntities(plain).replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}

export function richHtmlForValue(format = {}, value = '') {
  const plainValue = String(value ?? '').replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '');
  if (!plainValue.trim()) return '';
  const html = sanitizeRichHtml(format?.richHtml || '');
  if (html && richHtmlToPlainText(html) === plainValue) return html;
  if (format?.bulletList) {
    const rows = String(value ?? '').replace(/\r\n?/g, '\n').split('\n').filter(row => row.trim());
    return rows.length ? `<ul>${rows.map(row => `<li>${escapeRichText(row)}</li>`).join('')}</ul>` : '';
  }
  return plainTextToRichHtml(value);
}
