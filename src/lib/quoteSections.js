import { sanitizeRichHtml } from './richText.js';

const DEFAULT_FORMAT = Object.freeze({ fontSize: 11, bold: false, italic: false, underline: false, align: 'left', bulletList: false, lineSpacing: 1.4, listSpacing: 4 });
const ALIGNMENTS = new Set(['left', 'center', 'right', 'justify']);

export function normalizeTextFormat(value = {}) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const size = Number(source.fontSize);
  return {
    fontSize: Number.isFinite(size) ? Math.min(32, Math.max(8, size)) : DEFAULT_FORMAT.fontSize,
    bold: source.bold === true,
    italic: source.italic === true,
    underline: source.underline === true,
    align: ALIGNMENTS.has(source.align) ? source.align : DEFAULT_FORMAT.align,
    bulletList: source.bulletList === true,
    lineSpacing: Number.isFinite(Number(source.lineSpacing)) ? Math.max(1, Math.min(2, Number(source.lineSpacing))) : DEFAULT_FORMAT.lineSpacing,
    listSpacing: Number.isFinite(Number(source.listSpacing)) ? Math.max(0, Math.min(16, Number(source.listSpacing))) : DEFAULT_FORMAT.listSpacing,
    ...(typeof source.richHtml === 'string' ? { richHtml: sanitizeRichHtml(source.richHtml) } : {}),
  };
}

export function quoteTextStyle(value = {}) {
  const format = normalizeTextFormat(value);
  return {
    fontSize: `${format.fontSize}px`,
    fontWeight: format.bold ? 700 : 400,
    fontStyle: format.italic ? 'italic' : 'normal',
    textDecoration: format.underline ? 'underline' : 'none',
    textAlign: format.align,
  };
}

const uid = (prefix = 'q') => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export function newQuoteItem(overrides = {}) {
  return {
    id: uid('item'), title: '', description: '', quantity: '', internalPrice: null, showPrice: false,
    titleFormat: normalizeTextFormat({ fontSize: 11, bold: true }),
    descriptionFormat: normalizeTextFormat({ fontSize: 10, align: 'left' }),
    ...overrides,
  };
}

export function newQuoteGroup(overrides = {}) {
  return { id: uid('group'), title: '', format: normalizeTextFormat({ fontSize: 11, bold: true }), items: [], ...overrides };
}

export function newQuoteSection({ optional = false, ...overrides } = {}) {
  return {
    id: uid('section'), title: '', optional,
    format: normalizeTextFormat({ fontSize: 15, bold: true }),
    groups: [newQuoteGroup()],
    ...overrides,
  };
}

function safeRow(row = {}, index = 0, prefix = 'item') {
  const desc = String(row.description ?? row.desc ?? '');
  const legacyParts = desc.split(/\n+/);
  const title = String(row.title ?? legacyParts.shift() ?? '');
  const description = String(row.description ?? (row.desc && legacyParts.length ? legacyParts.join('\n') : ''));
  return {
    ...newQuoteItem(), ...row,
    id: String(row.id || `${prefix}-${index}-${Date.now()}`),
    title,
    description,
    quantity: String(row.quantity ?? ''),
    internalPrice: row.internalPrice !== undefined ? row.internalPrice : (row.amount ?? null),
    showPrice: row.showPrice === true,
    showTitle: row.showTitle !== false,
    showDescription: row.showDescription !== false,
    titleFormat: normalizeTextFormat(row.titleFormat || row.format || { fontSize: 11, bold: true }),
    descriptionFormat: normalizeTextFormat(row.descriptionFormat || { fontSize: 10 }),
  };
}

