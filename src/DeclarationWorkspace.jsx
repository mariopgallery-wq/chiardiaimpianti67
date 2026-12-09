import React, { useEffect, useMemo, useRef, useState } from 'react';
import './declaration.css';
import './declaration-print.css';
import { recognizeDeclarationFile } from './lib/declarationImport.js';
import { assertSafeImageFile, assertImageDimensions, assertFileSize, safeImageDataUrl, FILE_LIMITS } from './lib/security.js';

const LOGO_URL = './logo-chiaradia.png';
const EMPTY_FORM = () => ({
  docNo: '', issueDate: '', client: '', taxId: '', address: '', building: '', plant: '',
  power: '', voltage: '', intervention: '', clientDate: '', assertions: [], attachments: [],
  materialDocs: [], signatures: { technical: '', declarant: '', customer: '' },
  materials: Array.from({ length: 10 }, () => ({ brand: '', model: '', qty: '' })),
});

const ASSERTIONS = [
  ['project', 'rispettato il progetto redatto ai sensi dell’art. 5;'],
  ['standard', 'seguito la norma tecnica applicabile all’impiego: DM 37/08, norma CEI 64-08;'],
  ['materials', 'installato componenti e materiali adatti al luogo di installazione (art. 5 e 6);'],
  ['tested', 'controllato l’impianto ai fini della sicurezza e della funzionalità con esito positivo, avendo eseguito le verifiche richieste dalle norme e dalle disposizioni di legge.'],
];
const ATTACHMENTS = [
  ['certificate', 'copia del certificato di riconoscimento dei requisiti tecnico-professionali;'],
  ['project', 'progetto ai sensi degli artt. 5 e 7(4);'],
  ['report', 'relazione con tipologie dei materiali utilizzati(5);'],
  ['diagram', 'schema di impianto realizzato(6);'],
  ['previous', 'riferimento a dichiarazioni di conformità precedenti o parziali, già esistenti(7);'],
  ['special', 'attestazione di conformità per impianto realizzato con materiali o sistemi non normalizzati(8).'],
];
const MATERIAL_DOCS = [['imq', 'Sono dotati di marchio IMQ o altri UE'], ['ce', 'Sono marcati CE'], ['other', 'Altra documentazione']];
const LEGEND = [
  'Come esempio nel caso di impianti a gas, con “altro” si può intendere la sostituzione di un apparecchio installato in modo fisso.',
  'Indicare: nome, cognome, qualifica e, quando ne ricorra l’obbligo ai sensi dell’articolo 5, comma 2, estremi di iscrizione nel relativo Albo professionale, del tecnico che ha redatto il progetto.',
  'Citare la o le norme tecniche e di legge, distinguendo tra quelle riferite alla progettazione, all’esecuzione e alle verifiche.',
  'Qualora l’impianto eseguito su progetto sia variato in opera, il progetto presentato alla fine dei lavori deve comprendere le varianti realizzate in corso d’opera. Fa parte del progetto la citazione della pratica prevenzione incendi (ove richiesta).',
  'La relazione deve contenere, per i prodotti soggetti a norme, la dichiarazione di rispondenza alle stesse completata, ove esistente, con riferimenti a marchi, certificati di prova, ecc. rilasciati da istituti autorizzati. Per gli altri prodotti (da elencare) il firmatario deve dichiarare che trattasi di materiali, prodotti e componenti conformi a quanto previsto dagli articoli 5 e 6. La relazione deve dichiarare l’idoneità rispetto all’ambiente di installazione. Quando rilevante ai fini del buon funzionamento dell’impianto, si devono fornire indicazioni sul numero e caratteristiche degli apparecchi installati od installabili (ad esempio per il gas: 1) numero, tipo e potenza degli apparecchi; 2) caratteristiche dei componenti il sistema di ventilazione dei locali; 3) caratteristiche del sistema di scarico dei prodotti della combustione: 4) indicazioni sul collegamento elettrico degli apparecchi, ove previsto).',
  'Per schema dell’impianto realizzato si intende la descrizione dell’opera come eseguita (si fa semplice rinvio al progetto quando questo è stato redatto da un professionista abilitato e non sono state apportate varianti in corso d’opera). Nel caso di trasformazione, ampliamento e manutenzione straordinaria, l’intervento deve essere inquadrato, se possibile, nello schema dell’impianto preesistente. Lo schema citerà la pratica prevenzione incendi (ove richiesto).',
  'I riferimenti sono costituiti dal nome dell’impresa esecutrice e dalla data della dichiarazione. Per gli impianti o parti di impianti costruiti prima dell’entrata in vigore del presente decreto, il riferimento a dichiarazioni di conformità può essere sostituito dal rinvio a dichiarazioni di rispondenza (art. 7, comma 6). Nel caso in cui parti dell’impianto siano predisposte da altra impresa (ad esempio ventilazione e scarico fumi negli impianti a gas), la dichiarazione deve riportare gli analoghi riferimenti per dette parti.',
  'Se nell’impianto risultano incorporati dei prodotti o sistemi legittimamente utilizzati per il medesimo impiego in un altro Stato membro dell’Unione europea o che sia parte contraente dell’Accordo sullo Spazio economico europeo, per i quali non esistono norme tecniche di prodotto o di installazione, la dichiarazione di conformità deve essere sempre corredata con il progetto redatto e sottoscritto da un ingegnere iscritto all’albo professionale secondo la specifica competenza tecnica richiesta, che attesta di avere eseguito l’analisi dei rischi connessi con l’impiego del prodotto o sistema sostitutivo, di avere prescritto e fatto adottare tutti gli accorgimenti necessari per raggiungere livelli di sicurezza equivalenti a quelli garantiti dagli impianti eseguiti secondo la regola dell’arte e di avere sorvegliato la corretta esecuzione delle fasi di installazione dell’impianto nel rispetto di tutti gli eventuali disciplinari tecnici predisposti dal fabbricante del sistema o del prodotto.',
  'Esempio: eventuali certificati dei risultati delle verifiche eseguite sull’impianto prima della messa in esercizio o trattamenti per pulizia, disinfezione, ecc.',
  'Al termine dei lavori l’impresa installatrice è tenuta a rilasciare al committente la dichiarazione di conformità degli impianti nel rispetto delle norme di cui all’art. 7.',
];

