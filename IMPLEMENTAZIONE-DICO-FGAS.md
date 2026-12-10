# Revisione DiCO / F-Gas

## Modifiche incluse nell'archivio aggiornato
- Importazione PDF e immagini negli editor DiCO e F-Gas con estrazione testo/OCR italiano e conferma manuale dei dati riconosciuti. Il riconoscimento è euristico e non sostituisce la verifica dei campi.
- Impostazioni aziendali per immagine firma/timbro: originale conservato, derivato PNG con rimozione euristica dei pixel quasi bianchi, anteprima e dimensioni fisiche configurabili.
- Planimetria F-Gas: simboli UI/UE come rettangoli rossi; selezione e spostamento di unità, testi e tracciati; ridimensionamento dei rettangoli e delle caselle di testo; rotazione di unità e testi; eliminazione dell'elemento selezionato.
- Planimetria F-Gas: strumenti separati di selezione, mano per spostare la visuale e zoom; inserimento di caselle di testo; tracciati rossi continui/tratteggiati; foto originale e versione in bianco e nero.
- Le annotazioni della planimetria sono incluse nel modello dati e nella cronologia annulla/ripeti e vengono renderizzate anche nella stampa.
- Intestazione aziendale comune aggiunta anche alla quarta pagina F-Gas; la quarta pagina mantiene il titolo dello schema sotto l'intestazione.
- Aggiunti test di regressione dedicati alle nuove funzioni della planimetria.

## Limiti ancora presenti
- Non sono ancora disponibili selezione multipla, raggruppamento, livelli, copia/incolla e modifica del testo già inserito tramite editor dedicato.
- La casella testo viene inserita tramite richiesta del testo al momento del clic; il ridimensionamento avviene con la maniglia, mentre il contenuto non è un campo editabile direttamente sulla planimetria.
- Le linee e i tracciati possono essere selezionati e spostati, ma non hanno ancora maniglie di ridimensionamento dedicate.
- L'import OCR mappa solo alcuni campi comuni; non ricostruisce automaticamente tutte le tabelle, gli allegati e i dati tecnici.
- L'immagine firma/timbro aziendale configurata nelle impostazioni non è ancora integrata automaticamente nei modelli PDF DiCO/F-Gas.
- Non sono ancora completati il recupero offline, lo storico versioni, il backup indipendente degli allegati e la verifica completa della persistenza cloud.
- Non è stato eseguito un collaudo browser né un build di produzione in questa sessione.

## Verifiche eseguite
- Suite automatica Node.js: 110 test superati, 0 falliti.
- Build Vite e prova di stampa PDF in browser: non eseguiti in questa sessione perché le dipendenze Node non sono installate nell'ambiente di verifica.

## Correzione successiva: drag libero e dispositivi touch
- Coordinate del puntatore calcolate dai limiti effettivi dell'SVG renderizzato, poi trasformate inversamente per zoom e pan. Il movimento usa delta X e delta Y indipendenti.
- Pointer capture sul root SVG per mantenere il trascinamento anche quando il dito/cursore esce temporaneamente dal simbolo.
- Layout strumenti adattivo fino a 1100 px: toolbar spostata sotto la planimetria su iPad/tablet e smartphone, senza dipendere dal breakpoint telefonico stretto.
- Test di regressione dedicati alla conversione delle coordinate su entrambi gli assi e alla visibilità responsive.

## Correzione intestazione F-Gas
- Titolo, sottotitolo, riferimenti normativi e numero/data documento centrati orizzontalmente nel riquadro destro.
- Separatore verticale realizzato come linea assoluta con estremi top/bottom vincolati al bordo interno dell'intestazione; contenitore con overflow nascosto per evitare fuoriuscite.
- Blocco aziendale sollevato leggermente per rispettare i margini interni.
- Aggiunto test di regressione dedicato all'intestazione.
