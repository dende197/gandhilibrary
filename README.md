# Scaffale

Libreria PDF personale per iPad e Mac. I file restano sul dispositivo (IndexedDB), nessun server, nessun upload.

## Messa online (GitHub Pages)

1. Crea un repo, es. `scaffale`, e carica il contenuto di questa cartella nella root.
2. Settings → Pages → Source: `Deploy from a branch` → branch `main`, cartella `/ (root)`.
3. Apri `https://<utente>.github.io/scaffale/` su iPad (Safari) → Condividi → **Aggiungi a Home**.
   Su Mac (Safari): File → Aggiungi al Dock. Su Chrome: icona installa nella barra indirizzi.

Il service worker mette in cache l'app e pdf.js: dopo la prima apertura funziona offline.

## Uso

- **Aggiungi PDF**: `+` in alto, oppure trascina i file sulla finestra (Mac).
- **Rinomina/elimina**: tieni premuto (iPad) o tasto destro (Mac) sulla copertina — apre un menu con Rinomina/Elimina.
  Lo stesso menu è raggiungibile anche tenendo premuto sul titolo dentro il lettore, per eliminare il libro aperto senza tornare allo scaffale.
- **Evidenzia col testo**: seleziona il testo → scegli il colore. Tocca un'evidenziazione per cambiarla, aggiungere una nota o eliminarla.
- **Evidenzia con Apple Pencil**: icona penna in alto → si apre anche da sola al primo tratto di Pencil. Passando sul testo si salvano evidenziazioni selezionabili nel pannello Note; sulle scansioni senza testo resta disponibile il tratto libero. Vedi sotto.
- **Doppia pagina**: icona due pagine in alto — utile su iPad landscape e su Mac. Le pagine si accoppiano come in un libro (1 sola, poi 2-3, 4-5…).
- **Zoom**: pizzica con due dita sulla pagina (iPad) o pinch sul trackpad/⌃+rotellina (Mac). Tocca la percentuale per tornare al 100% e ritrovare la pagina.
- **Pagina**: il badge in basso mostra la pagina corrente; toccalo per aprire il selettore: digita un numero e premi Vai, oppure usa il cursore e le frecce. Le frecce accanto al badge e i tasti ← → cambiano pagina. Scorri un dito verso sinistra per la pagina successiva e verso destra per la precedente, anche con zoom attivo. Scorri verticalmente per leggere il foglio; usa due dita per zoomare e scegliere la zona ingrandita. Su tablet e desktop il pulsante Modalità lettura nasconde le barre.
- **Note**: icona pagina in alto a destra — elenco per pagina, tocca per saltare.
- **Cerca**: lente in alto (o ⌘F su Mac).

## Apple Pencil

- **Testo** — selezione col dito o col mouse, sempre disponibile anche a strumento di disegno attivo (la Pencil disegna, il dito seleziona).
- **Evidenziatore** — segue i caratteri del testo attraversati dalla Pencil e salva il testo nelle note; in assenza di testo usa un tratto trasparente con estremità squadrate, tre spessori, quattro colori. Un tratto quasi dritto si raddrizza da solo.
- **Penna** — spessore variabile con la pressione della Pencil.
- **Gomma** — cancella tratti ed evidenziazioni di testo; Annulla li ripristina.
- **Solo Pencil** (attivo di default) — il dito scorre/seleziona/pinch-zooma, solo la Pencil disegna. Disattivalo per disegnare anche col dito (in tal caso il dito smette di selezionare testo mentre uno strumento di disegno è attivo).
- Annulla: pulsante in palette o ⌘Z. Tasti 1-4 per cambiare strumento.

I tratti e le evidenziazioni sono salvati in coordinate relative alla pagina: restano al loro posto a qualsiasi zoom, in doppia pagina o su schermi diversi.

## Nota sui PDF

Funziona con PDF non protetti. I file scaricati da zBook/MyLIM con DRM attivo non sono leggibili da pdf.js:
usa la stampa/esportazione in PDF quando l'app dell'editore lo consente.

## Struttura

| file | ruolo |
|---|---|
| `index.html` | struttura libreria + lettore (doppia pagina, palette Pencil, badge pagina) |
| `style.css` | tema chiaro/scuro, tipografia di sistema |
| `app.js` | IndexedDB, libreria, rendering pdf.js a doppio riquadro, pinch-zoom, evidenziazioni, penna, note, ricerca |
| `sw.js` | cache offline |
| `manifest.webmanifest` | installazione come app |

## Verifica delle modifiche al lettore

Verificati su Chrome e WebKit con PDF di prova: ancoraggio dello zoom (scarto 0 pixel), stabilità del livello testo, cambio pagina rapido, selettore numerico, evidenziazione tramite eventi penna, persistenza in IndexedDB e annullamento. Layout controllato a 1024×768 e 390×844. Le prove simulate non sostituiscono una verifica su iPad fisico con Apple Pencil, in particolare per palm rejection e latenza.

