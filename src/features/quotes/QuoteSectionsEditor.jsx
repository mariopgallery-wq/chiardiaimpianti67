import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import RichTextField from './RichTextField.jsx';
import { newQuoteGroup, newQuoteItem, newQuoteSection } from '../../lib/quoteSections.js';

const patchAt = (rows, id, patch) => rows.map(row => row.id === id ? { ...row, ...patch } : row);

export default function QuoteSectionsEditor({ sections = [], onChange, catalogItems = [] }) {
  const setSections = updater => onChange(typeof updater === 'function' ? updater(sections) : updater);
  const updateSection = (sectionId, patch) => setSections(rows => patchAt(rows, sectionId, patch));
  const updateGroup = (sectionId, groupId, patch) => setSections(rows => rows.map(section => section.id !== sectionId ? section : ({ ...section, groups: patchAt(section.groups || [], groupId, patch) })));
  const updateItem = (sectionId, groupId, itemId, patch) => setSections(rows => rows.map(section => section.id !== sectionId ? section : ({
    ...section,
    groups: section.groups.map(group => group.id !== groupId ? group : ({ ...group, items: patchAt(group.items || [], itemId, patch) })),
  })));
  const addSection = optional => setSections(rows => [...rows, newQuoteSection({ optional })]);
  const addGroup = sectionId => setSections(rows => rows.map(section => section.id === sectionId ? ({ ...section, groups: [...section.groups, newQuoteGroup()] }) : section));
  const addItem = (sectionId, groupId) => setSections(rows => rows.map(section => section.id !== sectionId ? section : ({
    ...section,
    groups: section.groups.map(group => group.id === groupId ? ({ ...group, items: [...group.items, newQuoteItem()] }) : group),
  })));
  const removeSection = sectionId => setSections(rows => rows.filter(section => section.id !== sectionId));
  const removeGroup = (sectionId, groupId) => setSections(rows => rows.map(section => section.id !== sectionId ? section : ({ ...section, groups: section.groups.filter(group => group.id !== groupId) })));
  const removeItem = (sectionId, groupId, itemId) => setSections(rows => rows.map(section => section.id !== sectionId ? section : ({
    ...section,
    groups: section.groups.map(group => group.id !== groupId ? group : ({ ...group, items: group.items.filter(item => item.id !== itemId) })),
  })));

  return <div className="quote-sections-editor">
    <div className="quote-sections-toolbar">
      <div><strong>Sezioni del preventivo</strong><span>{sections.length ? `${sections.length} sezion${sections.length === 1 ? 'e' : 'i'} · aggiungi voci e sottosezioni` : 'Nessuna sezione: aggiungi solo le parti necessarie'}</span></div>
      <div className="inline-actions">
        <button type="button" className="button button-secondary button-small" onClick={() => addSection(false)}><Plus size={14}/> Aggiungi sezione</button>
        <button type="button" className="button button-secondary button-small" onClick={() => addSection(true)}><Plus size={14}/> Aggiungi extra</button>
      </div>
    </div>
    {!sections.length && <div className="quote-sections-empty">Le sezioni non vengono compilate in anticipo. Puoi creare intestazioni come “Lavori”, “Forniture” o qualsiasi altra parte del preventivo.</div>}
    {sections.map((section, sectionIndex) => <section className={`quote-section-editor-card ${section.optional ? 'is-optional' : ''}`} key={section.id}>
      <div className="quote-section-editor-heading"><span className="quote-section-count">{sectionIndex + 1}</span><div className="quote-section-editor-title"><RichTextField id={`q-section-${section.id}`} label={section.optional ? 'Titolo parte aggiuntiva' : 'Titolo sezione'} value={section.title} format={section.format} onChange={value => updateSection(section.id, { title: value })} onFormatChange={format => updateSection(section.id, { format })} placeholder={section.optional ? 'Es. integrazioni o extra' : 'Scrivi il titolo della sezione'} compact /></div><button type="button" className="icon-button danger-icon" title="Rimuovi sezione" aria-label={`Rimuovi sezione ${sectionIndex + 1}`} onClick={() => removeSection(section.id)}><Trash2 size={17}/></button></div>
      {(section.groups || []).map((group, groupIndex) => <div className="quote-group-editor" key={group.id}>
        {section.groups.length > 1 || group.title ? <div className="quote-group-editor-heading"><RichTextField id={`q-group-${group.id}`} label="Titolo sottosezione (facoltativo)" value={group.title} format={group.format} onChange={value => updateGroup(section.id, group.id, { title: value })} onFormatChange={format => updateGroup(section.id, group.id, { format })} placeholder="Es. zona, ambiente o fase" compact />{section.groups.length > 1 && <button type="button" className="icon-button danger-icon" aria-label={`Rimuovi sottosezione ${groupIndex + 1}`} title="Rimuovi sottosezione" onClick={() => removeGroup(section.id, group.id)}><Trash2 size={16}/></button>}</div> : null}
        {group.items.map((item, itemIndex) => <div className="quote-item-editor" key={item.id}>
          <div className="quote-item-editor-copy"><span className="quote-item-number">{itemIndex + 1}</span><div className="quote-item-text-fields">
            <RichTextField id={`q-item-title-${item.id}`} label="Titolo voce" value={item.title} format={item.titleFormat} onChange={value => updateItem(section.id, group.id, item.id, { title: value })} onFormatChange={format => updateItem(section.id, group.id, item.id, { titleFormat: format })} placeholder="Descrizione sintetica della voce" compact />
            <RichTextField id={`q-item-description-${item.id}`} label="Descrizione e componenti inclusi" value={item.description} format={item.descriptionFormat} onChange={value => updateItem(section.id, group.id, item.id, { description: value })} onFormatChange={format => updateItem(section.id, group.id, item.id, { descriptionFormat: format })} placeholder="Dettagli della lavorazione o della fornitura" multiline rows={2} compact descriptionFormatting />
            {catalogItems.length > 0 && <select className="quote-catalog-insert" aria-label={`Inserisci voce catalogo nel testo ${itemIndex + 1}`} value="" onChange={event => { if (event.target.value) updateItem(section.id, group.id, item.id, { title: event.target.value }); }}><option value="">Inserisci dal catalogo lavori…</option>{catalogItems.map(entry => <option key={entry.id} value={entry.desc}>{entry.desc}</option>)}</select>}
          </div></div>
          <div className="quote-item-editor-fields"><label>Q.tà<input aria-label={`Quantità voce ${itemIndex + 1}`} inputMode="decimal" value={item.quantity ?? ''} onChange={event => updateItem(section.id, group.id, item.id, { quantity: event.target.value })} /></label><label>Importo (€)<input aria-label={`Importo voce ${itemIndex + 1}`} type="number" min="0" step="0.01" value={item.internalPrice ?? ''} onChange={event => updateItem(section.id, group.id, item.id, { internalPrice: event.target.value === '' ? null : Number(event.target.value) })} /></label><label className="quote-show-price"><input type="checkbox" checked={item.showPrice === true} onChange={event => updateItem(section.id, group.id, item.id, { showPrice: event.target.checked })} /> Mostra in stampa</label><button type="button" className="icon-button danger-icon" title="Rimuovi voce" aria-label={`Rimuovi voce ${itemIndex + 1}`} onClick={() => removeItem(section.id, group.id, item.id)}><Trash2 size={16}/></button></div>
        </div>)}
        <button type="button" className="button button-secondary button-small quote-add-item" onClick={() => addItem(section.id, group.id)}><Plus size={14}/> Aggiungi voce</button>
      </div>)}
      <div className="quote-section-actions"><button type="button" className="button button-secondary button-small" onClick={() => addGroup(section.id)}><Plus size={14}/> Aggiungi sottosezione</button></div>
    </section>)}
  </div>;
}
