import { calcTotal, money, formatDate } from './domain.js';
import { LOGO_URL } from '../config/branding.js';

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
  const pages = [];
  let commands = [];
  let y = PAGE_HEIGHT - 40;

  const add = command => commands.push(command);
  const text = (value, x, baseline, options = {}) => {
    if (value === '' || value === null || value === undefined) return;
    const { size = 9, bold = false, color = TEXT, align = 'left' } = options;
    const width = estimateTextWidth(value, size, bold);
    const drawX = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
    add(`BT /${bold ? 'F2' : 'F1'} ${pdfNumber(size)} Tf ${colorCommand(color)} 1 0 0 1 ${pdfNumber(drawX)} ${pdfNumber(baseline)} Tm ${pdfHexText(value)} Tj ET`);
  };
  const line = (x1, y1, x2, y2, color = RULE, width = 0.65) => {
    add(`${colorCommand(color, true)} ${pdfNumber(width)} w ${pdfNumber(x1)} ${pdfNumber(y1)} m ${pdfNumber(x2)} ${pdfNumber(y2)} l S`);
  };
  const rect = (x, bottom, width, height, fill, stroke = null) => {
    add(`${colorCommand(fill)} ${pdfNumber(x)} ${pdfNumber(bottom)} ${pdfNumber(width)} ${pdfNumber(height)} re f`);
    if (stroke) add(`${colorCommand(stroke, true)} 0.6 w ${pdfNumber(x)} ${pdfNumber(bottom)} ${pdfNumber(width)} ${pdfNumber(height)} re S`);
  };
  const drawLogo = () => {
    if (!logo) return;
    const maxWidth = 136;
    const maxHeight = 62;
    const scale = Math.min(maxWidth / logo.width, maxHeight / logo.height);
    const width = logo.width * scale;
    const height = logo.height * scale;
    add(`q ${pdfNumber(width)} 0 0 ${pdfNumber(height)} ${pdfNumber(RIGHT - width)} ${pdfNumber(PAGE_HEIGHT - 42 - height)} cm /Im1 Do Q`);
  };

  const beginFirstPage = () => {
    commands = [];
    pages.push(commands);
    let companyY = PAGE_HEIGHT - 40;
    const companyName = settings.name || settings.companyName || 'CHIARADIA IMPIANTI';
    text(companyName, LEFT, companyY, { size: 15, bold: true, color: NAVY });
    companyY -= 19;
    drawLogo();
    const companyLines = [
      settings.contact || '',
      [settings.address, settings.city].filter(Boolean).join(' - '),
      settings.phone || settings.companyPhone || '',
      settings.email || '',
      settings.vat ? `P. IVA: ${settings.vat}` : '',
      settings.pec ? `PEC: ${settings.pec}` : '',
    ].filter(Boolean);
    for (const value of companyLines) {
      const wrapped = wrapText(value, 310, 8.5);
      for (const row of wrapped) { text(row, LEFT, companyY, { size: 8.5 }); companyY -= 11; }
    }
    const ruleY = Math.min(companyY - 5, PAGE_HEIGHT - 112);
    line(LEFT, ruleY, RIGHT, ruleY, '#5879bb', 1.25);

    let clientY = ruleY - 18;
    text('CLIENTE', LEFT, clientY, { size: 7.5, bold: true, color: MUTED });
    const leftWidth = 275;
    clientY -= 14;
    const clientLines = [quote.client || 'NOME CLIENTE', quote.address, quote.tax ? `Codice fiscale / P. IVA: ${quote.tax}` : '', quote.place, quote.phone ? `Tel.: ${quote.phone}` : '', quote.email ? `E-mail: ${quote.email}` : '', quote.pec ? `PEC: ${quote.pec}` : ''].filter(Boolean);
    for (const value of clientLines) {
      for (const row of wrapText(value, leftWidth, 8.7, value === quote.client)) {
        text(row, LEFT, clientY, { size: 8.7, bold: value === quote.client });
        clientY -= 11.5;
      }
    }

    const refX = RIGHT - 205;
    let refY = ruleY - 18;
    text('PREVENTIVO', refX, refY, { size: 7.5, bold: true, color: MUTED });
    refY -= 19;
    text(quote.number || 'P —', RIGHT, refY, { size: 15, bold: true, color: NAVY, align: 'right' });
    refY -= 18;
    text(`Data: ${formatDate(quote.date)}`, refX, refY, { size: 8.7 });
    refY -= 15;
    text('TERMINI DI PAGAMENTO', refX, refY, { size: 7.2, bold: true, color: MUTED });
    refY -= 13;
    for (const row of wrapText(quote.payment || '—', 205, 8.2)) { text(row, refX, refY, { size: 8.2 }); refY -= 10.5; }
    y = Math.min(clientY, refY) - 13;
  };

  const beginContinuationPage = () => {
    commands = [];
    pages.push(commands);
    text(settings.name || settings.companyName || 'CHIARADIA IMPIANTI', LEFT, PAGE_HEIGHT - 38, { size: 9, bold: true, color: NAVY });
    text(`Preventivo ${quote.number || ''} - ${quote.client || ''}`, RIGHT, PAGE_HEIGHT - 38, { size: 8.5, color: MUTED, align: 'right' });
    line(LEFT, PAGE_HEIGHT - 49, RIGHT, PAGE_HEIGHT - 49, '#5879bb', 1);
    y = PAGE_HEIGHT - 70;
  };

  const ensureRoom = (height, reserve = 112) => {
    if (y - height >= PAGE_BOTTOM + reserve) return false;
    beginContinuationPage();
    return true;
  };

  const paragraph = (value, { size = 9.2, bold = false, color = TEXT, indent = 0, after = 3, reserve = 112 } = {}) => {
    const leading = size * 1.35;
    const rows = wrapText(value, CONTENT_WIDTH - indent, size, bold);
    for (const row of rows) {
      if (y - leading < PAGE_BOTTOM + reserve) beginContinuationPage();
      if (row) text(row, LEFT + indent, y, { size, bold, color });
      y -= leading;
    }
    y -= after;
  };

  const sectionBand = title => {
    ensureRoom(23, 112);
    rect(LEFT, y - 4, CONTENT_WIDTH, 19, NAVY);
    text(title, LEFT + 8, y + 1, { size: 9.2, bold: true, color: '#ffffff' });
    y -= 26;
  };

  const visibleRows = rows => (Array.isArray(rows) ? rows : []).filter(row => String(row?.desc || '').trim());
  const drawTable = (sourceRows, keepEmptyRow = false) => {
    const rows = visibleRows(sourceRows);
    const hasQuantity = rows.some(row => String(row.quantity ?? '').trim() !== '');
    const hasPrice = rows.some(row => {
      const value = row.internalPrice !== undefined ? row.internalPrice : (row.amount ?? null);
      return row.showPrice === true && value !== null && value !== '' && Number.isFinite(Number(value));
    });
    const quantityWidth = hasQuantity ? 47 : 0;
    const priceWidth = hasPrice ? 80 : 0;
    const descriptionWidth = CONTENT_WIDTH - quantityWidth - priceWidth - 14;
    const tableHeader = () => {
      ensureRoom(22, 112);
      rect(LEFT, y - 17, CONTENT_WIDTH, 20, TABLE_BLUE);
      text('Descrizione', LEFT + 7, y - 10.5, { size: 8.2, bold: true, color: '#ffffff' });
      if (hasQuantity) text('Q.tà', RIGHT - priceWidth - quantityWidth / 2, y - 10.5, { size: 8, bold: true, color: '#ffffff', align: 'center' });
      if (hasPrice) text('Prezzo', RIGHT - 6, y - 10.5, { size: 8, bold: true, color: '#ffffff', align: 'right' });
      y -= 20;
    };
    tableHeader();
    const dataRows = rows.length ? rows : keepEmptyRow ? [{ desc: '', quantity: '', internalPrice: null, showPrice: false }] : [];
    dataRows.forEach((row, rowIndex) => {
      const priceValue = row.internalPrice !== undefined ? row.internalPrice : (row.amount ?? null);
      const canShowPrice = hasPrice && row.showPrice === true && priceValue !== null && priceValue !== '' && Number.isFinite(Number(priceValue));
      const wrapped = wrapText(row.desc || ' ', descriptionWidth, 8.7);
      let offset = 0;
      while (offset < wrapped.length) {
        const available = y - (PAGE_BOTTOM + 112) - 8;
        if (available < 12) { beginContinuationPage(); tableHeader(); continue; }
        const lineHeight = 11.3;
        const maxLines = Math.max(1, Math.floor((available - 8) / lineHeight));
        const chunk = wrapped.slice(offset, offset + maxLines);
        const rowHeight = Math.max(18, chunk.length * lineHeight + 8);
        if (rowIndex % 2 === 1) rect(LEFT, y - rowHeight, CONTENT_WIDTH, rowHeight, '#f7f9fc');
        for (let index = 0; index < chunk.length; index += 1) {
          text(chunk[index], LEFT + 7, y - 12 - (index * lineHeight), { size: 8.7 });
        }
        if (offset === 0 && hasQuantity && String(row.quantity ?? '').trim()) {
          text(String(row.quantity).trim(), RIGHT - priceWidth - 5, y - 12, { size: 8.5, align: 'right' });
        }
        if (offset === 0 && canShowPrice) {
          text(money(priceValue), RIGHT - 6, y - 12, { size: 8.5, align: 'right' });
        }
        line(LEFT, y - rowHeight, RIGHT, y - rowHeight, RULE, 0.45);
        y -= rowHeight;
        offset += chunk.length;
        if (offset < wrapped.length) { beginContinuationPage(); tableHeader(); }
      }
    });
    y -= 18;
  };

  beginFirstPage();
  sectionBand('Lavorazioni previste');
  if (quote.title) paragraph(quote.title, { size: 11, bold: true, indent: 3, after: 3 });
  else paragraph('Preventivo per fornitura e posa in opera', { size: 11, bold: true, indent: 3, after: 3 });
  if (quote.subtitle) paragraph(quote.subtitle, { size: 9.8, bold: true, indent: 3, after: 3 });
  if (quote.intro) paragraph(quote.intro, { size: 9, indent: 3, after: 6 });
  drawTable(quote.lines, true);

  const extraRows = visibleRows(quote.extraLines);
  if (extraRows.length || String(quote.extraIntro || '').trim()) {
    sectionBand('Modifiche e lavorazioni aggiuntive');
    if (String(quote.extraIntro || '').trim()) paragraph(quote.extraIntro, { size: 9, indent: 3, after: 5 });
    if (extraRows.length) drawTable(extraRows);
  }
  if (String(quote.closing || '').trim()) paragraph(quote.closing, { size: 8.8, color: MUTED, indent: 3, after: 4, reserve: 112 });

  const footerTop = 140;
  if (y < footerTop + 14) beginContinuationPage();
  const totalsY = footerTop;
  const totalsLeft = RIGHT - 220;
  line(totalsLeft, totalsY + 9, RIGHT, totalsY + 9, RULE, 0.7);
  text('Totale imponibile:', totalsLeft, totalsY - 5, { size: 8.8 });
  text(money(totals.net), RIGHT, totalsY - 5, { size: 8.8, align: 'right' });
  text(`IVA (${Number(quote.vatRate) || 0}%):`, totalsLeft, totalsY - 20, { size: 8.8 });
  text(money(totals.vat), RIGHT, totalsY - 20, { size: 8.8, align: 'right' });
  text('TOTALE:', totalsLeft, totalsY - 39, { size: 11.5, bold: true, color: NAVY });
  text(money(totals.total), RIGHT, totalsY - 39, { size: 11.5, bold: true, color: NAVY, align: 'right' });
  const signatureY = PAGE_BOTTOM + 37;
  text('Data', LEFT, signatureY, { size: 8.5, bold: true, color: MUTED });
  line(LEFT + 26, signatureY - 2, LEFT + 132, signatureY - 2, '#8e98a4', 0.55);
  text('Firma', LEFT + 154, signatureY, { size: 8.5, bold: true, color: MUTED });
  line(LEFT + 185, signatureY - 2, LEFT + 315, signatureY - 2, '#8e98a4', 0.55);

  pages.forEach((pageCommands, index) => {
    commands = pageCommands;
    line(LEFT, 29, RIGHT, 29, RULE, 0.45);
    text(`${quote.number || 'Preventivo'} - ${quote.client || ''}`, LEFT, 17, { size: 7.2, color: MUTED });
    text(`Pagina ${index + 1} / ${pages.length}`, RIGHT, 17, { size: 7.2, color: MUTED, align: 'right' });
  });

  const objects = [];
  const addObject = object => { objects.push(object); return objects.length; };
  const catalogId = addObject('');
  const pagesId = addObject('');
  const regularFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const boldFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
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
    const pageId = addObject(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >>${xObjects} >> /Contents ${streamId} 0 R >>`);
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
