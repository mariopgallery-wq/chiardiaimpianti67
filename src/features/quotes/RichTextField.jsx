import React from 'react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Italic, Underline } from 'lucide-react';
import { normalizeTextFormat } from '../../lib/quoteSections.js';

const ALIGN_OPTIONS = [
  ['left', 'Allinea a sinistra', AlignLeft],
  ['center', 'Allinea al centro', AlignCenter],
  ['right', 'Allinea a destra', AlignRight],
  ['justify', 'Giustifica', AlignJustify],
];

export default function RichTextField({
  label, value = '', onChange, format, onFormatChange, multiline = false, rows = 2,
  placeholder = '', className = '', id, maxLength, disabled = false, compact = false, inputProps = {},
}) {
  const current = normalizeTextFormat(format);
  const update = patch => onFormatChange?.({ ...current, ...patch });
  const style = {
    fontSize: `${current.fontSize}px`, fontWeight: current.bold ? 700 : 400,
    fontStyle: current.italic ? 'italic' : 'normal', textDecoration: current.underline ? 'underline' : 'none',
    textAlign: current.align,
  };
  const fieldId = id || `rich-field-${label?.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'text'}`;
  const Field = multiline ? 'textarea' : 'input';

  return <div className={`rich-text-field ${compact ? 'is-compact' : ''} ${className}`.trim()}>
    {label && <label htmlFor={fieldId}>{label}</label>}
    <div className="rich-text-toolbar" role="group" aria-label={`Formattazione: ${label || 'testo'}`}>
      <label className="rich-format-size"><span>Dimensione</span><select aria-label={`Dimensione testo: ${label || 'testo'}`} value={current.fontSize} onChange={event => update({ fontSize: Number(event.target.value) })} disabled={disabled}>
        {[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32].map(size => <option key={size} value={size}>{size}px</option>)}
      </select></label>
      <button type="button" className={`rich-format-button ${current.bold ? 'is-active' : ''}`} aria-label={`Grassetto: ${label || 'testo'}`} aria-pressed={current.bold} title="Grassetto" disabled={disabled} onClick={() => update({ bold: !current.bold })}><Bold size={14}/></button>
      <button type="button" className={`rich-format-button ${current.italic ? 'is-active' : ''}`} aria-label={`Corsivo: ${label || 'testo'}`} aria-pressed={current.italic} title="Corsivo" disabled={disabled} onClick={() => update({ italic: !current.italic })}><Italic size={14}/></button>
      <button type="button" className={`rich-format-button ${current.underline ? 'is-active' : ''}`} aria-label={`Sottolineato: ${label || 'testo'}`} aria-pressed={current.underline} title="Sottolineato" disabled={disabled} onClick={() => update({ underline: !current.underline })}><Underline size={14}/></button>
      <span className="rich-format-separator" aria-hidden="true" />
      {ALIGN_OPTIONS.map(([align, title, Icon]) => <button key={align} type="button" className={`rich-format-button ${current.align === align ? 'is-active' : ''}`} aria-label={`${title}: ${label || 'testo'}`} aria-pressed={current.align === align} title={title} disabled={disabled} onClick={() => update({ align })}><Icon size={14}/></button>)}
    </div>
    <Field {...inputProps} id={fieldId} className="rich-text-control" value={value ?? ''} style={style} onChange={event => onChange?.(event.target.value)} placeholder={placeholder} rows={multiline ? rows : undefined} maxLength={maxLength} disabled={disabled} />
  </div>;
}
