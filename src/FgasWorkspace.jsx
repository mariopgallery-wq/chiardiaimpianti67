import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { assertImageDimensions, assertSafeImageFile, assertSafePlanImageFile, assertFileSize, safeImageDataUrl, FILE_LIMITS } from './lib/security.js';
import { calculateOtsuThreshold, thresholdRgbaPixels } from './lib/planDigitizer.js';
import './fgas.css';
import { recognizeDeclarationFile } from './lib/declarationImport.js';

pdfjsLib.GlobalWorkerOptions.workerPort = new Worker(pdfWorkerUrl, { type: 'module' });

const EMPTY_FORM = () => ({
  docNo: '', issueDate: '', client: '', taxId: '', address: '', owner: '', ownerTaxId: '',
  cadastral: '', building: '', plant: '', intervention: '', otherIntervention: '',
  standards: '', assertions: [], attachments: [], optionalAttachments: '',
  clientDate: '', materials: '', planImage: '', planOriginalImage: '', planName: '', planWidth: 0, planHeight: 0, planThreshold: 128, planDisplayOriginal: false,
  strokes: [], markers: [], annotations: [], signatures: { technical: '', declarant: '', customer: '' },
});

const ASSERTIONS = [
  ['standard', 'seguito la norma tecnica applicabile all’impiego indicata per l’intervento'],
  ['materials', 'installato componenti e materiali adatti al luogo di installazione (artt. 5 e 6 D.M. n. 37/2008)'],
  ['tested', 'controllato l’impianto ai fini della sicurezza e della funzionalità con esito positivo, eseguendo le verifiche richieste'],
  ['compatible', 'verificato la compatibilità tecnica con l’impianto preesistente, nei casi di rifacimento parziale'],
];

const ATTACHMENTS = [
  ['materials', 'Relazione con tipologie dei materiali utilizzati'],
  ['diagram', 'Schema di impianto realizzato'],
  ['previous', 'Riferimento a dichiarazioni di conformità precedenti o parziali già esistenti'],
  ['certificate', 'Copia del certificato di riconoscimento dei requisiti tecnico-professionali'],
];

const LEGEND = [
  'Come esempio nel caso di impianti a gas, con “altro” si può intendere la sostituzione di un apparecchio installato in modo fisso.',
  'Indicare: nome, cognome, qualifica e, quando ne ricorra l’obbligo ai sensi dell’articolo 5, comma 2, estremi di iscrizione nel relativo Albo professionale, del tecnico che ha redatto il progetto.',
  'Citare la o le norme tecniche e di legge, distinguendo tra quelle riferite alla progettazione, all’esecuzione e alle verifiche.',
  'Qualora l’impianto eseguito su progetto sia variato in opera, il progetto presentato alla fine dei lavori deve comprendere le varianti realizzate in corso d’opera. Fa parte del progetto la citazione della pratica prevenzione incendi (ove richiesta).',
  'La relazione deve contenere, per i prodotti soggetti a norme, la dichiarazione di rispondenza alla stesse completata, ove esistente, con riferimenti a marchi, certificati di prova, ecc. rilasciati da istituti autorizzati. Per gli altri prodotti (da elencare) il firmatario deve dichiarare che trattasi di materiali, prodotti e componenti conformi a quanto previsto dagli articoli 5 e 6. La relazione deve dichiarare l’idoneità rispetto all’ambiente di installazione. Quando rilevante ai fini del buon funzionamento dell’impianto, si devono fornire indicazioni sul numero e caratteristiche degli apparecchi installati od installabili (ad esempio per il gas: 1) numero, tipo e potenza degli apparecchi; 2) caratteristiche dei componenti il sistema di ventilazione dei locali; 3) caratteristiche del sistema di scarico dei prodotti della combustione: 4) indicazioni sul collegamento elettrico degli apparecchi, ove previsto).',
  'Per schema dell’impianto realizzato si intende la descrizione dell’opera come eseguita (si fa semplice rinvio al progetto quando questo è stato redatto da un professionista abilitato e non sono state apportate varianti in corso d’opera). Nel caso di trasformazione, ampliamento e manutenzione straordinaria, l’intervento deve essere inquadrato, se possibile, nello schema dell’impianto preesistente. Lo schema citerà la pratica prevenzione incendi (ove richiesto).',
  'I riferimenti sono costituiti dal nome dell’impresa esecutrice e dalla data della dichiarazione. Per gli impianti o parti di impianti costruiti prima dell’entrata in vigore del presente decreto, il riferimento a dichiarazioni di conformità può essere sostituito dal rinvio a dichiarazioni di rispondenza (art. 7, comma 6). Nel caso che parte dell’impianto sia predisposto da altra impresa (ad esempio ventilazione e scarico fumi negli impianti a gas), la dichiarazione deve riportare gli analoghi riferimenti per dette parti.',
  'Esempio: eventuali certificati dei risultati delle verifiche eseguite sull’impianto prima della messa in esercizio o trattamenti per pulizia, disinfezione, ecc.',
  'Al termine dei lavori l’impresa installatrice è tenuta a rilasciare al committente la dichiarazione di conformità degli impianti nel rispetto delle norme di cui all’art. 7. Il committente o il proprietario è tenuto ad affidare i lavori di installazione, di trasformazione, di ampliamento e di manutenzione degli impianti di cui all’art. 1 ad imprese abilitate ai sensi dell’art. 3.',
];

const clamp = (value) => Math.max(0, Math.min(1, Number(value) || 0));
const safeText = (value) => String(value || '').slice(0, 10000);

function normalizeForm(source = {}) {
  const defaults = EMPTY_FORM();
  const signatures = Object.fromEntries(Object.keys(defaults.signatures).map((key) => [
    key, safeImageDataUrl(source.signatures?.[key], FILE_LIMITS.storedImageBytes),
  ]));
  const strokes = Array.isArray(source.strokes) ? source.strokes.slice(-100).map((stroke) => ({
    id: String(stroke.id || ''),
    kind: ['straight', 'dashed', 'curve'].includes(stroke.kind) ? stroke.kind : (stroke.dashed === true ? 'dashed' : 'curve'),
    dashed: stroke.dashed === true || stroke.kind === 'dashed',
    points: Array.isArray(stroke.points) ? stroke.points.slice(0, 1600).map((point) => ({ x: clamp(point.x), y: clamp(point.y) })) : [],
  })).filter((stroke) => stroke.points.length > 1) : [];
  const markers = Array.isArray(source.markers) ? source.markers.slice(-100).map((marker) => ({
    id: String(marker.id || ''),
    kind: marker.kind === 'outdoor' ? 'outdoor' : 'indoor',
    x: clamp(marker.x), y: clamp(marker.y),
    width: Math.max(0.012, Math.min(0.35, Number(marker.width) || (marker.kind === 'outdoor' ? 0.075 : 0.10))),
    height: Math.max(0.012, Math.min(0.35, Number(marker.height) || (marker.kind === 'outdoor' ? 0.11 : 0.055))),
    rotation: Math.max(-180, Math.min(180, Number(marker.rotation) || 0)),
    label: String(marker.label || (marker.kind === 'outdoor' ? 'UE' : 'UI')).slice(0,40),
  })) : [];
  const annotations = Array.isArray(source.annotations) ? source.annotations.slice(-100).map((item) => ({
    id: String(item.id || ''),
    x: clamp(item.x), y: clamp(item.y),
    text: safeText(item.text).slice(0, 500),
    fontSize: Math.max(8, Math.min(48, Number(item.fontSize) || 16)),
    rotation: Math.max(-180, Math.min(180, Number(item.rotation) || 0)),
  })).filter((item) => item.text) : [];
  return {
    ...defaults, ...source,
    docNo: safeText(source.docNo), issueDate: safeText(source.issueDate), client: safeText(source.client),
    taxId: safeText(source.taxId), address: safeText(source.address), owner: safeText(source.owner),
    ownerTaxId: safeText(source.ownerTaxId), cadastral: safeText(source.cadastral),
    building: safeText(source.building), plant: safeText(source.plant), intervention: safeText(source.intervention),
    otherIntervention: safeText(source.otherIntervention), standards: safeText(source.standards),
    optionalAttachments: safeText(source.optionalAttachments), clientDate: safeText(source.clientDate),
    materials: safeText(source.materials), planName: safeText(source.planName),
    planImage: safeImageDataUrl(source.planImage, FILE_LIMITS.storedImageBytes),
    planOriginalImage: safeImageDataUrl(source.planOriginalImage, FILE_LIMITS.storedImageBytes),
    planWidth: Math.max(0, Math.min(5000, Number(source.planWidth) || 0)),
    planHeight: Math.max(0, Math.min(5000, Number(source.planHeight) || 0)),
    planThreshold: Math.max(0, Math.min(255, Number.isFinite(Number(source.planThreshold)) ? Math.round(Number(source.planThreshold)) : 128)),
    planDisplayOriginal: source.planDisplayOriginal === true,
    assertions: Array.isArray(source.assertions) ? source.assertions.filter((item) => ASSERTIONS.some(([key]) => key === item)) : [],
    attachments: Array.isArray(source.attachments) ? source.attachments.filter((item) => ATTACHMENTS.some(([key]) => key === item)) : [],
    strokes, markers, annotations, signatures,
  };
}

