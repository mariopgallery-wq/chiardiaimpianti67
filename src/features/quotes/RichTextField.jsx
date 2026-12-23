import React, { useEffect, useMemo, useRef } from 'react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Italic, List, Underline } from 'lucide-react';
import { normalizeTextFormat } from '../../lib/quoteSections.js';
import { plainTextToRichHtml, richHtmlForValue, richHtmlToPlainText, sanitizeRichHtml } from '../../lib/richText.js';
import { useQuoteTextEditor } from './QuoteTextEditorContext.jsx';

const ALIGN_OPTIONS = [
  ['left', 'Allinea a sinistra', AlignLeft],
  ['center', 'Allinea al centro', AlignCenter],
  ['right', 'Allinea a destra', AlignRight],
  ['justify', 'Giustifica', AlignJustify],
];

export default function RichTextField({
  label, value = '', onChange, format, onFormatChange, multiline = false, rows = 2,
  placeholder = '', className = '', id, maxLength, disabled = false, compact = false, inputProps = {}, descriptionFormatting = false,
}) {
  const current = normalizeTextFormat(format);
  const globalEditor = useQuoteTextEditor();
  const editableRef = useRef(null);
  const richHtml = useMemo(() => richHtmlForValue(current, value), [current.richHtml, current.bulletList, value]);
  const update = patch => onFormatChange?.({ ...current, ...patch });
  const style = {
    fontSize: `${current.fontSize}px`, fontWeight: current.bold ? 700 : 400,
    fontStyle: current.italic ? 'italic' : 'normal', textDecoration: current.underline ? 'underline' : 'none',
    textAlign: current.align, lineHeight: current.lineSpacing,
  };
  const fieldId = id || `rich-field-${label?.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'text'}`;
  const Field = multiline ? 'textarea' : 'input';

  useEffect(() => {
    if (!multiline || !globalEditor || !editableRef.current) return;
    if (editableRef.current.innerHTML !== richHtml) editableRef.current.innerHTML = richHtml || '';
  }, [multiline, globalEditor, richHtml]);

  const activateEditor = () => {
    if (!globalEditor || !editableRef.current) return;
    globalEditor.registerEditor({ id: fieldId, label: label || 'Descrizione', element: editableRef.current, format: current, onFormatChange });
    globalEditor.rememberSelection();
  };

  const handleEditableInput = event => {
    const html = sanitizeRichHtml(event.currentTarget.innerHTML);
    const text = richHtmlToPlainText(html);
    if (globalEditor) {
      const nextFormat = { ...current, richHtml: html || plainTextToRichHtml(text) };
      onChange?.(text, nextFormat);
      globalEditor.registerEditor({ id: fieldId, label: label || 'Descrizione', element: event.currentTarget, format: nextFormat, onFormatChange });
    } else {
      onChange?.(text);
      onFormatChange?.({ ...current, richHtml: html || plainTextToRichHtml(text) });
    }
  };

  return <div className={`rich-text-field ${compact ? 'is-compact' : ''} ${className}`.trim()}>
    {label && <label htmlFor={fieldId}>{label}</label>}
    {(!globalEditor || !multiline) && <div className="rich-text-toolbar" role="group" aria-label={`Formattazione: ${label || 'testo'}`}>
      <label className="rich-format-size"><span>Dimensione</span><select aria-label={`Dimensione testo: ${label || 'testo'}`} value={current.fontSize} onChange={event => update({ fontSize: Number(event.target.value) })} disabled={disabled}>
        {[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32].map(size => <option key={size} value={size}>{size}px</option>)}
      </select></label>
      <button type="button" className={`rich-format-button ${current.bold ? 'is-active' : ''}`} aria-label={`Grassetto: ${label || 'testo'}`} aria-pressed={current.bold} title="Grassetto" disabled={disabled} onClick={() => update({ bold: !current.bold })}><Bold size={14}/></button>
      <button type="button" className={`rich-format-button ${current.italic ? 'is-active' : ''}`} aria-label={`Corsivo: ${label || 'testo'}`} aria-pressed={current.italic} title="Corsivo" disabled={disabled} onClick={() => update({ italic: !current.italic })}><Italic size={14}/></button>
      <button type="button" className={`rich-format-button ${current.underline ? 'is-active' : ''}`} aria-label={`Sottolineato: ${label || 'testo'}`} aria-pressed={current.underline} title="Sottolineato" disabled={disabled} onClick={() => update({ underline: !current.underline })}><Underline size={14}/></button>
      <span className="rich-format-separator" aria-hidden="true" />
      {ALIGN_OPTIONS.map(([align, title, Icon]) => <button key={align} type="button" className={`rich-format-button ${current.align === align ? 'is-active' : ''}`} aria-label={`${title}: ${label || 'testo'}`} aria-pressed={current.align === align} title={title} disabled={disabled} onClick={() => update({ align })}><Icon size={14}/></button>)}
      {descriptionFormatting && <>
        <span className="rich-format-separator" aria-hidden="true" />
        <button type="button" className={`rich-format-button ${current.bulletList ? 'is-active' : ''}`} aria-label={`Elenco puntato: ${label || 'descrizione'}`} aria-pressed={current.bulletList} title="Elenco puntato" disabled={disabled} onClick={() => update({ bulletList: !current.bulletList })}><List size={14}/></button>
        <label className="rich-format-option"><span>Interlinea</span><select aria-label={`Interlinea: ${label || 'descrizione'}`} value={current.lineSpacing} onChange={event => update({ lineSpacing: Number(event.target.value) })} disabled={disabled}>
          <option value={1}>1,0</option><option value={1.15}>1,15</option><option value={1.3}>1,3</option><option value={1.4}>1,4</option><option value={1.5}>1,5</option><option value={1.75}>1,75</option><option value={2}>2,0</option>
        </select></label>
        <label className="rich-format-option"><span>Spazio elenco</span><select aria-label={`Spazio elenco: ${label || 'descrizione'}`} value={current.listSpacing} onChange={event => update({ listSpacing: Number(event.target.value) })} disabled={disabled}>
          <option value={0}>0 px</option><option value={2}>2 px</option><option value={4}>4 px</option><option value={6}>6 px</option><option value={8}>8 px</option><option value={12}>12 px</option><option value={16}>16 px</option>
        </select></label>
      </>}
    </div>}
    {multiline && globalEditor
      ? <div ref={editableRef} id={fieldId} className="rich-text-control rich-editable" style={{ ...style, '--rich-list-spacing': `${current.listSpacing}px` }} contentEditable={!disabled} suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label || 'Testo'} data-placeholder={placeholder} onFocus={activateEditor} onMouseUp={globalEditor.rememberSelection} onKeyUp={globalEditor.rememberSelection} onInput={handleEditableInput} />
      : <Field {...inputProps} id={fieldId} className="rich-text-control" value={value ?? ''} style={style} onChange={event => onChange?.(event.target.value)} placeholder={placeholder} rows={multiline ? rows : undefined} maxLength={maxLength} disabled={disabled} />}
    {descriptionFormatting && current.bulletList && !globalEditor && <small className="rich-format-hint">Ogni riga diventa un punto elenco nell’anteprima e nella stampa.</small>}
  </div>;
}
