import { calcTotal, money, formatDate } from './domain.js';
import { LOGO_URL } from '../config/branding.js';
import { normalizeTextFormat, quoteSectionsFor } from './quoteSections.js';
import { visibleQuoteConditions } from './quoteConditions.js';
import { richHtmlForValue } from './richText.js';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const LEFT = 38;
const RIGHT = PAGE_WIDTH - 38;
const CONTENT_WIDTH = RIGHT - LEFT;
const PAGE_BOTTOM = 43;
const NAVY = '#19286f';
const TABLE_BLUE = '#526b98';
const TEXT = '#20232a';
const MUTED = '#596777';
const RULE = '#d5dce3';

function quoteElementVisible(quote, key) {
  if (key === 'title') return quote?.showScopeTitle !== false && quote?.visibility?.title !== false;
  if (key === 'subtitle') return quote?.showScopeSubtitle !== false && quote?.visibility?.subtitle !== false;
  return quote?.visibility?.[key] !== false;
}

function quoteDisplayNumber(value) {
  const cleaned = String(value || '').trim().replace(/^P\s*/i, '');
  return `P ${cleaned || '—'}`;
}

const WIN_ANSI_SPECIAL = new Map([
  ['€', 0x80], ['‚', 0x82], ['ƒ', 0x83], ['„', 0x84], ['…', 0x85],
  ['†', 0x86], ['‡', 0x87], ['ˆ', 0x88], ['‰', 0x89], ['Š', 0x8a],
  ['‹', 0x8b], ['Œ', 0x8c], ['Ž', 0x8e], ['‘', 0x91], ['’', 0x92],
  ['“', 0x93], ['”', 0x94], ['•', 0x95], ['–', 0x96], ['—', 0x97],
  ['˜', 0x98], ['™', 0x99], ['š', 0x9a], ['›', 0x9b], ['œ', 0x9c],
  ['ž', 0x9e], ['Ÿ', 0x9f], ['‑', 0x2d],
]);

function winAnsiBytes(value) {
  const bytes = [];
  for (const character of String(value ?? '')) {
    const code = character.codePointAt(0);
    if (WIN_ANSI_SPECIAL.has(character)) bytes.push(WIN_ANSI_SPECIAL.get(character));
    else if (code <= 0x7f || (code >= 0xa0 && code <= 0xff)) bytes.push(code);
    else {
      const base = character.normalize('NFD').replace(/\p{M}/gu, '');
      if (base.length === 1 && base.codePointAt(0) <= 0x7f) bytes.push(base.codePointAt(0));
      else bytes.push(0x3f);
    }
  }
  return bytes;
}

function pdfHexText(value) {
  return `<${winAnsiBytes(value).map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase()}>`;
}

function pdfNumber(value) {
  return Number(value.toFixed(2)).toString();
}

function colorParts(color) {
  const value = color.replace('#', '');
  return [0, 2, 4].map(offset => Number.parseInt(value.slice(offset, offset + 2), 16) / 255);
}

function colorCommand(color, stroke = false) {
  return `${colorParts(color).map(pdfNumber).join(' ')} ${stroke ? 'RG' : 'rg'}`;
}

function estimateTextWidth(value, size, bold = false) {
  let units = 0;
  for (const character of String(value)) {
    if (/\s/.test(character)) units += 0.28;
    else if (/[ilI.,:;'!|]/.test(character)) units += 0.28;
    else if (/[MW@%&]/.test(character)) units += 0.82;
    else if (/[A-Z0-9]/.test(character)) units += 0.61;
    else units += 0.5;
  }
  return units * size * (bold ? 1.04 : 1);
}

function splitLongWord(word, maxWidth, size, bold) {
  const chunks = [];
  let current = '';
  for (const character of word) {
    if (current && estimateTextWidth(current + character, size, bold) > maxWidth) {
      chunks.push(current);
      current = character;
    } else current += character;
  }
  if (current) chunks.push(current);
  return chunks;
}

function wrapText(value, maxWidth, size, bold = false) {
  const output = [];
  const paragraphs = String(value ?? '').replace(/\r\n?/g, '\n').split('\n');
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) { output.push(''); continue; }
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      if (estimateTextWidth(word, size, bold) > maxWidth) {
        if (line) { output.push(line); line = ''; }
        const chunks = splitLongWord(word, maxWidth, size, bold);
        output.push(...chunks.slice(0, -1));
        line = chunks.at(-1) || '';
        continue;
      }
      const candidate = line ? `${line} ${word}` : word;
      if (line && estimateTextWidth(candidate, size, bold) > maxWidth) {
        output.push(line);
        line = word;
      } else line = candidate;
    }
    if (line) output.push(line);
  }
  return output.length ? output : [''];
}