function displayDate(value) {
  if (!value) return '____ / ____ / ________';
  const parts = String(value).split('-');
  return parts.length === 3 ? parts[2] + '/' + parts[1] + '/' + parts[0] : value;
}

function dateValue(value) {
  return value ? <>{displayDate(value)}</> : <span className="fgas-muted">____ / ____ / ________</span>;
}

function FieldLine({ label, value, placeholder }) {
  return <div className="fgas-fieldline"><strong>{label}</strong><span>{value || <i>{placeholder || ' '}</i>}</span></div>;
}

function FgasHeader({ data, page, total }) {
  return <header className="fgas-page-header">
    <div className="fgas-company-box">
      <img src="./logo-chiaradia.png" alt="Logo Chiaradia Impianti" />
      <strong>CHIARADIA IMPIANTI</strong>
      <span>di Filippo Chiaradia</span>
      <small>Via delle Cave, 9 · Contrada Graviglione<br />70024 Gravina in Puglia (BA)</small>
      <small>P. IVA 08623720722 · Tel. 339 5046509</small>
      <small>C.C.I.A.A. Bari · REA 649988</small>
    </div>
    <div className="fgas-title-box">
      <h1>DICHIARAZIONE DI CONFORMITÀ</h1>
      <h2>DELL’IMPIANTO ALLA REGOLA D’ARTE</h2>
      <p>Rilasciata al committente dall’impresa installatrice</p>
      <small>D.M. 19 maggio 2010 e D.M. 22 gennaio 2008, n. 37 e successive modifiche<br />(Allegato I di cui all’art. 7)</small>
      <strong>N° {data.docNo || '________'} del {dateValue(data.issueDate)}</strong>
    </div>
    <span className="fgas-page-index">{page} / {total}</span>
  </header>;
}

function Check({ checked }) {
  return <span className="fgas-check">{checked ? '✓' : ''}</span>;
}

function SignatureLine({ label, image }) {
  return <div className="fgas-signature-cell"><strong>{label}</strong><div className="fgas-signature-slot">{image && <img src={image} alt={'Firma ' + label} />}</div><small>(timbro e firma)</small></div>;
}

function PageSection({ children }) {
  return <h3 className="fgas-section-title">{children}</h3>;
}

function strokePath(stroke, width, height) {
  const points = stroke.points || [];
  if (stroke.kind === 'curve' && points.length > 2) {
    const point = value => `${(value.x * width).toFixed(1)} ${(value.y * height).toFixed(1)}`;
    let path = `M ${point(points[0])}`;
    for (let index = 1; index < points.length - 1; index += 1) {
      const current = points[index];
      const next = points[index + 1];
      const midpoint = { x: (current.x + next.x) / 2, y: (current.y + next.y) / 2 };
      path += ` Q ${point(current)} ${point(midpoint)}`;
    }
    return `${path} L ${point(points.at(-1))}`;
  }
  return points.map((point, index) => {
    const command = index === 0 ? 'M' : 'L';
    return command + ' ' + (point.x * width).toFixed(1) + ' ' + (point.y * height).toFixed(1);
  }).join(' ');
}

function PlanDiagram({ data, editable = false, drawing, displayImage, tool, selectedId, zoom, pan, onStart, onMove, onFinish, onPlace, onSelect, onPan, onZoom }) {
  const width = Math.max(1, data.planWidth || 1200);
  const height = Math.max(1, data.planHeight || 900);
  const isReady = Boolean(data.planImage && data.planWidth && data.planHeight);
  return <div className={'fgas-plan-wrap' + (editable ? ' is-editable' : '')}>
    {isReady ? <svg className="fgas-plan-svg" viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label="Planimetria annotata" onPointerMove={onMove} onPointerUp={onFinish} onPointerCancel={onFinish}>
      <g transform={`translate(${pan.x} ${pan.y}) translate(${width/2} ${height/2}) scale(${zoom}) translate(${-width/2} ${-height/2})`}>
      <image href={displayImage || data.planImage} x="0" y="0" width={width} height={height} preserveAspectRatio="none" />
      {editable && <rect className={'fgas-plan-hit-area' + (tool === 'eraser' ? ' is-eraser' : '')} x="0" y="0" width={width} height={height} onPointerDown={onStart} onClick={onPlace} />}
      {data.strokes.map((stroke) => <path key={stroke.id} data-plan-id={stroke.id} d={strokePath(stroke, width, height)} fill="none" stroke={selectedId === stroke.id ? '#155eef' : '#ef393b'} strokeWidth={Math.max(4, width * .0045)} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={stroke.dashed ? Math.max(12, width * .012) + ' ' + Math.max(8, width * .009) : undefined} onPointerDown={editable ? (event) => onSelect(event, stroke.id, 'stroke') : undefined} />)}
      {drawing && <path d={strokePath(drawing, width, height)} fill="none" stroke="#ef393b" strokeWidth={Math.max(4, width * .0045)} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={drawing.dashed ? Math.max(12, width * .012) + ' ' + Math.max(8, width * .009) : undefined} pointerEvents="none" />}
      {data.markers.map((marker) => {
        const x = marker.x * width; const y = marker.y * height;
        const boxW = (marker.width || (marker.kind === 'outdoor' ? .075 : .10)) * width;
        const boxH = (marker.height || (marker.kind === 'outdoor' ? .11 : .055)) * height;
        const label = marker.label || (marker.kind === 'outdoor' ? 'UE' : 'UI');
        return <g key={marker.id} className={'fgas-plan-marker' + (selectedId === marker.id ? ' is-selected' : '')} data-plan-id={marker.id} data-plan-type="marker" transform={`translate(${x} ${y}) rotate(${marker.rotation || 0})`} onPointerDown={editable ? (event) => onSelect(event, marker.id, 'marker') : undefined}>
          <rect x={-boxW/2} y={-boxH/2} width={boxW} height={boxH} rx={2} fill="#ef393b" fillOpacity=".08" stroke="#ef393b" strokeWidth={Math.max(4, width * .003)} />
          <text x="0" y={Math.max(7, boxH*.16)} textAnchor="middle" fill="#d71920" fontSize={Math.max(20, Math.min(boxH*.55,width*.035))} fontWeight="800">{label}</text>
          {editable && selectedId === marker.id && <rect data-plan-handle="resize" x={boxW/2-12} y={boxH/2-12} width="24" height="24" fill="#fff" stroke="#155eef" strokeWidth="5" onPointerDown={(event) => onSelect(event, marker.id, 'resize')} />}
        </g>;
      })}
      {(data.annotations || []).map((item) => <g key={item.id} data-plan-id={item.id} data-plan-type="annotation" className={selectedId === item.id ? 'fgas-plan-text is-selected' : 'fgas-plan-text'} transform={`translate(${item.x*width} ${item.y*height}) rotate(${item.rotation || 0})`} onPointerDown={editable ? (event) => onSelect(event, item.id, 'annotation') : undefined}>
        <text x="0" y="0" fill="#b51f28" fontSize={item.fontSize || 16} fontWeight="600">{item.text}</text>
        {editable && selectedId === item.id && <><rect x="-5" y={-item.fontSize-5} width={Math.max(70,item.text.length*(item.fontSize||16)*.62)} height={(item.fontSize||16)+12} fill="none" stroke="#155eef" strokeDasharray="8 5" strokeWidth="3" /><rect data-plan-handle="resize-text" x={Math.max(65,item.text.length*(item.fontSize||16)*.62)-5} y="-12" width="18" height="18" fill="#fff" stroke="#155eef" strokeWidth="4" onPointerDown={(event) => onSelect(event, item.id, 'resize-text')} /></>}
      </g>)}
      </g>
    </svg> : <div className="fgas-plan-placeholder"><strong>La planimetria apparirà qui</strong><span>Carica un’immagine oppure un PDF: viene usata l’ultima pagina.</span></div>}
  </div>;
}