function normalizeForm(source = {}) {
  const defaults = EMPTY_FORM();
  return {
    ...defaults, ...source,
    assertions: Array.isArray(source.assertions) ? source.assertions : [],
    attachments: Array.isArray(source.attachments) ? source.attachments : [],
    materialDocs: Array.isArray(source.materialDocs) ? source.materialDocs : [],
    signatures: Object.fromEntries(Object.keys(defaults.signatures).map(key => [
      key, safeImageDataUrl(source.signatures?.[key], FILE_LIMITS.storedImageBytes),
    ])),
    materials: Array.isArray(source.materials) ? source.materials.slice(0, 1000).map(row => ({ brand: '', model: '', qty: '', ...row })) : defaults.materials,
  };
}
function displayDate(value) {
  if (!value) return '____ / ____ / ________';
  const parts = String(value).split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : value;
}
function dateTag(value) { return value ? <>{displayDate(value)}</> : <span className="decl-muted">____ / ____ / ________</span>; }
function PageHeader({ data, number, total }) {
  return <header className="decl-page-header">
    <div className="decl-company"><img src={LOGO_URL} alt="Logo Chiaradia Impianti" /><div><b>CHIARADIA IMPIANTI</b><br />C.da Graviglione · Via delle Cave, 9 · 70024 Gravina in Puglia (BA)<br />P. IVA 08623720722</div></div>
    <div className="decl-doc-head"><h1>DICHIARAZIONE DI CONFORMITÀ</h1><h2>DELL’IMPIANTO ALLA REGOLA D’ARTE</h2><div className="decl-gold-rule" /><div className="decl-lawline">D.M. 19 maggio 2010 e D.M. 22 gennaio 2008, n. 37 e successive modifiche<br />(Allegato I di cui all’art. 7)</div><div className="decl-doc-id">N° {data.docNo || <span className="decl-muted">______</span>} del {dateTag(data.issueDate)}</div></div>
  </header>;
}
function PageFooter({ number, total }) { return <footer className="decl-page-footer">Pagina {number} / {total}</footer>; }
function DeclSection({ children }) { return <h3 className="decl-section-title">{children}</h3>; }
function DeclChoice({ label, checked }) { return <span className="decl-choice"><span className="decl-box">{checked ? '✓' : ''}</span>{label}</span>; }
function DeclLine({ label, value, placeholder = '' }) { return <div className="decl-fieldline"><strong>{label}</strong><span>{value || <span className="decl-muted">{placeholder || '\u00a0'}</span>}</span></div>; }
function SignatureSlot({ data, person }) { return <div className="decl-sign-cell"><div>{person.label}</div><div className={`decl-sign-slot${data.signatures[person.key] ? ' has-signature' : ''}`}>{data.signatures[person.key] && <img src={data.signatures[person.key]} alt={`Firma ${person.label}`} />}</div></div>; }
function SignatureRow({ data, order }) { return <div className="decl-signrow">{order.map(person => <SignatureSlot key={person.key} data={data} person={person} />)}</div>; }
function MaterialTable({ rows, minRows = 0 }) {
  const count = Math.max(minRows, rows.length);
  return <table className="decl-materials-table"><thead><tr><th>Marca</th><th>Modello</th><th>Q.tà</th></tr></thead><tbody>{Array.from({ length: count }, (_, index) => {
    const row = rows[index] || {};
    return <tr key={index}><td>{row.brand}</td><td>{row.model}</td><td>{row.qty}</td></tr>;
  })}</tbody></table>;
}
function DeclarationPages({ data, total, scale = 1 }) {
  const firstRows = data.materials.slice(0, 14);
  const remaining = data.materials.slice(14);
  const chunks = [];
  for (let i = 0; i < remaining.length; i += 22) chunks.push(remaining.slice(i, i + 22));
  const pageCount = total;
  const companyOrder = [{ key: 'customer', label: 'Il Committente' }, { key: 'technical', label: 'Il Responsabile Tecnico' }, { key: 'declarant', label: 'Il Dichiarante' }];
  const signaturesOrder = [{ key: 'declarant', label: 'La Ditta' }, { key: 'technical', label: 'Il Responsabile Tecnico' }, { key: 'customer', label: 'Il Committente' }];
  return <div className="decl-preview-scale" style={{ width: `${794 * scale}px`, height: `${(1123 * pageCount + 14 * Math.max(0, pageCount - 1)) * scale}px` }}>
    <div className="decl-preview-pages" id="declaration-document" style={{ transform: `scale(${scale})` }}>
      <article className="decl-page">
        <PageHeader data={data} number={1} total={pageCount} />
        <DeclSection>Dati dell’impresa esecutrice</DeclSection>
        <p className="decl-text">Il sottoscritto <b>Filippo Chiaradia</b> in qualità di Amministratore dell’impresa <b>CHIARADIA IMPIANTI</b> di Chiaradia Filippo, operante nel settore degli impianti elettrici e tecnologici, con sede in Contrada Gaviglione, via delle Cave 9, nel Comune di Gravina in Puglia (BA), tel. 3395046509, con numero di partita IVA 08623720722.</p>
        <p className="decl-text decl-small">▪&nbsp; iscritta nel registro delle imprese (D.P.R. 7/12/1995, n. 581) della Camera C.C.I.A.A. di Bari REA n° 649988</p>
        <DeclSection>Dati dell’intervento e del committente</DeclSection>
        <DeclLine label="Impianto / descrizione" value={data.plant} />
        <div className="decl-row"><DeclLine label="Potenza" value={data.power} /><DeclLine label="Tensione" value={data.voltage} /></div>
        <div className="decl-choices"><b>Intervento:</b>{['nuovo impianto', 'trasformazione', 'ampliamento', 'manutenzione straordinaria', 'adeguamento'].map(value => <DeclChoice key={value} label={value} checked={data.intervention === value} />)}</div>
        <DeclLine label="Cliente / committente" value={data.client} />
        <DeclLine label="Codice fiscale / P. IVA" value={data.taxId} />
        <DeclLine label="Ubicazione dell’impianto" value={data.address} placeholder="indirizzo, piano, Comune e CAP" />
        <div className="decl-choices"><b>Edificio adibito a uso:</b>{['industriale', 'civile', 'commercio', 'altri usi'].map(value => <DeclChoice key={value} label={value} checked={data.building === value} />)}</div>
        <DeclSection>Dichiara</DeclSection>
        <p className="decl-text decl-small">Sotto la propria responsabilità, che l’impianto è stato realizzato in modo conforme alla regola d’arte, secondo quanto previsto dall’art. 6, tenuto conto delle condizioni d’esercizio e degli usi a cui è destinato l’edificio, avendo in particolare:</p>
        <ul className="decl-list">{ASSERTIONS.map(([key, text]) => <li key={key}><span className="decl-box">{data.assertions.includes(key) ? '✓' : ''}</span><span>{text}</span></li>)}</ul>
        <div className="decl-attachment-title">Allegati obbligatori:</div>
        <ul className="decl-list">{ATTACHMENTS.map(([key, text]) => <li key={key}><span className="decl-box">{data.attachments.includes(key) ? '✓' : ''}</span><span>{text}</span></li>)}</ul>
        <DeclSection>Declina</DeclSection>
        <p className="decl-text decl-small">ogni responsabilità per sinistri a persone o a cose derivanti da manomissione dell’impianto da parte di terzi ovvero da carenze di manutenzione o riparazione.</p>
        <p className="decl-text decl-small"><b>AVVERTENZE PER IL COMMITTENTE:</b> responsabilità del committente o del proprietario, art. 8(10).</p>
        <div className="decl-date-sign">Data: {dateTag(data.clientDate)}</div>
        <SignatureRow data={data} order={companyOrder} />
        <PageFooter number={1} total={pageCount} />
      </article>
      <article className="decl-page">
        <PageHeader data={data} number={2} total={pageCount} />
        <section className="decl-legal-page"><h2>LEGENDA</h2>{LEGEND.map((text, index) => <p key={index}><span className="decl-legal-number">{index + 1})</span><span>{text}</span></p>)}</section>
        <PageFooter number={2} total={pageCount} />
      </article>
      <article className="decl-page">
        <PageHeader data={data} number={3} total={pageCount} />
        <p className="decl-text decl-small">Il committente o il proprietario è tenuto ad affidare i lavori di installazione, di trasformazione, di ampliamento e di manutenzione degli impianti di cui all’art. 1 ad imprese abilitate ai sensi dell’art. 3.</p>
        <DeclSection>Relazione con tipologia dei materiali installati</DeclSection>
        <p className="decl-text decl-small decl-muted"><i>Allegato obbligatorio alla Dichiarazione di Conformità</i></p>
        <p className="decl-text decl-small">Il sottoscritto Chiaradia Filippo, Amministratore della Ditta CHIARADIA IMPIANTI di Chiaradia Filippo</p>
        <DeclSection>Dichiara</DeclSection>
        <p className="decl-text decl-small">che i prodotti e/o componenti soggetti a norme ed installati dalla Ditta scrivente nell’impianto di cui alla presente dichiarazione di conformità n° {data.docNo || <span className="decl-muted">______</span>} del {dateTag(data.issueDate)}, sono conformi a quanto previsto dagli art. 5 e 6 del Decreto 22/01/08 n° 37 in materia di regola dell’arte</p>
        <div className="decl-material-checks">{MATERIAL_DOCS.map(([key, label]) => <DeclChoice key={key} label={label} checked={data.materialDocs.includes(key)} />)}</div>
        <p className="decl-text decl-small">Le documentazioni rilasciate dai fornitori e/o costruttori sono conservate presso la nostra sede in Via delle Cave 9, Contrada Gravignone – 70024 Gravina in Puglia (BA), dove saranno custodite per un periodo di dieci anni;</p>
        <p className="decl-text decl-small">In quanto rilevante al fine del buon funzionamento dell’impianto possono essere installati i seguenti apparecchi:</p>
        <MaterialTable rows={firstRows} minRows={10} />
        {chunks.length === 0 && <>
          <p className="decl-text decl-small decl-compat">Dichiara infine che le opere realizzate ed i componenti installati sono compatibili con gli ambienti di installazione.</p>
          <div className="decl-date-sign">Data: {dateTag(data.clientDate)}</div>
          <SignatureRow data={data} order={signaturesOrder} />
        </>}
        <PageFooter number={3} total={pageCount} />
      </article>
      {chunks.map((chunk, index) => {
        const pageNumber = index + 4;
        const isLast = index === chunks.length - 1;
        return <article className="decl-page" key={pageNumber}>
          <PageHeader data={data} number={pageNumber} total={pageCount} />
          <h2 className="decl-overflow-title">RELAZIONE MATERIALI · CONTINUAZIONE</h2>
          <MaterialTable rows={chunk} />
          {isLast && <>
            <p className="decl-text decl-small decl-compat">Dichiara infine che le opere realizzate ed i componenti installati sono compatibili con gli ambienti di installazione.</p>
            <div className="decl-date-sign">Data: {dateTag(data.clientDate)}</div>
            <SignatureRow data={data} order={signaturesOrder} />
          </>}
          <PageFooter number={pageNumber} total={pageCount} />
        </article>;
      })}
    </div>
  </div>;
}