export function normalizeQuoteSections(sections = []) {
  if (!Array.isArray(sections)) return [];
  return sections.filter(section => section && typeof section === 'object' && !Array.isArray(section)).map((section, sectionIndex) => {
    const rawGroups = Array.isArray(section.groups) ? section.groups : [];
    const groups = rawGroups.map((group, groupIndex) => ({
      ...group,
      id: String(group?.id || `group-${sectionIndex}-${groupIndex}`),
      title: String(group?.title || ''),
      showInDocument: group?.showInDocument !== false,
      format: normalizeTextFormat(group?.format || { fontSize: 11, bold: true }),
      items: (Array.isArray(group?.items) ? group.items : []).filter(item => item && typeof item === 'object').map((item, itemIndex) => safeRow(item, itemIndex, `section-${sectionIndex}-group-${groupIndex}`)),
    }));
    const directItems = Array.isArray(section.items) ? section.items : [];
    if (directItems.length) groups.push({ ...newQuoteGroup(), items: directItems.map((item, itemIndex) => safeRow(item, itemIndex, `section-${sectionIndex}`)) });
    if (!groups.length) groups.push(newQuoteGroup());
    return {
      ...section,
      id: String(section.id || `section-${sectionIndex}`),
      title: String(section.title || section.name || ''),
      optional: section.optional === true,
      showInDocument: section.showInDocument !== false,
      format: normalizeTextFormat(section.format || { fontSize: 15, bold: true }),
      groups,
    };
  });
}

export function quoteSectionsFromLegacy(lines = [], extraLines = []) {
  const convert = (rows, optional = false) => {
    const items = (Array.isArray(rows) ? rows : []).filter(row => row && typeof row === 'object').map((row, index) => {
      const desc = String(row.desc || '');
      const [title = '', ...descriptionParts] = desc.split(/\n+/);
      return safeRow({ ...row, title: row.title || title, description: row.description ?? descriptionParts.join('\n'), amount: row.amount ?? row.internalPrice }, index, optional ? 'legacy-extra' : 'legacy');
    });
    if (!items.length) return [];
    return [newQuoteSection({ optional, title: optional ? 'Integrazioni ed extra' : 'Lavorazioni previste', groups: [newQuoteGroup({ items })] })];
  };
  return [...convert(lines), ...convert(extraLines, true)];
}

export function quoteSectionsFor(quote = {}) {
  if (Array.isArray(quote.sections)) return normalizeQuoteSections(quote.sections);
  return quoteSectionsFromLegacy(quote.lines, quote.extraLines);
}

export function flattenQuoteSections(sections = {}) {
  const source = Array.isArray(sections) ? sections : [];
  return source.flatMap(section => (section.groups || []).flatMap(group => (group.items || []).map(item => ({
    id: item.id,
    title: String(item.title || ''),
    description: String(item.description || ''),
    desc: [item.title, item.description].filter(Boolean).join('\n'),
    quantity: String(item.quantity ?? ''),
    internalPrice: item.internalPrice === '' ? null : (item.internalPrice ?? null),
    amount: item.internalPrice === '' ? null : (item.internalPrice ?? null),
    showPrice: item.showPrice === true,
    titleFormat: normalizeTextFormat(item.titleFormat),
    descriptionFormat: normalizeTextFormat(item.descriptionFormat),
    sectionTitle: String(section.title || ''),
    groupTitle: String(group.title || ''),
    optional: section.optional === true,
  }))));
}

export function quoteHasWork(quote = {}) {
  const sections = quoteSectionsFor(quote);
  return sections.some(section => section.title.trim() || section.groups.some(group => group.title.trim() || group.items.some(item => item.title.trim() || item.description.trim())));
}

export function quoteLinePriceTotal(quote = {}) {
  return flattenQuoteSections(quoteSectionsFor(quote)).reduce((sum, item) => sum + Math.max(0, Number(item.internalPrice) || 0), 0);
}

export function quoteSectionPriceTotal(section = {}) {
  return (section.groups || []).flatMap(group => group.items || []).reduce((sum, item) => {
    const value = item.internalPrice !== undefined ? item.internalPrice : item.amount;
    return sum + (value !== null && value !== '' && Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0);
  }, 0);
}

export function quoteSectionHasPrice(section = {}) {
  return (section.groups || []).flatMap(group => group.items || []).some(item => {
    const value = item.internalPrice !== undefined ? item.internalPrice : item.amount;
    return value !== null && value !== '' && Number.isFinite(Number(value));
  });
}

export { DEFAULT_FORMAT as DEFAULT_QUOTE_TEXT_FORMAT };
