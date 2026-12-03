# Caricamento aggiornamento sicurezza

Caricare nella radice del repository i file contenuti nello ZIP, mantenendo i percorsi.
Sovrascrivere i file esistenti e aggiungere quelli nuovi.

File aggiunti:
- `.github/dependabot.yml`
- `SECURITY-AUDIT.md`
- `src/lib/security.js`
- `tests/security.test.js`

File aggiornati:
- `.github/workflows/deploy.yml`
- `VERIFICA-RIFATTORIZZAZIONE.json`
- `src/App.jsx`
- `src/DeclarationWorkspace.jsx`
- `src/features/auth/AuthScreens.jsx`
- `src/features/quotes/documentImport.js`
- `src/features/settings/SettingsManager.jsx`
- `src/lib/domain.js`
- `src/lib/supabase.js`
- `src/main.jsx`
- `tests/refactor-architecture.test.js`

Non modificare o sovrascrivere i fogli CSS di stampa. Non eseguire `SUPABASE_SETUP.sql` su un database già in uso.
Dopo il caricamento, avviare manualmente il workflow GitHub Pages da Actions sul branch `main`.
Il workflow eseguirà l'audit npm, i test e la build prima del deploy.

Prima del caricamento, conservare una copia di backup del repository attuale.