async function prepareSignature(file) {
  assertSafeImageFile(file, FILE_LIMITS.signatureBytes, 'Firma');
  const source = await new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onerror = () => reject(new Error('Impossibile leggere il file firma.'));
    reader.onload = () => resolve(reader.result); reader.readAsDataURL(file);
  });
  const image = await new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('Formato immagine non valido.')); img.src = source; });
  assertImageDimensions(image.naturalWidth, image.naturalHeight, FILE_LIMITS.imagePixels, 'Firma');
  const factor = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * factor)); canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
  const context = canvas.getContext('2d', { willReadFrequently: true }); context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height); let minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1;
  for (let i = 0; i < pixels.data.length; i += 4) {
    if (!pixels.data[i + 3]) continue;
    const red = pixels.data[i], green = pixels.data[i + 1], blue = pixels.data[i + 2], high = Math.max(red, green, blue), low = Math.min(red, green, blue), light = (red + green + blue) / 3;
    if (low > 210 && high - low < 32 && light > 218) pixels.data[i + 3] = Math.round(pixels.data[i + 3] * Math.max(0, Math.min(1, (249 - light) / 31)));
    if (pixels.data[i + 3] > 8) { const pixel = i / 4, x = pixel % canvas.width, y = Math.floor(pixel / canvas.width); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  }
  if (maxX < 0) throw new Error('Non trovo tratti visibili nella firma.');
  context.putImageData(pixels, 0, 0);
  const pad = Math.max(8, Math.round(Math.max(maxX - minX + 1, maxY - minY + 1) * .025));
  const x = Math.max(0, minX - pad), y = Math.max(0, minY - pad), width = Math.min(canvas.width, maxX + pad + 1) - x, height = Math.min(canvas.height, maxY + pad + 1) - y;
  const result = document.createElement('canvas'); result.width = 600; result.height = 500;
  const fit = Math.min(560 / width, 460 / height); result.getContext('2d').drawImage(canvas, x, y, width, height, (600 - width * fit) / 2, (500 - height * fit) / 2, width * fit, height * fit);
  return result.toDataURL('image/png');
}