function richTextBlocks(value, format = {}) {
  const plain = String(value ?? '').replace(/\r\n?/g, '\n');
  const base = normalizeTextFormat(format);
  const fallback = base.bulletList
    ? plain.split('\n').filter(row => row.trim()).map(row => ({ listType: 'ul', runs: [{ text: row, bold: base.bold, italic: base.italic, underline: base.underline }], align: base.align, spacing: base.listSpacing }))
    : plain.split('\n').map(row => ({ listType: '', runs: [{ text: row, bold: base.bold, italic: base.italic, underline: base.underline }], align: base.align, spacing: 0 }));
  if (typeof DOMParser === 'undefined') return fallback;
  const html = richHtmlForValue(base, plain);
  const body = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
  const blocks = [];
  const inlineRuns = node => {
    const runs = [];
    const push = (textValue, style) => {
      if (!textValue) return;
      const last = runs[runs.length - 1];
      if (last && last.bold === style.bold && last.italic === style.italic && last.underline === style.underline && last.fontSize === style.fontSize) last.text += textValue;
      else runs.push({ text: textValue, ...style });
    };
    const walk = (child, inherited) => {
      if (child.nodeType === 3) { push(child.nodeValue || '', inherited); return; }
      if (child.nodeType !== 1) return;
      const tag = child.tagName.toLowerCase();
      if (tag === 'br' || tag === 'ul' || tag === 'ol') { if (tag === 'br') push('\n', inherited); return; }
      const next = { ...inherited };
      if (tag === 'strong' || tag === 'b') next.bold = true;
      if (tag === 'em' || tag === 'i') next.italic = true;
      if (tag === 'u') next.underline = true;
      if (child.style?.fontWeight && Number.parseInt(child.style.fontWeight, 10) >= 600) next.bold = true;
      if (child.style?.fontStyle === 'italic') next.italic = true;
      if (/underline/.test(child.style?.textDecoration || '')) next.underline = true;
      if (child.style?.fontSize) next.fontSize = Number.parseFloat(child.style.fontSize) || next.fontSize;
      for (const nested of child.childNodes) walk(nested, next);
    };
    for (const child of node.childNodes) walk(child, { bold: base.bold, italic: base.italic, underline: base.underline, fontSize: base.fontSize });
    return runs;
  };
  const blockFrom = (node, listType = '') => {
    const align = ['left', 'center', 'right', 'justify'].includes(node.style?.textAlign) ? node.style.textAlign : base.align;
    const lineHeight = Number.parseFloat(node.style?.lineHeight) || base.lineSpacing;
    const marginBottom = Number.parseFloat(node.style?.marginBottom);
    const spacing = Number.isFinite(marginBottom) ? marginBottom : (listType ? base.listSpacing : 0);
    const runs = inlineRuns(node);
    if (!runs.length && !listType) return;
    blocks.push({ runs: runs.length ? runs : [{ text: '', bold: base.bold, italic: base.italic, underline: base.underline, fontSize: base.fontSize }], listType, align, lineHeight, spacing });
  };
  const walkContainer = container => {
    let pending = [];
    const flush = () => {
      if (!pending.length) return;
      const holder = body.ownerDocument.createElement('span');
      pending.forEach(node => holder.append(node.cloneNode(true)));
      blockFrom(holder);
      pending = [];
    };
    for (const child of container.childNodes) {
      if (child.nodeType === 1 && ['ul', 'ol'].includes(child.tagName.toLowerCase())) {
        flush();
        const type = child.tagName.toLowerCase();
        for (const item of [...child.children].filter(element => element.tagName.toLowerCase() === 'li')) {
          blockFrom(item, type);
          for (const nested of [...item.children].filter(element => ['ul', 'ol'].includes(element.tagName.toLowerCase()))) walkContainer(nested);
        }
      } else if (child.nodeType === 1 && ['div', 'p'].includes(child.tagName.toLowerCase())) {
        flush();
        blockFrom(child);
        for (const nested of [...child.querySelectorAll(':scope > ul, :scope > ol')]) walkContainer(nested);
      } else pending.push(child);
    }
    flush();
  };
  walkContainer(body);
  return blocks.length ? blocks : fallback;
}

