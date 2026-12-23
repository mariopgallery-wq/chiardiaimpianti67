import React from 'react';
import { calcTotal, formatDate, money, DEFAULT_SETTINGS } from '../../lib/domain.js';
import { LOGO_URL } from '../../config/branding.js';
import { normalizeTextFormat, quoteSectionsFor, quoteTextStyle } from '../../lib/quoteSections.js';
import { visibleQuoteConditions } from '../../lib/quoteConditions.js';
import { richHtmlForValue } from '../../lib/richText.js';

function safeFilenamePart(value) {
  return String(value ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/g, '');
}

export function buildQuotePdfBasename(quote = {}) {
  const number = safeFilenamePart(quote.number) || 'Preventivo';
  const parts = [number, safeFilenamePart(quote.client), safeFilenamePart(quote.address), safeFilenamePart(quote.category), 'Chiaradia Impianti'].filter(Boolean);
  return parts.join(' - ') || 'Preventivo';
}

function formatFor(draft, field) {
  return normalizeTextFormat(draft?.formats?.[field]);
}

function isVisible(draft, key) {
  if (key === 'title') return draft?.showScopeTitle !== false && draft?.visibility?.title !== false;
  if (key === 'subtitle') return draft?.showScopeSubtitle !== false && draft?.visibility?.subtitle !== false;
  return draft?.visibility?.[key] !== false;
}

function displayNumber(value) {
  const cleaned = String(value || '').trim().replace(/^P\s*/i, '');
  return `P ${cleaned || '—'}`;
}

function itemPrice(item) {
  const value = item.internalPrice !== undefined ? item.internalPrice : item.amount;
  return item.showPrice === true && value !== null && value !== '' && Number.isFinite(Number(value)) ? money(value) : '';
}

function TextBlock({ value, format, className = '', style = {} }) {
  if (!String(value || '').trim()) return null;
  const normalized = normalizeTextFormat(format);
  return <div className={className} style={{ ...quoteTextStyle(normalized), lineHeight: normalized.lineSpacing, '--rich-list-spacing': `${normalized.listSpacing}px`, ...style }} dangerouslySetInnerHTML={{ __html: richHtmlForValue(normalized, value) }} />;
}

function DescriptionBlock({ value, format }) {
  const text = String(value || '');
  const normalized = normalizeTextFormat(format);
  if (!text.trim()) return null;
  if (normalized.richHtml) return <div className="quote-model-item-description quote-model-rich-description" style={{ ...quoteTextStyle(normalized), lineHeight: normalized.lineSpacing, '--rich-list-spacing': `${normalized.listSpacing}px` }} dangerouslySetInnerHTML={{ __html: richHtmlForValue(normalized, text) }} />;
  if (!normalized.bulletList) return <TextBlock value={text} format={normalized} className="quote-model-item-description" style={{ lineHeight: normalized.lineSpacing }} />;
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter(line => line.trim());
  if (!lines.length) return null;
  return <ul className="quote-model-item-description quote-model-item-description-list" style={{ ...quoteTextStyle(normalized), lineHeight: normalized.lineSpacing }}>{lines.map((line, index) => <li key={index} style={{ marginBottom: index === lines.length - 1 ? 0 : `${normalized.listSpacing}px` }}><span className="quote-model-description-marker" aria-hidden="true">•</span><span>{line}</span></li>)}</ul>;
}

function Item({ item, optional = false }) {
  const price = itemPrice(item);
  const showPrice = item.showPrice === true;
  return <div className={`quote-model-item${showPrice ? ' has-visible-price' : ''}`}>
    <div className="quote-model-item-copy">
      {item.showTitle !== false && <TextBlock value={item.title || item.desc?.split('\n')[0]} format={item.titleFormat} className="quote-model-item-title" />}
      {item.showDescription !== false && <DescriptionBlock value={item.description || (item.desc?.split('\n').slice(1).join('\n'))} format={item.descriptionFormat} />}
    </div>
    {showPrice && <div className="quote-model-item-price"><strong>{optional ? '+ ' : ''}{price || '€'}</strong><span /></div>}
  </div>;
}

