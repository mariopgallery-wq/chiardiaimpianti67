import React, { useState } from 'react';
import { Check, FileText, Plus, Trash2, X } from 'lucide-react';
import { CATEGORIES } from '../../lib/domain.js';
import { newQuoteGroup, newQuoteItem, newQuoteSection, normalizeQuoteSections, quoteSectionsFromLegacy } from '../../lib/quoteSections.js';
import RichTextField from './RichTextField.jsx';

export default function ImportQuoteModal({ initial, folders = [], onClose, onSave }) {
  const [form, setForm] = useState(() => ({
    ...initial,
    sections: normalizeQuoteSections(Array.isArray(initial.sections) && initial.sections.length ? initial.sections : quoteSectionsFromLegacy(initial.lines, initial.extraLines)),
    address: initial.address || '', tax: initial.tax || '', place: initial.place || '', title: initial.title || '', subtitle: initial.subtitle || '',
    intro: initial.intro || '', extraIntro: initial.extraIntro || '', exclusions: initial.exclusions || '',
    executionTime: initial.executionTime || '', notes: initial.notes || '', closing: initial.closing || '', payment: initial.payment || '',
    folderId: initial.folderId || '', vatRate: initial.vatRate ?? 10, category: initial.category || 'Generale',
  }));
  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  const updateSection = (sectionId, patch) => setForm(previous => ({ ...previous, sections: previous.sections.map(section => section.id === sectionId ? { ...section, ...patch } : section) }));
  const updateGroup = (sectionId, groupId, patch) => setForm(previous => ({ ...previous, sections: previous.sections.map(section => section.id !== sectionId ? section : ({ ...section, groups: section.groups.map(group => group.id === groupId ? { ...group, ...patch } : group) })) }));
  const updateItem = (sectionId, groupId, itemId, patch) => setForm(previous => ({ ...previous, sections: previous.sections.map(section => section.id !== sectionId ? section : ({ ...section, groups: section.groups.map(group => group.id !== groupId ? group : ({ ...group, items: group.items.map(item => item.id === itemId ? { ...item, ...patch } : item) })) })) }));
  const addItem = (sectionId, groupId) => setForm(previous => ({ ...previous, sections: previous.sections.map(section => section.id !== sectionId ? section : ({ ...section, groups: section.groups.map(group => group.id === groupId ? { ...group, items: [...group.items, newQuoteItem()] } : group) })) }));
  const removeItem = (sectionId, groupId, itemId) => setForm(previous => ({ ...previous, sections: previous.sections.map(section => section.id !== sectionId ? section : ({ ...section, groups: section.groups.map(group => group.id === groupId ? { ...group, items: group.items.filter(item => item.id !== itemId) } : group) })) }));
  const addSection = optional => set('sections', [...form.sections, newQuoteSection({ optional })]);

  return <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="surface import-modal" role="dialog" aria-modal="true" aria-labelledby="import-modal-title">
      <div className="modal-heading"><div><span className="eyebrow">IMPORTAZIONE DOCUMENTO</span><h2 id="import-modal-title">Controlla i dati riconosciuti</h2><p>Verifica i campi e la struttura delle sezioni. L’importazione crea un nuovo preventivo senza sostituire quelli presenti.</p></div><button className="icon-button" onClick={onClose} aria-label="Chiudi"><X size={20}/></button></div>
      <div className="import-file-note"><FileText size={18}/><span>{form.fileName}</span></div>
      {form.warnings?.length > 0 && <div className="message message-info"><strong>Verifica manuale consigliata</strong><ul>{form.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
      <div className="import-form-grid">
        <div className="field"><label>Cliente / ragione sociale *</label><input value={form.client || ''} onChange={event => set('client', event.target.value)} /></div>
        <div className="field"><label>Numero preventivo</label><input value={form.number || ''} onChange={event => set('number', event.target.value)} /></div>
        <div className="field"><label>Data emissione</label><input type="date" value={form.date || ''} onChange={event => set('date', event.target.value)} /></div>
        <div className="field"><label>Settore archivio</label><select value={form.category} onChange={event => set('category', event.target.value)}>{CATEGORIES.map(category => <option key={category}>{category}</option>)}</select></div>
        <div className="field"><label>Cartella archivio</label><select value={form.folderId || ''} onChange={event => set('folderId', event.target.value)}><option value="">Senza cartella</option>{folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></div>
        <div className="field"><label>Indirizzo cliente</label><input value={form.address} onChange={event => set('address', event.target.value)} /></div>
        <div className="field"><label>Codice fiscale / P. IVA</label><input value={form.tax} onChange={event => set('tax', event.target.value)} /></div>
        <div className="field"><label>Località / nota anagrafica</label><input value={form.place} onChange={event => set('place', event.target.value)} /></div>
        <div className="field"><label>Imponibile (€)</label><input type="number" min="0" step="0.01" value={form.total ?? 0} onChange={event => set('total', event.target.value)} /></div>
        <div className="field"><label>IVA (%)</label><input type="number" min="0" max="100" step="0.1" value={form.vatRate} onChange={event => set('vatRate', event.target.value)} /></div>
      </div>
      <RichTextField className="import-rich-field" label="Oggetto dell’intervento" value={form.title} format={form.formats?.title} onChange={value => set('title', value)} onFormatChange={format => set('formats', { ...(form.formats || {}), title: format })} multiline rows={2} />
      <RichTextField className="import-rich-field" label="Materiali e dotazioni inclusi" value={form.subtitle} format={form.formats?.subtitle} onChange={value => set('subtitle', value)} onFormatChange={format => set('formats', { ...(form.formats || {}), subtitle: format })} multiline rows={2} />
      <RichTextField className="import-rich-field" label="Testo descrittivo" value={form.intro} format={form.formats?.intro} onChange={value => set('intro', value)} onFormatChange={format => set('formats', { ...(form.formats || {}), intro: format })} multiline rows={3} />
      <div className="import-sections-heading"><div><strong>Sezioni e voci riconosciute</strong><span>Puoi rinominare o rimuovere le parti errate prima di importare.</span></div><div className="inline-actions"><button type="button" className="button button-secondary button-small" onClick={() => addSection(false)}><Plus size={14}/> Sezione</button><button type="button" className="button button-secondary button-small" onClick={() => addSection(true)}><Plus size={14}/> Extra</button></div></div>
      {form.sections.map((section, sectionIndex) => <section className="import-quote-section" key={section.id}>
        <div className="import-quote-section-title"><RichTextField id={`import-section-${section.id}`} label={section.optional ? 'Titolo parte aggiuntiva' : `Sezione ${sectionIndex + 1}`} value={section.title} format={section.format} onChange={value => updateSection(section.id, { title: value })} onFormatChange={format => updateSection(section.id, { format })} compact /><button type="button" className="icon-button danger-icon" aria-label="Rimuovi sezione importata" onClick={() => set('sections', form.sections.filter(item => item.id !== section.id))}><Trash2 size={16}/></button></div>
        {section.groups.map((group, groupIndex) => <div className="import-quote-group" key={group.id}>
          {section.groups.length > 1 || group.title ? <RichTextField id={`import-group-${group.id}`} className="import-quote-group-title" label={`Sottosezione ${groupIndex + 1}`} value={group.title} format={group.format} onChange={value => updateGroup(section.id, group.id, { title: value })} onFormatChange={format => updateGroup(section.id, group.id, { format })} compact /> : null}
          {group.items.map((item, itemIndex) => <div className="import-structured-item" key={item.id}>
            <div className="import-structured-item-text"><RichTextField id={`import-item-title-${item.id}`} className="import-rich-field" label={`Titolo voce ${itemIndex + 1}`} value={item.title || item.desc?.split('\n')[0] || ''} format={item.titleFormat} onChange={value => updateItem(section.id, group.id, item.id, { title: value })} onFormatChange={format => updateItem(section.id, group.id, item.id, { titleFormat: format })} compact /><RichTextField id={`import-item-description-${item.id}`} className="import-rich-field" label="Descrizione" value={item.description || item.desc?.split('\n').slice(1).join('\n') || ''} format={item.descriptionFormat} onChange={value => updateItem(section.id, group.id, item.id, { description: value })} onFormatChange={format => updateItem(section.id, group.id, item.id, { descriptionFormat: format })} multiline rows={2} compact descriptionFormatting /></div>
            <div className="import-structured-item-numbers"><label>Q.tà<input value={item.quantity ?? ''} onChange={event => updateItem(section.id, group.id, item.id, { quantity: event.target.value })} /></label><label>Importo (€)<input type="number" min="0" step="0.01" value={item.internalPrice ?? item.amount ?? ''} onChange={event => updateItem(section.id, group.id, item.id, { internalPrice: event.target.value === '' ? null : Number(event.target.value) })} /></label><button type="button" className="icon-button danger-icon" aria-label={`Rimuovi voce ${itemIndex + 1}`} onClick={() => removeItem(section.id, group.id, item.id)}><Trash2 size={15}/></button></div>
          </div>)}
          <button type="button" className="button button-secondary button-small" onClick={() => addItem(section.id, group.id)}><Plus size={14}/> Aggiungi voce</button>
        </div>)}
      </section>)}
      <RichTextField className="import-rich-field" label="Nota sulle integrazioni o sugli extra" value={form.extraIntro} format={form.formats?.extraIntro} onChange={value => set('extraIntro', value)} onFormatChange={format => set('formats', { ...(form.formats || {}), extraIntro: format })} multiline rows={2} />
      <RichTextField className="import-rich-field" label="Esclusioni" value={form.exclusions} format={form.formats?.exclusions} onChange={value => set('exclusions', value)} onFormatChange={format => set('formats', { ...(form.formats || {}), exclusions: format })} multiline rows={3} />
      <RichTextField className="import-rich-field" label="Tempi di esecuzione" value={form.executionTime} format={form.formats?.executionTime} onChange={value => set('executionTime', value)} onFormatChange={format => set('formats', { ...(form.formats || {}), executionTime: format })} multiline rows={2} />
      <RichTextField className="import-rich-field" label="Termini di pagamento" value={form.payment} format={form.formats?.payment} onChange={value => set('payment', value)} onFormatChange={format => set('formats', { ...(form.formats || {}), payment: format })} multiline rows={2} />
      <RichTextField className="import-rich-field" label="Note" value={form.notes} format={form.formats?.notes} onChange={value => set('notes', value)} onFormatChange={format => set('formats', { ...(form.formats || {}), notes: format })} multiline rows={2} />
      <RichTextField className="import-rich-field" label="Altre condizioni (facoltative)" value={form.closing} format={form.formats?.closing} onChange={value => set('closing', value)} onFormatChange={format => set('formats', { ...(form.formats || {}), closing: format })} multiline rows={2} />
      <details className="import-raw-details"><summary>Mostra testo estratto dal documento</summary><pre>{form.rawText}</pre></details>
      <div className="modal-actions"><button className="button button-secondary" onClick={onClose}>Annulla</button><button className="button button-primary" onClick={() => onSave(form)}><Check size={16}/> Importa nell’archivio</button></div>
    </section>
  </div>;
}
