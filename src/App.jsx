import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AirVent, ArrowLeft, ArrowRight, BadgeCheck, BookOpen, ClipboardPaste, Building2, Check, CheckCircle2, CircleHelp, Cloud, Folder, FolderOpen, FolderPlus, CloudOff, Copy, FilePlus2, FileText, Filter, Home, LogOut, Menu, MoreHorizontal, Pencil, Plus, Printer, RefreshCw, Search, Settings, Share2, ShieldCheck, Snowflake, Trash2, UserRound, Users, Wrench, X, Zap, Eye, EyeOff, History, ChevronDown } from 'lucide-react';
import { supabase } from './lib/supabase.js';
import { extractDocumentText } from './features/quotes/documentImport.js';
import { withTimeout } from './lib/async.js';
import { CATEGORIES, DEFAULT_SETTINGS, PAYMENT_TERM_OPTIONS, defaultDb, normalizeDb, calcTotal, money, formatDate, todayISO, quoteNumber, newDraft, escapeName, quoteWorkSummary } from './lib/domain.js';
import { parseQuoteText } from './lib/importQuote.js';
import { createQuotePdf } from './lib/shareQuotePdf.js';
import { parsePastedWorkLines } from './lib/pasteWorkLines.js';
import { flattenQuoteSections, normalizeQuoteSections, quoteHasWork, quoteLinePriceTotal, quoteSectionsFor } from './lib/quoteSections.js';
import { assertFileSize, FILE_LIMITS } from './lib/security.js';
import DeclarationWorkspace from './DeclarationWorkspace.jsx';
import FgasWorkspace from './FgasWorkspace.jsx';
import Brand from './components/common/Brand.jsx';
import EmptyState from './components/common/EmptyState.jsx';
import { AuthScreen, PasswordRecoveryScreen, DatabaseUnavailable } from './features/auth/AuthScreens.jsx';
import QuoteDocument, { buildQuotePdfBasename } from './features/quotes/QuoteDocument.jsx';
import CatalogManager from './features/catalog/CatalogManager.jsx';
import SettingsManager from './features/settings/SettingsManager.jsx';
import TrashAndTemplates from './features/archive/TrashAndTemplates.jsx';
import ImportQuoteModal from './features/quotes/ImportQuoteModal.jsx';
import QuoteSectionsEditor from './features/quotes/QuoteSectionsEditor.jsx';
import RichTextField from './features/quotes/RichTextField.jsx';
import QuoteTextToolbar from './features/quotes/QuoteTextToolbar.jsx';
import { QuoteTextEditorProvider } from './features/quotes/QuoteTextEditorContext.jsx';
import ClientEditModal from './features/clients/ClientEditModal.jsx';

