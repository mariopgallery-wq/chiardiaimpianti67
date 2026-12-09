import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Building2, Check, Cloud, Download, RefreshCw } from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../lib/domain.js';
import { LOGO_URL } from '../../config/branding.js';
import BackupInput from '../../components/forms/BackupInput.jsx';
import { assertSafeImageFile, assertImageDimensions, FILE_LIMITS } from '../../lib/security.js';

export default function SettingsManager({ settings, save, exportBackup, importBackup, syncState, syncMessage, retrySync }) {
  const [form, setForm] = useState({ ...DEFAULT_SETTINGS, ...settings });
  const fileRef = useRef(null);
  const stampRef = useRef(null);
  useEffect(() => setForm({ ...DEFAULT_SETTINGS, ...settings }), [settings]);
  const field = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  const uploadLogo = (file) => {
    if (!file) return;
    try { assertSafeImageFile(file, FILE_LIMITS.logoBytes, 'Logo'); }
    catch (error) { alert(error.message); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const image = new Image();
      image.onload = () => {
        try {
          assertImageDimensions(image.naturalWidth, image.naturalHeight, FILE_LIMITS.imagePixels, 'Logo');
          field('logoData', dataUrl);
        } catch (error) { alert(error.message); }
      };
      image.onerror = () => alert('Il file selezionato non è un’immagine valida.');
      image.src = dataUrl;
    };
    reader.onerror = () => alert('Impossibile leggere il file logo selezionato.');
    reader.readAsDataURL(file);
  };
  const uploadCompanyStamp = (file) => {
    if (!file) return;
    try { assertSafeImageFile(file, FILE_LIMITS.storedImageBytes, 'Firma e timbro'); }
    catch (error) { alert(error.message); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const original = String(reader.result || '');
      const image = new Image();
      image.onload = () => {
        try {
          assertImageDimensions(image.naturalWidth, image.naturalHeight, FILE_LIMITS.imagePixels, 'Firma e timbro');
          const canvas = document.createElement('canvas'); canvas.width=image.naturalWidth; canvas.height=image.naturalHeight;
          const ctx=canvas.getContext('2d',{willReadFrequently:true}); ctx.drawImage(image,0,0);
          const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
          for(let i=0;i<pixels.data.length;i+=4){
            const r=pixels.data[i],g=pixels.data[i+1],b=pixels.data[i+2];
            const whiteness=Math.min(r,g,b);
            if(r>238 && g>238 && b>238) pixels.data[i+3]=0;
            else if(whiteness>205) pixels.data[i+3]=Math.min(pixels.data[i+3],Math.round((238-whiteness)*255/33));
          }
          ctx.putImageData(pixels,0,0);
          field('companyStampOriginal',original);
          field('companyStampData',canvas.toDataURL('image/png'));
        } catch(error) { alert(error.message); }
      };
      image.onerror=()=>alert('Immagine firma/timbro non valida.');
      image.src=original;
    };
    reader.onerror=()=>alert('Impossibile leggere l’immagine.');
    reader.readAsDataURL(file);
  };
  return <div className="settings-layout"><section className="surface form-card settings-main"><div className="form-card-heading"><span className="settings-heading-icon"><Building2 size={19} /></span><div><h2>Dati aziendali</h2><p>Questi dati saranno stampati nell’intestazione del preventivo.</p></div></div>
    <form onSubmit={e => { e.preventDefault(); save(form); }}><div className="settings-logo-row"><div className="settings-logo-preview"><img src={form.logoData || LOGO_URL} alt="Logo aziendale" /></div><div><strong>Logo Chiaradia Impianti</strong><p>È già impostato il logo che hai fornito. Puoi sostituirlo solo se necessario.</p><div className="inline-actions"><button type="button" className="button button-secondary button-small" onClick={() => fileRef.current?.click()}><ArrowDownToLine size={15} /> Carica logo</button>{form.logoData && <button type="button" className="text-button" onClick={() => field('logoData', '')}>Ripristina logo originale</button>}</div><input className="file-input-hidden" ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { uploadLogo(e.target.files?.[0]); e.target.value = ''; }} /></div></div>
    <section className="surface form-card" style={{marginTop:16}}>
      <div className="form-card-heading"><span className="settings-heading-icon"><Building2 size={19} /></span><div><h2>Firma e timbro aziendale</h2><p>Conserva l’originale e crea una copia PNG con sfondo chiaro rimosso.</p></div></div>
      <input ref={stampRef} className="file-input-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{uploadCompanyStamp(e.target.files?.[0]);e.target.value='';}} />
      <div className="settings-logo-row">
        <div className="settings-logo-preview" style={{background:'repeating-conic-gradient(#ddd 0% 25%,#fff 0% 50%) 50% / 12px 12px'}}>{form.companyStampData && <img src={form.companyStampData} alt="Firma e timbro con sfondo trasparente"/>}</div>
        <div><strong>Immagine firma con timbro</strong><p>La rimozione automatica agisce sui pixel quasi bianchi: controlla il risultato prima di utilizzarlo.</p>
          <div className="inline-actions"><button type="button" className="button button-secondary button-small" onClick={()=>stampRef.current?.click()}>Carica firma e timbro</button>{form.companyStampOriginal && <button type="button" className="text-button" onClick={()=>field('companyStampData',form.companyStampOriginal)}>Ripristina originale</button>}</div>
        </div>
      </div>
      <div className="form-grid form-grid-two">
        <div className="field"><label>Larghezza stampa (mm)</label><input type="number" min="10" max="100" value={form.companyStampWidthMm||45} onChange={e=>field('companyStampWidthMm',Math.max(10,Math.min(100,Number(e.target.value)||45)))}/></div>
        <div className="field"><label>Altezza stampa (mm)</label><input type="number" min="5" max="60" value={form.companyStampHeightMm||22} onChange={e=>field('companyStampHeightMm',Math.max(5,Math.min(60,Number(e.target.value)||22)))}/></div>
      </div>
      <p className="form-help">Il timbro aziendale è distinto dalle firme personali di committente e dichiarante. Salva le impostazioni per conservarlo.</p>
    </section>
    <div className="form-grid form-grid-two"><div className="field"><label htmlFor="s-name">Ragione sociale / intestazione</label><input id="s-name" value={form.name} onChange={e => field('name', e.target.value)} /></div><div className="field"><label htmlFor="s-contact">Referente</label><input id="s-contact" value={form.contact} onChange={e => field('contact', e.target.value)} /></div></div>
    <div className="form-grid form-grid-two"><div className="field"><label htmlFor="s-address">Indirizzo</label><input id="s-address" value={form.address} onChange={e => field('address', e.target.value)} /></div><div className="field"><label htmlFor="s-city">CAP e città</label><input id="s-city" value={form.city} onChange={e => field('city', e.target.value)} /></div></div>
    <div className="form-grid form-grid-two"><div className="field"><label htmlFor="s-vat">Partita IVA</label><input id="s-vat" value={form.vat} onChange={e => field('vat', e.target.value)} /></div><div className="field"><label htmlFor="s-phone">Cellulare</label><input id="s-phone" value={form.phone} onChange={e => field('phone', e.target.value)} /></div></div>
    <div className="form-grid form-grid-two"><div className="field"><label htmlFor="s-pec">PEC</label><input id="s-pec" type="email" value={form.pec} onChange={e => field('pec', e.target.value)} /></div><div className="field"><label htmlFor="s-email">E-mail</label><input id="s-email" type="email" value={form.email} onChange={e => field('email', e.target.value)} /></div></div>
    <div className="form-grid form-grid-two"><div className="field"><label htmlFor="s-vat-default">IVA predefinita (%)</label><input id="s-vat-default" type="number" min="0" max="100" step="0.1" value={form.defaultVat} onChange={e => field('defaultVat', e.target.value)} /></div><div className="field"><label htmlFor="s-payment-default">Termini predefiniti</label><textarea id="s-payment-default" rows={2} value={form.payment} onChange={e => field('payment', e.target.value)} /></div></div>
    <div className="settings-form-footer"><button className="button button-primary" type="submit"><Check size={17} /> Salva impostazioni</button></div></form>
  </section><aside className="settings-side-stack"><section className="surface settings-side-card"><span className="side-illustration"><Cloud size={23} /></span><h2>Backup e sincronizzazione</h2><p>Il cloud salva preventivi, rubrica, catalogo e impostazioni. Puoi anche esportare una copia indipendente.</p><div className={`sync-status-block ${syncState === 'error' ? 'is-error' : syncState === 'synced' ? 'is-good' : ''}`}><span className="sync-dot" /><div><strong>{syncState === 'synced' ? 'Collegato' : syncState === 'error' ? 'Da verificare' : 'In aggiornamento'}</strong><small>{syncMessage || 'Stato della sincronizzazione'}</small></div></div><button className="button button-secondary button-wide" onClick={retrySync}><RefreshCw size={16} /> Sincronizza adesso</button></section><section className="surface settings-side-card"><span className="side-illustration side-illustration-gold"><Download size={22} /></span><h2>Backup manuale</h2><p>Scarica tutti i dati in formato JSON o ripristina un backup precedente.</p><button className="button button-secondary button-wide" onClick={exportBackup}><Download size={16} /> Esporta backup</button><BackupInput onImport={importBackup} /></section></aside></div>;
}