function PlanToolbar({ data, tool, onToolChange, canUndo, canRedo, onUndo, onRedo, onClear, onRestore, onShowOriginal, onShowScanned, onZoom, onDelete, onRotate, hasSelection }) {
  const tools = [
    ['select', 'Seleziona / sposta'], ['hand', 'Mano · sposta visuale'], ['zoom-in', 'Zoom +'], ['zoom-out', 'Zoom −'],
    ['text', 'Casella di testo'], ['curve', 'Curva / mano libera'], ['straight', 'Linea retta'], ['dashed', 'Linea tratteggiata'], ['eraser', 'Gomma'],
    ['indoor', 'Unità interna'], ['outdoor', 'Unità esterna'],
  ];
  return <aside className="fgas-plan-toolbar" role="toolbar" aria-label="Strumenti planimetria">
    <strong>Strumenti</strong>
    {tools.map(([key, label]) => <button key={key} type="button" className={tool === key ? 'selected' : ''} aria-pressed={tool === key} disabled={!data.planImage} onClick={() => key === 'zoom-in' ? onZoom(1) : key === 'zoom-out' ? onZoom(-1) : onToolChange(key)}>{label}</button>)}
    <div className="fgas-toolbar-divider" />
    <button type="button" onClick={() => onZoom(1)} disabled={!data.planImage}>Aumenta zoom</button>
    <button type="button" onClick={() => onZoom(-1)} disabled={!data.planImage}>Riduci zoom</button>
    <button type="button" onClick={() => onZoom(0)} disabled={!data.planImage}>Zoom predefinito</button>
    <button type="button" onClick={() => onRotate(-15)} disabled={!hasSelection}>Ruota −15°</button>
    <button type="button" onClick={() => onRotate(15)} disabled={!hasSelection}>Ruota +15°</button>
    <button type="button" onClick={onDelete} disabled={!hasSelection}>Elimina selezionato</button>
    <div className="fgas-toolbar-divider" />
    <button type="button" className={data.planDisplayOriginal ? 'selected' : ''} aria-pressed={data.planDisplayOriginal} disabled={!data.planOriginalImage} onClick={onShowOriginal}>Foto originale</button>
    <button type="button" className={!data.planDisplayOriginal ? 'selected' : ''} aria-pressed={!data.planDisplayOriginal} disabled={!data.planImage} onClick={onShowScanned}>Bianco e nero</button>
    <div className="fgas-toolbar-divider" />
    <button type="button" disabled={!canUndo} onClick={onUndo}>Annulla</button>
    <button type="button" disabled={!canRedo} onClick={onRedo}>Ripeti</button>
    <button type="button" disabled={!data.strokes.length && !data.markers.length && !(data.annotations || []).length} onClick={onClear}>Cancella tracciati</button>
    <button type="button" disabled={!data.planOriginalImage && !data.strokes.length && !data.markers.length} onClick={onRestore}>Ripristina originale</button>
  </aside>;
}

function FgasPages({ data, scale = 1, editable, drawing, tool, selectedPlanId, planZoom, planPan, onToolChange, canUndo, canRedo, onUndo, onRedo, onClear, onRestore, onShowOriginal, onShowScanned, onZoom, onDelete, onRotate, hasSelection, onStart, onMove, onFinish, onPlace, onSelect }) {
  return <div className="fgas-preview-scale" style={{ width: (794 * scale) + 'px', height: (1123 * 4 + 42) * scale + 'px' }}>
    <div className="fgas-document" id="fgas-document" style={{ transform: 'scale(' + scale + ')' }}>
      <article className="fgas-page">
        <FgasHeader data={data} page={1} total={4} />
        <PageSection>Dati dell’impresa esecutrice</PageSection>
        <p className="fgas-body">Il sottoscritto <b>Chiaradia Filippo</b>, titolare e legale rappresentante dell’impresa <b>CHIARADIA IMPIANTI di Chiaradia Filippo</b>, operante nel settore degli impianti di climatizzazione, con sede in via delle Cave n. 9, Contrada Graviglione, 70024 Gravina in Puglia (BA), telefono 339 5046509, partita IVA 08623720722.</p>
        <p className="fgas-body fgas-small">Iscritta nel registro delle imprese (D.P.R. 7/12/1995, n. 581) della Camera C.C.I.A.A. di Bari, REA n. 649988. Riconoscimento dei requisiti tecnico-professionali: n. 001-2013 del 16/09/2013.</p>
        <PageSection>Intervento e committente</PageSection>
        <FieldLine label="Descrizione schematica dell’impianto" value={data.plant} />
        <div className="fgas-choice-row"><b>Inteso come:</b>{['nuovo impianto', 'trasformazione', 'ampliamento', 'manutenzione straordinaria'].map((item) => <span key={item}><Check checked={data.intervention === item} />{item}</span>)}</div>
        {data.intervention === 'altro' && <FieldLine label="Altro intervento" value={data.otherIntervention} />}
        <FieldLine label="Commissionato da" value={data.client} placeholder="nome / ragione sociale" />
        <FieldLine label="Codice fiscale / P. IVA" value={data.taxId} />
        <FieldLine label="Ubicazione dell’impianto" value={data.address} placeholder="indirizzo, CAP, Comune e provincia" />
        <FieldLine label="Proprietario (se diverso)" value={data.owner} />
        {data.owner && <FieldLine label="Codice fiscale proprietario" value={data.ownerTaxId} />}
        <FieldLine label="Riferimenti catastali" value={data.cadastral} placeholder="foglio, particella, subalterno" />
        <div className="fgas-choice-row"><b>Edificio adibito a uso:</b>{['industriale', 'civile', 'commercio', 'altri usi'].map((item) => <span key={item}><Check checked={data.building === item} />{item}</span>)}</div>
        <PageSection>Dichiara</PageSection>
        <p className="fgas-body fgas-small">Sotto la propria personale responsabilità, che l’impianto è stato realizzato a regola d’arte, secondo quanto previsto dall’art. 6, tenuto conto delle condizioni di esercizio e degli usi a cui è destinato l’edificio, avendo in particolare:</p>
        <ul className="fgas-check-list">{ASSERTIONS.map(([key, text]) => <li key={key}><Check checked={data.assertions.includes(key)} /><span>{text}{key === 'standard' && data.standards ? ': ' + data.standards : ''}.</span></li>)}</ul>
        <p className="fgas-body fgas-small"><b>Norme indicate nel modello:</b> UNI 378-3/4 · UNI 378-4 · UNI 6 del D.M. n. 37/2008. Verifica e aggiorna le norme applicabili al lavoro svolto.</p>
        <div className="fgas-page-footer">Dichiarazione di conformità F-Gas · {data.docNo || 'Numero documento'}</div>
      </article>
      <article className="fgas-page fgas-appendix-page">
        <FgasHeader data={data} page={2} total={4} />
        <PageSection>Allegati obbligatori</PageSection>
        <ul className="fgas-check-list fgas-attachments">{ATTACHMENTS.map(([key, text]) => <li key={key}><Check checked={data.attachments.includes(key)} /><span>{text}</span></li>)}</ul>
        <div className="fgas-appendix-fields">
          <div><PageSection>Allegati facoltativi</PageSection><FieldLine label="Documenti allegati" value={data.optionalAttachments} placeholder="indicare eventuali certificati o verifiche" /></div>
          <div><PageSection>Relazione e materiali utilizzati</PageSection><div className="fgas-material-box">{data.materials || <span className="fgas-muted">Marca, modello, quantità e descrizione dei materiali utilizzati.</span>}</div></div>
        </div>
        <PageSection>Dichiara e declina</PageSection>
        <p className="fgas-body">Declina ogni responsabilità per sinistri a persone o a cose derivanti da manomissione dell’impianto da parte di terzi ovvero da carenze di manutenzione o riparazione.</p>
        <p className="fgas-notice"><b>AVVERTENZE PER IL COMMITTENTE:</b> responsabilità del committente o del proprietario, art. 8.</p>
        <div className="fgas-date-row"><span>Data di rilascio: {dateValue(data.issueDate)}</span><span>Data firma committente: {dateValue(data.clientDate)}</span></div>
        <div className="fgas-signature-grid">
          <SignatureLine label="Il responsabile tecnico" image={data.signatures.technical} />
          <SignatureLine label="Il dichiarante" image={data.signatures.declarant} />
          <SignatureLine label="Il committente" image={data.signatures.customer} />
        </div>
        <div className="fgas-page-footer">Pagina 2 / 4 · Firma e timbro · La firma del committente conferma la ricezione del documento</div>
      </article>
      <article className="fgas-page fgas-legal-page">
        <FgasHeader data={data} page={3} total={4} />
        <section className="fgas-legal-content"><h2>LEGENDA E AVVERTENZE</h2>{LEGEND.map((text, index) => <p key={index}><b>{index + 1})</b><span>{text}</span></p>)}</section>
        <div className="fgas-page-footer">Pagina 3 / 4 · Note al modello di dichiarazione</div>
      </article>
      <article className="fgas-page fgas-plan-page">
        <FgasHeader data={data} page={4} total={4} />
        <div className="fgas-plan-heading"><div><strong>SCHEMA IMPIANTO E MATERIALI UTILIZZATI</strong><span>Schema realizzato · percorso frigorifero e posizionamento delle unità</span></div><b>F-GAS</b></div>
        <div className="fgas-plan-editor-layout">
          <PlanDiagram data={data} editable={editable} drawing={drawing} displayImage={data.planDisplayOriginal ? data.planOriginalImage : data.planImage} tool={tool} selectedId={selectedPlanId} zoom={planZoom} pan={planPan} onStart={onStart} onMove={onMove} onFinish={onFinish} onPlace={onPlace} onSelect={onSelect} />
          {editable && <PlanToolbar data={data} tool={tool} onToolChange={onToolChange} canUndo={canUndo} canRedo={canRedo} onUndo={onUndo} onRedo={onRedo} onClear={onClear} onRestore={onRestore} onShowOriginal={onShowOriginal} onShowScanned={onShowScanned} onZoom={onZoom} onDelete={onDelete} onRotate={onRotate} hasSelection={hasSelection} />}
        </div>
        <div className="fgas-plan-materials"><strong>Linea tubazione frigorifera e materiali</strong><p>{data.materials || 'Descrivere tubazioni, isolamento, diametri e materiali impiegati.'}</p></div>
        <div className="fgas-plan-legend"><span><i className="fgas-legend-solid" /> Tracciato tubazione</span><span><i className="fgas-legend-dashed" /> Tracciato in tratteggio</span><span><i className="fgas-legend-unit" /> Unità interne / esterne</span></div>
        <div className="fgas-page-footer">Pagina 4 / 4 · Schema impianto · {data.docNo || 'Numero documento'}</div>
      </article>
    </div>
  </div>;
}

function fileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossibile leggere il file selezionato.'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

function imageBytes(dataUrl) {
  return Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * .75);
}

function resizeWhiteCanvas(source, factor = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * factor));
  canvas.height = Math.max(1, Math.round(source.height * factor));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Il browser non può elaborare questa immagine.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function digitizeCanvas(canvas, requestedThreshold = null) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Impossibile elaborare i pixel della planimetria.');
  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  const histogram = new Uint32Array(256);
  for (let index = 0; index < imageData.data.length; index += 4) {
    const gray = Math.round(imageData.data[index] * .299 + imageData.data[index + 1] * .587 + imageData.data[index + 2] * .114);
    histogram[gray] += 1;
  }
  const threshold = requestedThreshold === null ? calculateOtsuThreshold(histogram) : Math.max(0, Math.min(255, Math.round(Number(requestedThreshold) || 0)));
  thresholdRgbaPixels(imageData.data, threshold);
  context.putImageData(imageData, 0, 0);
  return threshold;
}

function canvasToPlanVariants(sourceCanvas, requestedThreshold = null) {
  const maxBytes = FILE_LIMITS.storedImageBytes;
  const factor = Math.min(1, 1600 / sourceCanvas.width, 2100 / sourceCanvas.height);
  let originalCanvas = resizeWhiteCanvas(sourceCanvas, factor);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const scanCanvas = resizeWhiteCanvas(originalCanvas);
    const threshold = digitizeCanvas(scanCanvas, requestedThreshold);
    const quality = Math.max(.5, .86 - attempt * .05);
    const originalImage = originalCanvas.toDataURL('image/jpeg', quality);
    const image = scanCanvas.toDataURL('image/jpeg', quality);
    if (imageBytes(originalImage) <= maxBytes && imageBytes(image) <= maxBytes) {
      return { image, originalImage, width: originalCanvas.width, height: originalCanvas.height, threshold };
    }
    originalCanvas = resizeWhiteCanvas(originalCanvas, .82);
  }
  throw new Error('La foto è troppo grande per digitalizzarla. Scegli un’immagine più leggera.');
}

async function canvasFromImageUrl(url) {
  const image = await new Promise((resolve, reject) => {
    const element = new Image();
    element.onerror = () => reject(new Error('L’immagine della planimetria non è valida.'));
    element.onload = () => resolve(element);
    element.src = url;
  });
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Il browser non può elaborare questa immagine.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0);
  return canvas;
}

async function canvasFromImageFile(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Il browser non può elaborare questa immagine.');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0);
      bitmap.close?.();
      return canvas;
    } catch (error) {
      if (/heic|heif/i.test(`${file.type} ${file.name}`)) throw new Error('Questo browser non riesce a leggere HEIC/HEIF. Esporta la foto in JPEG e riprova.');
    }
  }
  return canvasFromImageUrl(await fileAsDataUrl(file));
}

async function preparePlan(file) {
  assertFileSize(file, FILE_LIMITS.quoteDocumentBytes, 'Planimetria');
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    const loading = pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    const pdf = await loading.promise;
    const pageNumber = pdf.numPages;
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2.2, 1900 / viewport.width, 2400 / viewport.height);
    const renderViewport = page.getViewport({ scale: Math.max(.5, scale) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(renderViewport.width); canvas.height = Math.round(renderViewport.height);
    assertImageDimensions(canvas.width, canvas.height, FILE_LIMITS.imagePixels, 'Planimetria');
    await page.render({ canvas, canvasContext: canvas.getContext('2d') }).promise;
    return { ...canvasToPlanVariants(canvas), name: file.name + ' · pagina ' + pageNumber };
  }
  assertSafePlanImageFile(file, FILE_LIMITS.quoteDocumentBytes, 'Planimetria');
  const canvas = await canvasFromImageFile(file);
  assertImageDimensions(canvas.width, canvas.height, FILE_LIMITS.imagePixels, 'Planimetria');
  return { ...canvasToPlanVariants(canvas), name: file.name };
}

async function prepareSignature(file) {
  assertSafeImageFile(file, FILE_LIMITS.signatureBytes, 'Firma');
  const image = await fileAsDataUrl(file);
  if (!safeImageDataUrl(image, FILE_LIMITS.storedImageBytes)) throw new Error('La firma è troppo grande. Usa un’immagine più leggera.');
  return image;
}

