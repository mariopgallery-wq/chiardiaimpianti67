# Revisione sicurezza — Preventivi Pro

Data: 3 dicembre 2026  
Pacchetto analizzato: `chiardiaimpianti67-rifattorizzato(1).zip`

## Sintesi

Non ho trovato nel codice attivo una chiave Supabase `service_role`, una password amministrativa o un token privato. La chiave `sb_publishable_...` presente in `src/lib/supabase.js` è una chiave pubblicabile destinata al client browser: non è un segreto. La sicurezza dei dati dipende quindi soprattutto dalle policy RLS di Supabase.

Il file `SUPABASE_SETUP.sql` definisce una tabella `preventivi_workspace` con RLS attiva e policy che limitano SELECT/INSERT/UPDATE a `auth.uid() = user_id`. Questo è corretto come impostazione del progetto, ma il contenuto dello ZIP non dimostra che il database remoto attualmente abbia esattamente queste policy: va verificato nel pannello Supabase.

## Modifiche di sicurezza incluse in questo pacchetto

- Validazione centralizzata delle dimensioni dei file importati: preventivi PDF/Word/TXT 20 MB, backup generale 15 MB, backup dichiarazione 5 MB.
- Limite di 100 pagine per PDF e di 25 pagine da elaborare con OCR per singolo PDF.
- Upload logo limitato a PNG/JPEG/WebP, 1,8 MB e 16 megapixel.
- Upload firma limitato a PNG/JPEG/WebP, 5 MB e 16 megapixel.
- I loghi e le firme provenienti da backup vengono accettati solo come data URL raster PNG/JPEG/WebP entro il limite previsto. Gli URL remoti e gli SVG vengono scartati: un backup non può più far caricare al browser immagini da un server esterno.
- Il caricamento del workspace dopo l'evento di autenticazione verifica l'utente con `supabase.auth.getUser()` invece di fidarsi dell'oggetto utente passato nell'evento DOM.
- Abilitato il flusso PKCE di Supabase Auth.
- Le nuove password inserite da registrazione e recupero devono avere almeno 12 caratteri. Il login mantiene la compatibilità con password già esistenti.
- La schermata di errore generale non mostra più direttamente il messaggio tecnico dell'eccezione.
- Il workflow GitHub Actions non conserva le credenziali checkout nel repository di lavoro, usa permessi distinti e minimi per build e deploy e blocca la pubblicazione in presenza di vulnerabilità npm di livello alto o critico.
- Aggiunta configurazione Dependabot per aggiornamenti settimanali delle dipendenze npm e delle GitHub Actions.

## Verifiche eseguite

- `node --test`: 86 test superati, 0 falliti.
- I CSS di stampa restano byte per byte invariati.
- Il markup delle pagine della dichiarazione, il gestore di stampa della dichiarazione e quello del preventivo sono verificati con hash SHA-256 e risultano invariati.
- Il componente del documento preventivo e il parser di layout Word mantengono gli hash verificati.
- La build Vite e `npm audit` non sono stati eseguiti localmente: il pacchetto non contiene `package-lock.json` e il tentativo di generare il lockfile è terminato per timeout di rete. Il workflow eseguirà `npm audit` dopo l'installazione.

## Rischi residui da affrontare

### 1. Lockfile npm mancante — priorità alta

Lo ZIP non contiene `package-lock.json`. `npm install` risolve le versioni consentite dagli intervalli di `package.json` e può quindi produrre installazioni diverse nel tempo. La verifica npm locale non è possibile senza lockfile e accesso al registry.

Azione consigliata: generare `package-lock.json` in un ambiente con rete, controllarlo, aggiungerlo al repository e passare il workflow da `npm install` a `npm ci`. L'audit npm va eseguito su quel lockfile.

### 2. GitHub Actions non ancora fissate a SHA immutabili — priorità media

