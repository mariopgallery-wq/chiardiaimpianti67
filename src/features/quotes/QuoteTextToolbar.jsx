import React from 'react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Eraser, IndentDecrease, IndentIncrease, Italic, List, ListOrdered, Redo2, Underline, Undo2 } from 'lucide-react';
import { useQuoteTextEditor } from './QuoteTextEditorContext.jsx';

const ALIGN_COMMANDS = [
  ['justifyLeft', 'A sinistra', AlignLeft],
  ['justifyCenter', 'Al centro', AlignCenter],
  ['justifyRight', 'A destra', AlignRight],
  ['justifyFull', 'Giustificato', AlignJustify],
];

function sendInput(element) {
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

function selectedBlocks(root, range) {
  const blocks = [...root.querySelectorAll('div,p,li')];
  const found = blocks.filter(block => {
    try { return range ? range.intersectsNode(block) : false; } catch { return false; }
  });
  if (found.length) return [...new Set(found)];
  const node = range?.startContainer?.nodeType === 1 ? range.startContainer : range?.startContainer?.parentElement;
  const block = node?.closest?.('div,p,li');
  return block && root.contains(block) ? [block] : [root];
}

export default function QuoteTextToolbar() {
  const editor = useQuoteTextEditor();
  if (!editor) return null;
  const { active, activeRef, rememberSelection, restoreSelection, updateEditorFormat } = editor;
  const enabled = Boolean(active?.element?.isConnected);

  const run = (command, value) => {
    const current = activeRef.current;
    if (!current?.element?.isConnected) return;
    restoreSelection();
    current.element.focus({ preventScroll: true });
    try { document.execCommand(command, false, value); } catch {}
    sendInput(current.element);
    rememberSelection();
  };

  const setFontSize = event => {
    const px = Number(event.target.value);
    const current = activeRef.current;
    if (!current?.element?.isConnected || !Number.isFinite(px)) return;
    const restored = restoreSelection();
    const selection = document.getSelection();
    if (restored && selection?.rangeCount && !selection.isCollapsed) {
      const range = selection.getRangeAt(0);
      const span = document.createElement('span');
      span.style.fontSize = px + 'px';
      try {
        span.append(range.extractContents());
        range.insertNode(span);
        range.selectNodeContents(span);
        selection.removeAllRanges();
        selection.addRange(range);
        sendInput(current.element);
      } catch {
        updateEditorFormat({ fontSize: px });
      }
    } else updateEditorFormat({ fontSize: px });
    rememberSelection();
  };

  const applyParagraphStyle = (property, value) => {
    const current = activeRef.current;
    if (!current?.element?.isConnected) return;
    restoreSelection();
    const selection = document.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    for (const block of selectedBlocks(current.element, range)) block.style[property] = value;
    sendInput(current.element);
    rememberSelection();
  };

  const updateLineSpacing = event => {
    updateEditorFormat({ lineSpacing: Number(event.target.value) });
  };

  const updateBlockSpacing = event => {
    const spacing = Number(event.target.value) || 0;
    applyParagraphStyle('marginBottom', spacing + 'px');
  };

  return <section className="quote-word-toolbar" aria-label="Formattazione del testo">
    <div className="quote-word-toolbar-heading"><div><strong>Formattazione testo</strong><span>{enabled ? 'Campo attivo: ' + active.label : 'Seleziona un campo descrittivo per formattare il testo'}</span></div><span className="quote-word-toolbar-badge">EDITOR TESTO</span></div>
    <div className="quote-word-toolbar-controls" role="toolbar" aria-label="Strumenti di formattazione del preventivo">
      <label className="quote-word-size"><span>Dimensione</span><select aria-label="Dimensione carattere" value={active?.format?.fontSize || 11} disabled={!enabled} onMouseDown={rememberSelection} onChange={setFontSize}>{[8,9,10,11,12,14,16,18,20,24,28,32].map(size => <option key={size} value={size}>{size} px</option>)}</select></label>
      <span className="quote-word-separator" />
      <button type="button" className="quote-word-button" title="Grassetto" aria-label="Grassetto" disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run('bold')}><Bold size={16}/></button>
      <button type="button" className="quote-word-button" title="Corsivo" aria-label="Corsivo" disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run('italic')}><Italic size={16}/></button>
      <button type="button" className="quote-word-button" title="Sottolineato" aria-label="Sottolineato" disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run('underline')}><Underline size={16}/></button>
      <button type="button" className="quote-word-button" title="Rimuovi formattazione" aria-label="Rimuovi formattazione" disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run('removeFormat')}><Eraser size={16}/></button>
      <span className="quote-word-separator" />
      {ALIGN_COMMANDS.map(([command, label, Icon]) => <button key={command} type="button" className="quote-word-button" title={label} aria-label={label} disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run(command)}><Icon size={16}/></button>)}
      <span className="quote-word-separator" />
      <button type="button" className="quote-word-button" title="Elenco puntato" aria-label="Elenco puntato" disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run('insertUnorderedList')}><List size={16}/></button>
      <button type="button" className="quote-word-button" title="Elenco numerato" aria-label="Elenco numerato" disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run('insertOrderedList')}><ListOrdered size={16}/></button>
      <button type="button" className="quote-word-button" title="Riduci rientro" aria-label="Riduci rientro" disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run('outdent')}><IndentDecrease size={16}/></button>
      <button type="button" className="quote-word-button" title="Aumenta rientro" aria-label="Aumenta rientro" disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run('indent')}><IndentIncrease size={16}/></button>
      <span className="quote-word-separator" />
      <label className="quote-word-size"><span>Interlinea</span><select aria-label="Interlinea" value={active?.format?.lineSpacing || 1.4} disabled={!enabled} onChange={updateLineSpacing}><option value={1}>1,0</option><option value={1.15}>1,15</option><option value={1.3}>1,3</option><option value={1.4}>1,4</option><option value={1.5}>1,5</option><option value={1.75}>1,75</option><option value={2}>2,0</option></select></label>
      <label className="quote-word-size"><span>Spazio dopo riga / punto</span><select aria-label="Spazio dopo riga o punto elenco" disabled={!enabled} onMouseDown={rememberSelection} onChange={updateBlockSpacing}><option value={0}>Nessuno</option><option value={2}>2 px</option><option value={4}>4 px</option><option value={6}>6 px</option><option value={8}>8 px</option><option value={12}>12 px</option><option value={16}>16 px</option></select></label>
      <span className="quote-word-separator" />
      <button type="button" className="quote-word-button" title="Annulla" aria-label="Annulla" disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run('undo')}><Undo2 size={16}/></button>
      <button type="button" className="quote-word-button" title="Ripristina" aria-label="Ripristina" disabled={!enabled} onMouseDown={event => event.preventDefault()} onClick={() => run('redo')}><Redo2 size={16}/></button>
    </div>
    <p className="quote-word-toolbar-note">Elenchi e formattazione si applicano ai righi selezionati; puoi tenere righe normali e punti elenco nello stesso campo.</p>
  </section>;
}