export default function FgasWorkspace({ records = [], onChange, notify }) {
  const [mode, setMode] = useState('archive');
  const [activeId, setActiveId] = useState(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [scale, setScale] = useState(.7);
  const [status, setStatus] = useState('Compila i campi e controlla l’anteprima aggiornata.');
  const [busy, setBusy] = useState(false);
  const [tool, setTool] = useState('select');
  const [selectedPlanId, setSelectedPlanId] = useState(null);
  const [planZoom, setPlanZoom] = useState(1);
  const [planPan, setPlanPan] = useState({ x: 0, y: 0 });
  const interactionRef = useRef(null);
  const [drawing, setDrawing] = useState(null);
  const [planUndoStack, setPlanUndoStack] = useState([]);
  const [planRedoStack, setPlanRedoStack] = useState([]);
  const [thresholdDraft, setThresholdDraft] = useState(128);
  const viewportRef = useRef(null);
  const signatureRefs = useRef({});
  const declarationImportRef = useRef(null);
  const active = records.find((item) => item.id === activeId) || null;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const updateScale = () => setScale(Math.min(1, Math.max(.35, (viewport.clientWidth - 32) / 794)));
    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [mode]);

  const saveDraft = (next, id = activeId) => {
    if (!id) return;
    const now = new Date().toISOString();
    onChange(records.map((item) => item.id === id ? { ...item, data: next, client: next.client, docNo: next.docNo, issueDate: next.issueDate, updatedAt: now } : item));
  };
  const patch = (change) => {
    const next = normalizeForm({ ...form, ...change });
    setForm(next);
    setStatus(activeId ? 'Modifiche aggiornate nell’archivio.' : 'Bozza in modifica: salva per aggiungerla all’archivio.');
    saveDraft(next);
  };
  const snapshotPlan = () => ({
    planImage: form.planImage, planOriginalImage: form.planOriginalImage, planName: form.planName,
    planWidth: form.planWidth, planHeight: form.planHeight, planThreshold: form.planThreshold,
    planDisplayOriginal: form.planDisplayOriginal, strokes: form.strokes, markers: form.markers, annotations: form.annotations,
  });
  const commitPlanChange = (change) => {
    setPlanUndoStack((previous) => [...previous.slice(-49), snapshotPlan()]);
    setPlanRedoStack([]);
    patch(change);
  };
  const changeField = (key, value) => patch({ [key]: value });
  const toggle = (group, value, checked) => patch({ [group]: checked ? Array.from(new Set(form[group].concat(value))) : form[group].filter((item) => item !== value) });
  const createNew = () => { setActiveId(null); setForm(EMPTY_FORM()); setDrawing(null); setPlanUndoStack([]); setPlanRedoStack([]); setSelectedPlanId(null); setPlanZoom(1); setPlanPan({x:0,y:0}); setThresholdDraft(128); setTool('select'); setSelectedPlanId(null); setPlanZoom(1); setPlanPan({x:0,y:0}); setStatus('Nuova dichiarazione F-Gas: compila i campi e salva.'); setMode('editor'); };
  const edit = (record) => { const next = normalizeForm(record.data); setActiveId(record.id); setForm(next); setDrawing(null); setPlanUndoStack([]); setPlanRedoStack([]); setThresholdDraft(next.planThreshold); setTool('select'); setSelectedPlanId(null); setPlanZoom(1); setPlanPan({x:0,y:0}); setStatus('Modifiche aggiornate nell’archivio.'); setMode('editor'); };
  const saveRecord = () => {
    if (!form.client && !form.docNo && !form.plant && !form.address && !form.planImage) { notify?.('Inserisci almeno un dato prima di salvare.'); return; }
    const now = new Date().toISOString();
    if (activeId) {
      saveDraft(form, activeId);
      notify?.('Dichiarazione F-Gas salvata.');
    } else {
      const item = { id: 'fgas-' + Date.now(), data: form, client: form.client || '', docNo: form.docNo || '', issueDate: form.issueDate || '', createdAt: now, updatedAt: now };
      onChange([item, ...records]); setActiveId(item.id);
      notify?.('Dichiarazione F-Gas aggiunta all’archivio.');
    }
    setStatus('Dichiarazione F-Gas salvata nell’archivio.');
  };
  const remove = (record) => {
    if (!window.confirm('Eliminare questa dichiarazione F-Gas?')) return;
    onChange(records.filter((item) => item.id !== record.id));
    if (activeId === record.id) { setActiveId(null); setForm(EMPTY_FORM()); setMode('archive'); }
    notify?.('Dichiarazione F-Gas eliminata.');
  };
  const printDocument = () => {
    const source = document.getElementById('fgas-document');
    if (!source) { notify?.('Impossibile trovare la dichiarazione da stampare.'); return; }
    const printCopy = source.cloneNode(true);
    printCopy.id = 'fgas-print-document';
    printCopy.removeAttribute('style');
    const previousTitle = document.title;
    const safePart = (value) => String(value || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
    document.title = ['Dichiarazione F-Gas', safePart(form.docNo), safePart(form.client), 'Chiaradia Impianti'].filter(Boolean).join(' - ');
    document.body.classList.add('print-fgas-only');
    document.body.appendChild(printCopy);
    const restore = () => { document.title = previousTitle; document.body.classList.remove('print-fgas-only'); printCopy.remove(); };
    window.addEventListener('afterprint', restore, { once: true });
    try { window.print(); } catch (error) { window.removeEventListener('afterprint', restore); restore(); notify?.('Stampa non riuscita: ' + error.message); }
  };
  const exportData = () => {
    const blob = new Blob([JSON.stringify(form, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'dati_dichiarazione_fgas.json'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importDeclaration = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const result = await recognizeDeclarationFile(file, setStatus);
      const summary = Object.entries(result.fields).filter(([,v])=>v).map(([k,v])=>`${k}: ${v}`).join('\\n');
      if (!summary) throw new Error('Non sono stati riconosciuti dati sufficienti. Verifica la qualità del documento.');
      if (result.family === 'dico') { notify?.('Il documento sembra una DiCO: apri l’editor DiCO per importarlo.'); return; }
      if (!window.confirm(`Dati riconosciuti (verifica prima di applicare):\\n\\n${summary}\\n\\nCampi mancanti: ${result.missing.join(', ') || 'nessuno'}\\n\\nCompilare il modello F-Gas con questi dati?`)) return;
      patch(normalizeForm({...form,...result.fields}));
      setStatus(`Importazione completata. Verifica i ${result.missing.length} campi mancanti o non riconosciuti.`);
    } catch(error) { notify?.(error.message || 'Importazione non riuscita.'); }
    finally { setBusy(false); }
  };
  const importData = async (file) => {
    if (!file) return;
    try {
      assertFileSize(file, FILE_LIMITS.declarationJsonBytes, 'Backup dichiarazione F-Gas');
      patch(normalizeForm(JSON.parse(await file.text())));
      setStatus('Dati importati nell’editor.');
    } catch (error) { notify?.(error.message || 'Il file JSON non è valido.'); }
  };
  const uploadPlan = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const result = await preparePlan(file);
      commitPlanChange({ planImage: result.image, planOriginalImage: result.originalImage, planName: result.name, planWidth: result.width, planHeight: result.height, planThreshold: result.threshold, planDisplayOriginal: false, strokes: [], markers: [], annotations: [] });
      setThresholdDraft(result.threshold);
      setStatus('Foto digitalizzata in bianco e nero. L’originale a colori resta disponibile.');
    } catch (error) { notify?.(error.message || 'Impossibile caricare la planimetria.'); }
    finally { setBusy(false); }
  };
  const applyDigitizer = async () => {
    if (!form.planOriginalImage) return;
    setBusy(true);
    try {
      const source = await canvasFromImageUrl(form.planOriginalImage);
      const result = canvasToPlanVariants(source, thresholdDraft);
      commitPlanChange({ planImage: result.image, planOriginalImage: result.originalImage, planWidth: result.width, planHeight: result.height, planThreshold: result.threshold, planDisplayOriginal: false });
      setThresholdDraft(result.threshold);
      setStatus('Digitalizzazione aggiornata. Puoi alternare la foto originale e la planimetria in bianco e nero.');
    } catch (error) { notify?.(error.message || 'Impossibile digitalizzare la planimetria.'); }
    finally { setBusy(false); }
  };
  const showOriginalPlan = () => commitPlanChange({ planDisplayOriginal: true });
  const showScannedPlan = () => commitPlanChange({ planDisplayOriginal: false });
  const uploadSignature = async (key, file) => {
    if (!file) return;
    setBusy(true);
    try {
      const image = await prepareSignature(file);
      patch({ signatures: { ...form.signatures, [key]: image } });
      setStatus('Firma caricata nell’anteprima.');
    } catch (error) { notify?.(error.message || 'Impossibile caricare la firma.'); }
    finally { setBusy(false); }
  };
  const pointerPosition = (event) => {
    // Convert viewport coordinates to the SVG viewBox using its rendered bounds.
    // This remains correct when the preview is scaled by the document zoom on desktop,
    // or resized by Safari on iPad/iPhone. Then invert the plan's own zoom/pan.
    const svg = event.currentTarget?.ownerSVGElement || event.currentTarget;
    const bounds = svg.getBoundingClientRect();
    const width = Math.max(1, form.planWidth || 1200);
    const height = Math.max(1, form.planHeight || 900);
    const viewX = ((event.clientX - bounds.left) / Math.max(1, bounds.width)) * width;
    const viewY = ((event.clientY - bounds.top) / Math.max(1, bounds.height)) * height;
    const x = (viewX - planPan.x - width / 2) / planZoom + width / 2;
    const y = (viewY - planPan.y - height / 2) / planZoom + height / 2;
    return { x: Math.max(0, Math.min(1, x / width)), y: Math.max(0, Math.min(1, y / height)) };
  };
  const beginDrawing = (event) => {
    if (tool === 'hand') {
      event.preventDefault();
      (event.currentTarget.ownerSVGElement || event.currentTarget).setPointerCapture?.(event.pointerId);
      interactionRef.current = { type: 'pan', clientX: event.clientX, clientY: event.clientY, pan: { ...planPan } };
      return;
    }
    if (tool === 'eraser') {
      event.preventDefault();
      (event.currentTarget.ownerSVGElement || event.currentTarget).setPointerCapture?.(event.pointerId);
      erasePlanAt(event);
      return;
    }
    if (!['straight', 'dashed', 'curve'].includes(tool)) return;
    event.preventDefault();
    (event.currentTarget.ownerSVGElement || event.currentTarget).setPointerCapture?.(event.pointerId);
    const point = pointerPosition(event);
    setDrawing({ id: 'stroke-' + Date.now(), kind: tool, dashed: tool === 'dashed', points: [point] });
  };
  const moveDrawing = (event) => {
    if (interactionRef.current?.type === 'pan') {
      const start = interactionRef.current;
      setPlanPan({ x: start.pan.x + event.clientX - start.clientX, y: start.pan.y + event.clientY - start.clientY });
      return;
    }
    if (interactionRef.current?.type === 'move' || interactionRef.current?.type === 'resize' || interactionRef.current?.type === 'resize-text') {
      const start = interactionRef.current;
      const point = pointerPosition(event);
      const dx = point.x - start.point.x, dy = point.y - start.point.y;
      if (start.type === 'move' && start.kind === 'marker') setForm((current) => normalizeForm({ ...current, markers: current.markers.map((item) => item.id === start.id ? { ...item, x: Math.max(0, Math.min(1, start.original.x + dx)), y: Math.max(0, Math.min(1, start.original.y + dy)) } : item) }));
      if (start.type === 'move' && start.kind === 'annotation') setForm((current) => normalizeForm({ ...current, annotations: current.annotations.map((item) => item.id === start.id ? { ...item, x: Math.max(0, Math.min(1, start.original.x + dx)), y: Math.max(0, Math.min(1, start.original.y + dy)) } : item) }));
      if (start.type === 'move' && start.kind === 'stroke') setForm((current) => normalizeForm({ ...current, strokes: current.strokes.map((item) => item.id === start.id ? { ...item, points: item.points.map((point) => ({ x: Math.max(0, Math.min(1, point.x + dx)), y: Math.max(0, Math.min(1, point.y + dy)) })) } : item) }));
      if (start.type === 'resize-text') setForm(normalizeForm({ ...form, annotations: form.annotations.map((item) => item.id === start.id ? { ...item, fontSize: Math.max(8, Math.min(48, start.original.fontSize + dx * 100)) } : item) }));
      if (start.type === 'resize' && start.kind === 'marker') setForm((current) => normalizeForm({ ...current, markers: current.markers.map((item) => item.id === start.id ? { ...item, width: Math.max(.02, Math.min(.35, start.original.width + dx)), height: Math.max(.02, Math.min(.35, start.original.height + dy)) } : item) }));
      return;
    }
    if (!drawing) {
      if (tool === 'eraser' && event.buttons === 1) erasePlanAt(event);
      return;
    }
    const point = pointerPosition(event);
    setDrawing((previous) => {
      if (!previous) return null;
      if (previous.kind === 'straight' || previous.kind === 'dashed') return { ...previous, points: [previous.points[0], point] };
      const last = previous.points.at(-1);
      if (last && Math.hypot(last.x - point.x, last.y - point.y) < .002) return previous;
      return { ...previous, points: previous.points.concat(point) };
    });
  };
  const finishDrawing = () => {
    if (interactionRef.current) {
      const interaction = interactionRef.current;
      interactionRef.current = null;
      if (interaction.type === 'move' || interaction.type === 'resize' || interaction.type === 'resize-text') {
        setPlanUndoStack((previous) => [...previous.slice(-49), interaction.before]);
        setPlanRedoStack([]);
        saveDraft(form);
        setStatus('Elemento della planimetria aggiornato e salvato.');
      }
      return;
    }
    if (!drawing) return;
    if (drawing.points.length > 1) commitPlanChange({ strokes: form.strokes.concat(drawing) });
    setDrawing(null);
  };
  const selectPlanElement = (event, id, kind) => {
    event.stopPropagation();
    event.preventDefault();
    setSelectedPlanId(id);
    if (tool !== 'select') return;
    const item = form.markers.find((entry) => entry.id === id) || form.annotations.find((entry) => entry.id === id) || form.strokes.find((entry) => entry.id === id);
    if (!item) return;
    const type = kind === 'resize' ? 'resize' : kind === 'resize-text' ? 'resize-text' : 'move';
    interactionRef.current = { type, id, kind: kind === 'resize' ? 'marker' : kind === 'resize-text' ? 'annotation' : kind, point: pointerPosition(event), original: { x: item.x, y: item.y, width: item.width, height: item.height, fontSize: item.fontSize || 16 }, before: snapshotPlan() };
    (event.currentTarget.ownerSVGElement || event.currentTarget).setPointerCapture?.(event.pointerId);
  };
  const addPlanText = (event) => {
    if (tool !== 'text') return;
    const value = window.prompt('Testo da inserire nella planimetria:');
    if (!value?.trim()) return;
    const point = pointerPosition(event);
    const item = { id: 'text-' + Date.now(), x: point.x, y: point.y, text: value.trim().slice(0, 500), fontSize: 24, rotation: 0 };
    commitPlanChange({ annotations: [...(form.annotations || []), item] });
    setSelectedPlanId(item.id);
  };
  const zoomPlan = (direction) => setPlanZoom((value) => Math.max(.5, Math.min(4, value + direction * .25)));
  const rotateSelectedPlanElement = (delta) => {
    if (!selectedPlanId) return;
    commitPlanChange({
      markers: form.markers.map((item) => item.id === selectedPlanId ? { ...item, rotation: Math.max(-180, Math.min(180, (item.rotation || 0) + delta)) } : item),
      annotations: form.annotations.map((item) => item.id === selectedPlanId ? { ...item, rotation: Math.max(-180, Math.min(180, (item.rotation || 0) + delta)) } : item),
    });
  };
  const deleteSelectedPlanElement = () => {
    if (!selectedPlanId) return;
    commitPlanChange({
      markers: form.markers.filter((item) => item.id !== selectedPlanId),
      annotations: form.annotations.filter((item) => item.id !== selectedPlanId),
      strokes: form.strokes.filter((item) => item.id !== selectedPlanId),
    });
    setSelectedPlanId(null);
  };
  const placePlanMark = (event) => {
    if (tool === 'text') { addPlanText(event); return; }
    if (tool !== 'indoor' && tool !== 'outdoor') return;
    const point = pointerPosition(event);
    commitPlanChange({ markers: form.markers.concat({ id: 'unit-' + Date.now(), kind: tool === 'outdoor' ? 'outdoor' : 'indoor', width: tool === 'outdoor' ? .075 : .10, height: tool === 'outdoor' ? .11 : .055, rotation: 0, label: tool === 'outdoor' ? 'UE' : 'UI', ...point }) });
  };
  const distanceToSegment = (point, start, end) => {
    const dx = end.x - start.x; const dy = end.y - start.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / length)) : 0;
    return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
  };
  const erasePlanAt = (event) => {
    const point = pointerPosition(event);
    const radius = .025;
    let nearest = { type: '', index: -1, distance: radius };
    form.strokes.forEach((stroke, index) => {
      const points = stroke.points || [];
      let distance = Infinity;
      for (let pointIndex = 1; pointIndex < points.length; pointIndex += 1) distance = Math.min(distance, distanceToSegment(point, points[pointIndex - 1], points[pointIndex]));
      if (distance < nearest.distance) nearest = { type: 'stroke', index, distance };
    });
    form.markers.forEach((marker, index) => {
      const distance = Math.hypot(point.x - marker.x, point.y - marker.y);
      if (distance < nearest.distance) nearest = { type: 'marker', index, distance };
    });
    if (nearest.type === 'stroke') commitPlanChange({ strokes: form.strokes.filter((_, index) => index !== nearest.index) });
    if (nearest.type === 'marker') commitPlanChange({ markers: form.markers.filter((_, index) => index !== nearest.index) });
  };
  const undoPlan = () => {
    if (!planUndoStack.length) return;
    const previous = planUndoStack.at(-1);
    setPlanUndoStack((stack) => stack.slice(0, -1));
    setPlanRedoStack((stack) => [...stack.slice(-49), snapshotPlan()]);
    patch(previous);
  };
  const redoPlan = () => {
    if (!planRedoStack.length) return;
    const next = planRedoStack.at(-1);
    setPlanRedoStack((stack) => stack.slice(0, -1));
    setPlanUndoStack((stack) => [...stack.slice(-49), snapshotPlan()]);
    patch(next);
  };
  const clearPlanMarks = () => commitPlanChange({ strokes: [], markers: [], annotations: [] });
  const restorePlanOriginal = () => commitPlanChange({ planDisplayOriginal: true, strokes: [], markers: [], annotations: [] });
  const filtered = useMemo(() => records.filter((item) => (item.client + ' ' + item.docNo + ' ' + item.issueDate).toLowerCase().includes(search.toLowerCase())).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))), [records, search]);

  return <section className="fgas-workspace">
    {mode === 'archive' ? <>
      <div className="page-heading"><div><div className="eyebrow">DOCUMENTI IMPIANTISTICI</div><h1>Dichiarazioni F-Gas</h1><p>Prepara, annota e archivia dichiarazioni con planimetria e schema dell’impianto.</p></div><button className="button button-primary" onClick={createNew}>＋ Nuova dichiarazione</button></div>
      <div className="surface fgas-archive-surface">
        <input className="declaration-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cerca per cliente, numero o data…" aria-label="Cerca dichiarazioni F-Gas" />
        <div className="declaration-list">{filtered.length ? filtered.map((item) => <article className="declaration-card" key={item.id}>
          <div className="declaration-card-icon">❄</div><div className="declaration-card-main"><strong>Dichiarazione {item.docNo ? 'N° ' + item.docNo : 'senza numero'}</strong><span>{item.client || 'Cliente non indicato'} · {item.issueDate || 'Data non indicata'}</span><small>{item.data?.planImage ? 'Planimetria e schema allegati' : 'Planimetria non ancora caricata'}</small></div>
          <div className="declaration-card-actions"><button className="button button-secondary button-small" onClick={() => edit(item)}>Apri / Modifica</button><button className="icon-button danger-icon" title="Elimina dichiarazione" onClick={() => remove(item)}>×</button></div>
        </article>) : <div className="declaration-empty"><strong>Nessuna dichiarazione F-Gas archiviata</strong><p>Crea una dichiarazione: i dati cliente, impianto e planimetria iniziano vuoti.</p></div>}</div>
      </div>
    </> : <>
      <div className="page-heading editor-page-heading"><div><div className="eyebrow">EDITOR F-GAS</div><h1>{active ? 'Modifica dichiarazione ' + (active.docNo || '') : 'Nuova dichiarazione F-Gas'}</h1><p>Completa il modello, carica una planimetria e controlla le quattro pagine prima di stampare.</p></div><div className="heading-actions"><button className="button button-secondary" onClick={() => setMode('archive')}>← Torna all’archivio</button><button className="button button-secondary" onClick={printDocument}>Stampa / Salva PDF</button><button className="button button-primary" onClick={saveRecord}>Salva dichiarazione</button></div></div>
      <div className="editor-layout declaration-editor-layout fgas-editor-layout">
        <div className="edit-panel declaration-edit-panel">
          <section className="surface form-card">
            <div className="form-card-heading"><span className="form-step">⇧</span><div><h2>Importa una dichiarazione F-Gas</h2><p>PDF o immagine: estrazione dei dati e conferma manuale prima di compilare il modello.</p></div></div>
            <input ref={declarationImportRef} className="file-input-hidden" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={e=>{importDeclaration(e.target.files?.[0]);e.target.value='';}} />
            <button type="button" className="button button-secondary" disabled={busy} onClick={()=>declarationImportRef.current?.click()}>{busy?'Analisi documento…':'Importa PDF o immagine'}</button>
          </section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">1</span><div><h2>Riferimenti documento</h2><p>Numero e data della dichiarazione.</p></div></div><div className="form-grid two-columns"><div className="field"><label htmlFor="fgas-number">Numero dichiarazione</label><input id="fgas-number" value={form.docNo} onChange={(event) => changeField('docNo', event.target.value)} placeholder="es. 18 – 26" /></div><div className="field"><label htmlFor="fgas-date">Data di rilascio</label><input id="fgas-date" type="date" value={form.issueDate} onChange={(event) => changeField('issueDate', event.target.value)} /></div></div></section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">2</span><div><h2>Committente e ubicazione</h2><p>I campi partono vuoti per ogni nuovo documento.</p></div></div><div className="field"><label htmlFor="fgas-client">Cliente / committente</label><input id="fgas-client" value={form.client} onChange={(event) => changeField('client', event.target.value)} placeholder="Nome e cognome / ragione sociale" /></div><div className="form-grid two-columns"><div className="field"><label htmlFor="fgas-tax">Codice fiscale / P. IVA</label><input id="fgas-tax" value={form.taxId} onChange={(event) => changeField('taxId', event.target.value)} /></div><div className="field"><label htmlFor="fgas-owner">Proprietario (se diverso)</label><input id="fgas-owner" value={form.owner} onChange={(event) => changeField('owner', event.target.value)} /></div></div>{form.owner && <div className="field"><label htmlFor="fgas-owner-tax">Codice fiscale del proprietario</label><input id="fgas-owner-tax" value={form.ownerTaxId} onChange={(event) => changeField('ownerTaxId', event.target.value)} /></div>}<div className="field"><label htmlFor="fgas-address">Ubicazione dell’impianto</label><textarea id="fgas-address" rows={2} value={form.address} onChange={(event) => changeField('address', event.target.value)} placeholder="Via, numero, piano, CAP, Comune e provincia" /></div><div className="field"><label htmlFor="fgas-cadastral">Riferimenti catastali</label><input id="fgas-cadastral" value={form.cadastral} onChange={(event) => changeField('cadastral', event.target.value)} placeholder="Foglio, particella, subalterno" /></div><div className="field"><label htmlFor="fgas-building">Uso dell’edificio</label><select id="fgas-building" value={form.building} onChange={(event) => changeField('building', event.target.value)}><option value="">Seleziona</option>{['industriale', 'civile', 'commercio', 'altri usi'].map((value) => <option key={value}>{value}</option>)}</select></div></section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">3</span><div><h2>Dati dell’impianto</h2><p>Descrizione, intervento e norme tecniche da riportare.</p></div></div><div className="field"><label htmlFor="fgas-plant">Descrizione schematica</label><textarea id="fgas-plant" rows={3} value={form.plant} onChange={(event) => changeField('plant', event.target.value)} placeholder="Descrizione dell’intervento F-Gas" /></div><div className="field"><label htmlFor="fgas-intervention">Tipo di intervento</label><select id="fgas-intervention" value={form.intervention} onChange={(event) => changeField('intervention', event.target.value)}><option value="">Seleziona</option>{['nuovo impianto', 'trasformazione', 'ampliamento', 'manutenzione straordinaria', 'altro'].map((value) => <option key={value}>{value}</option>)}</select></div>{form.intervention === 'altro' && <div className="field"><label htmlFor="fgas-other">Descrivi l’intervento</label><input id="fgas-other" value={form.otherIntervention} onChange={(event) => changeField('otherIntervention', event.target.value)} /></div>}<div className="field"><label htmlFor="fgas-standards">Norme tecniche applicate</label><input id="fgas-standards" value={form.standards} onChange={(event) => changeField('standards', event.target.value)} placeholder="Verifica e indica i riferimenti applicabili" /></div><div className="field"><label>Verifiche e dichiarazioni</label><div className="decl-form-checks">{ASSERTIONS.map(([key, text]) => <label key={key}><input type="checkbox" checked={form.assertions.includes(key)} onChange={(event) => toggle('assertions', key, event.target.checked)} /><span>{text}</span></label>)}</div></div></section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">4</span><div><h2>Allegati e materiali</h2><p>Seleziona gli allegati e descrivi i materiali utilizzati.</p></div></div><div className="decl-form-checks">{ATTACHMENTS.map(([key, text]) => <label key={key}><input type="checkbox" checked={form.attachments.includes(key)} onChange={(event) => toggle('attachments', key, event.target.checked)} /><span>{text}</span></label>)}</div><div className="field"><label htmlFor="fgas-optional">Allegati facoltativi</label><input id="fgas-optional" value={form.optionalAttachments} onChange={(event) => changeField('optionalAttachments', event.target.value)} placeholder="Certificati delle verifiche, pulizia, disinfezione…" /></div><div className="field"><label htmlFor="fgas-materials">Materiali, tubazioni e apparecchi</label><textarea id="fgas-materials" rows={3} value={form.materials} onChange={(event) => changeField('materials', event.target.value)} placeholder="Tipologia, marca, modello, quantità e misure" /></div></section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">5</span><div><h2>Planimetria e digitalizzazione</h2><p>Carica una foto, un’immagine o un PDF. I PDF usano l’ultima pagina; le foto vengono digitalizzate in bianco e nero e conservate anche a colori.</p></div></div><label className="button button-secondary fgas-upload-button">{busy ? 'Elaborazione…' : form.planImage ? 'Sostituisci foto o planimetria' : 'Carica foto o planimetria'}<input type="file" accept="image/png,image/jpeg,image/webp,image/heic,image/heif,application/pdf,.pdf,.heic,.heif" disabled={busy} onChange={(event) => { uploadPlan(event.target.files?.[0]); event.target.value = ''; }} /></label>{form.planName && <div className="fgas-uploaded-name"><span>{form.planName}</span><button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => commitPlanChange({ planImage: '', planOriginalImage: '', planName: '', planWidth: 0, planHeight: 0, planThreshold: 128, planDisplayOriginal: false, strokes: [], markers: [] })}>Rimuovi</button></div>}{form.planOriginalImage && <div className="fgas-digitizer-controls"><strong>Regola la conversione in bianco e nero</strong><label htmlFor="fgas-scan-threshold">Soglia: {thresholdDraft}</label><input id="fgas-scan-threshold" type="range" min="0" max="255" value={thresholdDraft} disabled={busy} onChange={(event) => setThresholdDraft(Number(event.target.value))} /><button type="button" className="button button-secondary button-small" disabled={busy} onClick={applyDigitizer}>Applica digitalizzazione</button><small>La foto originale resta salvata; il cursore modifica il contrasto della planimetria.</small></div>}<div className="fgas-mobile-plan-toolbar"><PlanToolbar data={form} tool={tool} onToolChange={setTool} canUndo={planUndoStack.length > 0} canRedo={planRedoStack.length > 0} onUndo={undoPlan} onRedo={redoPlan} onClear={clearPlanMarks} onRestore={restorePlanOriginal} onShowOriginal={showOriginalPlan} onShowScanned={showScannedPlan} onZoom={(direction) => direction === 0 ? (setPlanZoom(1), setPlanPan({x:0,y:0})) : zoomPlan(direction)} onDelete={deleteSelectedPlanElement} onRotate={rotateSelectedPlanElement} hasSelection={Boolean(selectedPlanId)} /></div><p className="fgas-drawing-help">Sulla planimetria dell’ultima pagina trovi gli strumenti per tracciare, cancellare e ripristinare le modifiche.</p></section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">6</span><div><h2>Firme</h2><p>Carica una firma PNG, JPG o WebP oppure firma il documento dopo la stampa.</p></div></div><div className="field"><label htmlFor="fgas-client-date">Data firma del committente</label><input id="fgas-client-date" type="date" value={form.clientDate} onChange={(event) => changeField('clientDate', event.target.value)} /></div><div className="fgas-signature-editors">{[['technical', 'Responsabile tecnico'], ['declarant', 'Dichiarante'], ['customer', 'Committente']].map(([key, label]) => <div className="fgas-signature-upload" key={key}><strong>{label}</strong><input ref={(node) => { signatureRefs.current[key] = node; }} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { uploadSignature(key, event.target.files?.[0]); event.target.value = ''; }} />{form.signatures[key] && <button type="button" className="button button-secondary button-small" onClick={() => patch({ signatures: { ...form.signatures, [key]: '' } })}>Rimuovi firma</button>}</div>)}</div></section>
          <div className="editor-bottom-actions"><button className="button button-secondary" onClick={exportData}>Esporta dati</button><label className="button button-secondary fgas-import-button">Importa dati<input type="file" accept="application/json" hidden onChange={(event) => { importData(event.target.files?.[0]); event.target.value = ''; }} /></label><button className="button button-secondary" onClick={printDocument} disabled={busy}>Stampa / Salva PDF</button><button className="button button-primary" onClick={saveRecord}>Salva dichiarazione</button></div>
        </div>
        <aside className="preview-panel declaration-preview-panel fgas-preview-panel"><div className="preview-panel-top"><div><span className="preview-live-dot" /><strong>Anteprima dichiarazione</strong></div><button className="icon-button" onClick={printDocument} title="Stampa o salva PDF" aria-label="Stampa o salva PDF">PDF</button></div><div className="fgas-preview-viewport" ref={viewportRef}><FgasPages data={form} scale={scale} editable drawing={drawing} tool={tool} selectedPlanId={selectedPlanId} planZoom={planZoom} planPan={planPan} onSelect={selectPlanElement} onToolChange={setTool} canUndo={planUndoStack.length > 0} canRedo={planRedoStack.length > 0} onUndo={undoPlan} onRedo={redoPlan} onClear={clearPlanMarks} onRestore={restorePlanOriginal} onShowOriginal={showOriginalPlan} onShowScanned={showScannedPlan} onZoom={(direction) => direction === 0 ? (setPlanZoom(1), setPlanPan({x:0,y:0})) : zoomPlan(direction)} onDelete={deleteSelectedPlanElement} onRotate={rotateSelectedPlanElement} hasSelection={Boolean(selectedPlanId)} onStart={beginDrawing} onMove={moveDrawing} onFinish={finishDrawing} onPlace={placePlanMark} /></div><div className="preview-hint">Le quattro pagine vengono stampate così come appaiono. Usa la barra sulla pagina 4 per tracciare, cancellare o ripristinare lo schema.</div><div className="declaration-status" role="status">{status}</div></aside>
      </div>
    </>}
  </section>;
}