function wrapRichRuns(runs, maxWidth, baseSize, baseFormat) {
  const rows = [];
  let current = [];
  let width = 0;
  const pushText = (textValue, style) => {
    if (!textValue) return;
    const last = current[current.length - 1];
    if (last && last.bold === style.bold && last.italic === style.italic && last.underline === style.underline && last.size === style.size) last.text += textValue;
    else current.push({ text: textValue, ...style });
  };
  const flush = () => { rows.push(current); current = []; width = 0; };
  for (const run of runs) {
    const ratio = Math.max(.55, Math.min(2, (Number(run.fontSize) || baseFormat.fontSize) / Math.max(1, baseFormat.fontSize)));
    const runSize = baseSize * ratio;
    const style = { bold: run.bold === true, italic: run.italic === true, underline: run.underline === true, size: runSize };
    for (const token of (String(run.text || '').match(/[^\s]+(?:\s+|$)|\n/g) || [])) {
      if (token === '\n') { flush(); continue; }
      let next = token;
      let tokenWidth = estimateTextWidth(next, style.size, style.bold);
      if (!current.length) { next = next.trimStart(); tokenWidth = estimateTextWidth(next, style.size, style.bold); }
      if (current.length && width + tokenWidth > maxWidth) { flush(); next = next.trimStart(); tokenWidth = estimateTextWidth(next, style.size, style.bold); }
      if (tokenWidth > maxWidth && next.trim()) {
        const chunks = wrapText(next.trim(), maxWidth, style.size, style.bold);
        chunks.forEach((chunk, index) => { if (index < chunks.length - 1) { pushText(chunk, style); flush(); } else pushText(chunk, style); });
        width = estimateTextWidth(next.trim().split(/\s+/).pop() || '', style.size, style.bold);
      } else { pushText(next, style); width += tokenWidth; }
    }
  }
  if (current.length || !rows.length) flush();
  return rows;
}

function layoutRichText(value, format = {}, maxWidth = CONTENT_WIDTH, baseSize = 8.5) {
  const normalized = normalizeTextFormat(format);
  const rows = [];
  let listType = '';
  let listIndex = 0;
  for (const block of richTextBlocks(value, normalized)) {
    if (block.listType) listIndex = block.listType === listType ? listIndex + 1 : 1;
    else listIndex = 0;
    listType = block.listType || '';
    const indent = block.listType ? 12 : 0;
    const wrapped = wrapRichRuns(block.runs, Math.max(30, maxWidth - indent), baseSize, normalized);
    const leading = baseSize * (Number(block.lineHeight) || normalized.lineSpacing);
    wrapped.forEach((runs, index) => rows.push({
      runs,
      align: block.align || normalized.align,
      marker: block.listType && index === 0 ? (block.listType === 'ol' ? `${listIndex}.` : '•') : '',
      indent,
      leading,
      after: index === wrapped.length - 1 ? (Number(block.spacing) || 0) * 0.75 : 0,
    }));
  }
  const height = rows.reduce((sum, row) => sum + row.leading + row.after, 0);
  return { rows, height };
}

function asciiBytes(value) {
  return new TextEncoder().encode(value);
}

function joinBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}

async function loadLogo(settings) {
  if (typeof Image === 'undefined' || typeof document === 'undefined') return null;
  try {
    const image = new Image();
    image.src = settings?.logoData || LOGO_URL;
    await new Promise((resolve, reject) => {
      if (image.complete && image.naturalWidth) resolve();
      else { image.onload = resolve; image.onerror = reject; }
    });
    const scale = Math.min(1, 1200 / image.naturalWidth, 800 / image.naturalHeight);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) return null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height };
  } catch {
    return null;
  }
}