function Section({ section, index, sectionNumber }) {
  const title = String(section.title || '').trim() || (section.optional ? 'EVENTUALI INTEGRAZIONI ED EXTRA' : '');
  if (section.showInDocument === false) return null;
  const groups = (section.groups || []).filter(group => group.showInDocument !== false && (String(group.title || '').trim() || (group.items || []).some(item => item.showTitle !== false || item.showDescription !== false || item.showPrice === true)));
  if (!title && !groups.some(group => group.items?.length)) return null;
  return <section className={`quote-model-section ${section.optional ? 'is-optional' : ''}`}>
    {title && <h2 className="quote-model-section-title" style={quoteTextStyle(section.format)}><span>{sectionNumber ? `${sectionNumber}. ` : ''}{title}</span></h2>}
    {groups.map((group, groupIndex) => <div className="quote-model-group" key={group.id || `${index}-${groupIndex}`}>
      {String(group.title || '').trim() && <h3 className="quote-model-group-title" style={quoteTextStyle(group.format)}><span>{String.fromCharCode(65 + groupIndex)}. {group.title}</span></h3>}
      {(group.items || []).map((item, itemIndex) => <Item key={item.id || `${groupIndex}-${itemIndex}`} item={item} optional={section.optional} />)}
    </div>)}
  </section>;
}

