import React from 'react';
import { calcTotal, money, formatDate, DEFAULT_SETTINGS } from '../../lib/domain.js';
import { LOGO_URL } from '../../config/branding.js';

function safeFilenamePart(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
}

// Il browser usa il titolo del documento come nome iniziale quando si salva in PDF.
// Il numero viene mantenuto esattamente come scritto nell'editor (es. P01.26 o P01.27).
export function buildQuotePdfBasename(quote = {}) {
  const number = safeFilenamePart(quote.number) || 'Preventivo';
  const parts = [
    number,
    safeFilenamePart(quote.client),
    safeFilenamePart(quote.address),
    safeFilenamePart(quote.category),
    'Chiaradia Impianti',
  ].filter(Boolean);
  return parts.join(' - ') || 'Preventivo';
}

export default function QuoteDocument({ draft, settings }) {
  const sums = calcTotal(draft);
  const logoSrc = settings.logoData || LOGO_URL;
  const visibleLines = (draft.lines || []).filter(line => String(line.desc || '').trim());
  const visibleExtraLines = (Array.isArray(draft.extraLines) ? draft.extraLines : []).filter(line => String(line.desc || '').trim());
  const renderWorkTable = (rows, tableKey, keepEmptyRow = false) => {
    const hasQuantity = rows.some(line => String(line.quantity ?? '').trim() !== '');
    const hasVisiblePrice = rows.some(line => {
      const value = line.internalPrice !== undefined ? line.internalPrice : (line.amount ?? null);
      return line.showPrice === true && value !== null && value !== '' && Number.isFinite(Number(value));
    });
    return <table key={tableKey} className={`quote-work-table${hasQuantity ? ' has-quantity' : ''}${hasVisiblePrice ? ' has-price' : ''}`}>
      <colgroup>
        <col className="quote-col-description" />
        {hasQuantity && <col className="quote-col-quantity" />}
        {hasVisiblePrice && <col className="quote-col-price" />}
      </colgroup>
      <thead><tr>
        <th scope="col">Descrizione</th>
        {hasQuantity && <th scope="col" className="quote-quantity-heading">Q.tà</th>}
        {hasVisiblePrice && <th scope="col" className="quote-price-heading">Prezzo</th>}
      </tr></thead>
      <tbody>
        {rows.map(line => {
          const linePrice = line.internalPrice !== undefined ? line.internalPrice : (line.amount ?? null);
          const canShowPrice = hasVisiblePrice && line.showPrice === true && linePrice !== null && linePrice !== '' && Number.isFinite(Number(linePrice));
          return <tr key={line.id}>
            <td className="quote-work-description">{line.desc}</td>
            {hasQuantity && <td className="quote-work-quantity">{String(line.quantity ?? '').trim()}</td>}
            {hasVisiblePrice && <td className="quote-work-price">{canShowPrice ? money(linePrice) : ''}</td>}
          </tr>;
        })}
        {!rows.length && keepEmptyRow && <tr><td colSpan={1 + Number(hasQuantity) + Number(hasVisiblePrice)}>&nbsp;</td></tr>}
      </tbody>
    </table>;
  };
  return <article className="quote-document" id="quote-document">
    <header className="quote-doc-header">
      <div className="quote-company">
        <div className="company-name">{settings.name || DEFAULT_SETTINGS.name}</div>
        <div>{settings.contact || DEFAULT_SETTINGS.contact}</div>
        <div>{settings.address || DEFAULT_SETTINGS.address}</div>
        <div>{settings.city || DEFAULT_SETTINGS.city}</div>
        <div>P. IVA {settings.vat || DEFAULT_SETTINGS.vat}</div>
        {settings.phone && <div>Cell: {settings.phone}</div>}
        {settings.email && <div>E-mail: <span className="doc-email">{settings.email}</span></div>}
        {settings.pec && <div>PEC: {settings.pec}</div>}
      </div>
      <div className="quote-logo-wrap"><img src={logoSrc} alt="Logo Chiaradia Impianti" className="quote-logo" /></div>
    </header>
    <div className="quote-blue-rule" />
    <section className="quote-recipient-meta">
      <div className="quote-recipient">
        <strong className="quote-meta-heading">CLIENTE</strong>
        <div>{draft.client || 'NOME CLIENTE'}</div>
        {draft.address && <div>{draft.address}</div>}
        {draft.tax && <div>{draft.tax}</div>}
        {draft.place && <div>{draft.place}</div>}
        {draft.phone && <div>Tel.: {draft.phone}</div>}
        {draft.email && <div>E-mail: {draft.email}</div>}
        {draft.pec && <div>PEC: {draft.pec}</div>}
      </div>
      <div className="quote-reference">
        <div className="quote-reference-number"><span className="quote-meta-heading">PREVENTIVO</span><strong className="quote-number">{draft.number || 'P —'}</strong></div>
        <div><span className="quote-meta-heading">DATA</span><strong>{formatDate(draft.date)}</strong></div>
        <div className="payment-line"><span className="quote-meta-heading">TERMINI DI PAGAMENTO</span><strong>{(draft.payment || '').split('\n').map((part, i) => <React.Fragment key={i}>{i > 0 && <br />}{part}</React.Fragment>)}</strong></div>
      </div>
    </section>
    <div className="quote-work-band">Lavorazioni previste</div>
    <section className="quote-description-body">
      <div className="quote-title-text">{draft.title || 'Preventivo per fornitura e posa in opera'}</div>
      {draft.subtitle && <div className="quote-subtitle-text">{draft.subtitle}</div>}
      {draft.intro && <p className="quote-intro">{draft.intro}</p>}
    </section>
    {renderWorkTable(visibleLines, 'main-work-table', true)}
    {(visibleExtraLines.length > 0 || String(draft.extraIntro || '').trim()) && <>
      <div className="quote-work-band quote-extra-work-band">Modifiche e lavorazioni aggiuntive</div>
      {String(draft.extraIntro || '').trim() && <p className="quote-extra-intro">{draft.extraIntro}</p>}
      {visibleExtraLines.length > 0 && renderWorkTable(visibleExtraLines, 'extra-work-table')}
    </>}
    {draft.closing && <div className="quote-closing">{draft.closing}</div>}
    <footer className="quote-doc-footer">
      <div className="quote-signatures"><div>Data</div><div>Firma</div></div>
      <div className="quote-totals">
        <div className="quote-total-row"><span>Totale imponibile:</span><strong>{money(sums.net)}</strong></div>
        <div className="quote-total-row"><span>IVA ({Number(draft.vatRate) || 0}%):</span><strong>{money(sums.vat)}</strong></div>
        <div className="quote-total-row quote-grand-total"><span>Totale:</span><strong>{money(sums.total)}</strong></div>
      </div>
    </footer>
  </article>;
}