export async function createQuotePdf(quote, settings = {}) {
  const totals = calcTotal(quote);
  const logo = await loadLogo(settings);
  const sections = quoteSectionsFor(quote);
  const pages = [];
  let commands = [];
  let y = PAGE_HEIGHT - 40;
  const GOLD = '#d19800';
  const add = command => commands.push(command);
  const line = (x1, y1, x2, y2, color = RULE, width = 0.65) => {
    add(`${colorCommand(color, true)} ${pdfNumber(width)} w ${pdfNumber(x1)} ${pdfNumber(y1)} m ${pdfNumber(x2)} ${pdfNumber(y2)} l S`);
  };
  const rect = (x, bottom, width, height, fill, stroke = null) => {
    add(`${colorCommand(fill)} ${pdfNumber(x)} ${pdfNumber(bottom)} ${pdfNumber(width)} ${pdfNumber(height)} re f`);
    if (stroke) add(`${colorCommand(stroke, true)} 0.7 w ${pdfNumber(x)} ${pdfNumber(bottom)} ${pdfNumber(width)} ${pdfNumber(height)} re S`);
  };
  const text = (value, x, baseline, options = {}) => {
    if (value === '' || value === null || value === undefined) return;
    const { size = 9, bold = false, italic = false, underline = false, color = TEXT, align = 'left', justifyWidth = 0 } = options;
    const width = estimateTextWidth(value, size, bold);
    const drawX = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
    const font = bold ? (italic ? 'F4' : 'F2') : (italic ? 'F3' : 'F1');
    const spaces = [...String(value)].filter(character => character === ' ').length;
    const wordSpacing = align === 'justify' && spaces > 0 && justifyWidth > width && size > 0
      ? ((justifyWidth - width) / spaces / size) * 1000 : 0;
    add(`BT /${font} ${pdfNumber(size)} Tf ${colorCommand(color)} ${pdfNumber(wordSpacing)} Tw 1 0 0 1 ${pdfNumber(drawX)} ${pdfNumber(baseline)} Tm ${pdfHexText(value)} Tj 0 Tw ET`);
    if (underline) line(drawX, baseline - 1.5, drawX + width, baseline - 1.5, color, 0.45);
  };
  const style = format => normalizeTextFormat(format);
  const drawLogo = () => {
    if (!logo) return;
    const maxWidth = 200;
    const maxHeight = 75;
    const scale = Math.min(maxWidth / logo.width, maxHeight / logo.height);
    const width = logo.width * scale;
    const height = logo.height * scale;
    add(`q ${pdfNumber(width)} 0 0 ${pdfNumber(height)} ${pdfNumber(LEFT)} ${pdfNumber(PAGE_HEIGHT - 48 - height)} cm /Im1 Do Q`);
  };
  const beginPage = (first = false) => {
    commands = [];
    pages.push(commands);
    if (first) {
      drawLogo();
      const headingX = RIGHT;
      const numberFormat = style(quote.formats?.number);
      if (quoteElementVisible(quote, 'documentTitle')) text('PREVENTIVO', headingX, PAGE_HEIGHT - 31, { size: 15, bold: true, color: '#20232a', align: 'right' });
      if (quoteElementVisible(quote, 'number')) text(quoteDisplayNumber(quote.number), headingX, PAGE_HEIGHT - 74, {
        size: 36, bold: true, italic: numberFormat.italic,
        underline: numberFormat.underline, color: '#20232a', align: 'right',
      });
      if (quoteElementVisible(quote, 'date')) text(formatDate(quote.date), headingX, PAGE_HEIGHT - 101, { size: 18, bold: true, color: '#20232a', align: 'right' });
      if (quoteElementVisible(quote, 'validity')) text(`Validità offerta: ${Math.max(0, Number(quote.validityDays ?? 30) || 0)} giorni`, headingX, PAGE_HEIGHT - 111, { size: 8.5, color: MUTED, align: 'right' });
      line(LEFT, PAGE_HEIGHT - 136, RIGHT, PAGE_HEIGHT - 136, '#151515', 1.1);
      let companyY = PAGE_HEIGHT - 163;
      text('DITTA ESECUTRICE', LEFT, companyY, { size: 9.5, bold: true, color: GOLD });
      companyY -= 18;
      text(`${settings.name || settings.companyName || 'CHIARADIA IMPIANTI'} ${settings.contact || ''}`, LEFT, companyY, { size: 9, bold: true });
      companyY -= 13;
      const companyLines = [
        `Sede: ${[settings.address, settings.city].filter(Boolean).join(', ')}`,
        `P. IVA / C.F.: ${settings.vat || ''}`,
        `Tel.: ${settings.phone || ''} — Email: ${settings.email || ''}`,
        settings.pec ? `PEC: ${settings.pec}` : '',
      ].filter(Boolean);
      for (const value of companyLines) {
        for (const row of wrapText(value, 245, 8.3)) { text(row, LEFT, companyY, { size: 8.3 }); companyY -= 11; }
      }
      line(LEFT + CONTENT_WIDTH / 2, PAGE_HEIGHT - 165, LEFT + CONTENT_WIDTH / 2, PAGE_HEIGHT - 260, GOLD, 1.8);
      const clientX = LEFT + CONTENT_WIDTH / 2 + 17;
      let clientY = PAGE_HEIGHT - 163;
      text('CLIENTE', clientX, clientY, { size: 9.5, bold: true, color: GOLD });
      clientY -= 18;
      const clientFields = [
        { field: 'client', value: quote.client || '[Nome / Ragione Sociale Cliente]', bold: true },
        { field: 'address', label: 'Indirizzo:', value: quote.address || '', blank: true },
        { field: 'tax', label: 'P. IVA / C.F.:', value: quote.tax || '', blank: true },
        { field: 'place', label: 'Luogo lavori:', value: quote.place || '', blank: true },
        ...(quote.phone ? [{ field: 'phone', label: 'Tel.:', value: quote.phone }] : []),
        ...(quote.email ? [{ field: 'email', label: 'E-mail:', value: quote.email }] : []),
        ...(quote.pec ? [{ field: 'pec', label: 'PEC:', value: quote.pec }] : []),
      ];
      for (const field of clientFields) {
        const format = style(quote.formats?.[field.field]);
        const size = format.fontSize * 0.75;
        const label = field.label ? `${field.label} ` : '';
        const labelWidth = estimateTextWidth(label, size, true) + (label ? 3 : 0);
        const valueX = clientX + labelWidth;
        const valueWidth = 245 - labelWidth;
        if (label) text(label.trimEnd(), clientX, clientY, { size, bold: true });
        if (field.value) {
          const valueRows = wrapText(field.value, valueWidth, size, format.bold || field.bold);
          valueRows.forEach((row, rowIndex) => {
            const x = rowIndex === 0 ? valueX : clientX;
            const width = rowIndex === 0 ? valueWidth : 245;
            const alignX = format.align === 'right' ? x + width : format.align === 'center' ? x + width / 2 : x;
            text(row, alignX, clientY, {
              size, bold: format.bold || field.bold, italic: format.italic, underline: format.underline,
              align: format.align, justifyWidth: rowIndex < valueRows.length - 1 ? width : 0,
            });
            clientY -= Math.max(10, size * 1.35);
          });
        } else if (field.blank) {
          line(valueX, clientY - 2, clientX + 245, clientY - 2, '#69717d', 0.45);
          clientY -= 11;
        }
      }
      y = Math.min(companyY, clientY) - 16;
    } else {
      text(settings.name || settings.companyName || 'CHIARADIA IMPIANTI', LEFT, PAGE_HEIGHT - 38, { size: 9, bold: true, color: NAVY });
      text(`Preventivo ${quote.number || ''} - ${quote.client || ''}`, RIGHT, PAGE_HEIGHT - 38, { size: 8.5, color: MUTED, align: 'right' });
      line(LEFT, PAGE_HEIGHT - 49, RIGHT, PAGE_HEIGHT - 49, GOLD, 1);
      y = PAGE_HEIGHT - 68;
    }
  };
  const beginContinuationPage = () => beginPage(false);
  const ensureRoom = (height, reserve = 55) => {
    if (y - height >= PAGE_BOTTOM + reserve) return;
    beginContinuationPage();
  };
  const drawRichText = (value, format = {}, options = {}) => {
    const f = style(format);
    const size = Number(options.size || f.fontSize * 0.72);
    const x = Number(options.x ?? LEFT);
    const width = Number(options.width ?? CONTENT_WIDTH);
    const layout = layoutRichText(value, f, width, size);
    let cursor = Number(options.top ?? y);
    for (const row of layout.rows) {
      if (cursor - row.leading < PAGE_BOTTOM + 65) { beginContinuationPage(); cursor = y; }
      const available = Math.max(20, width - row.indent);
      const rowWidth = row.runs.reduce((sum, run) => sum + estimateTextWidth(run.text, run.size, run.bold), 0);
      let runX = x + row.indent;
      if (row.align === 'right') runX += available - rowWidth;
      else if (row.align === 'center') runX += (available - rowWidth) / 2;
      if (row.marker) text(row.marker, x + 1, cursor, { size: Math.min(9, size), bold: row.marker !== '•', color: options.color || MUTED });
      for (const run of row.runs) {
        text(run.text, runX, cursor, { size: run.size, bold: run.bold, italic: run.italic, underline: run.underline, color: options.color || TEXT });
        runX += estimateTextWidth(run.text, run.size, run.bold);
      }
      cursor -= row.leading + row.after;
    }
    return { cursor, height: layout.height };
  };
  const paragraph = (value, format = {}, options = {}) => {
    const indent = Number(options.indent || 0);
    const result = drawRichText(value, format, { size: Number(options.size || style(format).fontSize * 0.72), x: LEFT + indent, width: CONTENT_WIDTH - indent, color: options.color || TEXT });
    y = result.cursor - Number(options.after ?? 3);
  };
  const sectionHeading = (title, number, format = {}) => {
    const heading = `${number}. ${title || ''}`.trim();
    const f = style(format);
    ensureRoom(29, 55);
    const anchor = f.align === 'right' ? RIGHT : f.align === 'center' ? LEFT + CONTENT_WIDTH / 2 : LEFT;
    text(heading.toLocaleUpperCase('it-IT'), anchor, y, {
      size: f.fontSize * 0.72, bold: f.bold, italic: f.italic, underline: f.underline,
      align: f.align, justifyWidth: f.align === 'justify' ? CONTENT_WIDTH : 0,
    });
    y -= 6;
    line(LEFT, y, RIGHT, y, GOLD, 1.8);
    y -= 16;
  };
  const drawGroupHeading = (title, groupIndex, format = {}) => {
    if (!String(title || '').trim()) return;
    const f = style(format);
    ensureRoom(22, 55);
    line(LEFT, y + 3, LEFT, y - 11, '#202020', 2.2);
    const letter = String.fromCharCode(65 + groupIndex);
    const anchor = f.align === 'right' ? RIGHT : f.align === 'center' ? LEFT + CONTENT_WIDTH / 2 : LEFT + 9;
    text(`${letter}. ${title}`, anchor, y, {
      size: f.fontSize * 0.7, bold: f.bold, italic: f.italic, underline: f.underline,
      align: f.align, justifyWidth: f.align === 'justify' ? CONTENT_WIDTH - 9 : 0,
    });
    y -= 19;
  };
  const drawItem = (item, optional = false) => {
    const title = item.showTitle !== false ? String(item.title || item.desc?.split('\n')[0] || '').trim() : '';
    const description = item.showDescription !== false ? String(item.description || item.desc?.split('\n').slice(1).join('\n') || '').trim() : '';
    if (!title && !description && item.showPrice !== true) return;
    const titleFormat = style(item.titleFormat);
    const descriptionFormat = style(item.descriptionFormat);
    const titleSize = titleFormat.fontSize * 0.68;
    const descriptionSize = descriptionFormat.fontSize * 0.62;
    const priceValue = item.internalPrice !== undefined ? item.internalPrice : item.amount;
    const showPrice = item.showPrice === true;
    const price = showPrice && priceValue !== null && priceValue !== '' && Number.isFinite(Number(priceValue)) ? money(priceValue) : '';
    const textWidth = CONTENT_WIDTH - (showPrice ? 100 : 0);
    const titleLayout = title ? layoutRichText(title, titleFormat, textWidth, titleSize) : { height: 0 };
    const descriptionLayout = description ? layoutRichText(description, descriptionFormat, textWidth, descriptionSize) : { height: 0 };
    const rowHeight = Math.max(19, titleLayout.height + descriptionLayout.height + 7);
    ensureRoom(rowHeight + 4, 55);
    let top = y - 1;
    if (title) top = drawRichText(title, titleFormat, { x: LEFT, top, width: textWidth, size: titleSize }).cursor - 2;
    if (description) top = drawRichText(description, descriptionFormat, { x: LEFT, top, width: textWidth, size: descriptionSize, color: MUTED }).cursor;
    if (showPrice) {
      text(`${optional ? '+ ' : ''}${price || '€'}`, RIGHT - 73, y - 1, { size: 9.4, bold: true, align: 'right' });
      line(RIGHT - 68, y - 4, RIGHT, y - 4, '#202020', 0.6);
    }
    line(LEFT, y - rowHeight, RIGHT, y - rowHeight, '#d9dde2', 0.5);
    y -= rowHeight + 2;
  };
  const drawSection = (section, number, optionalIndex = 0) => {
    if (section.showInDocument === false || !quoteElementVisible(quote, 'sections')) return;
    const title = String(section.title || '').trim() || (section.optional ? 'EVENTUALI INTEGRAZIONI ED EXTRA' : '');
    if (title) sectionHeading(title, number, section.format);
    (section.groups || []).filter(group => group.showInDocument !== false).forEach((group, groupIndex) => {
      drawGroupHeading(group.title, groupIndex, group.format);
      (group.items || []).forEach(item => drawItem(item, section.optional));
    });
  };

  beginPage(true);
  const scopeFields = [
    ...(quoteElementVisible(quote, 'title') ? [{ label: 'Oggetto dell’intervento:', value: quote.title || '', format: quote.formats?.title }] : []),
    ...(quoteElementVisible(quote, 'subtitle') ? [{ label: 'Materiali e dotazioni inclusi:', value: quote.subtitle || '', format: quote.formats?.subtitle }] : []),
    ...(quoteElementVisible(quote, 'intro') && String(quote.intro || '').trim() ? [{ label: '', value: quote.intro, format: quote.formats?.intro }] : []),
  ].map(field => {
    const format = style(field.format);
    const size = format.fontSize * 0.72;
    const labelWidth = estimateTextWidth(field.label, 8.8, true) + (field.label ? 4 : 0);
    const value = String(field.value || '').trim();
    const valueWidth = CONTENT_WIDTH - 25 - labelWidth;
    const valueLayout = value ? layoutRichText(value, format, valueWidth, size) : { rows: [], height: 0 };
    return { ...field, format, size, labelWidth, valueLayout, height: Math.max(13, valueLayout.height + 2) };
  });
  if (scopeFields.length) {
    const scopeHeight = 13 + scopeFields.reduce((sum, field) => sum + field.height + 2, 0) + 6;
    ensureRoom(scopeHeight + 4);
    rect(LEFT, y - scopeHeight, CONTENT_WIDTH, scopeHeight, '#f5f5f5');
    rect(LEFT, y - scopeHeight, 3, scopeHeight, GOLD);
    let scopeY = y - 12;
    scopeFields.forEach(field => {
      const labelX = LEFT + 13;
      if (field.label) text(field.label, labelX, scopeY, { size: 8.8, bold: true });
      const valueX = labelX + field.labelWidth;
      if (field.valueLayout.rows.length) {
        const valueWidth = CONTENT_WIDTH - 25 - field.labelWidth;
        drawRichText(field.value, field.format, { x: valueX, top: scopeY, width: valueWidth, size: field.size, color: TEXT });
      } else if (field.label) {
        line(valueX, scopeY - 2, RIGHT - 13, scopeY - 2, '#69717d', 0.45);
      }
      scopeY -= field.height + 2;
    });
    y -= scopeHeight + 12;
  }
  const regularSections = sections.filter(section => !section.optional && section.showInDocument !== false);
  const optionalSections = sections.filter(section => section.optional && section.showInDocument !== false);
  if (quoteElementVisible(quote, 'sections')) regularSections.forEach((section, index) => drawSection(section, index + 1));
  if (quoteElementVisible(quote, 'sections') && optionalSections.length) optionalSections.forEach((section, index) => drawSection(section, regularSections.length + index + 1, index));
  if (!sections.length && quote.lines?.length) {
    sections.forEach((section, index) => drawSection(section, index + 1));
  }
  if (quoteElementVisible(quote, 'extraIntro') && String(quote.extraIntro || '').trim()) paragraph(quote.extraIntro, quote.formats?.extraIntro, { size: 8.5, indent: 8, after: 5, color: MUTED });

  if (quoteElementVisible(quote, 'economics')) {
    y -= 13;
    ensureRoom(28, 50);
    const totalLabel = `TOTALE PREVENTIVO + IVA ${Number(quote.vatRate) || 0}%:`;
    text(totalLabel, RIGHT - 125, y, { size: 10, bold: true, align: 'right' });
    text(money(totals.net), RIGHT, y, { size: 11, bold: true, align: 'right' });
    y -= 25;
  }

  const conditionFields = visibleQuoteConditions(quote).map(field => {
    const format = style(field.format);
    const size = format.fontSize * 0.65;
    const labelWidth = estimateTextWidth(`${field.label}:`, size, true) + 4;
    const value = String(field.value || '').trim();
    const layout = value ? layoutRichText(value, format, CONTENT_WIDTH - labelWidth - 19, size) : { rows: [], height: 0 };
    return { ...field, format, size, labelWidth, layout, height: Math.max(15, layout.height + 4) };
  });
  if (conditionFields.length) {
    const conditionsHeight = conditionFields.reduce((sum, field) => sum + field.height + 3, 0);
    ensureRoom(37 + conditionsHeight, 36);
    text('CONDIZIONI GENERALI ED ESCLUSIONI', LEFT, y, { size: 12, bold: true });
    y -= 8;
    line(LEFT, y, RIGHT, y, GOLD, 1.7);
    y -= 17;
    conditionFields.forEach(field => {
      if (y - field.height < PAGE_BOTTOM + 60) beginContinuationPage();
      const labelY = y - field.size;
      text('•', LEFT + 3, labelY, { size: 9, bold: true, color: MUTED });
      text(`${field.label}:`, LEFT + 15, labelY, { size: field.size, bold: true, color: TEXT });
      const valueX = LEFT + 15 + field.labelWidth;
      if (field.layout.rows.length) {
        const width = RIGHT - valueX;
        drawRichText(field.value, field.format, { x: valueX, top: labelY, width, size: field.size, color: TEXT });
      } else {
        line(valueX, labelY - 2, RIGHT, labelY - 2, '#69717d', 0.5);
      }
      y -= field.height + 3;
    });
  }
  const showPlaceDate = quoteElementVisible(quote, 'placeDate');
  const showSupplierSignature = quoteElementVisible(quote, 'supplierSignature');
  const showClientSignature = quoteElementVisible(quote, 'clientSignature');
  if (showPlaceDate || showSupplierSignature || showClientSignature) {
    ensureRoom(showPlaceDate && (showSupplierSignature || showClientSignature) ? 115 : 68, 35);
    const placeDateY = Math.max(PAGE_BOTTOM + (showPlaceDate && (showSupplierSignature || showClientSignature) ? 102 : 60), y - 10);
    if (showPlaceDate) {
      text('Luogo e data:', LEFT, placeDateY, { size: 8.5, color: MUTED });
      const placeDateLineStart = LEFT + estimateTextWidth('Luogo e data:', 8.5) + 6;
      line(placeDateLineStart, placeDateY - 2, placeDateLineStart + 130, placeDateY - 2, '#656b74', 0.55);
    }
    const signY = showPlaceDate ? placeDateY - 42 : placeDateY - 10;
    const columnGap = 24;
    const columnWidth = (CONTENT_WIDTH - columnGap) / 2;
    if (showSupplierSignature) {
      text(`${settings.name || settings.companyName || 'CHIARADIA IMPIANTI'} ${settings.contact || ''}`, LEFT, signY, { size: 8.8, bold: true });
      line(LEFT, signY - 38, LEFT + columnWidth, signY - 38, '#656b74', 0.55);
      text('Timbro e Firma', LEFT, signY - 52, { size: 8, color: MUTED });
    }
    if (showClientSignature) {
      const clientSignX = LEFT + columnWidth + columnGap;
      text('Per Accettazione — Il Committente', clientSignX, signY, { size: 8.8, bold: true });
      line(clientSignX, signY - 38, RIGHT, signY - 38, '#656b74', 0.55);
      text('Timbro e Firma', clientSignX, signY - 52, { size: 8, color: MUTED });
    }
  }

  pages.forEach((pageCommands, index) => {
    commands = pageCommands;
    line(LEFT, 29, RIGHT, 29, RULE, 0.45);
    text(`${settings.name || 'Chiaradia Impianti'} ${settings.contact || ''} — Preventivo ${quote.number || ''}`, LEFT, 17, { size: 7.2, color: MUTED });
    text(`Pagina ${index + 1} / ${pages.length}`, RIGHT, 17, { size: 7.2, color: MUTED, align: 'right' });
  });

  const objects = [];
  const addObject = object => { objects.push(object); return objects.length; };
  const catalogId = addObject('');
  const pagesId = addObject('');
  const regularFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const boldFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const italicFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
  const boldItalicFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique /Encoding /WinAnsiEncoding >>');
  const imageId = logo ? addObject(joinBytes([
    asciiBytes(`<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.bytes.length} >>\nstream\n`),
    logo.bytes,
    asciiBytes('\nendstream'),
  ])) : null;
  const pageIds = [];

  pages.forEach(pageCommands => {
    const stream = asciiBytes(pageCommands.join('\n'));
    const streamId = addObject(joinBytes([
      asciiBytes(`<< /Length ${stream.length} >>\nstream\n`),
      stream,
      asciiBytes('\nendstream'),
    ]));
    const xObjects = imageId ? ` /XObject << /Im1 ${imageId} 0 R >>` : '';
    const pageId = addObject(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R /F3 ${italicFontId} 0 R /F4 ${boldItalicFontId} 0 R >>${xObjects} >> /Contents ${streamId} 0 R >>`);
    pageIds.push(pageId);
  });

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = [asciiBytes('%PDF-1.4\n')];
  const offsets = [0];
  let byteLength = chunks[0].length;
  objects.forEach((object, index) => {
    offsets.push(byteLength);
    const body = typeof object === 'string' ? asciiBytes(object) : object;
    const head = asciiBytes(`${index + 1} 0 obj\n`);
    const tail = asciiBytes('\nendobj\n');
    chunks.push(head, body, tail);
    byteLength += head.length + body.length + tail.length;
  });
  const xrefOffset = byteLength;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) xref += `${String(offset).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  chunks.push(asciiBytes(xref));
  return new Blob([joinBytes(chunks)], { type: 'application/pdf' });
}