Le action sono referenziate con tag di versione. I tag sono più leggibili, ma una protezione della supply chain più rigorosa richiede il pin al commit SHA completo verificato (40 caratteri), mantenendo un commento con la versione. Dependabot può aiutare a proporre gli aggiornamenti, ma non sostituisce il pinning.

### 3. Impostazioni Supabase da verificare nel pannello — priorità alta

Nel progetto Supabase verificare:
- RLS attiva su `public.preventivi_workspace`.
- Nessuna policy permissiva aggiuntiva per `anon` o `authenticated`.
- Policy SELECT/INSERT/UPDATE limitate al proprio `auth.uid()`.
- Nessuna chiave `service_role` inserita in `VITE_*`, nel repository o nel browser.
- URL dell'app e redirect URL di recupero password limitati al dominio GitHub Pages effettivo.
- Conferma e-mail abilitata, policy password di almeno 12 caratteri e protezione password compromesse, se disponibile sul piano.
- MFA per gli account che possono accedere ai dati aziendali, se disponibile e compatibile con il flusso operativo.

La lunghezza password impostata nell'interfaccia non sostituisce la policy server-side di Supabase: quest'ultima va configurata nel dashboard.

### 4. Hosting statico e intestazioni HTTP — priorità media

GitHub Pages non offre in questo repository un controllo diretto delle intestazioni HTTP come `Content-Security-Policy`, `frame-ancestors`, `Strict-Transport-Security` e `X-Content-Type-Options`. Non ho inserito una CSP improvvisata perché il progetto usa worker PDF/OCR, WebAssembly, data URL per firme/loghi e connessioni Supabase: una policy errata potrebbe bloccare importazione, OCR o anteprima. Per applicare intestazioni robuste serve un hosting/CDN che le consenta, oppure una CSP verificata con test end-to-end.

### 5. OCR e librerie di importazione — priorità media

PDF.js, Mammoth e Tesseract.js elaborano file scelti dall'utente nel browser. L'OCR può caricare worker e dati lingua da risorse esterne secondo la configurazione predefinita della libreria. È opportuno valutare il self-hosting dei worker e dei dati lingua e mantenere aggiornate le dipendenze. I file non vengono inviati a un server OCR dall'implementazione qui esaminata, ma le risorse software possono essere scaricate da CDN.

### 6. Editor HTML legacy — priorità bassa/media

`src/Editor_dichiarazione_conformita.html` non risulta importato dall'app React attiva. Contiene però un editor autonomo che costruisce HTML tramite `innerHTML` e conserva dati in `localStorage`. Non fa parte degli asset normalmente emessi dalla build Vite se non viene importato, ma va mantenuto fuori dal percorso applicativo o rimosso dopo aver confermato che nessuno lo utilizza più.

### 7. Backup

I backup JSON contengono dati personali e commerciali (clienti, contatti, preventivi e firme) e non sono cifrati dall'app. Vanno conservati in una posizione protetta, non caricati nel repository e non inviati tramite canali non sicuri.

## Note operative

- Non eseguire `SUPABASE_SETUP.sql` alla cieca su un database già in uso: prima verificare lo schema e le policy esistenti.
- La chiave pubblicabile Supabase può essere presente nel client; la chiave `service_role` non deve mai esserlo.
- Le misure lato browser riducono errori, caricamenti malevoli e rischi di esposizione, ma non sostituiscono autorizzazioni e policy server-side.
- Nessun file di stampa, margine, formato o layout documento è stato modificato da questa revisione.


## Aggiornamento 23 dicembre 2026

Per la verifica aggiornata del deploy #103 e del database Supabase remoto, consultare `DEPLOY-DATABASE-AUDIT-2026-12-23.md`. Il pacchetto contiene inoltre `tests/database-security.test.js`, che controlla staticamente RLS, policy per proprietario e privilegi previsti dallo script SQL. La verifica remota delle policy è stata eseguita in sola lettura; nessuna tabella, policy o riga è stata modificata.
