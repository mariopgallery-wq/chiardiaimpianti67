import React, { useRef, useState } from 'react';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import RichTextField from './RichTextField.jsx';
import { newQuoteGroup, newQuoteItem, newQuoteSection } from '../../lib/quoteSections.js';

const patchAt = (rows, id, patch) => rows.map(row => row.id === id ? { ...row, ...patch } : row);

export default function QuoteSectionsEditor({ sections = [], onChange, catalogItems = [] }) {
  const dragRef = useRef(null);
  const [draggingItemId, setDraggingItemId] = useState(null);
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
  const moveItem = (sectionId, groupId, itemId, direction) => setSections(rows => rows.map(section => section.id !== sectionId ? section : ({
    ...section,
    groups: section.groups.map(group => {
      if (group.id !== groupId) return group;
      const items = [...(group.items || [])];
      const from = items.findIndex(item => item.id === itemId);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= items.length) return group;
      const [moved] = items.splice(from, 1);
      items.splice(to, 0, moved);
      return { ...group, items };
    }),
  })));
  const reorderItemAtPointer = (event, drag) => {
    const targetRow = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.quote-item-editor[data-quote-item-id]');
    if (!targetRow || targetRow.dataset.quoteSectionId !== drag.sectionId || targetRow.dataset.quoteGroupId !== drag.groupId) return;
    const targetId = targetRow.dataset.quoteItemId;
    if (!targetId || targetId === drag.itemId) return;
    const rect = targetRow.getBoundingClientRect();
    const insertAfter = event.clientY > rect.top + rect.height / 2;
    const position = `${targetId}:${insertAfter ? 'after' : 'before'}`;
    if (drag.lastPosition === position) return;
    drag.lastPosition = position;
    setSections(rows => rows.map(section => section.id !== drag.sectionId ? section : ({
      ...section,
      groups: section.groups.map(group => {
        if (group.id !== drag.groupId) return group;
        const items = [...(group.items || [])];
        const from = items.findIndex(item => item.id === drag.itemId);
        if (from < 0) return group;
        const [moved] = items.splice(from, 1);
        const targetIndex = items.findIndex(item => item.id === targetId);
        if (targetIndex < 0) return group;
        const destination = targetIndex + (insertAfter ? 1 : 0);
        if (destination === from) return group;
        items.splice(destination, 0, moved);
        return { ...group, items };
      }),
    })));
  };
  const startItemDrag = (event, sectionId, groupId, itemId) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    dragRef.current = { sectionId, groupId, itemId, pointerId: event.pointerId, lastPosition: null };
    setDraggingItemId(itemId);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
  };
  const moveItemDrag = event => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    reorderItemAtPointer(event, drag);
  };
  const finishItemDrag = event => {
    if (dragRef.current && event.pointerId !== undefined && dragRef.current.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDraggingItemId(null);
  };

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
      <div className="quote-section-editor-heading"><span className="quote-section-count">{sectionIndex + 1}</span><div className="quote-section-editor-title"><RichTextField id={`q-section-${section.id}`} label={section.optional ? 'Titolo parte aggiuntiva' : 'Titolo sezione'} value={section.title} format={section.format} onChange={value => updateSection(section.id, { title: value })} onFormatChange={format => updateSection(section.id, { format })} placeholder={section.optional ? 'Es. integrazioni o extra' : 'Scrivi il titolo della sezione'} compact /></div><label className="quote-condition-visibility quote-item-visible-toggle"><input type="checkbox" checked={section.showInDocument !== false} onChange={event => updateSection(section.id, { showInDocument: event.target.checked })} /> Mostra sezione</label><button type="button" className="icon-button danger-icon" title="Rimuovi sezione" aria-label={`Rimuovi sezione ${sectionIndex + 1}`} onClick={() => removeSection(section.id)}><Trash2 size={17}/></button></div>
      {(section.groups || []).map((group, groupIndex) => <div className="quote-group-editor" key={group.id}>
        <div className="quote-group-editor-heading"><RichTextField id={`q-group-${group.id}`} label="Titolo sottosezione (facoltativo)" value={group.title} format={group.format} onChange={value => updateGroup(section.id, group.id, { title: value })} onFormatChange={format => updateGroup(section.id, group.id, { format })} placeholder="Es. zona, ambiente o fase" compact /><label className="quote-condition-visibility quote-item-visible-toggle"><input type="checkbox" checked={group.showInDocument !== false} onChange={event => updateGroup(section.id, group.id, { showInDocument: event.target.checked })} /> Mostra gruppo</label>{section.groups.length > 1 && <button type="button" className="icon-button danger-icon" aria-label={`Rimuovi sottosezione ${groupIndex + 1}`} title="Rimuovi sottosezione" onClick={() => removeGroup(section.id, group.id)}><Trash2 size={16}/></button>}</div>
        {group.items.map((item, itemIndex) => <div className={`quote-item-editor${draggingItemId === item.id ? ' is-dragging' : ''}`} key={item.id} data-quote-item-id={item.id} data-quote-section-id={section.id} data-quote-group-id={group.id}>
          <div className="quote-item-editor-copy"><button type="button" className="quote-item-drag-handle" aria-label={`Riordina voce ${itemIndex + 1}`} title="Trascina per cambiare l’ordine; usa le frecce della tastiera" aria-keyshortcuts="ArrowUp ArrowDown" onPointerDown={event => startItemDrag(event, section.id, group.id, item.id)} onPointerMove={moveItemDrag} onPointerUp={finishItemDrag} onPointerCancel={finishItemDrag} onKeyDown={event => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); moveItem(section.id, group.id, item.id, event.key === 'ArrowUp' ? -1 : 1); } }}><GripVertical size={16}/></button><span className="quote-item-number">{itemIndex + 1}</span><div className="quote-item-text-fields">
            <label className="quote-condition-visibility quote-item-visible-toggle"><input type="checkbox" checked={item.showTitle !== false} onChange={event => updateItem(section.id, group.id, item.id, { showTitle: event.target.checked })} /> Mostra titolo</label><RichTextField id={`q-item-title-${item.id}`} label="Titolo voce" value={item.title} format={item.titleFormat} onChange={value => updateItem(section.id, group.id, item.id, { title: value })} onFormatChange={format => updateItem(section.id, group.id, item.id, { titleFormat: format })} placeholder="Descrizione sintetica della voce" compact />
            <label className="quote-condition-visibility quote-item-visible-toggle"><input type="checkbox" checked={item.showDescription !== false} onChange={event => updateItem(section.id, group.id, item.id, { showDescription: event.target.checked })} /> Mostra descrizione</label><RichTextField id={`q-item-description-${item.id}`} label="Descrizione e componenti inclusi" value={item.description} format={item.descriptionFormat} onChange={(value, format) => updateItem(section.id, group.id, item.id, { description: value, descriptionFormat: format })} onFormatChange={format => updateItem(section.id, group.id, item.id, { descriptionFormat: format })} placeholder="Dettagli della lavorazione o della fornitura" multiline rows={2} compact descriptionFormatting />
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
