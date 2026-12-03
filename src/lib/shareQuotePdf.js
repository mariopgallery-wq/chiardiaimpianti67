import { calcTotal, money, formatDate } from './domain.js';

const pdfText = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
  .replace(/[\u2013\u2014]/g, '-').replace(/\u2022/g, '-')
  .replace(/[^\x20-\x7E]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

export function createQuotePdf(quote, settings = {}) {
  const totals = calcTotal(quote);
  const lines = [];
  const add = (text = '', bold = false) => lines.push({ text: String(text), bold });
  add(settings.name || settings.companyName || 'CHIARADIA IMPIANTI', true);
  add(settings.contact || '');
  add([settings.address, settings.city].filter(Boolean).join(' - '));
  add(settings.phone || settings.companyPhone || '');
  add(settings.email || '');
  if (settings.vat) add(`P. IVA: ${settings.vat}`);
  if (settings.pec) add(`PEC: ${settings.pec}`);
  add('');
  add(`PREVENTIVO ${quote.number || ''}`, true);
  add(`Data: ${formatDate(quote.date)}`);
  add(`Cliente: ${quote.client || ''}`, true);
  if (quote.category) add(`Settore: ${quote.category}`);
  if (quote.address) add(`Indirizzo: ${quote.address}`);
  if (quote.tax) add(`Codice fiscale / P. IVA: ${quote.tax}`);
  if (quote.phone) add(`Telefono: ${quote.phone}`);
  if (quote.email) add(`E-mail: ${quote.email}`);
  add('');
  if (quote.title) add(quote.title, true);
  if (quote.subtitle) add(quote.subtitle);
  if (quote.intro) { add(''); add(quote.intro); }
  add(''); add('LAVORAZIONI PREVISTE', true);
  const appendRows = (rows = []) => rows.filter(row => String(row.desc || '').trim()).forEach((row, i) => {
    const qty = String(row.quantity ?? '').trim();
    const price = row.showPrice === true ? (row.internalPrice ?? row.amount) : null;
    add(`${i + 1}. ${row.desc}${qty ? `  |  Q.tà: ${qty}` : ''}${price !== null && price !== '' ? `  |  ${money(price)}` : ''}`);
  });
  appendRows(quote.lines);
  if ((quote.extraLines || []).some(row => String(row.desc || '').trim()) || quote.extraIntro) {
    add(''); add('MODIFICHE E LAVORAZIONI AGGIUNTIVE', true);
    if (quote.extraIntro) add(quote.extraIntro);
    appendRows(quote.extraLines);
  }
  if (quote.closing) { add(''); add(quote.closing); }
  add(''); add(`Totale imponibile: ${money(totals.net)}`);
  add(`IVA (${Number(quote.vatRate) || 0}%): ${money(totals.vat)}`);
  add(`TOTALE: ${money(totals.total)}`, true);
  if (quote.payment) { add(''); add(`Pagamento: ${quote.payment}`); }

  const pageLines = [];
  let page = [];
  for (const item of lines) {
    const wrapped = item.text.match(/.{1,88}(?:\s|$)|.{1,88}/g) || [''];
    for (const part of wrapped) {
      if (page.length >= 48) { pageLines.push(page); page = []; }
      page.push({ ...item, text: part.trim() });
    }
  }
  if (page.length) pageLines.push(page);
  const objects = [];
  const addObj = value => { objects.push(value); return objects.length; };
  const catalogId = addObj('');
  const pagesId = addObj('');
  const fontRegularId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const pageIds = [];
  pageLines.forEach((items, pageIndex) => {
    let stream = 'BT\n';
    let y = 790;
    items.forEach(item => {
      const font = item.bold ? 'F2' : 'F1';
      const size = item.bold ? 11 : 9;
      stream += `/${font} ${size} Tf 1 0 0 1 48 ${y} Tm (${pdfText(item.text)}) Tj\n`;
      y -= item.bold ? 17 : 14;
    });
    stream += 'ET';
    const streamId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${streamId} 0 R >>`);
    pageIds.push(pageId);
  });
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  let output = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((obj, index) => { offsets.push(output.length); output += `${index + 1} 0 obj\n${obj}\nendobj\n`; });
  const xrefOffset = output.length;
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach(offset => { output += `${String(offset).padStart(10, '0')} 00000 n \n`; });
  output += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([new TextEncoder().encode(output)], { type: 'application/pdf' });
}