const ALL_FOLDERS = '__all__';
const NO_FOLDER = '__none__';
const CATEGORY_ICONS = [Activity, Zap, AirVent, Wrench, ShieldCheck, Eye, Building2];

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [ready, setReady] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [db, setDb] = useState(defaultDb);
  const [view, setView] = useState('home');
  const [draft, setDraft] = useState(null);
  const [syncState, setSyncState] = useState('idle');
  const [syncMessage, setSyncMessage] = useState('');
  const [toast, setToast] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [historyCategory, setHistoryCategory] = useState('Tutti');
  const [historyFolderFilter, setHistoryFolderFilter] = useState(ALL_FOLDERS);
  const [historySort, setHistorySort] = useState('date-desc');
  const [revisionHistoryOpen, setRevisionHistoryOpen] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFilter, setCatalogFilter] = useState('Tutti');
  const [catalogSort, setCatalogSort] = useState('name-asc');
  const [clientSearch, setClientSearch] = useState('');
  const [clientCategory, setClientCategory] = useState('Tutti');
  const [clientSort, setClientSort] = useState('name-asc');
  const [dashboardCategory, setDashboardCategory] = useState('Tutti');
  const [dashboardSort, setDashboardSort] = useState('date-desc');
  const [quoteImport, setQuoteImport] = useState(null);
  const [pasteWorkOpen, setPasteWorkOpen] = useState(false);
  const [pasteWorkText, setPasteWorkText] = useState('');
  const [pasteWorkPreview, setPasteWorkPreview] = useState([]);
  const [importBusy, setImportBusy] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const mobileMenuPanelRef = useRef(null);
  const mobileMenuCloseRef = useRef(null);
  const mobileMenuOpenerRef = useRef(null);
  const cloudTimer = useRef(null);
  const toastTimer = useRef(null);
  const savingRef = useRef(false);
  const syncPendingRef = useRef(false);
  const lineDragTimer = useRef(null);
  const lineDragRef = useRef(null);
  const [draggingLineId, setDraggingLineId] = useState(null);
  const [draggingQuoteId, setDraggingQuoteId] = useState(null);
  const [dragOverFolderId, setDragOverFolderId] = useState(null);
  const latestDbRef = useRef(db);

  useEffect(() => {
    if (view !== 'editor') setRevisionHistoryOpen(false);
  }, [view]);

  useEffect(() => {
    if (!showMobileMenu) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    mobileMenuCloseRef.current?.focus();
    const handleMenuKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setShowMobileMenu(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [...(mobileMenuPanelRef.current?.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') || [])];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleMenuKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleMenuKeyDown);
      mobileMenuOpenerRef.current?.focus();
      mobileMenuOpenerRef.current = null;
    };
  }, [showMobileMenu]);

  const shareQuote = async (quote) => {
    if (!quote) return;
    try {
      const blob = await createQuotePdf(quote, db.settings);
      const base = buildQuotePdfBasename(quote).replace(/[^a-z0-9._ -]/gi, '_');
      const file = new File([blob], `${base}.pdf`, { type: 'application/pdf' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `Preventivo ${quote.number || ''}`, text: `Preventivo ${quote.number || ''} - ${quote.client || ''}` });
        return;
      }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = file.name; document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      const message = encodeURIComponent(`Ti invio il preventivo ${quote.number || ''} per ${quote.client || ''}. Ho scaricato il PDF: allegalo a questa chat.`);
      window.open(`https://wa.me/?text=${message}`, '_blank', 'noopener,noreferrer');
      notify('PDF scaricato. In WhatsApp allega il file appena scaricato.');
    } catch (error) {
      if (error?.name !== 'AbortError') { console.error('Condivisione preventivo non riuscita', error); notify('Non è stato possibile condividere il PDF. Riprova o usa Stampa / Salva PDF.'); }
    }
  };
  const insertPastedLines = () => {
    const selected = pasteWorkPreview.filter(line => line.selected && line.desc.trim()).map(line => ({ id: `l${Date.now()}${Math.random()}`, desc: line.desc.trim(), quantity: line.quantity, internalPrice: null, showPrice: false }));
    if (!selected.length) { notify('Seleziona almeno una voce da inserire.'); return; }
    setDraft(previous => ({ ...previous, lines: [...(previous.lines || []).filter(line => String(line.desc || '').trim()), ...selected] }));
    setPasteWorkOpen(false); setPasteWorkText(''); setPasteWorkPreview([]);
    notify(`${selected.length} voci inserite. Controlla descrizioni e quantità prima di salvare.`);
  };

  const printQuote = () => {
    if (!draft) return;
    const previousTitle = document.title;
    // Attiva una modalità di stampa isolata: nell'output resta visibile soltanto
    // il documento A4, anche se l'editor contiene cronologia e ripristini aperti.
    document.body.classList.add('print-quote-only');
    const restorePrintState = () => {
      document.title = previousTitle;
      document.body.classList.remove('print-quote-only');
    };
    document.title = buildQuotePdfBasename(draft);
    window.addEventListener('afterprint', restorePrintState, { once: true });
    try {
      window.print();
    } catch (error) {
      window.removeEventListener('afterprint', restorePrintState);
      restorePrintState();
      throw error;
    }
  };
  latestDbRef.current = db;

  const notify = useCallback((message) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 3500);
  }, []);

  const hydrateUser = useCallback(async (nextUser) => {
    setBooting(false); setReady(false); setCloudReady(false); setUser(nextUser);
    setSyncState('loading'); setSyncMessage('Recupero dei dati dal database cloud…');
    try {
      const result = await withTimeout(
        supabase.from('preventivi_workspace').select('data').eq('user_id', nextUser.id).maybeSingle(),
        12000,
        'Accesso riuscito, ma il database non risponde entro 12 secondi.'
      );
      if (result.error) throw result.error;
      if (result.data?.data && typeof result.data.data === 'object') {
        setDb(normalizeDb(result.data.data));
        setSyncState('synced'); setSyncMessage('Dati caricati dal database cloud');
      } else {
        // A new account receives a cloud workspace, only after the upsert is confirmed.
        const seed = defaultDb();
        const resultSave = await withTimeout(supabase.from('preventivi_workspace').upsert({
          user_id: nextUser.id, data: seed, updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' }), 12000, 'Non è stato possibile inizializzare il workspace cloud.');
        if (resultSave.error) throw resultSave.error;
        setDb(seed);
        setSyncState('synced'); setSyncMessage('Database cloud inizializzato');
      }
      setCloudReady(true);
    } catch (error) {
      console.error('Caricamento database cloud:', error);
      setDb(defaultDb());
      setCloudReady(false);
      setSyncState('error');
      setSyncMessage(error.message || 'Database cloud non raggiungibile. Verifica configurazione, tabella e policy RLS.');
    } finally {
      setReady(true); setView('home'); setDraft(null); setBooting(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' && alive) setPasswordRecovery(true);
      if (event === 'SIGNED_OUT' && alive) {
        setUser(null); setReady(false); setCloudReady(false); setBooting(false); setPasswordRecovery(false); setView('home'); setDraft(null); setSyncState('idle');
      }
    });
    (async () => {
      try {
        const result = await withTimeout(supabase.auth.getSession(), 12000, 'Verifica sessione scaduta. Ricarica la pagina.');
        if (!alive) return;
        if (result.error) throw result.error;
        if (result.data.session?.user) await hydrateUser(result.data.session.user);
        else { setBooting(false); setReady(false); }
      } catch (error) {
        if (alive) { console.error('Sessione Supabase:', error); setBooting(false); setSyncMessage(error.message || 'Impossibile verificare la sessione.'); }
      }
    })();
    const onAuthenticated = async () => {
      // Never trust a user object passed through a DOM event: revalidate the
      // active session against Supabase before loading any account workspace.
      try {
        const { data, error } = await supabase.auth.getUser();
        if (alive && !error && data?.user) await hydrateUser(data.user);
      } catch (error) {
        if (alive) console.error('Verifica account autenticato:', error);
      }
    };
    window.addEventListener('preventivi:authenticated', onAuthenticated);
    return () => { alive = false; authListener.subscription.unsubscribe(); window.removeEventListener('preventivi:authenticated', onAuthenticated); clearTimeout(cloudTimer.current); clearTimeout(toastTimer.current); };
  }, [hydrateUser]);

  // Il database cloud è la fonte primaria. Le scritture vengono accodate per non perdere
  // l'ultima modifica se una richiesta precedente è ancora in corso.
  useEffect(() => {
    if (!ready || !cloudReady || !user) return;
    clearTimeout(cloudTimer.current);
    cloudTimer.current = setTimeout(async () => {
      if (savingRef.current) {
        syncPendingRef.current = true;
        return;
      }
      savingRef.current = true;
      let lastSavedSnapshot = null;
      try {
        do {
          syncPendingRef.current = false;
          const snapshot = latestDbRef.current;
          setSyncState('saving'); setSyncMessage('Salvataggio sul database cloud…');
          const result = await withTimeout(supabase.from('preventivi_workspace').upsert({
            user_id: user.id, data: snapshot, updated_at: new Date().toISOString(),
          }, { onConflict: 'user_id' }), 12000, 'Il salvataggio cloud ha superato 12 secondi.');
          if (result.error) throw result.error;
          lastSavedSnapshot = snapshot;
          // Se l'utente ha modificato i dati durante il salvataggio, scrivi anche l'ultima versione.
        } while (syncPendingRef.current || latestDbRef.current !== lastSavedSnapshot);
        setSyncState('synced'); setSyncMessage('Tutti i dati sono sincronizzati nel database cloud');
      } catch (error) {
        console.error('Salvataggio cloud:', error);
        setSyncState('error');
        setSyncMessage(`${error.message || 'Sincronizzazione non riuscita.'} Le modifiche non sono confermate nel cloud: esporta un backup prima di chiudere la pagina.`);
      } finally {
        savingRef.current = false;
        const newerSnapshotExists = Boolean(lastSavedSnapshot && latestDbRef.current !== lastSavedSnapshot);
        syncPendingRef.current = false;
        // Copre una modifica arrivata nell'ultimo istante della richiesta. In caso di errore
        // non avvia un ciclo infinito di retry: l'utente può premere Riprova.
        if (newerSnapshotExists) {
          clearTimeout(cloudTimer.current);
          cloudTimer.current = setTimeout(() => {
            if (user && cloudReady) setDb(current => ({ ...current }));
          }, 50);
        }
      }
    }, 850);
    return () => clearTimeout(cloudTimer.current);
  }, [db, ready, cloudReady, user]);

  const updateDb = useCallback((updater) => setDb(previous => {
    const next = typeof updater === 'function' ? updater(previous) : updater;
    return normalizeDb(next);
  }), []);

  const createQuoteFolder = () => {
    const rawName = window.prompt('Nome della nuova cartella (es. 2026, Condominio Rossi, Cantieri):');
    const name = String(rawName || '').trim();
    if (!name) return;
    if (db.quoteFolders.some(folder => escapeName(folder.name) === escapeName(name))) { notify('Esiste già una cartella con questo nome.'); return; }
    const folder = { id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name, createdAt: new Date().toISOString() };
    updateDb(previous => ({ ...previous, quoteFolders: [...(previous.quoteFolders || []), folder] }));
    setHistoryFolderFilter(folder.id);
    notify(`Cartella “${name}” creata.`);
  };
  const renameQuoteFolder = (folder) => {
    const rawName = window.prompt('Nuovo nome della cartella:', folder.name);
    const name = String(rawName || '').trim();
    if (!name || name === folder.name) return;
    if (db.quoteFolders.some(item => item.id !== folder.id && escapeName(item.name) === escapeName(name))) { notify('Esiste già una cartella con questo nome.'); return; }
    updateDb(previous => ({ ...previous, quoteFolders: (previous.quoteFolders || []).map(item => item.id === folder.id ? { ...item, name } : item) }));
    notify('Nome della cartella aggiornato.');
  };
  const deleteQuoteFolder = (folder) => {
    const count = db.quotes.filter(quote => quote.folderId === folder.id).length;
    if (!window.confirm(`Eliminare la cartella “${folder.name}”? I ${count} preventivi contenuti resteranno nell’archivio, senza cartella.`)) return;
    updateDb(previous => ({ ...previous, quoteFolders: (previous.quoteFolders || []).filter(item => item.id !== folder.id), quotes: previous.quotes.map(quote => quote.folderId === folder.id ? { ...quote, folderId: '' } : quote) }));
    if (historyFolderFilter === folder.id) setHistoryFolderFilter(ALL_FOLDERS);
    notify('Cartella eliminata. I preventivi sono rimasti nell’archivio.');
  };
  const moveQuoteToFolder = (quoteId, folderId) => {
    const quote = db.quotes.find(item => item.id === quoteId);
    if (!quote) return;
    const nextFolderId = folderId || '';
    if (quote.folderId === nextFolderId) return;
    updateDb(previous => ({ ...previous, quotes: previous.quotes.map(item => item.id === quoteId ? { ...item, folderId: nextFolderId } : item) }));
    setHistoryFolderFilter(nextFolderId || NO_FOLDER);
    const targetName = nextFolderId ? (db.quoteFolders.find(folder => folder.id === nextFolderId)?.name || 'cartella') : 'Senza cartella';
    notify(`Preventivo ${quote.number || ''} spostato in “${targetName}”.`);
  };
  const handleFolderDragOver = (event, folderId) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    setDragOverFolderId(folderId);
  };
  const handleFolderDragLeave = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setDragOverFolderId(null);
  };
  const handleFolderDrop = (event, folderId) => {
    event.preventDefault();
    event.stopPropagation();
    const quoteId = event.dataTransfer?.getData('text/plain') || draggingQuoteId;
    setDragOverFolderId(null);
    setDraggingQuoteId(null);
    if (!quoteId) return;
    const quote = db.quotes.find(item => item.id === quoteId);
    if (!quote) return;
    moveQuoteToFolder(quoteId, folderId === NO_FOLDER ? '' : folderId);
  };

  const doLogout = async () => {
    setUserMenu(false);
    try { const { error } = await withTimeout(supabase.auth.signOut(), 10000); if (error) throw error; }
    catch (error) { notify(`Disconnessione: ${error.message || 'errore'}`); }
    setUser(null); setReady(false); setCloudReady(false); setSyncState('idle');
  };

  const linesForCategory = (category) => {
    const template = db.settings?.categoryTemplates?.[category];
    if (template?.confirmed && Array.isArray(template.lines) && template.lines.some(line => String(line || '').trim())) {
      return template.lines.filter(line => String(line || '').trim()).map((desc, index) => ({ id: `tpl-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 5)}`, desc: String(desc), quantity: '', internalPrice: null, showPrice: false }));
    }
    return [{ id: `l${Date.now()}`, desc: '', quantity: '', internalPrice: null, showPrice: false }];
  };
  const createQuote = () => {
    setRevisionHistoryOpen(false);
    // La bozza resta in memoria mentre si visitano le altre sezioni.
    if (draft) {
      setView('editor');
      setShowMobileMenu(false);
      notify('Preventivo ripreso: le modifiche in corso sono ancora disponibili.');
      return;
    }
    const next = newDraft(db);
    if (view === 'history' && historyFolderFilter !== ALL_FOLDERS && historyFolderFilter !== NO_FOLDER) next.folderId = historyFolderFilter;
    setDraft(next); setView('editor'); setShowMobileMenu(false);
  };
  const returnToArchive = () => {
    // Le modifiche dell'editor non vengono scritte nel workspace fino a Salva.
    // Un preventivo esistente resta quindi nella sua ultima versione salvata.
    finishLineDrag();
    setDraft(null);
    setView('history');
    setShowMobileMenu(false);
    notify('Modifiche non salvate annullate. La versione già presente in archivio è rimasta invariata.');
  };
  const confirmReplaceDraft = (nextAction) => {
    if (!draft) return true;
    const hasContent = Boolean(draft.id || draft.client?.trim() || draft.subtitle?.trim() ||
      draft.intro?.trim() || quoteHasWork(draft));
    return !hasContent || window.confirm(`Hai un preventivo con modifiche non salvate. Vuoi annullarle e ${nextAction}?`);
  };
  const createQuoteForCategory = (category) => {
    if (!confirmReplaceDraft('creare un preventivo per questo settore')) return;
    setRevisionHistoryOpen(false);
    const next = newDraft(db);
    next.category = category;
    setDraft(next); setView('editor'); setShowMobileMenu(false);
  };
  const createQuoteForClient = (client) => {
    if (!confirmReplaceDraft('creare un nuovo preventivo per questo cliente')) return;
    setRevisionHistoryOpen(false);
    const next = newDraft(db);
    next.client = client.name;
    next.address = client.address || '';
    next.tax = client.tax || '';
    next.place = client.place || '';
    next.phone = client.phone || '';
    next.email = client.email || '';
    next.pec = client.pec || '';
    setDraft(next); setView('editor'); setShowMobileMenu(false);
  };
  const changeDraftCategory = (category) => setDraft(previous => previous ? { ...previous, category } : previous);
  const editQuote = (quote) => {
    setRevisionHistoryOpen(false);
    if (draft?.id && draft.id === quote.id) {
      setView('editor'); setShowMobileMenu(false);
      notify('Preventivo ripreso con le modifiche ancora in corso.');
      return;
    }
    if (!confirmReplaceDraft('aprire il preventivo selezionato')) return;
    setDraft({ ...newDraft(db), ...quote, sections: quoteSectionsFor(quote), lines: Array.isArray(quote.lines) ? quote.lines.map(line => ({ ...line, internalPrice: line.internalPrice !== undefined ? line.internalPrice : (line.amount ?? null), desc: String(line.desc || '') })) : [], extraLines: Array.isArray(quote.extraLines) ? quote.extraLines.map(line => ({ ...line, internalPrice: line.internalPrice !== undefined ? line.internalPrice : (line.amount ?? null), desc: String(line.desc || '') })) : [] });
    setView('editor'); setShowMobileMenu(false);
  };
  const updateDraft = (key, value) => setDraft(previous => ({ ...previous, [key]: value }));
  const updateDraftRichText = (key, value, format) => setDraft(previous => ({ ...previous, [key]: value, formats: { ...(previous.formats || {}), [key]: format } }));
  const setElementVisibility = (key, visible) => setDraft(previous => ({
    ...previous,
    visibility: { ...(previous.visibility || {}), [key]: visible },
    ...(key === 'title' ? { showScopeTitle: visible } : {}),
    ...(key === 'subtitle' ? { showScopeSubtitle: visible } : {}),
  }));
  const updateLine = (id, value) => setDraft(previous => ({ ...previous, lines: previous.lines.map(line => line.id === id ? { ...line, desc: value } : line) }));
  const reorderLineAtPoint = (drag, clientX, clientY, targetRow = document.elementFromPoint(clientX, clientY)?.closest?.('.description-line[data-line-id]')) => {
    if (!draft) return;
    const targetId = targetRow?.getAttribute('data-line-id');
    if (!targetId || targetId === drag.id) return;
    const rect = targetRow.getBoundingClientRect();
    const insertAfter = clientY > rect.top + rect.height / 2;
    const position = `${targetId}:${insertAfter ? 'after' : 'before'}`;
    if (drag.lastPosition === position) return;
    drag.lastPosition = position;
    setDraft(previous => {
      if (!previous) return previous;
      const lines = [...previous.lines];
      const from = lines.findIndex(line => line.id === drag.id);
      if (from < 0) return previous;
      const [moved] = lines.splice(from, 1);
      const targetIndex = lines.findIndex(line => line.id === targetId);
      if (targetIndex < 0) return previous;
      const destination = targetIndex + (insertAfter ? 1 : 0);
      if (destination === from) return previous;
      lines.splice(destination, 0, moved);
      return { ...previous, lines };
    });
  };
  const finishLineDrag = () => {
    clearTimeout(lineDragTimer.current);
    lineDragTimer.current = null;
    lineDragRef.current = null;
    setDraggingLineId(null);
  };
  const startLineDrag = (event, id) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    clearTimeout(lineDragTimer.current);
    const target = event.currentTarget;
    const pointerId = event.pointerId;
    lineDragRef.current = {
      id, active: false, pointerId, lastPosition: null,
      lastClientX: event.clientX, lastClientY: event.clientY,
    };
    // Il puntatore resta agganciato al numero, mai alla casella descrizione.
    try { target.setPointerCapture?.(pointerId); } catch {}
    lineDragTimer.current = setTimeout(() => {
      const drag = lineDragRef.current;
      if (!drag || drag.id !== id || drag.pointerId !== pointerId) return;
      drag.active = true;
      setDraggingLineId(id);
      // Applica anche l'eventuale movimento avvenuto durante la pressione iniziale.
      reorderLineAtPoint(drag, drag.lastClientX, drag.lastClientY);
    }, 380);
  };
  const moveLineDrag = (event) => {
    const drag = lineDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.lastClientX = event.clientX;
    drag.lastClientY = event.clientY;
    if (!drag.active || !draft) return;
    event.preventDefault();
    const targetRow = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.description-line[data-line-id]');
    reorderLineAtPoint(drag, event.clientX, event.clientY, targetRow);
  };
  const moveLineByKeyboard = (id, direction) => setDraft(previous => {
    if (!previous) return previous;
    const from = previous.lines.findIndex(line => line.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= previous.lines.length) return previous;
    const lines = [...previous.lines];
    const [moved] = lines.splice(from, 1);
    lines.splice(to, 0, moved);
    return { ...previous, lines };
  });
  const addLine = () => setDraft(previous => ({ ...previous, lines: [...previous.lines, { id: `l${Date.now()}${Math.random()}`, desc: '', quantity: '', internalPrice: null, showPrice: false }] }));
  const removeLine = (id) => setDraft(previous => ({ ...previous, lines: previous.lines.length > 1 ? previous.lines.filter(line => line.id !== id) : [{ id: `l${Date.now()}`, desc: '', quantity: '', internalPrice: null, showPrice: false }] }));
  const addExtraLine = () => setDraft(previous => ({ ...previous, extraLines: [...(previous.extraLines || []), { id: `x${Date.now()}${Math.random()}`, desc: '', quantity: '', internalPrice: null, showPrice: false }] }));
  const updateExtraLine = (id, patch) => setDraft(previous => ({ ...previous, extraLines: (previous.extraLines || []).map(line => line.id === id ? { ...line, ...patch } : line) }));
  const removeExtraLine = (id) => setDraft(previous => ({ ...previous, extraLines: (previous.extraLines || []).filter(line => line.id !== id) }));

  const saveQuote = () => {
    if (!draft.client.trim()) { notify('Inserisci il nome del cliente prima di salvare.'); return; }
    const hasWorkDescription = quoteHasWork(draft) || String(draft.subtitle || '').trim() || String(draft.extraIntro || '').trim() || String(draft.title || '').trim();
    if (!hasWorkDescription) { notify('Inserisci almeno una descrizione del lavoro o una specifica prima di salvare.'); return; }
    const sums = calcTotal(draft);
    const now = new Date().toISOString();
    const sections = normalizeQuoteSections(draft.sections || []).map(section => ({ ...section,
      title: String(section.title || '').trim(),
      groups: section.groups.map(group => ({ ...group, title: String(group.title || '').trim(), items: group.items.map(item => ({
        ...item, title: String(item.title || '').trim(), description: String(item.description || '').trim(),
        quantity: String(item.quantity ?? ''), internalPrice: item.internalPrice === '' || item.internalPrice == null ? null : Math.max(0, Number(item.internalPrice) || 0),
      })).filter(item => item.title || item.description) })).filter(group => group.title || group.items.length),
    }));
    const flatRows = flattenQuoteSections(sections);
    const quote = { ...draft, id: draft.id || `q-${Date.now()}`, number: draft.number || quoteNumber(db.quotes, draft.date), client: draft.client.trim(), net: sums.net,
      vatRate: sums.rate, vat: sums.vat, total: sums.total, updated: now,
      sections,
      lines: flatRows.filter(line => !line.optional).map(line => ({ ...line, desc: line.desc.trim() })),
      extraIntro: String(draft.extraIntro || '').trim(),
      extraLines: flatRows.filter(line => line.optional).map(line => ({ ...line, desc: line.desc.trim() })),
      formats: draft.formats || {}, validityDays: Math.max(0, Math.min(365, Number(draft.validityDays ?? 30) || 0)),
    };
    updateDb(previous => {
      const quotes = [...previous.quotes];
      const index = quotes.findIndex(q => q.id && q.id === quote.id);
      const existing = index >= 0 ? quotes[index] : null;
      const cleanSnapshot = (item) => {
        const { revisions, changeLog, ...snapshot } = item;
        return JSON.parse(JSON.stringify(snapshot));
      };
      const changedFields = existing ? [
        ['number', 'Numero'], ['date', 'Data'], ['status', 'Stato'], ['category', 'Settore'], ['folderId', 'Cartella'], ['client', 'Cliente'],
        ['address', 'Indirizzo'], ['tax', 'Codice fiscale / P. IVA'], ['place', 'Località'],
        ['phone', 'Telefono'], ['email', 'E-mail'], ['pec', 'PEC'], ['title', 'Titolo'],
        ['subtitle', 'Specifiche'], ['intro', 'Testo introduttivo'], ['lines', 'Descrizioni lavori'], ['extraIntro', 'Testo introduttivo modifiche'], ['extraLines', 'Modifiche e lavorazioni aggiuntive'],
        ['exclusions', 'Esclusioni'], ['executionTime', 'Tempi di esecuzione'], ['closing', 'Altre condizioni'], ['notes', 'Note'], ['net', 'Imponibile'], ['vatRate', 'Aliquota IVA'], ['payment', 'Pagamento'],
      ].filter(([key]) => JSON.stringify(existing[key] ?? null) !== JSON.stringify(quote[key] ?? null)).map(([, label]) => label) : ['Creazione preventivo'];
      const revisions = existing ? [...(Array.isArray(existing.revisions) ? existing.revisions : []), {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        savedAt: existing.updated || existing.date || now,
        note: changedFields.length ? `Modifiche: ${changedFields.join(', ')}` : 'Salvataggio senza variazioni rilevate',
        snapshot: cleanSnapshot(existing),
      }].slice(-100) : [];
      const changeLog = [...(existing?.changeLog || []), {
        id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        at: now,
        action: existing ? 'Modifica salvata' : 'Preventivo creato',
        details: changedFields.length ? changedFields.join(', ') : 'Nessuna variazione rilevata',
      }].slice(-200);
      const saved = { ...quote, revisions, changeLog };
      if (index >= 0) quotes[index] = saved; else quotes.unshift(saved);
      const clients = [...previous.clients];
      const clientIndex = clients.findIndex(c => escapeName(c.name) === escapeName(saved.client));
      const client = { name: saved.client, address: saved.address || '', tax: saved.tax || '', place: saved.place || '', phone: saved.phone || '', email: saved.email || '', pec: saved.pec || '' };
      if (clientIndex >= 0) clients[clientIndex] = client; else clients.unshift(client);
      const items = [...previous.items];
      for (const line of [...saved.lines, ...(saved.extraLines || [])]) {
        if (line.desc && !items.some(item => item.cat === saved.category && escapeName(item.desc) === escapeName(line.desc))) {
          items.unshift({ id: `i-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, cat: saved.category, desc: line.desc, createdAt: now });
        }
      }
      return { ...previous, quotes, clients, items };
    });
    setDraft(quote);
    notify('Preventivo salvato. Sincronizzazione in corso…');
  };
  const deleteQuote = (quote) => {
    if (!window.confirm(`Spostare nel cestino il preventivo ${quote.number} di ${quote.client}? Potrai ripristinarlo dalle Impostazioni.`)) return;
    updateDb(previous => ({ ...previous, quotes: previous.quotes.filter(q => q.id !== quote.id), trash: [{ id: `trash-q-${Date.now()}-${Math.random().toString(36).slice(2,6)}`, type: 'quote', label: `${quote.number || 'Preventivo'} · ${quote.client || 'Cliente non indicato'}`, deletedAt: new Date().toISOString(), data: quote }, ...(previous.trash || [])] }));
    if (draft?.id === quote.id) setDraft(null);
    notify('Preventivo spostato nel cestino.');
  };
  const duplicateQuote = (quote) => {
    if (!confirmReplaceDraft('duplicare il preventivo selezionato')) return;
    const date = todayISO();
    const sections = quoteSectionsFor(quote).map(section => ({ ...section, id: `section-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, groups: section.groups.map(group => ({ ...group, id: `group-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, items: group.items.map(item => ({ ...item, id: `item-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` })) })) }));
    const flatRows = flattenQuoteSections(sections);
    const copy = { ...quote, id: null, number: quoteNumber(db.quotes, date), date, status: 'Bozza', sections, lines: flatRows.filter(row => !row.optional), extraLines: flatRows.filter(row => row.optional) };
    setDraft(copy); setView('editor'); notify('Copia pronta da modificare.');
  };
  const saveSettings = (settings) => {
    updateDb(previous => ({ ...previous, settings: { ...DEFAULT_SETTINGS, ...settings } }));
    notify('Impostazioni aziendali salvate.');
  };
  const addCatalogItem = (category, description) => {
    const desc = description.trim();
    if (!desc) return false;
    if (db.items.some(item => item.cat === category && escapeName(item.desc) === escapeName(desc))) { notify('Questa voce è già presente nel catalogo.'); return false; }
    updateDb(previous => ({ ...previous, items: [{ id: `i-${Date.now()}`, cat: category, desc, createdAt: new Date().toISOString() }, ...previous.items] }));
    notify('Voce aggiunta al catalogo.'); return true;
  };
  const deleteCatalogItem = (item) => {
    if (!window.confirm(`Spostare nel cestino la voce “${item.desc}”?`)) return;
    updateDb(previous => ({ ...previous, items: previous.items.filter(i => i.id !== item.id), trash: [{ id: `trash-catalog-${Date.now()}`, type: 'catalog', label: `${item.cat} · ${item.desc}`, deletedAt: new Date().toISOString(), data: item }, ...(previous.trash || [])] }));
    notify('Voce di catalogo spostata nel cestino.');
  };
  const exportBackup = () => {
    const blob = new Blob([JSON.stringify({ ...db, version: 2, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' });
    const href = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = href; link.download = `preventivi-pro-backup-${todayISO()}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  const importQuoteFile = async (file) => {
    if (!file) return;
    setImportBusy(true);
    try { const extracted = await extractDocumentText(file, message => setToast(message)); setToast(''); setQuoteImport({ ...parseQuoteText(extracted.text, file.name, db, { layoutLines: extracted.layoutLines, ocrUsed: extracted.ocrUsed, ocrWarning: extracted.ocrWarning }), folderId: historyFolderFilter !== ALL_FOLDERS && historyFolderFilter !== NO_FOLDER ? historyFolderFilter : '' }); }
    catch (error) { notify(error?.message || 'Impossibile leggere il documento.'); }
    finally { setImportBusy(false); }
  };
  const saveImportedQuote = (parsed) => {
    if (!parsed.client.trim()) { notify('Inserisci il nome del cliente prima di importare.'); return; }
    const id = `q-import-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
    const clientMatch = db.clients.find(c => escapeName(c.name) === escapeName(parsed.client));
    const existingSameQuote = db.quotes.some(q => String(q.number).trim().toLowerCase() === parsed.number.trim().toLowerCase() && escapeName(q.client) === escapeName(parsed.client));
    if (existingSameQuote && !window.confirm(`Esiste già un preventivo ${parsed.number} per ${parsed.client}. Vuoi importarlo comunque come nuovo documento?`)) return;
    const net = Math.max(0, Number(parsed.total) || 0);
    const importDate = parsed.date || todayISO();
    const legacySectionInput = [
      ...((parsed.lines || []).length ? [{ title: '', optional: false, groups: [{ title: '', items: parsed.lines }]}] : []),
      ...((parsed.extraLines || []).length ? [{ title: 'Integrazioni ed extra', optional: true, groups: [{ title: '', items: parsed.extraLines }]}] : []),
    ];
    const sections = normalizeQuoteSections(Array.isArray(parsed.sections) && parsed.sections.length ? parsed.sections : legacySectionInput);
    const flatRows = flattenQuoteSections(sections);
    const quote = { ...newDraft(db), id, folderId: parsed.folderId || '', number: parsed.number.trim() || quoteNumber(db.quotes, importDate), date: importDate, category: parsed.category || 'Generale', status: 'Importato', client: parsed.client.trim(), address: parsed.address || clientMatch?.address || '', tax: parsed.tax || clientMatch?.tax || '', place: parsed.place || clientMatch?.place || '', phone: parsed.phone || clientMatch?.phone || '', email: parsed.email || clientMatch?.email || '', pec: parsed.pec || clientMatch?.pec || '', title: parsed.title || '', subtitle: parsed.subtitle || '', intro: parsed.intro || '', extraIntro: parsed.extraIntro || '', exclusions: parsed.exclusions || '', executionTime: parsed.executionTime || '', notes: parsed.notes || '', closing: parsed.closing || '', payment: parsed.payment || db.settings.payment, sections, lines: flatRows.filter(row => !row.optional), extraLines: flatRows.filter(row => row.optional), net, vatRate: Number(parsed.vatRate ?? db.settings.defaultVat), importedFrom: parsed.fileName, importedAt: new Date().toISOString(), importRawText: parsed.rawText?.slice(0, 30000) };
    if (!quoteHasWork(quote)) {
      quote.sections = normalizeQuoteSections([{ title: '', groups: [{ title: '', items: [{ title: 'Verificare e completare le descrizioni importate' }] }] }]);
      quote.lines = flattenQuoteSections(quote.sections);
    }
    const sums = calcTotal(quote); quote.net = sums.net; quote.vat = sums.vat; quote.total = sums.total; quote.updated = new Date().toISOString();
    updateDb(previous => {
      const clients = [...previous.clients]; const ci = clients.findIndex(c => escapeName(c.name) === escapeName(quote.client));
      const nextClient = { ...(ci >= 0 ? clients[ci] : {}), name: quote.client, address: quote.address, tax: quote.tax || (ci >= 0 ? clients[ci].tax || '' : ''), place: quote.place, phone: quote.phone || '', email: quote.email || '', pec: quote.pec || '' };
      if (ci >= 0) clients[ci] = nextClient; else clients.unshift(nextClient);
      const items = [...previous.items]; for (const line of quote.lines) if (!items.some(item => item.cat === quote.category && escapeName(item.desc) === escapeName(line.desc))) items.unshift({ id: `i-imp-${Date.now()}-${Math.random().toString(36).slice(2,6)}`, cat: quote.category, desc: line.desc, createdAt: quote.importedAt });
      return { ...previous, quotes: [quote, ...previous.quotes], clients, items };
    });
    setQuoteImport(null); setView('history'); notify('Preventivo importato e aggiunto all’archivio senza sostituire i dati esistenti.');
  };
  const saveClient = (client, previousName) => {
    if (!client.name.trim()) { notify('Il nome del cliente è obbligatorio.'); return; }
    if (db.clients.some(c => escapeName(c.name) === escapeName(client.name) && escapeName(c.name) !== escapeName(previousName))) { notify('Esiste già un cliente con questo nome.'); return; }
    updateDb(previous => {
      const clients = [...previous.clients]; const oldIndex = clients.findIndex(c => escapeName(c.name) === escapeName(previousName));
      if (oldIndex >= 0) clients[oldIndex] = { ...clients[oldIndex], ...client, name: client.name.trim() }; else clients.unshift({ ...client, name: client.name.trim() });
      const quotes = previous.quotes.map(q => escapeName(q.client) === escapeName(previousName) ? { ...q, client: client.name.trim(), address: client.address, tax: client.tax, place: client.place, phone: client.phone || '', email: client.email || '', pec: client.pec || '' } : q);
      return { ...previous, clients, quotes };
    }); setEditingClient(null); notify('Dati cliente aggiornati.');
  };
  const deleteClient = (client) => {
    const linked = db.quotes.filter(q => escapeName(q.client) === escapeName(client.name)).length;
    if (!window.confirm(`Spostare il cliente “${client.name}” nel cestino?${linked ? ` I ${linked} preventivi collegati resteranno nell’archivio.` : ''}`)) return;
    updateDb(previous => ({ ...previous, clients: previous.clients.filter(c => escapeName(c.name) !== escapeName(client.name)), trash: [{ id: `trash-client-${Date.now()}-${Math.random().toString(36).slice(2,6)}`, type: 'client', label: client.name, deletedAt: new Date().toISOString(), data: client }, ...(previous.trash || [])] })); notify('Cliente spostato nel cestino. I preventivi non sono stati eliminati.');
  };
  const restoreTrashItem = (entry) => {
    const exists = entry.type === 'quote' ? db.quotes.some(item => item.id === entry.data.id)
      : entry.type === 'client' ? db.clients.some(item => escapeName(item.name) === escapeName(entry.data.name))
      : db.items.some(item => item.id === entry.data.id || (item.cat === entry.data.cat && escapeName(item.desc) === escapeName(entry.data.desc)));
    if (exists) { notify(entry.type === 'client' ? 'Esiste già un cliente con questo nome. Rinominalo o modifica la rubrica prima di ripristinare.' : 'Un elemento equivalente è già presente: non è stato creato un duplicato.'); return; }
    updateDb(previous => ({ ...previous,
      quotes: entry.type === 'quote' ? [entry.data, ...previous.quotes] : previous.quotes,
      clients: entry.type === 'client' ? [entry.data, ...previous.clients] : previous.clients,
      items: entry.type === 'catalog' ? [entry.data, ...previous.items] : previous.items,
      trash: (previous.trash || []).filter(item => item.id !== entry.id),
    }));
    notify('Elemento ripristinato dal cestino.');
  };
  const permanentlyDeleteTrashItem = (entry) => {
    if (!window.confirm(`Eliminare definitivamente “${entry.label}”? Questa operazione non è reversibile.`)) return;
    updateDb(previous => ({ ...previous, trash: (previous.trash || []).filter(item => item.id !== entry.id) }));
    notify('Elemento eliminato definitivamente dal cestino.');
  };
  const saveCategoryTemplate = (category, template) => {
    updateDb(previous => ({ ...previous, settings: { ...previous.settings, categoryTemplates: { ...(previous.settings?.categoryTemplates || {}), [category]: template } } }));
    notify(template.confirmed ? `Modello predefinito confermato per ${category}.` : `Modello di ${category} aggiornato.`);
  };
  const importBackup = (file) => {
    if (!file) return;
    try { assertFileSize(file, FILE_LIMITS.backupBytes, 'Backup'); }
    catch (error) { notify(error.message); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const isWorkspace = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          && ['quotes', 'items', 'clients'].some(key => Array.isArray(parsed[key]))
          && (parsed.settings === undefined || (parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)));
        if (!isWorkspace) throw new Error('Struttura backup non valida');
        const incoming = normalizeDb(parsed);
        if (!window.confirm('Importare il backup e sostituire i dati cloud attualmente presenti per questo account?')) return;
        updateDb(incoming); notify('Backup importato. Verrà sincronizzato nel database cloud.');
      } catch { notify('Il file selezionato non contiene un backup Preventivi Pro valido. I dati non sono stati modificati.'); }
    };
    reader.onerror = () => notify('Non è stato possibile leggere il file di backup.');
    reader.readAsText(file);
  };
  const retrySync = async () => {
    if (!user) return;
    setSyncState('saving'); setSyncMessage('Verifica connessione e sincronizzazione…');
    try {
      const result = await withTimeout(supabase.from('preventivi_workspace').upsert({ user_id: user.id, data: db, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }), 12000);
      if (result.error) throw result.error;
      setCloudReady(true); setSyncState('synced'); setSyncMessage('Tutti i dati sono sincronizzati nel database cloud'); notify('Connessione Supabase ripristinata.');
    } catch (error) { setSyncState('error'); setSyncMessage(error.message || 'Sincronizzazione non riuscita.'); notify('Impossibile sincronizzare: controlla la configurazione Supabase.'); }
  };

  const compareNames = (left, right) => String(left || '').localeCompare(String(right || ''), 'it', { sensitivity: 'base', numeric: true });
  const compareDates = (left, right) => String(left || '').localeCompare(String(right || ''));
  const sortQuotes = (quotes, sort) => [...quotes].sort((a, b) => {
    if (sort === 'name-asc') return compareNames(a.client, b.client) || compareDates(b.date, a.date);
    if (sort === 'name-desc') return compareNames(b.client, a.client) || compareDates(b.date, a.date);
    if (sort === 'number-asc' || sort === 'number-desc') {
      const parseNumber = quote => { const match = String(quote.number || '').match(/^P\s*(\d+)\.(\d{2})$/i); return match ? { year: Number(match[2]), sequence: Number(match[1]) } : { year: 0, sequence: 0 }; };
      const left = parseNumber(a); const right = parseNumber(b);
      const order = left.year - right.year || left.sequence - right.sequence;
      return sort === 'number-asc' ? order : -order;
    }
    if (sort === 'date-asc') return compareDates(a.date || a.updated, b.date || b.updated) || compareNames(a.client, b.client);
    return compareDates(b.date || b.updated, a.date || a.updated) || compareNames(a.client, b.client);
  });
  const recentQuotes = useMemo(() => sortQuotes(db.quotes.filter(quote => dashboardCategory === 'Tutti' || quote.category === dashboardCategory), dashboardSort).slice(0, 5), [db.quotes, dashboardCategory, dashboardSort]);
  const historyQuotes = useMemo(() => {
    const term = historySearch.toLowerCase().trim();
    const folderMatch = (quote) => historyFolderFilter === ALL_FOLDERS || (historyFolderFilter === NO_FOLDER ? !quote.folderId : quote.folderId === historyFolderFilter);
    const filtered = db.quotes.filter(q => folderMatch(q) && (historyCategory === 'Tutti' || q.category === historyCategory) && [q.number, q.client, q.category, q.status, q.title].some(value => String(value || '').toLowerCase().includes(term)));
    return sortQuotes(filtered, historySort);
  }, [db.quotes, historySearch, historyCategory, historyFolderFilter, historySort]);
  const catalogItems = useMemo(() => {
    const filtered = db.items.filter(item => (catalogFilter === 'Tutti' || item.cat === catalogFilter) && item.desc.toLowerCase().includes(catalogSearch.toLowerCase()));
    return filtered.sort((a, b) => {
      if (catalogSort === 'date-asc') return compareDates(a.createdAt, b.createdAt) || compareNames(a.desc, b.desc);
      if (catalogSort === 'date-desc') return compareDates(b.createdAt, a.createdAt) || compareNames(a.desc, b.desc);
      return catalogSort === 'name-desc' ? compareNames(b.desc, a.desc) : compareNames(a.desc, b.desc);
    });
  }, [db.items, catalogFilter, catalogSearch, catalogSort]);
  // Unisce le voci del Catalogo lavori e quelle dei preventivi salvati,
  // mostrando esclusivamente elementi della categoria selezionata.
  const editorCatalogItems = useMemo(() => {
    if (!draft?.category) return [];
    const category = draft.category;
    const catalogEntries = (Array.isArray(db.items) ? db.items : [])
      .filter(item => item && item.cat === category)
      .map((item, index) => ({
        id: `catalog-${category}-${item.id || index}`,
        cat: category,
        desc: String(item.desc || '').trim(),
      }));
    const quoteEntries = (Array.isArray(db.quotes) ? db.quotes : [])
      .filter(quote => quote && quote.category === category)
      .flatMap((quote, quoteIndex) => [...(Array.isArray(quote.lines) ? quote.lines : []), ...(Array.isArray(quote.extraLines) ? quote.extraLines : [])]
        .map((line, lineIndex) => ({
          id: `quote-${category}-${quote.id || quoteIndex}-${line.id || lineIndex}`,
          cat: category,
          desc: String(line?.desc || '').trim(),
        })));
    const seen = new Set();
    return [...catalogEntries, ...quoteEntries].filter(item => {
      const key = item.desc.toLocaleLowerCase('it-IT');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [db.items, db.quotes, draft?.category]);
  const clientItems = useMemo(() => {
    const filtered = db.clients.filter(client => {
      const matchesSearch = [client.name, client.address, client.tax, client.place, client.phone, client.email, client.pec].some(value => String(value || '').toLowerCase().includes(clientSearch.toLowerCase()));
      const related = db.quotes.filter(quote => escapeName(quote.client) === escapeName(client.name));
      const matchesCategory = clientCategory === 'Tutti' || related.some(quote => quote.category === clientCategory);
      return matchesSearch && matchesCategory;
    });
    return filtered.sort((a, b) => {
      const latestFor = (client) => db.quotes.filter(quote => escapeName(quote.client) === escapeName(client.name)).map(quote => quote.date || quote.updated || '').sort().at(-1) || '';
      if (clientSort === 'date-asc') return compareDates(latestFor(a), latestFor(b)) || compareNames(a.name, b.name);
      if (clientSort === 'date-desc') return compareDates(latestFor(b), latestFor(a)) || compareNames(a.name, b.name);
      return clientSort === 'name-desc' ? compareNames(b.name, a.name) : compareNames(a.name, b.name);
    });
  }, [db.clients, db.quotes, clientSearch, clientCategory, clientSort]);

  if (passwordRecovery) return <PasswordRecoveryScreen onComplete={async () => { const result = await supabase.auth.getUser(); if (result.error) throw result.error; setPasswordRecovery(false); if (result.data.user) await hydrateUser(result.data.user); }} />;
  if (booting) return <div className="app-loading"><span className="spinner spinner-dark" /><strong>Avvio di Preventivi Pro</strong><p>Verifica della sessione sicura…</p></div>;
  if (!user) return <AuthScreen />;
  if (!ready) return <div className="app-loading"><span className="spinner spinner-dark" /><strong>Caricamento dei tuoi dati</strong><p>Sto verificando il database cloud.</p></div>;
  if (!cloudReady) return <DatabaseUnavailable email={user.email} message={syncMessage} retrying={syncState === 'loading'} onRetry={() => hydrateUser(user)} onLogout={doLogout} />;

  const menu = [
    { id: 'home', label: 'Panoramica', icon: Home },
    { id: 'editor', label: draft ? 'Riprendi preventivo' : 'Nuovo preventivo', icon: FilePlus2, action: createQuote },
    { id: 'history', label: 'Archivio preventivi', icon: FileText },
    { id: 'declarations', label: 'Dichiarazioni di conformità', icon: ShieldCheck },
    { id: 'fgas', label: 'Dichiarazioni F-Gas', icon: Snowflake },
    { id: 'clients', label: 'Clienti', icon: Users },
    { id: 'catalog', label: 'Catalogo lavori', icon: BookOpen },
    { id: 'settings', label: 'Impostazioni', icon: Settings },
  ];
  const setPage = (id) => {
    // La navigazione normale non elimina la bozza: per annullarla serve il tasto dedicato.
    setView(id); setShowMobileMenu(false);
  };
  const openMobileMenu = (event) => {
    mobileMenuOpenerRef.current = event.currentTarget;
    setShowMobileMenu(true);
  };
  const isMobileMenuView = ['declarations', 'fgas', 'catalog', 'settings'].includes(view);
  const pageTitle = ({ home: 'Panoramica', editor: draft?.id ? 'Modifica preventivo' : 'Nuovo preventivo', history: 'Archivio preventivi', declarations: 'Dichiarazioni di conformità', fgas: 'Dichiarazioni F-Gas', clients: 'Anagrafica clienti', catalog: 'Catalogo lavori', settings: 'Impostazioni' })[view] || 'Panoramica';

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="sidebar-brand"><Brand compact /></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="main-nav" aria-label="Navigazione principale">
        {menu.map(item => <button key={item.id} className={`nav-item ${view === item.id ? 'active' : ''}`} onClick={() => item.action ? item.action() : setPage(item.id)}><item.icon size={18} strokeWidth={1.8} /><span>{item.label}</span>{item.id === 'history' && db.quotes.length > 0 && <small>{db.quotes.length}</small>}{item.id === 'declarations' && (db.declarations || []).length > 0 && <small>{db.declarations.length}</small>}</button>)}
      </nav>
      <div className="sidebar-bottom">
        <div className={`sidebar-sync ${syncState === 'synced' ? 'is-good' : syncState === 'error' ? 'is-error' : ''}`}><span className="sync-dot" />{syncState === 'synced' ? 'Cloud sincronizzato' : syncState === 'error' ? 'Sincronizzazione da verificare' : syncState === 'saving' || syncState === 'loading' ? 'Sincronizzazione…' : 'Cloud in attesa'}</div>
        <div className="sidebar-user"><div className="avatar"><UserRound size={18} /></div><div className="sidebar-user-copy"><strong>Il tuo account</strong><span title={user.email}>{user.email}</span></div><button className="icon-button sidebar-menu-trigger" onClick={() => setUserMenu(!userMenu)} aria-label="Menu account"><MoreHorizontal size={18} /></button></div>
        {userMenu && <div className="account-popover"><button onClick={doLogout}><LogOut size={16} /> Esci dall’account</button></div>}
      </div>
    </aside>

    <div className="main-column">
      <header className="app-header">
        <div className="header-mobile-brand"><button ref={mobileMenuOpenerRef} type="button" className="icon-button mobile-menu-button" onClick={openMobileMenu} aria-label="Apri menu di navigazione" aria-controls="mobile-navigation" aria-expanded={showMobileMenu}><Menu size={20} /></button><Brand compact /></div>
        <div className="breadcrumb"><span>Chiaradia Impianti</span><span className="breadcrumb-slash">/</span><strong>{pageTitle}</strong></div>
        <div className="header-actions">
          <div className={`cloud-indicator ${syncState === 'error' ? 'cloud-error' : syncState === 'synced' ? 'cloud-good' : ''}`} title={syncMessage || 'Stato sincronizzazione'}>
            {syncState === 'error' ? <CloudOff size={16} /> : syncState === 'synced' ? <Cloud size={16} /> : <RefreshCw size={15} className={syncState === 'saving' || syncState === 'loading' ? 'spin' : ''} />}
            <span>{syncState === 'error' ? 'Errore cloud' : syncState === 'synced' ? 'Sincronizzato' : syncState === 'saving' || syncState === 'loading' ? 'Salvataggio…' : 'Cloud'}</span>
          </div>
          <button className="button button-primary header-new-button" onClick={createQuote}><Plus size={17} /> {draft ? 'Riprendi preventivo' : 'Nuovo preventivo'}</button>
        </div>
      </header>

      {showMobileMenu && <div className="mobile-menu-overlay" onClick={() => setShowMobileMenu(false)}><aside id="mobile-navigation" ref={mobileMenuPanelRef} className="mobile-menu-panel" role="dialog" aria-modal="true" aria-label="Menu di navigazione" onClick={event => event.stopPropagation()}><div className="mobile-menu-head"><Brand compact /><button ref={mobileMenuCloseRef} type="button" className="icon-button" onClick={() => setShowMobileMenu(false)} aria-label="Chiudi menu"><X size={19} /></button></div><nav className="mobile-menu-nav" aria-label="Sezioni dell’app">{menu.map(item => <button key={item.id} type="button" className={`nav-item ${view === item.id ? 'active' : ''}`} aria-current={view === item.id ? 'page' : undefined} onClick={() => item.action ? item.action() : setPage(item.id)}><item.icon size={19} /><span>{item.label}</span>{item.id === 'history' && db.quotes.length > 0 && <small>{db.quotes.length}</small>}{item.id === 'declarations' && (db.declarations || []).length > 0 && <small>{db.declarations.length}</small>}{item.id === 'fgas' && (db.fgasDeclarations || []).length > 0 && <small>{db.fgasDeclarations.length}</small>}</button>)}</nav><div className="mobile-menu-bottom"><div className={`sidebar-sync ${syncState === 'synced' ? 'is-good' : syncState === 'error' ? 'is-error' : ''}`} role="status"><span className="sync-dot" />{syncState === 'synced' ? 'Cloud sincronizzato' : syncState === 'error' ? 'Sincronizzazione da verificare' : syncState === 'saving' || syncState === 'loading' ? 'Sincronizzazione…' : 'Cloud in attesa'}</div><div className="sidebar-user"><div className="avatar"><UserRound size={18} /></div><div className="sidebar-user-copy"><strong>Il tuo account</strong><span title={user.email}>{user.email}</span></div></div><button type="button" className="nav-item logout-nav" onClick={() => { setShowMobileMenu(false); doLogout(); }}><LogOut size={18} /><span>Esci dall’account</span></button></div></aside></div>}

      <main className={`page-content page-${view}`}>
        {draft && view !== 'editor' && <div className="draft-resume-banner" role="status">
          <div><strong>{draft.id ? `Modifica preventivo ${draft.number || ''}`.trim() : 'Nuovo preventivo in corso'}</strong><span>Le modifiche non salvate restano disponibili mentre navighi nell’app.</span></div>
          <button type="button" className="button button-secondary button-small" onClick={createQuote}><ArrowRight size={15} /> Riprendi preventivo</button>
        </div>}
        {syncState === 'error' && <div className="sync-warning"><div className="sync-warning-icon"><CloudOff size={18} /></div><div className="sync-warning-copy"><strong>Salvataggio cloud da verificare</strong><p>{syncMessage}</p></div><button className="button button-small" onClick={retrySync}><RefreshCw size={15} /> Riprova</button></div>}

        {view === 'declarations' && <DeclarationWorkspace records={db.declarations || []} onChange={(declarations) => updateDb(previous => ({ ...previous, declarations }))} notify={notify} />}
        {view === 'fgas' && <FgasWorkspace records={db.fgasDeclarations || []} onChange={(fgasDeclarations) => updateDb(previous => ({ ...previous, fgasDeclarations }))} notify={notify} />}
        {view === 'home' && <>
          <div className="page-heading"><div><div className="eyebrow">IL TUO UFFICIO DIGITALE</div><h1>Buongiorno, Chiaradia <span className="heading-wave">✦</span></h1><p>Gestisci preventivi, clienti e descrizioni dei lavori da un unico spazio.</p></div><button className="button button-primary" onClick={createQuote}><Plus size={17} /> Crea preventivo</button></div>
          <div className="stats-grid">
            <div className="stat-card"><div className="stat-card-top"><span>Preventivi totali</span><span className="stat-icon stat-icon-blue"><FileText size={18} /></span></div><strong>{db.quotes.length}</strong><small>Documenti archiviati</small></div>
            <div className="stat-card"><div className="stat-card-top"><span>Clienti salvati</span><span className="stat-icon stat-icon-gold"><Users size={18} /></span></div><strong>{db.clients.length}</strong><small>In rubrica</small></div>
            <div className="stat-card"><div className="stat-card-top"><span>Voci di catalogo</span><span className="stat-icon stat-icon-violet"><BookOpen size={18} /></span></div><strong>{db.items.length}</strong><small>Descrizioni riutilizzabili</small></div>
            <div className="stat-card"><div className="stat-card-top"><span>Valore preventivi</span><span className="stat-icon stat-icon-green"><Activity size={18} /></span></div><strong className="stat-money">{money(db.quotes.reduce((sum, quote) => sum + (Number(quote.total) || 0), 0))}</strong><small>Totale dei documenti salvati</small></div>
          </div>
          <div className="dashboard-grid">
            <section className="surface recent-surface"><div className="section-heading"><div><h2>Attività recente</h2><p>Filtra e ordina gli ultimi preventivi</p></div><button className="button button-secondary button-small" onClick={() => setPage('history')}>Vedi archivio <ArrowRight size={15} /></button></div><div className="list-controls dashboard-list-controls"><label><span>Settore</span><select value={dashboardCategory} onChange={e => setDashboardCategory(e.target.value)}><option>Tutti</option>{CATEGORIES.map(cat => <option key={cat}>{cat}</option>)}</select></label><label><span>Ordina</span><select value={dashboardSort} onChange={e => setDashboardSort(e.target.value)}><option value="date-desc">Data: più recente</option><option value="date-asc">Data: meno recente</option><option value="name-asc">Nome: A–Z</option><option value="name-desc">Nome: Z–A</option></select></label></div>
              {recentQuotes.length === 0 ? <EmptyState icon={FileText} title="Il tuo archivio è pronto" text="Crea il primo preventivo: le bozze e i documenti salvati compariranno qui." action="Crea un preventivo" onAction={createQuote} /> : <div className="recent-list">{recentQuotes.map(q => <div className="recent-row" key={q.id}><div className="recent-doc-icon"><FileText size={18} /></div><div className="recent-main"><strong>{q.client}</strong><span>{q.number} <i>·</i> {q.category}</span></div><div className="recent-amount"><strong>{money(q.total)}</strong><span>{formatDate(q.date)}</span></div><button className="icon-button recent-open" onClick={() => editQuote(q)} aria-label={`Apri ${q.number}`}><ArrowRight size={17} /></button></div>)}</div>}
            </section>
            <section className="surface quick-surface"><div className="section-heading"><div><h2>Accessi rapidi</h2><p>Le funzioni più usate</p></div></div>
              <button className="quick-link" onClick={createQuote}><span className="quick-icon quick-blue"><FilePlus2 size={19} /></span><span><strong>Nuovo preventivo</strong><small>Crea e stampa un documento</small></span><ArrowRight size={17} /></button>
              <button className="quick-link" onClick={() => setPage('clients')}><span className="quick-icon quick-gold"><Users size={19} /></span><span><strong>Rubrica clienti</strong><small>Recupera dati già utilizzati</small></span><ArrowRight size={17} /></button>
              <button className="quick-link" onClick={() => setPage('catalog')}><span className="quick-icon quick-violet"><BookOpen size={19} /></span><span><strong>Catalogo lavori</strong><small>Riutilizza descrizioni e voci</small></span><ArrowRight size={17} /></button>
              <div className="tip-box"><span><BadgeCheck size={17} /></span><p><strong>Un unico archivio</strong><br />Quando il cloud è collegato, i preventivi si sincronizzano con gli altri dispositivi.</p></div>
            </section>
          </div>
          <section className="categories-section"><div className="section-heading"><div><h2>Settori di lavoro</h2><p>Seleziona un settore mentre prepari il documento.</p></div></div><div className="category-cards">{CATEGORIES.map((cat, index) => { const Icon = CATEGORY_ICONS[index] || Activity; return <button key={cat} className="category-card" onClick={() => createQuoteForCategory(cat)}><span className={`category-icon category-tone-${index}`}><Icon size={19} /></span><span><strong>{cat}</strong><small>{db.items.filter(i => i.cat === cat).length} voci salvate</small></span><ArrowRight size={16} /></button>; })}</div></section>
        </>}

        {view === 'editor' && draft && <QuoteTextEditorProvider><>
          <div className="page-heading editor-page-heading"><div><div className="eyebrow">DOCUMENTO COMMERCIALE</div><h1>{draft.id ? 'Modifica preventivo' : 'Crea un preventivo'}</h1><p>Compila i dati: l’anteprima segue le modifiche e non mostra prezzi per singola voce.</p></div><div className="heading-actions"><button className="button button-secondary" onClick={returnToArchive}><ArrowLeft size={16} /> Torna all’archivio</button><button className="button button-secondary" onClick={printQuote}><Printer size={16} /> Stampa / PDF</button><button className="button button-primary" onClick={saveQuote}><Check size={17} /> Salva</button></div></div>
          <div className="editor-revision-toolbar">
            <button type="button" className="button button-secondary revision-toggle" aria-expanded={revisionHistoryOpen} aria-controls="revision-history-panel" onClick={() => setRevisionHistoryOpen(open => !open)}>
              <History size={16} /> {revisionHistoryOpen ? 'Chiudi cronologia e ripristino' : 'Cronologia e ripristino'} <ChevronDown size={15} />
            </button>
            <span className="revision-toolbar-hint">{draft.id ? 'Apri per consultare le modifiche e ripristinare una versione precedente' : 'La cronologia sarà disponibile dopo il primo salvataggio'}</span>
          </div>
          {revisionHistoryOpen && (draft.id ? (() => {
            const savedQuote = db.quotes.find(q => q.id === draft.id);
            if (!savedQuote) return <section id="revision-history-panel" className="surface form-card revision-history-card" aria-label="Cronologia del preventivo"><p className="revision-empty">Non è stato trovato lo storico di questo preventivo.</p></section>;
            const revisions = [...(savedQuote.revisions || [])].reverse();
            const changes = [...(savedQuote.changeLog || [])].reverse();
            return <section id="revision-history-panel" className="surface form-card revision-history-card" aria-label="Cronologia del preventivo">
              <div className="form-card-heading"><span className="form-step"><History size={17} /></span><div><h2>Cronologia e ripristino</h2><p>Consulta le modifiche registrate e seleziona una versione precedente per ripristinarla nell’editor.</p></div></div>
              {changes.length > 0 && <div className="revision-change-list"><h3>Modifiche registrate</h3>{changes.slice(0, 12).map(event => <div className="revision-change-row" key={event.id}><span><strong>{event.action}</strong><small>{event.details}</small></span><time>{new Date(event.at).toLocaleString('it-IT')}</time></div>)}</div>}
              {revisions.length > 0 ? <div className="revision-list"><h3>Versioni precedenti</h3>{revisions.map((revision, idx) => <div className="revision-row" key={revision.id || idx}><span><strong>{new Date(revision.savedAt).toLocaleString('it-IT')}</strong><small>{revision.note || 'Versione salvata'}</small></span><button type="button" className="button button-secondary button-small" onClick={() => { if (!revision.snapshot) { notify('Questa versione non contiene una copia ripristinabile.'); return; } if (!window.confirm('Caricare questa versione nell’editor? Dopo il controllo premi Salva per registrare il ripristino.')) return; setDraft({ ...newDraft(db), ...revision.snapshot, id: savedQuote.id, revisions: savedQuote.revisions || [], changeLog: savedQuote.changeLog || [], lines: (revision.snapshot.lines || []).map((line, i) => ({ ...line, id: line.id || `restore-${Date.now()}-${i}`, desc: String(line.desc || '') })) }); setRevisionHistoryOpen(false); notify('Versione caricata nell’editor. Premi Salva per confermare il ripristino.'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Ripristina</button></div>)}</div> : <p className="revision-empty">Non ci sono ancora versioni precedenti. La cronologia si popola dal primo salvataggio successivo a una modifica.</p>}
            </section>;
          })() : <section id="revision-history-panel" className="surface form-card revision-history-card" aria-label="Cronologia del preventivo"><p className="revision-empty">Salva prima il preventivo. Dopo il salvataggio qui troverai le modifiche registrate e le versioni da ripristinare.</p></section>)}
          <QuoteTextToolbar />
          <section className="surface form-card quote-visibility-card"><div className="form-card-heading"><span className="form-step"><Eye size={16}/></span><div><h2>Elementi da mostrare</h2><p>Seleziona le parti del modello da includere nel preventivo; sono tutte attive in partenza.</p></div></div><div className="quote-visibility-grid">
            {[
              ['documentTitle', 'Titolo preventivo'], ['number', 'Numero preventivo'], ['date', 'Data'], ['validity', 'Validità offerta'],
              ['title', 'Oggetto dell’intervento'], ['subtitle', 'Materiali e dotazioni inclusi'], ['intro', 'Testo introduttivo'],
              ['sections', 'Sezioni e lavorazioni'], ['extraIntro', 'Nota su integrazioni ed extra'], ['economics', 'Totale preventivo e IVA'],
              ['exclusions', 'Esclusioni'], ['executionTime', 'Tempi di esecuzione'], ['payment', 'Modalità di pagamento'], ['notes', 'Note'], ['closing', 'Altre condizioni'],
              ['placeDate', 'Luogo e data'], ['supplierSignature', 'Firma ditta esecutrice'], ['clientSignature', 'Firma committente'],
            ].map(([key, label]) => <label className="quote-visibility-option" key={key}><input type="checkbox" checked={key === 'title' ? draft.showScopeTitle !== false && draft.visibility?.title !== false : key === 'subtitle' ? draft.showScopeSubtitle !== false && draft.visibility?.subtitle !== false : draft.visibility?.[key] !== false} onChange={event => setElementVisibility(key, event.target.checked)} /><span>{label}</span></label>)}
          </div><div className="quote-visibility-fixed"><CheckCircle2 size={15}/> Ditta esecutrice e dati del committente restano sempre nel documento.</div></section>
          <div className="editor-layout">
            <div className="edit-panel">
              <section className="surface form-card"><div className="form-card-heading"><span className="form-step">01</span><div><h2>Dati del documento</h2><p>Numero, settore, data e condizioni</p></div></div>
                <div className="form-grid form-grid-three"><RichTextField id="q-number" label="Numero preventivo" className="field" compact value={draft.number} format={draft.formats?.number} onChange={value => updateDraft('number', value)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), number: format })} placeholder="P 1.26" /><div className="field"><label htmlFor="q-date">Data</label><input id="q-date" type="date" value={draft.date} onChange={e => { const date = e.target.value; setDraft(previous => ({ ...previous, date, ...(previous.id ? {} : { number: quoteNumber(db.quotes, date) }) })); }} /></div><div className="field"><label htmlFor="q-status">Stato</label><select id="q-status" value={draft.status} onChange={e => updateDraft('status', e.target.value)}><option>Bozza</option><option>Inviato</option><option>Accettato</option><option>Rifiutato</option></select></div></div>
                <div className="form-grid form-grid-two"><div className="field"><label htmlFor="q-category">Settore archivio</label><select id="q-category" value={draft.category || 'Generale'} onChange={e => changeDraftCategory(e.target.value)}>{CATEGORIES.map(cat => <option key={cat}>{cat}</option>)}</select></div><div className="field"><label htmlFor="q-payment-mode">Termini di pagamento</label><select id="q-payment-mode" value={PAYMENT_TERM_OPTIONS.find(option => option.value === draft.payment)?.value || (draft.payment ? '__custom__' : '')} onChange={e => { if (e.target.value !== '__custom__') updateDraft('payment', e.target.value); }}><option value="">Seleziona una modalità</option>{PAYMENT_TERM_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}{draft.payment && !PAYMENT_TERM_OPTIONS.some(option => option.value === draft.payment) && <option value="__custom__">Personalizzato / importato</option>}</select><RichTextField id="q-payment" label="Testo dei termini (modificabile)" value={draft.payment || ''} format={draft.formats?.payment} onChange={(value, format) => updateDraftRichText('payment', value, format)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), payment: format })} placeholder="Scrivi i termini concordati" multiline rows={2} compact /><label className="quote-condition-visibility"><input type="checkbox" checked={draft.visibility?.payment !== false} onChange={event => setElementVisibility('payment', event.target.checked)} /> Mostra nel preventivo</label><label className="quote-condition-visibility"><input type="checkbox" checked={draft.showEmptyConditions?.payment === true} onChange={event => updateDraft('showEmptyConditions', { ...(draft.showEmptyConditions || {}), payment: event.target.checked })} /> Mostra in stampa anche se vuoto</label></div></div>
                <div className="form-grid form-grid-two"><div className="field"><label htmlFor="q-validity">Validità dell’offerta (giorni)</label><input id="q-validity" type="number" min="0" max="365" value={draft.validityDays ?? 30} onChange={e => updateDraft('validityDays', e.target.value)} /></div><div className="field quote-folder-field"><label htmlFor="q-folder">Cartella archivio</label><select id="q-folder" value={draft.folderId || ''} onChange={e => updateDraft('folderId', e.target.value)}><option value="">Senza cartella</option>{db.quoteFolders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></div></div>
              </section>
              <section className="surface form-card"><div className="form-card-heading"><span className="form-step">02</span><div><h2>Dati del cliente</h2><p>Le informazioni saranno conservate nella rubrica</p></div></div>
                <RichTextField id="q-client" className="field" compact label="Nome / ragione sociale *" value={draft.client || ''} format={draft.formats?.client} onChange={value => { updateDraft('client', value); const match = db.clients.find(c => escapeName(c.name) === escapeName(value)); if (match) setDraft(prev => ({ ...prev, client: value, address: match.address || '', tax: match.tax || '', place: match.place || '', phone: match.phone || '', email: match.email || '', pec: match.pec || '' })); }} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), client: format })} placeholder="Nome o ragione sociale" inputProps={{ list: 'client-suggestions', autoComplete: 'off' }} /><datalist id="client-suggestions">{db.clients.map(c => <option value={c.name} key={c.name} />)}</datalist>
                <div className="form-grid form-grid-two"><RichTextField id="q-address" className="field" compact label="Indirizzo / descrizione cliente" value={draft.address || ''} format={draft.formats?.address} onChange={value => updateDraft('address', value)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), address: format })} placeholder="Via, numero civico" /><RichTextField id="q-tax" className="field" compact label="Codice fiscale / P. IVA" value={draft.tax || ''} format={draft.formats?.tax} onChange={value => updateDraft('tax', value)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), tax: format })} placeholder="Codice fiscale o partita IVA" /></div>
                <RichTextField id="q-place" className="field" compact label="Località / luogo lavori" value={draft.place || ''} format={draft.formats?.place} onChange={value => updateDraft('place', value)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), place: format })} placeholder="CAP, città o indirizzo del cantiere" />
                <div className="client-contact-heading"><strong>Recapiti del cliente</strong><span>Facoltativi · puoi lasciarli vuoti</span></div>
                <div className="form-grid form-grid-three client-contact-fields">
                  <RichTextField id="q-phone" className="field" compact label="Telefono" value={draft.phone || ''} format={draft.formats?.phone} onChange={value => updateDraft('phone', value)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), phone: format })} placeholder="Numero di telefono" inputProps={{ type: 'tel', autoComplete: 'tel' }} />
                  <RichTextField id="q-email" className="field" compact label="E-mail" value={draft.email || ''} format={draft.formats?.email} onChange={value => updateDraft('email', value)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), email: format })} placeholder="Indirizzo e-mail" inputProps={{ type: 'email', autoComplete: 'email' }} />
                  <RichTextField id="q-pec" className="field" compact label="PEC" value={draft.pec || ''} format={draft.formats?.pec} onChange={value => updateDraft('pec', value)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), pec: format })} placeholder="Indirizzo PEC" inputProps={{ type: 'email' }} />
                </div>
              </section>
              <section className="surface form-card quote-content-card"><div className="form-card-heading"><span className="form-step">03</span><div><h2>Contenuto del preventivo</h2><p>Le intestazioni e le voci si aggiungono soltanto quando servono</p></div></div>
                <RichTextField id="q-title" label="Oggetto dell’intervento" value={draft.title || ''} format={draft.formats?.title} onChange={(value, format) => updateDraftRichText('title', value, format)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), title: format })} placeholder="Descrivi in breve l’intervento" multiline rows={2} />
                <label className="quote-condition-visibility"><input type="checkbox" checked={draft.showScopeTitle !== false} onChange={event => setElementVisibility('title', event.target.checked)} /> Mostra nel preventivo</label>
                <RichTextField id="q-subtitle" label="Materiali e dotazioni inclusi" value={draft.subtitle || ''} format={draft.formats?.subtitle} onChange={(value, format) => updateDraftRichText('subtitle', value, format)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), subtitle: format })} placeholder="Materiali, serie o specifiche comprese" multiline rows={2} />
                <label className="quote-condition-visibility"><input type="checkbox" checked={draft.showScopeSubtitle !== false} onChange={event => setElementVisibility('subtitle', event.target.checked)} /> Mostra nel preventivo</label>
                <RichTextField id="q-intro" label="Testo descrittivo facoltativo" value={draft.intro || ''} format={draft.formats?.intro} onChange={(value, format) => updateDraftRichText('intro', value, format)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), intro: format })} placeholder="Aggiungi premesse o dettagli utili" multiline rows={3} maxLength={4000} />
                <QuoteSectionsEditor sections={draft.sections || []} onChange={sections => updateDraft('sections', sections)} catalogItems={editorCatalogItems} />
                <RichTextField id="q-extra-intro" label="Nota sulle integrazioni o sugli extra (facoltativa)" value={draft.extraIntro || ''} format={draft.formats?.extraIntro} onChange={(value, format) => updateDraftRichText('extraIntro', value, format)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), extraIntro: format })} placeholder="Spiega eventuali lavorazioni aggiuntive" multiline rows={2} />
                <div className="quote-total-entry-row"><span>Prezzi inseriti nelle voci</span><strong>{money(quoteLinePriceTotal(draft))}</strong><button type="button" className="button button-secondary button-small" onClick={() => updateDraft('net', quoteLinePriceTotal(draft))}>Usa come imponibile</button></div>
                <RichTextField id="q-exclusions" label="Esclusioni" value={draft.exclusions || ''} format={draft.formats?.exclusions} onChange={(value, format) => updateDraftRichText('exclusions', value, format)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), exclusions: format })} placeholder="Indica cosa resta escluso dal preventivo" multiline rows={3} />
                <label className="quote-condition-visibility"><input type="checkbox" checked={draft.visibility?.exclusions !== false} onChange={event => setElementVisibility('exclusions', event.target.checked)} /> Mostra nel preventivo</label><label className="quote-condition-visibility"><input type="checkbox" checked={draft.showEmptyConditions?.exclusions === true} onChange={event => updateDraft('showEmptyConditions', { ...(draft.showEmptyConditions || {}), exclusions: event.target.checked })} /> Mostra in stampa anche se vuoto</label>
                <RichTextField id="q-execution-time" label="Tempi di esecuzione" value={draft.executionTime || ''} format={draft.formats?.executionTime} onChange={(value, format) => updateDraftRichText('executionTime', value, format)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), executionTime: format })} placeholder="Indica i tempi previsti" multiline rows={2} />
                <label className="quote-condition-visibility"><input type="checkbox" checked={draft.visibility?.executionTime !== false} onChange={event => setElementVisibility('executionTime', event.target.checked)} /> Mostra nel preventivo</label><label className="quote-condition-visibility"><input type="checkbox" checked={draft.showEmptyConditions?.executionTime === true} onChange={event => updateDraft('showEmptyConditions', { ...(draft.showEmptyConditions || {}), executionTime: event.target.checked })} /> Mostra in stampa anche se vuoto</label>
                <RichTextField id="q-closing" label="Altre condizioni (facoltative)" value={draft.closing || ''} format={draft.formats?.closing} onChange={(value, format) => updateDraftRichText('closing', value, format)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), closing: format })} placeholder="Aggiungi eventuali altre condizioni" multiline rows={2} />
                <label className="quote-condition-visibility"><input type="checkbox" checked={draft.visibility?.closing !== false} onChange={event => setElementVisibility('closing', event.target.checked)} /> Mostra nel preventivo</label><label className="quote-condition-visibility"><input type="checkbox" checked={draft.showEmptyConditions?.closing === true} onChange={event => updateDraft('showEmptyConditions', { ...(draft.showEmptyConditions || {}), closing: event.target.checked })} /> Mostra in stampa anche se vuoto</label>
                <RichTextField id="q-notes" label="Note" value={draft.notes || ''} format={draft.formats?.notes} onChange={(value, format) => updateDraftRichText('notes', value, format)} onFormatChange={format => updateDraft('formats', { ...(draft.formats || {}), notes: format })} placeholder="Aggiungi precisazioni specifiche" multiline rows={2} />
                <label className="quote-condition-visibility"><input type="checkbox" checked={draft.visibility?.notes !== false} onChange={event => setElementVisibility('notes', event.target.checked)} /> Mostra nel preventivo</label><label className="quote-condition-visibility"><input type="checkbox" checked={draft.showEmptyConditions?.notes === true} onChange={event => updateDraft('showEmptyConditions', { ...(draft.showEmptyConditions || {}), notes: event.target.checked })} /> Mostra in stampa anche se vuoto</label>
              </section>
              <section className="surface form-card"><div className="form-card-heading"><span className="form-step">04</span><div><h2>Riepilogo economico</h2><p>Un solo imponibile complessivo, IVA configurabile</p></div></div>
                <div className="financial-fields"><div className="field"><label htmlFor="q-net">Totale imponibile (€)</label><div className="money-input"><span>€</span><input id="q-net" type="number" min="0" step="0.01" inputMode="decimal" value={draft.net} onChange={e => updateDraft('net', e.target.value)} placeholder="0,00" /></div></div><div className="field"><label htmlFor="q-vat">Aliquota IVA</label><div className="vat-input"><select aria-label="Aliquota IVA predefinita" value={['0','4','5','10','22'].includes(String(draft.vatRate)) ? String(draft.vatRate) : 'custom'} onChange={e => { if (e.target.value !== 'custom') updateDraft('vatRate', Number(e.target.value)); }}><option value="0">0%</option><option value="4">4%</option><option value="5">5%</option><option value="10">10%</option><option value="22">22%</option><option value="custom">Personalizzata</option></select><input type="number" min="0" max="100" step="0.1" aria-label="Aliquota IVA personalizzata percentuale" value={draft.vatRate} onChange={e => updateDraft('vatRate', e.target.value)} /></div></div></div>
                <label className="quote-condition-visibility"><input type="checkbox" checked={draft.visibility?.economics !== false} onChange={event => setElementVisibility('economics', event.target.checked)} /> Mostra il totale nel preventivo</label><div className="calculated-total"><div><span>Imponibile</span><strong>{money(calcTotal(draft).net)}</strong></div><div><span>IVA {Number(draft.vatRate) || 0}%</span><strong>{money(calcTotal(draft).vat)}</strong></div><div className="calculated-grand"><span>Totale documento</span><strong>{money(calcTotal(draft).total)}</strong></div></div>
              </section>
              <div className="editor-bottom-actions"><button className="button button-secondary" onClick={() => shareQuote(draft)}><Share2 size={17} /> Condividi PDF</button><button className="button button-secondary" onClick={printQuote}><Printer size={17} /> Stampa / Salva PDF</button><button className="button button-primary" onClick={saveQuote}><Check size={17} /> Salva preventivo</button></div>
            </div>
            <aside className="preview-panel"><div className="preview-panel-top"><div><span className="preview-live-dot" /><strong>Anteprima documento</strong></div><button className="icon-button" onClick={printQuote} title="Stampa o esporta PDF" aria-label="Stampa"><Printer size={17} /></button></div><div className="preview-paper-wrap"><QuoteDocument draft={draft} settings={db.settings} /></div><div className="preview-hint"><CircleHelp size={16} /><span>L’anteprima rispecchia la stampa. Usa l’occhio accanto al prezzo per decidere quali importi mostrare nella stampa.</span></div></aside>
          </div>
        </></QuoteTextEditorProvider>}

        {view === 'history' && <>
          <div className="page-heading"><div><div className="eyebrow">ARCHIVIO DOCUMENTI</div><h1>Archivio preventivi</h1><p>Organizza i documenti in cartelle personalizzate, importali e ritrovali per data, cliente e settore.</p></div><div className="heading-actions"><label className="button button-secondary import-quote-label"><FilePlus2 size={17} /> {importBusy ? 'Lettura documento…' : 'Importa PDF / Word'}<input type="file" accept=".pdf,.doc,.docx,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" disabled={importBusy} onChange={e => { importQuoteFile(e.target.files?.[0]); e.target.value = ''; }} /></label><button className="button button-primary" onClick={createQuote}><Plus size={17} /> Nuovo preventivo</button></div></div>
          <section className="surface folder-manager"><div className="folder-manager-heading"><div><h2><FolderOpen size={17}/> Le mie cartelle</h2><p>Crea cartelle per anno, cliente o cantiere. Trascina una riga dell’archivio su una cartella per spostare il preventivo; eliminare una cartella non elimina i documenti.</p></div><button className="button button-secondary button-small" onClick={createQuoteFolder}><FolderPlus size={15}/> Nuova cartella</button></div><div className="folder-tiles"><button type="button" className={`folder-tile${historyFolderFilter === ALL_FOLDERS ? ' active' : ''}`} onClick={() => setHistoryFolderFilter(ALL_FOLDERS)}><FolderOpen size={18}/><span><strong>Tutti i preventivi</strong><small>{db.quotes.length} documenti</small></span></button><button type="button" className={`folder-tile${historyFolderFilter === NO_FOLDER ? ' active' : ''}${dragOverFolderId === NO_FOLDER ? ' is-drop-target' : ''}`} onClick={() => setHistoryFolderFilter(NO_FOLDER)} onDragOver={event => handleFolderDragOver(event, NO_FOLDER)} onDragLeave={handleFolderDragLeave} onDrop={event => handleFolderDrop(event, NO_FOLDER)}><Folder size={18}/><span><strong>Senza cartella</strong><small>{db.quotes.filter(quote => !quote.folderId).length} documenti</small></span></button>{db.quoteFolders.map(folder => <div className={`folder-tile-wrap${historyFolderFilter === folder.id ? ' active' : ''}${dragOverFolderId === folder.id ? ' is-drop-target' : ''}`} key={folder.id} onDragOver={event => handleFolderDragOver(event, folder.id)} onDragLeave={handleFolderDragLeave} onDrop={event => handleFolderDrop(event, folder.id)}><button type="button" className={`folder-tile${historyFolderFilter === folder.id ? ' active' : ''}`} onClick={() => setHistoryFolderFilter(folder.id)}><Folder size={18}/><span><strong>{folder.name}</strong><small>{db.quotes.filter(quote => quote.folderId === folder.id).length} documenti</small></span></button><div className="folder-tile-actions"><button type="button" className="icon-button" title={`Rinomina ${folder.name}`} aria-label={`Rinomina ${folder.name}`} onClick={() => renameQuoteFolder(folder)}><Pencil size={13}/></button><button type="button" className="icon-button danger-icon" title={`Elimina ${folder.name}`} aria-label={`Elimina ${folder.name}`} onClick={() => deleteQuoteFolder(folder)}><Trash2 size={13}/></button></div></div>)}</div></section>
          <section className="surface table-surface"><div className="table-toolbar archive-toolbar"><div className="table-count"><strong>{historyQuotes.length}</strong> <span>{historyQuotes.length === 1 ? 'preventivo' : 'preventivi'}</span></div><div className="search-field"><Search size={17} /><input value={historySearch} onChange={e => setHistorySearch(e.target.value)} placeholder="Cerca per numero, cliente, settore…" aria-label="Cerca preventivi" /><Filter size={15} className="search-filter-icon" /></div><label className="compact-filter"><span>Settore</span><select value={historyCategory} onChange={e => setHistoryCategory(e.target.value)}><option>Tutti</option>{CATEGORIES.map(cat => <option key={cat}>{cat}</option>)}</select></label><label className="compact-filter"><span>Ordina</span><select value={historySort} onChange={e => setHistorySort(e.target.value)}><option value="date-desc">Data: più recente</option><option value="date-asc">Data: meno recente</option><option value="name-asc">Cliente: A–Z</option><option value="name-desc">Cliente: Z–A</option><option value="number-asc">Numero: progressivo</option><option value="number-desc">Numero: decrescente</option></select></label></div>
            {historyQuotes.length === 0 ? <EmptyState icon={FileText} title={db.quotes.length ? 'Nessun risultato' : 'Ancora nessun preventivo'} text={db.quotes.length ? 'Prova a modificare la ricerca.' : 'I preventivi creati e salvati compariranno in questo archivio.'} action={db.quotes.length ? undefined : 'Crea un preventivo'} onAction={createQuote} /> : <div className="responsive-table-wrap"><table className="data-table"><thead><tr><th>Documento</th><th>Cliente</th><th>Settore</th><th>Cartella</th><th>Stato</th><th className="align-right">Totale</th><th className="align-right">Azioni</th></tr></thead><tbody>{historyQuotes.map(q => <tr key={q.id} draggable onDragStart={event => { setDraggingQuoteId(q.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', q.id); }} onDragEnd={() => { setDraggingQuoteId(null); setDragOverFolderId(null); }} className={draggingQuoteId === q.id ? 'is-dragging-quote' : ''} title="Trascina questo preventivo su una cartella per spostarlo"><td><button className="table-primary-text" onClick={() => editQuote(q)}>{q.number}</button><span className="table-secondary-text">{formatDate(q.date)}</span></td><td><strong className="table-client">{q.client}</strong><span className="quote-summary-text" title={quoteWorkSummary(q)}>{quoteWorkSummary(q)}</span></td><td><span className="category-pill">{q.category}</span></td><td><select className="quote-folder-select" aria-label={'Cartella del preventivo ' + q.number} value={q.folderId || ''} onChange={event => moveQuoteToFolder(q.id, event.target.value)}><option value="">Senza cartella</option>{db.quoteFolders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></td><td><span className={`status-pill status-${String(q.status || 'bozza').toLowerCase()}`}>{q.status || 'Bozza'}</span></td><td className="align-right total-cell">{money(q.total)}</td><td><div className="table-actions"><button className="icon-button" title="Apri" aria-label="Apri" onClick={() => editQuote(q)}><Pencil size={16} /></button><button className="icon-button" title="Condividi PDF" aria-label="Condividi PDF" onClick={() => shareQuote(q)}><Share2 size={16}/></button><button className="icon-button" title="Duplica" aria-label="Duplica" onClick={() => duplicateQuote(q)}><Copy size={16} /></button><button className="icon-button danger-icon" title="Elimina" aria-label="Elimina" onClick={() => deleteQuote(q)}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div>}
          </section>
        </>}

        {view === 'clients' && <>
          <div className="page-heading"><div><div className="eyebrow">ANAGRAFICA</div><h1>Clienti</h1><p>La rubrica si aggiorna quando salvi un preventivo.</p></div><button className="button button-primary" onClick={createQuote}><Plus size={17} /> Nuovo preventivo</button></div>
          <section className="surface table-surface"><div className="table-toolbar archive-toolbar"><div className="table-count"><strong>{clientItems.length}</strong> <span>{clientItems.length === 1 ? 'cliente' : 'clienti'}</span></div><div className="search-field"><Search size={17} /><input value={clientSearch} onChange={e => setClientSearch(e.target.value)} placeholder="Cerca cliente o indirizzo…" aria-label="Cerca cliente" /></div><label className="compact-filter"><span>Settore</span><select value={clientCategory} onChange={e => setClientCategory(e.target.value)}><option>Tutti</option>{CATEGORIES.map(cat => <option key={cat}>{cat}</option>)}</select></label><label className="compact-filter"><span>Ordina</span><select value={clientSort} onChange={e => setClientSort(e.target.value)}><option value="name-asc">Nome: A–Z</option><option value="name-desc">Nome: Z–A</option><option value="date-desc">Data: più recente</option><option value="date-asc">Data: meno recente</option></select></label></div>
            {clientItems.length === 0 ? <EmptyState icon={Users} title={db.clients.length ? 'Nessun cliente trovato' : 'La rubrica è vuota'} text={db.clients.length ? 'Prova a cambiare il testo della ricerca.' : 'Salva un preventivo con i dati del cliente per aggiungerlo automaticamente.'} action={db.clients.length ? undefined : 'Crea preventivo'} onAction={createQuote} /> : <div className="responsive-table-wrap"><table className="data-table"><thead><tr><th>Cliente</th><th>Indirizzo</th><th>Codice fiscale / P. IVA</th><th>Preventivi</th><th /></tr></thead><tbody>{clientItems.map(client => <tr key={client.name}><td><div className="client-name-cell"><span className="avatar avatar-small"><UserRound size={15} /></span><strong>{client.name}</strong></div></td><td>{client.address || client.place || '—'}</td><td>{client.tax || '—'}</td><td><span className="category-pill">{db.quotes.filter(q => escapeName(q.client) === escapeName(client.name)).length} documenti</span></td><td><div className="table-actions"><button className="button button-secondary button-small" onClick={() => setEditingClient({ ...client, originalName: client.name })}><Pencil size={14} /> Modifica</button><button className="icon-button danger-icon" title="Elimina cliente" aria-label="Elimina cliente" onClick={() => deleteClient(client)}><Trash2 size={16} /></button><button className="button button-secondary button-small" onClick={() => createQuoteForClient(client)}>Crea preventivo</button></div></td></tr>)}</tbody></table></div>}
          </section>
        </>}

        {view === 'catalog' && <>
          <div className="page-heading"><div><div className="eyebrow">LAVORI RIUTILIZZABILI</div><h1>Catalogo lavori</h1><p>Salva descrizioni che usi spesso e richiamale nei prossimi preventivi.</p></div></div>
          <CatalogManager items={catalogItems} total={db.items.length} search={catalogSearch} setSearch={setCatalogSearch} filter={catalogFilter} setFilter={setCatalogFilter} sort={catalogSort} setSort={setCatalogSort} onAdd={addCatalogItem} onDelete={deleteCatalogItem} />
        </>}

        {view === 'settings' && <>
          <div className="page-heading"><div><div className="eyebrow">PERSONALIZZAZIONE</div><h1>Impostazioni</h1><p>Gestisci intestazione aziendale, IVA predefinita e copie di sicurezza.</p></div></div>
          <SettingsManager settings={db.settings} save={saveSettings} exportBackup={exportBackup} importBackup={importBackup} syncState={syncState} syncMessage={syncMessage} retrySync={retrySync} /><TrashAndTemplates db={db} onRestore={restoreTrashItem} onDeleteForever={permanentlyDeleteTrashItem} onSaveTemplate={saveCategoryTemplate} />
        </>}
      </main>
      <footer className="app-footer"><span>© {new Date().getFullYear()} Chiaradia Impianti</span><span>Preventivi Pro <i>·</i> React + Supabase</span></footer>
    </div>
    {pasteWorkOpen && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPasteWorkOpen(false); }}><section className="surface import-modal paste-work-modal" role="dialog" aria-modal="true" aria-labelledby="paste-work-title"><div className="modal-heading"><div><span className="eyebrow">INSERIMENTO RAPIDO</span><h2 id="paste-work-title">Incolla elenco di lavorazioni</h2><p>Incolla il testo copiato da Note o da un vecchio preventivo. L'ordine viene mantenuto; prezzi e quantità non esplicite restano vuoti.</p></div><button className="icon-button" onClick={() => setPasteWorkOpen(false)} aria-label="Chiudi"><X size={20}/></button></div><div className="field"><label htmlFor="paste-work-source">Elenco copiato</label><textarea id="paste-work-source" rows={8} value={pasteWorkText} onChange={event => { setPasteWorkText(event.target.value); setPasteWorkPreview([]); }} placeholder={'1. Fornitura e posa di climatizzatore\n- Collegamento elettrico\nQ.tà 2: installazione split'} /></div><div className="modal-actions"><button className="button button-secondary" onClick={() => setPasteWorkPreview(parsePastedWorkLines(pasteWorkText).map((line,index)=>({...line,id:`paste-${Date.now()}-${index}`,selected:true})))} disabled={!pasteWorkText.trim()}>Analizza elenco</button></div>{pasteWorkPreview.length > 0 && <><div className="template-suggestion-heading"><strong>Anteprima modificabile</strong><span>{pasteWorkPreview.length} voci rilevate</span></div><div className="paste-work-preview">{pasteWorkPreview.map((line,index)=><div className="paste-work-row" key={line.id}><label><input type="checkbox" checked={line.selected} onChange={event=>setPasteWorkPreview(items=>items.map(item=>item.id===line.id?{...item,selected:event.target.checked}:item))}/><span>{index+1}</span></label><textarea rows={2} value={line.desc} onChange={event=>setPasteWorkPreview(items=>items.map(item=>item.id===line.id?{...item,desc:event.target.value}:item))}/><label className="import-line-quantity"><span>Q.tà</span><input value={line.quantity} onChange={event=>setPasteWorkPreview(items=>items.map(item=>item.id===line.id?{...item,quantity:event.target.value}:item))} placeholder="—"/></label></div>)}</div><div className="modal-actions"><button className="button button-secondary" onClick={()=>setPasteWorkOpen(false)}>Annulla</button><button className="button button-primary" onClick={insertPastedLines}><Check size={16}/> Inserisci voci selezionate</button></div></>}</section></div>}
    {quoteImport && <ImportQuoteModal initial={quoteImport} folders={db.quoteFolders} onClose={() => setQuoteImport(null)} onSave={saveImportedQuote} />}
    {editingClient && <ClientEditModal client={editingClient} onClose={() => setEditingClient(null)} onSave={(client) => saveClient(client, editingClient.originalName)} />}
    <nav className="mobile-bottom-nav" aria-label="Navigazione rapida"><button type="button" className={view === 'home' ? 'active' : ''} onClick={() => setPage('home')}><Home size={19} /><span>Home</span></button><button type="button" className={view === 'history' ? 'active' : ''} onClick={() => setPage('history')}><FileText size={19} /><span>Archivio</span></button><button type="button" className={`mobile-create ${view === 'editor' ? 'active' : ''}`} onClick={createQuote}><Plus size={24} /><span>Nuovo</span></button><button type="button" className={view === 'clients' ? 'active' : ''} onClick={() => setPage('clients')}><Users size={19} /><span>Clienti</span></button><button type="button" className={showMobileMenu || isMobileMenuView ? 'active' : ''} onClick={openMobileMenu} aria-label="Apri menu di navigazione" aria-controls="mobile-navigation" aria-expanded={showMobileMenu}><Menu size={19} /><span>Menu</span></button></nav>
    {toast && <div className="toast-notification" role="status"><CheckCircle2 size={18} /><span>{toast}</span><button className="icon-button" onClick={() => setToast('')} aria-label="Chiudi messaggio"><X size={15} /></button></div>}
  </div>;
}

