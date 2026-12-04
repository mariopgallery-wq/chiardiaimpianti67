import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Pencil, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { CATEGORIES } from '../../lib/domain.js';

export default function TrashAndTemplates({ db, onRestore, onDeleteForever, onSaveTemplate }) {
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [templateText, setTemplateText] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [trashSort, setTrashSort] = useState('date-desc');
  const [trashCategory, setTrashCategory] = useState('Tutti');
  const currentTemplate = db.settings?.categoryTemplates?.[category] || null;
  const trash = Array.isArray(db.trash) ? db.trash
    .filter(entry => trashCategory === 'Tutti' || (entry.type === 'quote' && entry.data?.category === trashCategory))
    .sort((a, b) => {
      if (trashSort === 'name-asc') return String(a.label || '').localeCompare(String(b.label || ''), 'it', { sensitivity: 'base', numeric: true });
      if (trashSort === 'name-desc') return String(b.label || '').localeCompare(String(a.label || ''), 'it', { sensitivity: 'base', numeric: true });
      if (trashSort === 'date-asc') return String(a.deletedAt || '').localeCompare(String(b.deletedAt || ''));
      return String(b.deletedAt || '').localeCompare(String(a.deletedAt || ''));
    }) : [];
  const suggestions = useMemo(() => {
    const counts = new Map();
    let order = 0;
    for (const quote of db.quotes || []) {
      if (quote.category !== category) continue;
      for (const line of quote.lines || []) {
        const desc = String(line.desc || '').trim().replace(/\s+/g, ' ');
        if (!desc) continue;
        const key = desc.toLocaleLowerCase('it-IT');
        const found = counts.get(key);
        if (found) found.count += 1;
        else counts.set(key, { desc, count: 1, order: order++ });
      }
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.order - b.order).slice(0, 30);
  }, [db.quotes, category]);
  useEffect(() => {
    setTemplateText(currentTemplate?.lines?.join('\n') || suggestions.slice(0, 10).map(item => item.desc).join('\n'));
    setUnlocked(!currentTemplate?.confirmed);
  }, [category, currentTemplate?.confirmed, JSON.stringify(currentTemplate?.lines || []), JSON.stringify(suggestions.map(item => item.desc))]);
  const applySuggestions = () => setTemplateText(suggestions.slice(0, 10).map(item => item.desc).join('\n'));
  const saveTemplate = () => {
    const lines = [...new Set(templateText.split(/\r?\n/).map(line => line.trim()).filter(Boolean))];
    if (!lines.length) { window.alert('Inserisci almeno una voce nel modello.'); return; }
    if (!window.confirm(`Confermi il modello predefinito per “${category}”? Dopo la conferma non cambierà automaticamente con i nuovi preventivi; per modificarlo dovrai sbloccarlo manualmente.`)) return;
    onSaveTemplate(category, { confirmed: true, confirmedAt: new Date().toISOString(), lines });
    setUnlocked(false);
  };
  const typeLabel = (entry) => entry.type === 'quote' ? 'Preventivo' : entry.type === 'client' ? 'Cliente' : 'Voce catalogo';
  return <div className="trash-template-layout">
    <section className="surface form-card">
      <div className="form-card-heading"><span className="settings-heading-icon"><Trash2 size={19} /></span><div><h2>Cestino</h2><p>Gli elementi eliminati vengono conservati qui finché non li ripristini o li elimini definitivamente.</p></div></div>
      <div className="trash-count-row"><strong>{trash.length}</strong><span>{trash.length === 1 ? 'elemento eliminato' : 'elementi eliminati'}</span></div><div className="list-controls trash-list-controls"><label><span>Settore</span><select value={trashCategory} onChange={e => setTrashCategory(e.target.value)}><option>Tutti</option>{CATEGORIES.map(cat => <option key={cat}>{cat}</option>)}</select></label><label><span>Ordina</span><select value={trashSort} onChange={e => setTrashSort(e.target.value)}><option value="date-desc">Data: più recente</option><option value="date-asc">Data: meno recente</option><option value="name-asc">Nome: A–Z</option><option value="name-desc">Nome: Z–A</option></select></label></div>
      {trash.length === 0 ? <div className="empty-state compact-empty"><Trash2 size={24}/><strong>Il cestino è vuoto</strong><p>Preventivi, clienti e voci di catalogo che elimini compariranno qui.</p></div> : <div className="trash-list">{trash.map(entry => <div className="trash-item" key={entry.id}><div className="trash-item-copy"><strong>{entry.label}</strong><span>{typeLabel(entry)} · {entry.deletedAt ? new Date(entry.deletedAt).toLocaleString('it-IT') : 'data non disponibile'}</span></div><div className="trash-item-actions"><button type="button" className="button button-secondary button-small" onClick={() => onRestore(entry)}><RefreshCw size={14}/> Ripristina</button><button type="button" className="icon-button danger-icon" title="Elimina definitivamente" aria-label={`Elimina definitivamente ${entry.label}`} onClick={() => onDeleteForever(entry)}><Trash2 size={16}/></button></div></div>)}</div>}
    </section>
    <section className="surface form-card">
      <div className="form-card-heading"><span className="settings-heading-icon"><BookOpen size={19} /></span><div><h2>Modelli predefiniti per categoria</h2><p>Le voci vengono suggerite dai preventivi salvati, ordinate per frequenza. Dopo la tua conferma il modello non viene modificato automaticamente.</p></div></div>
      <div className="field"><label htmlFor="template-category">Categoria del modello</label><select id="template-category" value={category} onChange={event => setCategory(event.target.value)}>{CATEGORIES.map(item => <option key={item}>{item}</option>)}</select></div>
      {currentTemplate?.confirmed ? <div className="message message-info"><strong>Modello confermato e bloccato</strong><p>Ultima conferma: {currentTemplate.confirmedAt ? new Date(currentTemplate.confirmedAt).toLocaleString('it-IT') : 'data non disponibile'}. I nuovi preventivi di questa categoria useranno queste voci.</p></div> : <div className="message message-info"><strong>Modello non ancora confermato</strong><p>Controlla le voci suggerite e conferma solo quando il modello rappresenta la tua struttura abituale.</p></div>}
      <div className="template-suggestion-heading"><strong>Voci ricorrenti rilevate</strong><span>{suggestions.length} voci</span></div>
      {suggestions.length ? <ul className="template-suggestions">{suggestions.slice(0, 12).map(item => <li key={item.desc}><span>{item.desc}</span><small>{item.count} {item.count === 1 ? 'utilizzo' : 'utilizzi'}</small></li>)}</ul> : <p className="muted-note">Non ci sono ancora preventivi salvati con descrizioni in questa categoria. Puoi comunque creare un modello manualmente.</p>}
      <div className="template-editor-toolbar"><label htmlFor="template-lines">Voci del modello (una per riga)</label>{!unlocked && <button type="button" className="button button-secondary button-small" onClick={() => { if (window.confirm('Sbloccare la modifica manuale del modello predefinito? Dovrai confermarlo di nuovo per renderlo attivo.')) setUnlocked(true); }}><Pencil size={14}/> Sblocca modifica</button>}</div>
      <textarea id="template-lines" className="template-lines-editor" rows={9} value={templateText} readOnly={!unlocked} onChange={event => setTemplateText(event.target.value)} placeholder="Una descrizione di lavorazione per riga…" />
      <div className="template-actions"><button type="button" className="button button-secondary" disabled={!unlocked || !suggestions.length} onClick={applySuggestions}>Usa voci più frequenti</button><button type="button" className="button button-primary" disabled={!unlocked} onClick={saveTemplate}><ShieldCheck size={16}/> Conferma modello predefinito</button></div>
      <p className="muted-note">Il modello viene salvato nelle impostazioni del workspace esistente. Il blocco è una protezione dell’interfaccia: non è un sistema di autorizzazioni separato per ruoli o utenti.</p>
    </section>
  </div>;
}
