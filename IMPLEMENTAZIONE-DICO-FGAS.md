[IMPLEMENTAZIONE-DICO-FGAS.md](https://github.com/user-attachments/files/36129220/IMPLEMENTAZIONE-DICO-FGAS.md)
# Revisione DiCO / F-Gas

## Modifiche incluse
- Editor in colonna: compilazione prima e anteprima A4 dopo.
- Simboli UI/UE sostituiti da rettangoli rossi con etichetta, dimensioni e rotazione conservate nel modello dati. I vecchi marker vengono normalizzati.
- Importazione PDF e immagini in entrambi gli editor con estrazione testo PDF/OCR italiano e conferma manuale dei campi riconosciuti. Il riconoscimento è euristico e mappa solo alcuni campi comuni.\n- Impostazioni aziendali per immagine firma/timbro: originale conservato, derivato PNG con rimozione euristica dei pixel quasi bianchi, anteprima e dimensioni fisiche configurabili.

## Funzionalità ancora da completare
- Estensione della mappatura OCR a tutti i campi, tabelle, allegati, date e dati tecnici; i campi non riconosciuti sono da compilare manualmente.
- Integrazione dell'immagine firma/timbro nei modelli e nella stampa.
- Modifica interattiva (drag/resize/rotate) dei rettangoli; zoom/pan separati dal disegno.
- Tubazioni, annotazioni avanzate, livelli, multi-selezione e copia/incolla.
- Paginazione senza tagli, recupero offline, conferma cloud, storico DiCO/F-Gas e backup indipendente allegati.
- Test browser e confronto PDF reali.

La revisione non è completa rispetto all'intera checklist. Le funzionalità non elencate fra le modifiche incluse non devono essere considerate implementate.