Lo zoom mantiene la geometria della pagina durante il gesto e aggiorna la risoluzione del canvas dopo una pausa, con un limite di memoria. Il pulsante percentuale ripristina il 100%. I PDF scansionati senza livello testo supportano evidenziazioni libere, senza OCR.

## Regressioni del lettore

La posizione è conservata in un unico sistema di coordinate per zoom, trascinamento e rilascio. Nessun ricentraggio automatico al termine del gesto: il centro viene ripristinato solo aprendo/cambiando pagina o toccando la percentuale. L'evidenziatore mostra le stesse bande durante il tratto e dopo il salvataggio, include tutti i campioni della penna e supporta cancellazione/annullamento.

Per ripetere i controlli, installare Playwright nell'ambiente di sviluppo, avviare un server statico sulla porta 8765 e lanciare `node tests/reader-regressions.cjs`. Variabili opzionali: `TEST_URL`, `CHROME_BIN`, `TEST_WEBKIT=1`, `PLAYWRIGHT_MODULE`; `PDFJS_TEST_DIR` indica una cartella con pdf.min.js e pdf.worker.min.js versione 3.11.174 per test senza rete. Le dipendenze di test non sono necessarie per il sito.

La suite verifica rilascio e assestamento dello zoom su tutti i margini, zoom sotto il 100%, swipe orizzontale con cambio pagina, scorrimento verticale limitato al foglio, continuità anteprima/salvataggio dell'evidenziatore, campioni penna raggruppati, gomma, annullamento, annullamento del gesto e persistenza alla riapertura.

Il livello testo usa la scala del viewport PDF.js; i test confrontano la sua larghezza con le misure del PDF. Per i nuovi libri PDF e copertine sono salvati come ArrayBuffer, evitando errori di persistenza Blob/File riscontrati nel test WebKit; i libri preesistenti restano leggibili. I documenti temporanei delle copertine vengono liberati dopo l’importazione.

Gli swipe brevi o annullati non cambiano pagina. Il dito rimasto dopo un pinch non attiva un cambio pagina accidentale. Il nuovo foglio viene preparato fuori schermo e mostrato insieme a testo e annotazioni; la pagina precedente rimane visibile durante il caricamento. Barra superiore e intestazione della libreria sono opache, senza filtri di sfocatura.

## Precaricamento e memoria del lettore

Quando il lettore è fermo, prepara le pagine della schermata successiva e precedente (anche in doppia pagina). La cache conserva immagini e livelli testo già pronti: tornare su una pagina non richiede un nuovo rendering. Le annotazioni vengono sempre ricostruite dallo stato corrente, quindi modifiche e cancellazioni restano visibili anche sulle pagine in cache.

La cache usa un ordine di utilizzo recente, al massimo 6 pagine e un budget di 16 milioni di pixel (circa 64 MB per i buffer RGBA, esclusi DOM, dati PDF e risorse del browser). Il limite può essere temporaneamente superato mentre le pagine correnti e quelle in preparazione devono coesistere; dopo il cambio vengono eliminate le voci meno recenti. Ogni nuovo canvas è limitato a circa 6 milioni di pixel. Dimensioni della finestra, layout e documento fanno parte dell'identità delle pagine, per evitare riusi errati.

Il precaricamento e l'aumento di nitidezza sono sospesi durante pinch, trascinamento, inerzia, Pencil, rotellina, transizioni e quando l'app è nascosta. I lavori in corso vengono annullati e riprogrammati dopo almeno 400 ms di quiete; il browser può concedere ulteriore tempo inattivo. La preparazione indispensabile per una nuova pagina richiesta dall'utente ha priorità.

`node tests/reader-performance.cjs` esegue un benchmark con un PDF sintetico di 10 pagine e verifica riuso, aggiornamento delle annotazioni, cancellazione del precaricamento, limiti della memoria, doppia pagina, ridimensionamento e riapertura. Usa le stesse variabili della suite di regressione; `BEFORE_APP` permette di fornire una versione precedente di app.js per un confronto controllato.

Nel confronto locale su Chrome a 1024×768 e densità 2, otto passaggi fra due pagine hanno richiesto circa 17 ms mediani senza cache e 1 ms con pagine già preparate; WebKit ha misurato circa 2 ms con cache. Si tratta del tempo di preparazione/aggiornamento della pagina, non della durata dell'animazione né di una misura dei frame su un iPad reale. Il test ha inoltre verificato zero nuovi rendering durante 600 ms di inerzia e nessun rendering aggiuntivo durante i passaggi fra pagine già in cache.
