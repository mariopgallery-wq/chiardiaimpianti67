import React, { useState } from 'react';
import { ArrowRight, CloudOff, KeyRound, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase.js';
import { withTimeout } from '../../lib/async.js';
import Brand from '../../components/common/Brand.jsx';

export function AuthScreen() {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('info');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      if (mode === 'signup') {
        const result = await withTimeout(supabase.auth.signUp({ email: email.trim(), password }), 12000);
        if (result.error) throw result.error;
        setMessageType('success');
        setMessage(result.data.session
          ? 'Account creato. Sto aprendo l’app…'
          : 'Account creato. Se la conferma e-mail è attiva, apri il messaggio ricevuto e conferma l’indirizzo, poi accedi.');
        if (result.data.session?.user) window.dispatchEvent(new CustomEvent('preventivi:authenticated', { detail: result.data.session.user }));
        else setMode('login');
      } else {
        const result = await withTimeout(supabase.auth.signInWithPassword({ email: email.trim(), password }), 12000,
          'Supabase non risponde entro 12 secondi. Controlla la connessione, il progetto e le impostazioni di autenticazione.');
        if (result.error) throw result.error;
        setMessageType('success'); setMessage('Accesso verificato. Caricamento dei tuoi preventivi…');
        window.dispatchEvent(new CustomEvent('preventivi:authenticated', { detail: result.data.user }));
      }
    } catch (error) {
      console.error('Autenticazione Supabase:', error);
      setMessageType('error');
      const raw = error?.message || 'Accesso non riuscito. Riprova.';
      setMessage(raw.includes('Invalid login credentials') ? 'E-mail o password non corretti.'
        : raw.includes('Email not confirmed') ? 'Devi prima confermare l’indirizzo e-mail dal messaggio ricevuto da Supabase.'
        : raw.includes('Failed to fetch') ? 'Impossibile raggiungere Supabase. Verifica URL, chiave pubblicabile, connessione e rete.'
        : raw);
    } finally { setBusy(false); }
  };

  const resetPassword = async () => {
    if (!email.trim()) { setMessageType('error'); setMessage('Inserisci prima l’indirizzo e-mail.'); return; }
    setBusy(true); setMessage('');
    try {
      const { error } = await withTimeout(supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: new URL(import.meta.env.BASE_URL, window.location.href).href }), 12000);
      if (error) throw error;
      setMessageType('success'); setMessage('Se l’indirizzo è registrato, riceverai un link per reimpostare la password.');
    } catch (error) { setMessageType('error'); setMessage(error.message || 'Impossibile inviare il link.'); }
    finally { setBusy(false); }
  };

  return <div className="auth-page">
    <div className="auth-ambient auth-ambient-one" /><div className="auth-ambient auth-ambient-two" />
    <main className="auth-card">
      <div className="auth-top"><Brand /><span className="secure-pill"><ShieldCheck size={14} /> Area riservata</span></div>
      <div className="auth-title"><div className="auth-kicker">GESTIONE PROFESSIONALE</div><h1>{mode === 'signup' ? 'Crea il tuo account' : 'Bentornato'}</h1><p>{mode === 'signup' ? 'Crea l’accesso per sincronizzare preventivi, clienti e catalogo.' : 'Accedi per ritrovare preventivi e clienti su tutti i tuoi dispositivi.'}</p></div>
      <form onSubmit={submit} className="auth-form">
        <label htmlFor="auth-email">E-mail</label>
        <div className="input-icon-wrap"><Mail size={18} /><input id="auth-email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="nome@azienda.it" /></div>
        <label htmlFor="auth-password">Password</label>
        <div className="input-icon-wrap"><KeyRound size={18} /><input id="auth-password" type="password" required minLength={mode === 'signup' ? 12 : 6} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} placeholder={mode === 'signup' ? "Almeno 12 caratteri" : "Password"} /></div>
        {mode === 'login' && <button className="text-button forgot-button" type="button" onClick={resetPassword} disabled={busy}>Password dimenticata?</button>}
        <button className="button button-primary button-wide auth-submit" type="submit" disabled={busy}>{busy ? <><span className="spinner" /> {mode === 'signup' ? 'Creazione account…' : 'Accesso in corso…'}</> : <>{mode === 'signup' ? 'Crea account' : 'Accedi'} <ArrowRight size={17} /></>}</button>
      </form>
      {message && <div className={`message message-${messageType}`} role="status">{message}</div>}
      <div className="auth-switch">{mode === 'signup' ? 'Hai già un account?' : 'Non hai ancora un account?'} <button type="button" className="text-button" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setMessage(''); }}>{mode === 'signup' ? 'Accedi' : 'Registrati'}</button></div>
      <div className="auth-foot"><ShieldCheck size={15} /> Connessione protetta · Sincronizzazione tramite Supabase</div>
    </main>
    <div className="auth-bottom">PREVENTIVI PRO <span>·</span> CHIARADIA IMPIANTI</div>
  </div>;
}

