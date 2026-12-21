import { calcTotal, money, formatDate } from './domain.js';
import { LOGO_URL } from '../config/branding.js';
import { normalizeTextFormat, quoteSectionPriceTotal, quoteSectionsFor } from './quoteSections.js';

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
      text('OFFERTA ECONOMICA', headingX, PAGE_HEIGHT - 51, { size: 12, bold: true, color: GOLD, align: 'right' });
      text('PREVENTIVO', headingX, PAGE_HEIGHT - 77, { size: 23, bold: true, color: '#151515', align: 'right' });
      const numberFormat = style(quote.formats?.number);
      const numberAlignment = numberFormat.align === 'justify' ? 'right' : numberFormat.align;
      const numberAnchor = numberAlignment === 'left' ? headingX - 245 : numberAlignment === 'center' ? headingX - 122 : headingX;
      text(`N. ${quote.number || '—'} / ${String(quote.date || '').slice(0, 4) || new Date().getFullYear()} | Data: ${formatDate(quote.date)}`, numberAnchor, PAGE_HEIGHT - 95, {
        size: numberFormat.fontSize * 0.77, bold: numberFormat.bold, italic: numberFormat.italic,
        underline: numberFormat.underline, color: MUTED, align: numberAlignment,
      });
      text(`Validità offerta: ${Math.max(0, Number(quote.validityDays ?? 30) || 0)} giorni`, headingX, PAGE_HEIGHT - 109, { size: 8.5, color: MUTED, align: 'right' });
      line(LEFT, PAGE_HEIGHT - 126, RIGHT, PAGE_HEIGHT - 126, '#151515', 1.1);
      let companyY = PAGE_HEIGHT - 153;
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
      line(LEFT + CONTENT_WIDTH / 2, PAGE_HEIGHT - 155, LEFT + CONTENT_WIDTH / 2, PAGE_HEIGHT - 250, GOLD, 1.8);
      const clientX = LEFT + CONTENT_WIDTH / 2 + 17;
      let clientY = PAGE_HEIGHT - 153;
      text('SPETT.LE COMMITTENTE', clientX, clientY, { size: 9.5, bold: true, color: GOLD });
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
  const paragraph = (value, format = {}, options = {}) => {
    const f = style(format);
    const size = Number(options.size || f.fontSize * 0.72);
    const maxWidth = CONTENT_WIDTH - (options.indent || 0);
    const leading = size * 1.35;
    const rows = wrapText(value, maxWidth, size, f.bold);
    rows.forEach((row, index) => {
      if (y - leading < PAGE_BOTTOM + 70) beginContinuationPage();
      text(row, LEFT + (options.indent || 0), y, { size, bold: f.bold, italic: f.italic, underline: f.underline, align: f.align, justifyWidth: index < rows.length - 1 ? maxWidth : 0, color: options.color || TEXT });
      y -= leading;
    });
    y -= Number(options.after ?? 3);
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
    const title = String(item.title || item.desc?.split('\n')[0] || '').trim();
    const description = String(item.description || item.desc?.split('\n').slice(1).join('\n') || '').trim();
    if (!title && !description) return;
    const titleFormat = style(item.titleFormat);
    const descriptionFormat = style(item.descriptionFormat);
    const titleSize = titleFormat.fontSize * 0.68;
    const descriptionSize = descriptionFormat.fontSize * 0.62;
    const priceValue = item.internalPrice !== undefined ? item.internalPrice : item.amount;
    const showPrice = item.showPrice === true;
    const price = showPrice && priceValue !== null && priceValue !== '' && Number.isFinite(Number(priceValue)) ? money(priceValue) : '';
    const textWidth = CONTENT_WIDTH - (showPrice ? 100 : 0);
    const titleRows = title ? wrapText(title, textWidth, titleSize, titleFormat.bold) : [];
    const bulletIndent = Math.max(9, descriptionSize * 1.8);
    const bulletGroups = description && descriptionFormat.bulletList
      ? description.replace(/\r\n?/g, '\n').split('\n').filter(row => row.trim()).map(row => wrapText(row, Math.max(40, textWidth - bulletIndent), descriptionSize, descriptionFormat.bold))
      : [];
    const descriptionRows = description && !descriptionFormat.bulletList ? wrapText(description, textWidth, descriptionSize, descriptionFormat.bold) : [];
    const titleLeading = titleSize * 1.35;
    const descriptionLeading = descriptionSize * descriptionFormat.lineSpacing;
    const bulletRowCount = bulletGroups.reduce((count, rows) => count + rows.length, 0);
    const listSpacingPoints = descriptionFormat.listSpacing * 0.75;
    const descriptionHeight = descriptionFormat.bulletList
      ? bulletRowCount * descriptionLeading + Math.max(0, bulletGroups.length - 1) * listSpacingPoints
      : descriptionRows.length * descriptionLeading;
    const rowHeight = Math.max(19, titleRows.length * titleLeading + descriptionHeight + 7);
    ensureRoom(rowHeight + 4, 55);
    let top = y - 1;
    titleRows.forEach((row, index) => {
      text(row, LEFT, top, { size: titleSize, bold: titleFormat.bold, italic: titleFormat.italic, underline: titleFormat.underline, align: titleFormat.align, justifyWidth: index < titleRows.length - 1 ? textWidth : 0 });
      top -= titleLeading;
    });
    if (descriptionFormat.bulletList) {
      const bulletTextWidth = Math.max(40, textWidth - bulletIndent);
      const bulletAnchor = descriptionFormat.align === 'right'
        ? LEFT + bulletIndent + bulletTextWidth
        : descriptionFormat.align === 'center'
          ? LEFT + bulletIndent + bulletTextWidth / 2
          : LEFT + bulletIndent;
      bulletGroups.forEach((rows, groupIndex) => {
        text('•', LEFT + bulletIndent / 2, top, { size: descriptionSize, bold: true, align: 'center', color: MUTED });
        rows.forEach((row, rowIndex) => {
          text(row, bulletAnchor, top, { size: descriptionSize, bold: descriptionFormat.bold, italic: descriptionFormat.italic, underline: descriptionFormat.underline, align: descriptionFormat.align, justifyWidth: descriptionFormat.align === 'justify' && rowIndex < rows.length - 1 ? bulletTextWidth : 0, color: MUTED });
          top -= descriptionLeading;
        });
        if (groupIndex < bulletGroups.length - 1) top -= listSpacingPoints;
      });
    } else {
      const descriptionAnchor = descriptionFormat.align === 'right'
        ? LEFT + textWidth
        : descriptionFormat.align === 'center'
          ? LEFT + textWidth / 2
          : LEFT;
      descriptionRows.forEach((row, index) => {
        text(row, descriptionAnchor, top, { size: descriptionSize, bold: descriptionFormat.bold, italic: descriptionFormat.italic, underline: descriptionFormat.underline, align: descriptionFormat.align, justifyWidth: descriptionFormat.align === 'justify' && index < descriptionRows.length - 1 ? textWidth : 0, color: MUTED });
        top -= descriptionLeading;
      });
    }
    if (showPrice) {
      text(`${optional ? '+ ' : ''}${price || '€'}`, RIGHT - 73, y - 1, { size: 9.4, bold: true, align: 'right' });
      line(RIGHT - 68, y - 4, RIGHT, y - 4, '#202020', 0.6);
    }
    line(LEFT, y - rowHeight, RIGHT, y - rowHeight, '#d9dde2', 0.5);
    y -= rowHeight + 2;
  };
  const drawSection = (section, number, optionalIndex = 0) => {
    const title = String(section.title || '').trim() || (section.optional ? 'EVENTUALI INTEGRAZIONI ED EXTRA' : '');
    if (title) sectionHeading(title, number, section.format);
    (section.groups || []).forEach((group, groupIndex) => {
      drawGroupHeading(group.title, groupIndex, group.format);
      (group.items || []).forEach(item => drawItem(item, section.optional));
    });
  };

  beginPage(true);
  const scopeFields = [
    { label: 'Oggetto dell’intervento:', value: quote.title || '', format: quote.formats?.title },
    { label: 'Materiali e dotazioni inclusi:', value: quote.subtitle || '', format: quote.formats?.subtitle },
    ...(String(quote.intro || '').trim() ? [{ label: '', value: quote.intro, format: quote.formats?.intro }] : []),
  ].map(field => {
    const format = style(field.format);
    const size = format.fontSize * 0.72;
    const labelWidth = estimateTextWidth(field.label, 8.8, true) + (field.label ? 4 : 0);
    const value = String(field.value || '').trim();
    const valueRows = value ? wrapText(value, CONTENT_WIDTH - 25 - labelWidth, size, format.bold) : [];
    return { ...field, format, size, labelWidth, valueRows, height: Math.max(13, valueRows.length * size * 1.35 + 2) };
  });
  const scopeHeight = 13 + scopeFields.reduce((sum, field) => sum + field.height + 2, 0) + 6;
  ensureRoom(scopeHeight + 4);
  rect(LEFT, y - scopeHeight, CONTENT_WIDTH, scopeHeight, '#f5f5f5');
  rect(LEFT, y - scopeHeight, 3, scopeHeight, GOLD);
  let scopeY = y - 12;
  scopeFields.forEach(field => {
    const labelX = LEFT + 13;
    if (field.label) text(field.label, labelX, scopeY, { size: 8.8, bold: true });
    const valueX = labelX + field.labelWidth;
    if (field.valueRows.length) {
      field.valueRows.forEach((row, rowIndex) => {
        const x = rowIndex === 0 ? valueX : labelX;
        const width = rowIndex === 0 ? RIGHT - x - 13 : CONTENT_WIDTH - 25;
        const alignX = field.format.align === 'right' ? x + width : field.format.align === 'center' ? x + width / 2 : x;
        text(row, alignX, scopeY, {
          size: field.size, bold: field.format.bold, italic: field.format.italic,
          underline: field.format.underline, align: field.format.align,
          justifyWidth: rowIndex < field.valueRows.length - 1 ? width : 0,
        });
        if (rowIndex < field.valueRows.length - 1) scopeY -= field.size * 1.35;
      });
    } else if (field.label) {
      line(valueX, scopeY - 2, RIGHT - 13, scopeY - 2, '#69717d', 0.45);
    }
    scopeY -= field.height + 2;
  });
  y -= scopeHeight + 12;
  const regularSections = sections.filter(section => !section.optional);
  const optionalSections = sections.filter(section => section.optional);
  regularSections.forEach((section, index) => drawSection(section, index + 1));
  if (optionalSections.length) optionalSections.forEach((section, index) => drawSection(section, regularSections.length + index + 1, index));
  if (!sections.length && quote.lines?.length) {
    sections.forEach((section, index) => drawSection(section, index + 1));
  }
  if (String(quote.extraIntro || '').trim()) paragraph(quote.extraIntro, quote.formats?.extraIntro, { size: 8.5, indent: 8, after: 5, color: MUTED });

  const economicSections = sections.filter(section => !section.optional && String(section.title || '').trim());
  const economicRows = economicSections.map(section => {
    const label = `Totale ${section.title} (IVA esclusa)`;
    const lines = wrapText(label, CONTENT_WIDTH - 145, 8.5);
    const items = (section.groups || []).flatMap(group => group.items || []);
    const hasPrice = items.some(item => {
      const value = item.internalPrice !== undefined ? item.internalPrice : item.amount;
      return value !== null && value !== '' && Number.isFinite(Number(value));
    });
    return { section, label, lines, height: Math.max(18, lines.length * 10 + 7), hasPrice };
  });
  const economicRowsHeight = economicRows.reduce((sum, row) => sum + row.height, 0);
  ensureRoom(112 + economicRowsHeight, 50);
  const summaryTop = y - 4;
  text('RIEPILOGO ECONOMICO', LEFT, summaryTop, { size: 13, bold: true });
  line(LEFT, summaryTop - 8, RIGHT, summaryTop - 8, GOLD, 1.7);
  let rowTop = summaryTop - 16;
  economicRows.forEach(row => {
    const rowBottom = rowTop - row.height;
    const labelY = rowTop - 11;
    row.lines.forEach((lineText, index) => text(lineText, LEFT + 14, labelY - index * 10, { size: 8.5 }));
    const amountY = rowTop - row.height / 2 + 3;
    text(row.hasPrice ? money(quoteSectionPriceTotal(row.section)) : '€ __________', RIGHT - 13, amountY, { size: 8.5, align: 'right' });
    line(LEFT + 14, rowBottom, RIGHT - 14, rowBottom, RULE, 0.5);
    rowTop = rowBottom;
  });
  const netY = rowTop - 21;
  const vatY = netY - 24;
  const grandY = netY - 52;
  const boxBottom = grandY - 23;
  rect(LEFT, boxBottom, CONTENT_WIDTH, summaryTop - 16 - boxBottom, '#ffffff', '#202020');
  text('TOTALE IMPONIBILE', LEFT + 14, netY, { size: 9, bold: true });
  text(money(totals.net), RIGHT - 13, netY, { size: 9, bold: true, align: 'right' });
  line(LEFT + 14, netY - 8, RIGHT - 14, netY - 8, RULE, 0.5);
  text(`IVA (${Number(quote.vatRate) || 0}%)`, LEFT + 14, vatY, { size: 9 });
  text(money(totals.vat), RIGHT - 13, vatY, { size: 9, align: 'right' });
  line(LEFT + 14, vatY - 8, RIGHT - 14, vatY - 8, RULE, 0.5);
  text('TOTALE GENERALE IVA INCLUSA', LEFT + 14, grandY, { size: 11, bold: true, color: GOLD });
  text(money(totals.total), RIGHT - 13, grandY, { size: 11, bold: true, color: GOLD, align: 'right' });
  y = boxBottom - 22;

  const conditionFields = [
    { label: 'Esclusioni', value: quote.exclusions, format: quote.formats?.exclusions },
    { label: 'Tempi di esecuzione', value: quote.executionTime, format: quote.formats?.executionTime },
    { label: 'Modalità di pagamento', value: quote.payment, format: quote.formats?.payment },
    { label: 'Note', value: quote.notes, format: quote.formats?.notes },
    ...(String(quote.closing || '').trim() ? [{ label: 'Altre condizioni', value: quote.closing, format: quote.formats?.closing }] : []),
  ].map(field => {
    const format = style(field.format);
    const size = format.fontSize * 0.65;
    const labelWidth = estimateTextWidth(`${field.label}:`, size, true) + 4;
    const value = String(field.value || '').trim();
    const rows = value ? wrapText(value, CONTENT_WIDTH - labelWidth - 19, size, format.bold) : [];
    return { ...field, format, size, labelWidth, rows, height: Math.max(15, rows.length * size * 1.35 + 4) };
  });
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
    if (field.rows.length) {
      field.rows.forEach((row, rowIndex) => {
        const x = rowIndex === 0 ? valueX : LEFT + 15;
        const width = rowIndex === 0 ? RIGHT - x : CONTENT_WIDTH - 15;
        text(row, x, labelY - rowIndex * field.size * 1.35, {
          size: field.size, bold: field.format.bold, italic: field.format.italic,
          underline: field.format.underline, align: field.format.align,
          justifyWidth: rowIndex < field.rows.length - 1 ? width : 0, color: TEXT,
        });
      });
    } else {
      line(valueX, labelY - 2, RIGHT, labelY - 2, '#69717d', 0.5);
    }
    y -= field.height + 3;
  });
  ensureRoom(73, 35);
  const signY = Math.max(PAGE_BOTTOM + 35, y - 10);
  text(`${settings.name || settings.companyName || 'CHIARADIA IMPIANTI'} ${settings.contact || ''}`, LEFT, signY, { size: 8.8, bold: true });
  text('Per Accettazione — Il Committente', LEFT + CONTENT_WIDTH / 2 + 12, signY, { size: 8.8, bold: true });
  line(LEFT, signY - 38, LEFT + CONTENT_WIDTH / 2 - 12, signY - 38, '#656b74', 0.55);
  line(LEFT + CONTENT_WIDTH / 2 + 12, signY - 38, RIGHT, signY - 38, '#656b74', 0.55);
  text('Timbro e Firma', LEFT, signY - 52, { size: 8, color: MUTED });
  text('Luogo e data: __________________ — Timbro e Firma', LEFT + CONTENT_WIDTH / 2 + 12, signY - 52, { size: 8, color: MUTED });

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