export default function QuoteDocument({ draft = {}, settings = {} }) {
  const sums = calcTotal(draft);
  const logoSrc = settings.logoData || LOGO_URL;
  const sections = quoteSectionsFor(draft);
  const regularSections = sections.filter(section => !section.optional && section.showInDocument !== false);
  const optionalSections = isVisible(draft, 'sections') ? sections.filter(section => section.optional && section.showInDocument !== false) : [];
  const terms = visibleQuoteConditions(draft);
  const date = formatDate(draft.date);
  const numberFormat = formatFor(draft, 'number');

  return <article className="quote-document quote-model-document" id="quote-document">
    <header className="quote-model-header">
      <div className="quote-model-logo-wrap"><img src={logoSrc} alt="Chiaradia Impianti" className="quote-model-logo" /></div>
      <div className="quote-model-heading">{isVisible(draft, 'documentTitle') && <div className="quote-model-heading-title">PREVENTIVO</div>}{isVisible(draft, 'number') && <div className="quote-model-heading-number" style={{ fontSize: `${Math.min(56, Math.max(44, numberFormat.fontSize * 4))}px`, fontStyle: numberFormat.italic ? 'italic' : 'normal', textDecoration: numberFormat.underline ? 'underline' : 'none' }}>{displayNumber(draft.number)}</div>}{isVisible(draft, 'date') && <div className="quote-model-heading-date">{date}</div>}{isVisible(draft, 'validity') && <div className="quote-model-validity">Validità offerta: <strong>{Math.max(0, Number(draft.validityDays ?? 30) || 0)} giorni</strong></div>}</div>
    </header>
    <div className="quote-model-rule" />
    <section className="quote-model-parties">
      <div className="quote-model-supplier">
        <h2>DITTA ESECUTRICE</h2>
        <strong>{settings.name || DEFAULT_SETTINGS.name} {settings.contact || DEFAULT_SETTINGS.contact}</strong>
        <div>Sede: {[settings.address || DEFAULT_SETTINGS.address, settings.city || DEFAULT_SETTINGS.city].filter(Boolean).join(', ')}</div>
        <div>P. IVA / C.F.: {settings.vat || DEFAULT_SETTINGS.vat}</div>
        <div>Tel.: {settings.phone || DEFAULT_SETTINGS.phone} <span className="quote-model-inline-separator">—</span> Email: {settings.email || DEFAULT_SETTINGS.email}</div>
        {settings.pec && <div>PEC: {settings.pec}</div>}
      </div>
      <div className="quote-model-client">
        <h2>CLIENTE</h2>
        <strong style={quoteTextStyle(formatFor(draft, 'client'))}>{draft.client || '[Nome / Ragione Sociale Cliente]'}</strong>
        <div style={quoteTextStyle(formatFor(draft, 'address'))}>Indirizzo: {draft.address || <span className="quote-model-empty-field" />}</div>
        <div style={quoteTextStyle(formatFor(draft, 'tax'))}>P. IVA / C.F.: {draft.tax || <span className="quote-model-empty-field is-short" />}</div>
        <div className="quote-model-client-place" style={quoteTextStyle(formatFor(draft, 'place'))}>Luogo lavori: {draft.place || <span className="quote-model-empty-field" />}</div>
        {draft.phone && <div style={quoteTextStyle(formatFor(draft, 'phone'))}>Tel.: {draft.phone}</div>}
        {draft.email && <div style={quoteTextStyle(formatFor(draft, 'email'))}>E-mail: {draft.email}</div>}
        {draft.pec && <div style={quoteTextStyle(formatFor(draft, 'pec'))}>PEC: {draft.pec}</div>}
      </div>
    </section>
    {(isVisible(draft, 'title') || isVisible(draft, 'subtitle') || (isVisible(draft, 'intro') && String(draft.intro || '').trim())) && <section className="quote-model-scope">
      {isVisible(draft, 'title') && <div><strong>Oggetto dell’intervento:</strong> {String(draft.title || '').trim() ? <TextBlock value={draft.title} format={formatFor(draft, 'title')} className="quote-model-scope-text" /> : <span className="quote-model-empty-field is-wide" />}</div>}
      {isVisible(draft, 'subtitle') && <div><strong>Materiali e dotazioni inclusi:</strong> {String(draft.subtitle || '').trim() ? <TextBlock value={draft.subtitle} format={formatFor(draft, 'subtitle')} className="quote-model-scope-text" /> : <span className="quote-model-empty-field is-wide" />}</div>}
      {isVisible(draft, 'intro') && String(draft.intro || '').trim() && <TextBlock value={draft.intro} format={formatFor(draft, 'intro')} className="quote-model-scope-intro" />}
    </section>}
    {isVisible(draft, 'sections') && <div className="quote-model-sections">
      {regularSections.map((section, index) => <Section key={section.id || index} section={section} index={index} sectionNumber={index + 1} />)}
    </div>}
    {(optionalSections.length > 0 || (isVisible(draft, 'extraIntro') && String(draft.extraIntro || '').trim())) && <section className="quote-model-extras">
      {optionalSections.length > 0
        ? optionalSections.map((section, index) => <Section key={section.id || `optional-${index}`} section={section} index={index} sectionNumber={regularSections.length + index + 1} />)
        : <Section section={{ id: 'optional-note-section', title: 'EVENTUALI INTEGRAZIONI ED EXTRA', optional: true, groups: [] }} index={0} sectionNumber={regularSections.length + 1} />}
      {isVisible(draft, 'extraIntro') && String(draft.extraIntro || '').trim() && <TextBlock value={draft.extraIntro} format={formatFor(draft, 'extraIntro')} className="quote-model-extra-intro" />}
    </section>}
    {isVisible(draft, 'economics') && <section className="quote-model-economic"><strong>TOTALE PREVENTIVO + IVA {Number(draft.vatRate) || 0}%:</strong><span>{money(sums.net)}</span></section>}
    {terms.length > 0 && <section className="quote-model-terms">
      <h2>CONDIZIONI GENERALI ED ESCLUSIONI</h2>
      <ul>{terms.map(row => <li key={row.key}><strong>{row.label}:</strong> <span className="quote-model-condition-value" style={quoteTextStyle(row.format)}>{String(row.value || '').trim() || <span className="quote-model-empty-field is-wide" />}</span></li>)}</ul>
    </section>}
    {(isVisible(draft, 'placeDate') || isVisible(draft, 'supplierSignature') || isVisible(draft, 'clientSignature')) && <footer className="quote-model-signatures">
      {isVisible(draft, 'placeDate') && <div className="quote-model-place-date">Luogo e data: <span /></div>}
      {isVisible(draft, 'supplierSignature') && <div><strong>{settings.name || DEFAULT_SETTINGS.name} {settings.contact || DEFAULT_SETTINGS.contact}</strong><div className="quote-model-signature-line" /><span>Timbro e Firma</span></div>}
      {isVisible(draft, 'clientSignature') && <div><strong>Per Accettazione — Il Committente</strong><div className="quote-model-signature-line" /><span>Timbro e Firma</span></div>}
    </footer>}
    <div className="quote-model-page-footer"><span>{settings.name || DEFAULT_SETTINGS.name} {settings.contact || DEFAULT_SETTINGS.contact} — Preventivo {draft.number || ''}</span><span>Pagina <i /></span></div>
  </article>;
}
