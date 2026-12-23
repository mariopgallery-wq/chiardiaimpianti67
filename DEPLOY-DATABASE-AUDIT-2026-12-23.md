# Verifica deploy e database — 23 dicembre 2026

## GitHub Actions — Run #103

Run: https://github.com/mariopgallery-wq/chiardiaimpianti67/actions/runs/51345527294

Il job `build` si è fermato allo step `Run automated tests`. I passaggi `Install dependencies` e `Audit dependency vulnerabilities` sono riusciti; il log riporta `found 0 vulnerabilities`. Build Vite, verifica degli asset e pubblicazione Pages sono stati saltati perché i test erano falliti.

Le asserzioni obsolete presenti nel commit che ha generato il Run #103 erano:
- `tests/domain.test.js`: cercava una vecchia forma del filtro delle sezioni opzionali, non la condizione corrente che esclude anche le sezioni nascoste.
- `tests/payment-terms.test.js`: cercava il vecchio handler semplice, mentre il campo termini usa `updateDraftRichText` per conservare la formattazione.
- `tests/pdf-worker-config.test.js`: cercava il vecchio rendering basato su `String(value).split`, mentre il componente corrente usa `richHtmlForValue` e gestisce i ritorni a capo nel renderer.
- `tests/refactor-architecture.test.js`: il pattern del gestore di stampa dichiarazioni era stato scritto con un escape errato.

Il pacchetto aggiornato contiene le verifiche allineate all'implementazione attuale. È stato eseguito `npm test` con Node.js 22: 131 test superati prima dell'aggiunta del presente test di sicurezza database. La verifica aggiornata viene eseguita separatamente al momento del confezionamento.

## Verifica del progetto Supabase remoto

Progetto: `nzvzoamhtmucshsrarqq` (regione `eu-west-1`, stato `ACTIVE_HEALTHY`).

Risultati di sola lettura:
- `public.preventivi_workspace` esiste, ha RLS attiva e contiene 3 righe.
- Le policy SELECT, INSERT e UPDATE sono assegnate a `authenticated` e limitano ogni operazione a `auth.uid() = user_id`.
- La policy UPDATE applica il vincolo sia in `USING` sia in `WITH CHECK`.
- `anon` non ha privilegi SELECT, INSERT, UPDATE o DELETE sulla tabella.
- `authenticated` ha SELECT, INSERT e UPDATE; non ha DELETE.
- Il client dell'app usa una chiave `sb_publishable_` e il flusso PKCE; non è stata trovata una chiave `service_role` nel client.

È presente anche `public.pp_workspace_events`, con RLS attiva e policy di SELECT/INSERT limitate a `auth.uid() = owner_id`. L'applicazione contenuta in questo pacchetto non fa riferimento a questa tabella. Il workspace remoto contiene inoltre una colonna `version` aggiuntiva: il pacchetto non la usa, ma non ne richiede la rimozione e le operazioni upsert correnti specificano soltanto `user_id`, `data` e `updated_at`.

Non sono state eseguite modifiche allo schema, alle policy o ai dati. Non è stato eseguito `SUPABASE_SETUP.sql` sul database esistente.

## Avvisi Supabase residui

Il controllo Supabase segnala `Leaked Password Protection Disabled` (warning Auth). Non è un errore SQL né la causa del deploy fallito. Va attivata nelle impostazioni Authentication / Password Security del progetto, se disponibile sul piano.

Sono inoltre segnalati due indici non ancora usati su `pp_workspace_events`. Non sono stati rimossi: la rimozione non è necessaria per il deploy e potrebbe essere prematura.

## Limiti della verifica locale

- `npm test`: eseguito localmente con Node.js 22.
- `npm install` non è terminato in questo ambiente per timeout di rete.
- Di conseguenza non è stato possibile eseguire `npm run build` localmente né generare un `package-lock.json`.
- Il Run #103 ha confermato `npm audit` senza vulnerabilità, ma non ha raggiunto la build.

Dopo aver caricato il pacchetto aggiornato su GitHub, avviare il workflow manualmente da Actions sul branch `main`. La build e il deploy saranno considerati verificati solo quando il nuovo run mostrerà `build` e `deploy` conclusi con successo.