export default function DeclarationWorkspace({ records = [], onChange, notify }) {
  const [mode, setMode] = useState('archive');
  const [activeId, setActiveId] = useState(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [previewScale, setPreviewScale] = useState(.7);
  const [status, setStatus] = useState('Compila i campi e controlla l’anteprima aggiornata in tempo reale.');
  const [busy, setBusy] = useState(false);
  const viewportRef = useRef(null);
  const uploadRefs = useRef({});
  const declarationImportRef = useRef(null);
  const active = records.find(item => item.id === activeId) || null;
  const pageCount = 3 + Math.ceil(Math.max(0, form.materials.length - 14) / 22);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const updateScale = () => setPreviewScale(Math.min(1, Math.max(.35, (viewport.clientWidth - 32) / 794)));
    updateScale();
    const observer = new ResizeObserver(updateScale); observer.observe(viewport);
    return () => observer.disconnect();
  }, [mode]);

  const saveDraft = (next, id = activeId) => {
    if (!id) return;
    const now = new Date().toISOString();
    onChange(records.map(item => item.id === id ? { ...item, data: next, client: next.client || '', docNo: next.docNo || '', issueDate: next.issueDate || '', updatedAt: now } : item));
  };
  const patch = (change) => {
    const next = normalizeForm({ ...form, ...change });
    setForm(next); setStatus(activeId ? 'Modifiche aggiornate nell’archivio.' : 'Bozza in modifica: salva per aggiungerla all’archivio.');
    saveDraft(next);
  };
  const changeField = (key, value) => patch({ [key]: value });
  const toggle = (group, value, checked) => patch({ [group]: checked ? [...new Set(form[group].concat(value))] : form[group].filter(item => item !== value) });
  const createNew = () => { setActiveId(null); setForm(EMPTY_FORM()); setStatus('Nuova dichiarazione: compila i campi e salvala nell’archivio.'); setMode('editor'); };
  const edit = (record) => { setActiveId(record.id); setForm(normalizeForm(record.data)); setStatus('Modifiche aggiornate nell’archivio.'); setMode('editor'); };
  const saveRecord = () => {
    if (!form.client && !form.docNo && !form.plant && !form.address) { notify?.('Compila almeno un campo prima di salvare.'); return; }
    const now = new Date().toISOString();
    if (activeId) {
      saveDraft(form, activeId); notify?.('Dichiarazione salvata nell’archivio.');
    } else {
      const item = { id: `dc-${Date.now()}`, data: form, client: form.client || '', docNo: form.docNo || '', issueDate: form.issueDate || '', createdAt: now, updatedAt: now };
      onChange([item, ...records]); setActiveId(item.id); notify?.('Dichiarazione aggiunta all’archivio.');
    }
    setStatus('Dichiarazione salvata nell’archivio.');
  };
  const remove = (record) => {
    if (!window.confirm(`Eliminare la dichiarazione ${record.docNo || ''} di ${record.client || 'questo cliente'}?`)) return;
    onChange(records.filter(item => item.id !== record.id)); notify?.('Dichiarazione eliminata.');
  };
  const printDocument = () => {
    const source = document.getElementById('declaration-document');
    if (!source) { notify?.('Impossibile trovare il modello completo della dichiarazione da stampare.'); return; }
    const printCopy = source.cloneNode(true);
    printCopy.id = 'declaration-print-document';
    printCopy.removeAttribute('style');
    printCopy.style.setProperty('color-scheme', 'light', 'important');
    printCopy.style.setProperty('forced-color-adjust', 'none', 'important');
    printCopy.querySelectorAll('.decl-fieldline > span').forEach(field => {
      field.style.setProperty('background-color', '#fff', 'important');
      field.style.setProperty('background-image', 'repeating-linear-gradient(to bottom, #fff 0, #fff calc(4mm - .25mm), #aeb9c4 calc(4mm - .25mm), #aeb9c4 4mm)', 'important');
      field.style.setProperty('color', '#111', 'important');
      field.style.setProperty('print-color-adjust', 'exact', 'important');
      field.style.setProperty('-webkit-print-color-adjust', 'exact', 'important');
    });
    printCopy.querySelector('.decl-page > .decl-fieldline')?.style.setProperty('align-items', 'flex-start', 'important');
    const previousTitle = document.title;
    const safePart = value => String(value || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
    document.title = ['Dichiarazione di conformità', safePart(form.docNo), safePart(form.client), 'Chiaradia Impianti'].filter(Boolean).join(' - ');
    document.body.classList.add('print-declaration-only');
    document.body.appendChild(printCopy);
    const restore = () => { document.title = previousTitle; document.body.classList.remove('print-declaration-only'); printCopy.remove(); };
    window.addEventListener('afterprint', restore, { once: true });
    try { window.print(); } catch (error) { window.removeEventListener('afterprint', restore); restore(); notify?.(`Stampa non riuscita: ${error.message}`); }
  };
  const exportData = () => {
    const blob = new Blob([JSON.stringify(form, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = 'dati_dichiarazione_chiaradia.json'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importDeclaration = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const result = await recognizeDeclarationFile(file, setStatus);
      const summary = Object.entries(result.fields).filter(([,v])=>v).map(([k,v])=>`${k}: ${v}`).join('\\n');
      if (!summary) throw new Error('Non sono stati riconosciuti dati sufficienti. Verifica la qualità del documento.');
      if (result.family === 'fgas') { notify?.('Il documento sembra F-Gas: apri l’editor F-Gas per importarlo.'); return; }
      if (!window.confirm(`Dati riconosciuti (verifica prima di applicare):\\n\\n${summary}\\n\\nCampi mancanti: ${result.missing.join(', ') || 'nessuno'}\\n\\nCompilare il modello DiCO con questi dati?`)) return;
      patch(normalizeForm({...form,...result.fields}));
      setStatus(`Importazione completata. Verifica i ${result.missing.length} campi mancanti o non riconosciuti.`);
    } catch(error) { notify?.(error.message || 'Importazione non riuscita.'); }
    finally { setBusy(false); }
  };
  const importData = async (file) => {
    if (!file) return;
    try {
      assertFileSize(file, FILE_LIMITS.declarationJsonBytes, 'Backup dichiarazione');
      patch(normalizeForm(JSON.parse(await file.text())));
      setStatus('Dati importati nell’editor.');
    } catch (error) {
      notify?.(error?.message || 'Il file selezionato non è un JSON di dichiarazione valido.');
    }
  };
  const updateMaterial = (index, key, value) => patch({ materials: form.materials.map((row, i) => i === index ? { ...row, [key]: value } : row) });
  const handleSignature = async (key, file) => {
    if (!file) return;
    setBusy(true);
    try { patch({ signatures: { ...form.signatures, [key]: await prepareSignature(file) } }); setStatus('Firma caricata nell’anteprima.'); }
    catch (error) { notify?.(error.message || 'Impossibile elaborare questa immagine.'); }
    finally { setBusy(false); }
  };
  const filtered = records.filter(item => `${item.client} ${item.docNo} ${item.issueDate}`.toLowerCase().includes(search.toLowerCase())).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

  return <section className="declaration-workspace">
    {mode === 'archive' ? <>
      <div className="page-heading"><div><div className="eyebrow">DOCUMENTI IMPIANTISTICI</div><h1>Dichiarazioni di conformità</h1><p>Archivio e documenti multipagina con anteprima pronta per stampa o PDF.</p></div><button className="button button-primary" onClick={createNew}>＋ Nuova dichiarazione</button></div>
      <div className="surface" style={{ padding: 18, marginBottom: 16 }}>
        <input className="declaration-search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Cerca per cliente, numero o data…" aria-label="Cerca dichiarazioni" />
        <div className="declaration-list">{filtered.length ? filtered.map(item => <article className="declaration-card" key={item.id}>
          <div className="declaration-card-icon">▤</div><div className="declaration-card-main"><strong>Dichiarazione {item.docNo ? `N° ${item.docNo}` : 'senza numero'}</strong><span>{item.client || 'Cliente non indicato'} · {item.issueDate || 'Data non indicata'}</span><small>Ultima modifica: {item.updatedAt ? new Date(item.updatedAt).toLocaleString('it-IT') : '—'}</small></div>
          <div className="declaration-card-actions"><button className="button button-secondary button-small" onClick={() => edit(item)}>Apri / Modifica</button><button className="icon-button" title="Elimina dichiarazione" onClick={() => remove(item)}>×</button></div>
        </article>) : <div className="declaration-empty"><strong>Nessuna dichiarazione archiviata</strong><p>Crea una dichiarazione per iniziare. I documenti restano separati dall’archivio preventivi.</p></div>}</div>
      </div>
    </> : <>
      <div className="page-heading editor-page-heading"><div><div className="eyebrow">EDITOR DOCUMENTO</div><h1>{active ? `Modifica dichiarazione ${active.docNo || ''}` : 'Nuova dichiarazione di conformità'}</h1><p>Compila il modello e controlla l’anteprima: il PDF userà queste stesse pagine.</p></div><div className="heading-actions"><button className="button button-secondary" onClick={() => setMode('archive')}>← Torna all’archivio</button><button className="button button-secondary" onClick={printDocument}>Stampa / Salva PDF</button><button className="button button-primary" onClick={saveRecord}>Salva dichiarazione</button></div></div>
      <div className="editor-layout declaration-editor-layout">
        <div className="edit-panel declaration-edit-panel">
          <section className="surface form-card">
            <div className="form-card-heading"><span className="form-step">⇧</span><div><h2>Importa una DiCO esistente</h2><p>PDF o immagine: estrazione dei dati e conferma manuale prima di compilare il modello.</p></div></div>
            <input ref={declarationImportRef} className="file-input-hidden" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={e=>{importDeclaration(e.target.files?.[0]);e.target.value='';}} />
            <button type="button" className="button button-secondary" disabled={busy} onClick={()=>declarationImportRef.current?.click()}>{busy?'Analisi documento…':'Importa PDF o immagine'}</button>
          </section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">1</span><div><h2>Riferimenti documento</h2><p>Numero e date riportati nell’intestazione e nelle firme.</p></div></div><div className="form-grid two-columns"><div className="field"><label htmlFor="decl-number">Numero dichiarazione</label><input id="decl-number" value={form.docNo} onChange={e => changeField('docNo', e.target.value)} placeholder="es. 07 – 26" /></div><div className="field"><label htmlFor="decl-date">Data di rilascio</label><input id="decl-date" type="date" value={form.issueDate} onChange={e => changeField('issueDate', e.target.value)} /></div></div></section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">2</span><div><h2>Committente e ubicazione</h2><p>Dati riportati nella dichiarazione.</p></div></div><div className="field"><label htmlFor="decl-client">Cliente / committente</label><input id="decl-client" value={form.client} onChange={e => changeField('client', e.target.value)} placeholder="Nome e cognome / ragione sociale" /></div><div className="field"><label htmlFor="decl-tax">Codice fiscale / P. IVA</label><input id="decl-tax" value={form.taxId} onChange={e => changeField('taxId', e.target.value)} /></div><div className="field"><label htmlFor="decl-address">Ubicazione dell’impianto</label><textarea id="decl-address" rows={2} value={form.address} onChange={e => changeField('address', e.target.value)} placeholder="Via, numero, piano, CAP, Comune e provincia" /></div><div className="field"><label htmlFor="decl-building">Uso dell’edificio</label><select id="decl-building" value={form.building} onChange={e => changeField('building', e.target.value)}><option value="">Seleziona</option>{['industriale', 'civile', 'commercio', 'altri usi'].map(value => <option key={value}>{value}</option>)}</select></div></section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">3</span><div><h2>Dati dell’impianto</h2><p>Descrizione e tipo di intervento.</p></div></div><div className="field"><label htmlFor="decl-plant">Impianto / descrizione</label><textarea id="decl-plant" rows={3} value={form.plant} onChange={e => changeField('plant', e.target.value)} /></div><div className="form-grid two-columns"><div className="field"><label htmlFor="decl-power">Potenza</label><input id="decl-power" value={form.power} onChange={e => changeField('power', e.target.value)} /></div><div className="field"><label htmlFor="decl-voltage">Tensione</label><input id="decl-voltage" value={form.voltage} onChange={e => changeField('voltage', e.target.value)} /></div></div><div className="field"><label htmlFor="decl-intervention">Tipo di intervento</label><select id="decl-intervention" value={form.intervention} onChange={e => changeField('intervention', e.target.value)}><option value="">Seleziona</option>{['nuovo impianto', 'trasformazione', 'ampliamento', 'manutenzione straordinaria', 'adeguamento'].map(value => <option key={value}>{value}</option>)}</select></div></section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">4</span><div><h2>Dichiarazioni e allegati</h2><p>Seleziona gli elementi da contrassegnare.</p></div></div><div className="field"><label>Attività dichiarate</label><div className="decl-form-checks">{ASSERTIONS.map(([key, text]) => <label key={key}><input type="checkbox" checked={form.assertions.includes(key)} onChange={e => toggle('assertions', key, e.target.checked)} /><span>{text.replace(/[.;]$/, '')}</span></label>)}</div></div><div className="field"><label>Allegati obbligatori</label><div className="decl-form-checks">{ATTACHMENTS.map(([key, text]) => <label key={key}><input type="checkbox" checked={form.attachments.includes(key)} onChange={e => toggle('attachments', key, e.target.checked)} /><span>{text.replace(/[.;]$/, '')}</span></label>)}</div></div></section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">5</span><div><h2>Documentazione materiali</h2><p>Marcature e righe apparecchi installabili.</p></div></div><div className="decl-form-checks">{MATERIAL_DOCS.map(([key, label]) => <label key={key}><input type="checkbox" checked={form.materialDocs.includes(key)} onChange={e => toggle('materialDocs', key, e.target.checked)} /><span>{label}</span></label>)}</div><div className="line-items-heading"><div><strong>Materiali e apparecchi</strong><span>Le righe aggiuntive continuano su pagine successive.</span></div><button type="button" className="button button-secondary button-small" onClick={() => patch({ materials: [...form.materials, { brand: '', model: '', qty: '' }] })}>＋ Aggiungi riga</button></div><div className="decl-material-editor">{form.materials.map((row, index) => <div className="decl-material-edit-row" key={index}><span>{index + 1}</span><input aria-label={`Marca riga ${index + 1}`} placeholder="Marca" value={row.brand} onChange={e => updateMaterial(index, 'brand', e.target.value)} /><input aria-label={`Modello riga ${index + 1}`} placeholder="Modello" value={row.model} onChange={e => updateMaterial(index, 'model', e.target.value)} /><input aria-label={`Quantità riga ${index + 1}`} placeholder="Q.tà" value={row.qty} onChange={e => updateMaterial(index, 'qty', e.target.value)} /><button type="button" className="icon-button" title="Rimuovi riga" onClick={() => patch({ materials: form.materials.filter((_, i) => i !== index) })}>×</button></div>)}</div></section>
          <section className="surface form-card"><div className="form-card-heading"><span className="form-step">6</span><div><h2>Firme</h2><p>Carica firme PNG, JPG o WebP; vengono ritagliate e adattate senza deformazioni.</p></div></div><div className="field"><label htmlFor="decl-client-date">Data firma</label><input id="decl-client-date" type="date" value={form.clientDate} onChange={e => changeField('clientDate', e.target.value)} /></div><div className="decl-signature-editors">{[['declarant', 'Ditta / Dichiarante'], ['technical', 'Responsabile tecnico'], ['customer', 'Committente']].map(([key, label]) => <div className="decl-signature-upload" key={key}><strong>{label}</strong><input ref={node => { uploadRefs.current[key] = node; }} type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { handleSignature(key, e.target.files?.[0]); e.target.value = ''; }} />{form.signatures[key] && <div className="decl-signature-preview"><img src={form.signatures[key]} alt={`Firma ${label}`} /><button type="button" className="button button-secondary button-small" onClick={() => patch({ signatures: { ...form.signatures, [key]: '' } })}>Rimuovi</button></div>}</div>)}</div></section>
          <div className="editor-bottom-actions"><button className="button button-secondary" onClick={exportData}>Esporta dati</button><label className="button button-secondary">Importa dati<input type="file" accept="application/json" hidden onChange={e => { importData(e.target.files?.[0]); e.target.value = ''; }} /></label><button className="button button-secondary" onClick={printDocument} disabled={busy}>Stampa / Salva PDF</button><button className="button button-primary" onClick={saveRecord}>Salva dichiarazione</button></div>
        </div>
        <aside className="preview-panel declaration-preview-panel"><div className="preview-panel-top"><div><span className="preview-live-dot" /><strong>Anteprima dichiarazione</strong></div><button className="icon-button" onClick={printDocument} title="Stampa o salva PDF" aria-label="Stampa o salva PDF">PDF</button></div><div className="declaration-preview-viewport" ref={viewportRef}><DeclarationPages data={form} total={pageCount} scale={previewScale} /></div><div className="preview-hint">L’anteprima viene stampata così com’è: scegli “Salva come PDF” nella finestra di stampa del browser.</div><div className="declaration-status" role="status">{status}</div></aside>
      </div>
    </>}
  </section>;
}
