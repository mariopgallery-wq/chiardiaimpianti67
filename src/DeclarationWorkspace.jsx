import React, { useEffect, useMemo, useRef, useState } from 'react';
import declarationHtml from './Editor_dichiarazione_conformita.html?raw';

function buildEditorHtml() {
  let html = declarationHtml;
  html = html.replace(
    "function persist(){try{localStorage.setItem('chiaradia-dichiarazione',JSON.stringify(state));document.getElementById('status').textContent='Bozza salvata automaticamente in questo browser.'}",
    "function persist(){try{localStorage.setItem('chiaradia-dichiarazione',JSON.stringify(state));window.parent.postMessage({type:'declaration-state',state:JSON.parse(JSON.stringify(state))},'*');document.getElementById('status').textContent='Modifiche salvate nell’archivio dell’app.'}"
  );
  const bridge = `<script>
  window.addEventListener('message',function(event){
    if(!event.data||event.data.type!=='declaration-load')return;
    try{state=Object.assign({},defaults,event.data.state||{});state.signatures=Object.assign({},defaults.signatures,(event.data.state||{}).signatures||{});render();document.getElementById('status').textContent='Documento caricato dall’archivio Preventivi Pro.';}catch(error){console.error(error);}
  });
  document.getElementById('saveBtn').addEventListener('click',function(){window.parent.postMessage({type:'declaration-save',state:JSON.parse(JSON.stringify(state))},'*');});
  window.parent.postMessage({type:'declaration-ready'},'*');
  </script>`;
  html = html.replace('</body>', `${bridge}</body>`);
  html = html.replace('</head>', `<style>
    body{background:#f3f5f7}
    .appbar{position:sticky}
    .layout{max-width:1800px}
    @media(max-width:800px){.page{zoom:.62}}
  </style></head>`);
  return html;
}

const EMPTY = null;
export default function DeclarationWorkspace({ records = [], onChange, notify }) {
  const [mode, setMode] = useState('archive');
  const [activeId, setActiveId] = useState(null);
  const [search, setSearch] = useState('');
  const [pendingState, setPendingState] = useState(null);
  const frameRef = useRef(null);
  const html = useMemo(buildEditorHtml, []);
  const active = records.find(item => item.id === activeId) || null;

  useEffect(() => {
    const receive = (event) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      const data = event.data || {};
      if (data.type === 'declaration-ready') {
        frameRef.current?.contentWindow?.postMessage({ type: 'declaration-load', state: pendingState || active?.data || {} }, '*');
      }
      if (data.type === 'declaration-state') {
        setPendingState(data.state);
        if (activeId) onChange(records.map(item => item.id === activeId ? { ...item, data: data.state, updatedAt: new Date().toISOString(), client: data.state.client || item.client, docNo: data.state.docNo || item.docNo, issueDate: data.state.issueDate || item.issueDate } : item));
      }
      if (data.type === 'declaration-pdf') {
        if (!(data.blob instanceof Blob) || data.blob.type !== 'application/pdf') {
          notify?.('Il file PDF generato non è valido. Riprova.');
          return;
        }
        const url = URL.createObjectURL(data.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = data.filename || 'dichiarazione-di-conformita.pdf';
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      if (data.type === 'declaration-save') saveRecord(data.state);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [activeId, active, records, onChange, pendingState, notify]);

  const saveRecord = (data = pendingState) => {
    if (!data) { notify?.('Compila almeno un campo prima di salvare.'); return; }
    const now = new Date().toISOString();
    if (activeId) {
      onChange(records.map(item => item.id === activeId ? { ...item, data, client: data.client || '', docNo: data.docNo || '', issueDate: data.issueDate || '', updatedAt: now } : item));
      notify?.('Dichiarazione salvata nell’archivio.');
    } else {
      const item = { id: `dc-${Date.now()}`, data, client: data.client || '', docNo: data.docNo || '', issueDate: data.issueDate || '', createdAt: now, updatedAt: now };
      onChange([item, ...records]); setActiveId(item.id);
      notify?.('Dichiarazione aggiunta all’archivio.');
    }
  };
  const createNew = () => { setActiveId(null); setPendingState({}); setMode('editor'); };
  const edit = (item) => { setActiveId(item.id); setPendingState(item.data || {}); setMode('editor'); };
  const remove = (item) => {
    if (!window.confirm(`Eliminare la dichiarazione ${item.docNo || ''} di ${item.client || 'questo cliente'}?`)) return;
    onChange(records.filter(record => record.id !== item.id));
    notify?.('Dichiarazione eliminata.');
  };
  const filtered = records.filter(item => `${item.client} ${item.docNo} ${item.issueDate}`.toLowerCase().includes(search.toLowerCase())).sort((a,b) => String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));

  return <section className="declaration-workspace">
    {mode === 'archive' ? <>
      <div className="page-heading"><div><div className="eyebrow">DOCUMENTI IMPIANTISTICI</div><h1>Dichiarazioni di conformità</h1><p>Archivio indipendente dei documenti, con editor e PDF multipagina.</p></div><button className="button button-primary" onClick={createNew}>＋ Nuova dichiarazione</button></div>
      <div className="surface" style={{padding:18,marginBottom:16}}>
        <input className="declaration-search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Cerca per cliente, numero o data…" aria-label="Cerca dichiarazioni"/>
        <div className="declaration-list">
          {filtered.length ? filtered.map(item=><article className="declaration-card" key={item.id}>
            <div className="declaration-card-icon">▤</div><div className="declaration-card-main"><strong>Dichiarazione {item.docNo ? `N° ${item.docNo}` : 'senza numero'}</strong><span>{item.client || 'Cliente non indicato'} · {item.issueDate || 'Data non indicata'}</span><small>Ultima modifica: {item.updatedAt ? new Date(item.updatedAt).toLocaleString('it-IT') : '—'}</small></div>
            <div className="declaration-card-actions"><button className="button button-secondary button-small" onClick={()=>edit(item)}>Apri / Modifica</button><button className="icon-button" title="Elimina dichiarazione" onClick={()=>remove(item)}>×</button></div>
          </article>) : <div className="declaration-empty"><strong>Nessuna dichiarazione archiviata</strong><p>Crea una nuova dichiarazione per iniziare. I documenti resteranno separati dall’archivio preventivi.</p></div>}
        </div>
      </div>
    </> : <>
      <div className="page-heading"><div><div className="eyebrow">EDITOR DOCUMENTO</div><h1>{active ? `Modifica dichiarazione ${active.docNo || ''}` : 'Nuova dichiarazione di conformità'}</h1><p>Compila il modello, controlla l’anteprima e salva nell’archivio dedicato.</p></div><div className="heading-actions"><button className="button button-secondary" onClick={()=>setMode('archive')}>← Torna all’archivio</button><button className="button button-primary" onClick={()=>saveRecord()}>Salva dichiarazione</button></div></div>
      <div className="declaration-frame-wrap"><iframe ref={frameRef} title="Editor dichiarazione di conformità" srcDoc={html} className="declaration-frame" sandbox="allow-scripts allow-same-origin allow-downloads allow-modals"/></div>
    </>}
  </section>;
}