export function PasswordRecoveryScreen({ onComplete }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('error');

  const submit = async (event) => {
    event.preventDefault();
    if (password.length < 12) { setMessage('La nuova password deve contenere almeno 12 caratteri.'); return; }
    if (password !== confirmPassword) { setMessage('Le due password non coincidono.'); return; }
    setBusy(true); setMessage('');
    try {
      const result = await withTimeout(supabase.auth.updateUser({ password }), 12000,
        'La richiesta è scaduta. Richiedi un nuovo link e riprova.');
      if (result.error) throw result.error;
      setMessageType('success');
      setMessage('Password aggiornata. Sto riaprendo il tuo spazio cloud…');
      await onComplete();
    } catch (error) {
      setMessageType('error');
      setMessage(error?.message || 'Non è stato possibile aggiornare la password. Richiedi un nuovo link.');
    } finally { setBusy(false); }
  };

  return <div className="auth-page"><div className="auth-card">
    <div className="auth-top"><Brand /><span className="secure-pill"><ShieldCheck size={14} /> Recupero account</span></div>
    <div className="auth-title"><div className="auth-kicker">SICUREZZA ACCOUNT</div><h1>Imposta una nuova password</h1><p>Scegli una nuova password per il tuo account Preventivi Pro.</p></div>
    <form onSubmit={submit} className="auth-form">
      <label htmlFor="recovery-password">Nuova password</label>
      <div className="input-icon-wrap"><KeyRound size={18} /><input id="recovery-password" type="password" required minLength={12} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></div>
      <label htmlFor="recovery-confirm">Conferma password</label>
      <div className="input-icon-wrap"><KeyRound size={18} /><input id="recovery-confirm" type="password" required minLength={12} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} /></div>
      <button className="button button-primary button-wide auth-submit" type="submit" disabled={busy}>{busy ? <><span className="spinner" /> Salvataggio…</> : <>Aggiorna password <ArrowRight size={17} /></>}</button>
    </form>
    {message && <div className={`message message-${messageType}`} role="status">{message}</div>}
  </div></div>;
}

export function DatabaseUnavailable({ email, message, onRetry, onLogout, retrying }) {
  return <div className="auth-page"><main className="auth-card database-error-card">
    <div className="auth-top"><Brand /><span className="secure-pill"><CloudOff size={14} /> Database non disponibile</span></div>
    <div className="auth-title"><div className="auth-kicker">ACCESSO VERIFICATO</div><h1>Collegamento al cloud non riuscito</h1><p>L’account {email ? <strong>{email}</strong> : 'autenticato'} è valido, ma l’app non può aprire i dati perché il database non ha risposto correttamente.</p></div>
    <div className="message message-error" role="alert">{message || 'Verifica che la tabella preventivi_workspace esista nel progetto Supabase corretto e che le policy RLS siano attive.'}</div>
    <p className="database-error-note">Per evitare di mostrare dati incompleti o fingere un salvataggio, l’area di lavoro rimane bloccata finché il collegamento cloud non torna operativo.</p>
    <div className="database-error-actions"><button className="button button-primary button-wide" type="button" onClick={onRetry} disabled={retrying}>{retrying ? <><span className="spinner" /> Verifica in corso…</> : <><RefreshCw size={16} /> Riprova collegamento</>}</button><button className="button button-secondary button-wide" type="button" onClick={onLogout}>Esci dall’account</button></div>
  </main></div>;
}
