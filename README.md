# Scaffale

Libreria PDF per iPad e Mac, con un catalogo incluso e uno scaffale personale. I PDF importati dall’utente restano sul dispositivo (IndexedDB) e non vengono caricati su server. I libri inclusi vengono invece scaricati da GitHub Pages quando aperti.

## Messa online (GitHub Pages)

1. Crea un repo, es. `scaffale`, e carica il contenuto di questa cartella nella root.
2. Settings → Pages → Source: `Deploy from a branch` → branch `main`, cartella `/ (root)`.
3. Apri `https://<utente>.github.io/scaffale/` su iPad (Safari) → Condividi → **Aggiungi a Home**.
   Su Mac (Safari): File → Aggiungi al Dock. Su Chrome: icona installa nella barra indirizzi.

Il service worker mette in cache l’app e pdf.js. I PDF personali restano disponibili offline; quelli inclusi richiedono una connessione.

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

Gli swipe brevi o annullati non cambiano pagina. Il dito rimasto dopo un pinch non attiva un cambio pagina accidentale. Il nuovo foglio viene preparato fuori schermo e mostrato appena il canvas è pronto, insieme alle annotazioni salvate; la pagina precedente rimane visibile durante il rendering. Il testo selezionabile viene preparato separatamente, senza ritardare la comparsa del foglio. Barra superiore e intestazione della libreria sono opache, senza filtri di sfocatura.

## Precaricamento e memoria del lettore

Quando il lettore è fermo, prepara i canvas della schermata successiva e precedente (anche in doppia pagina), prima di aumentare la nitidezza delle pagine visibili. La cache conserva le immagini e riutilizza i livelli testo una volta preparati: tornare su una pagina non richiede un nuovo rendering. Le annotazioni vengono sempre ricostruite dallo stato corrente, quindi modifiche e cancellazioni restano visibili anche sulle pagine in cache.

La cache usa un ordine di utilizzo recente, al massimo 6 pagine e un budget di 16 milioni di pixel (circa 64 MB per i buffer RGBA, esclusi DOM, dati PDF e risorse del browser). Il limite può essere temporaneamente superato mentre le pagine correnti e quelle in preparazione devono coesistere; dopo il cambio vengono eliminate le voci meno recenti. Ogni nuovo canvas è limitato a circa 6 milioni di pixel. Dimensioni della finestra, layout e documento fanno parte dell'identità delle pagine, per evitare riusi errati.

Il precaricamento e l'aumento di nitidezza sono sospesi durante pinch, trascinamento, inerzia, Pencil, rotellina, transizioni e quando l'app è nascosta. I lavori in corso vengono annullati e riprogrammati dopo almeno 400 ms di quiete; il browser può concedere ulteriore tempo inattivo. La preparazione indispensabile per una nuova pagina richiesta dall'utente ha priorità.

`node tests/reader-performance.cjs` esegue un benchmark con un PDF sintetico di 10 pagine e verifica riuso, aggiornamento delle annotazioni, cancellazione del precaricamento, limiti della memoria, doppia pagina, ridimensionamento e riapertura. Usa le stesse variabili della suite di regressione; `BEFORE_APP` permette di fornire una versione precedente di app.js per un confronto controllato.

Nel confronto locale su Chrome a 1024×768 e densità 2, otto passaggi fra due pagine hanno richiesto circa 17 ms mediani senza cache e 1 ms con pagine già preparate; WebKit ha misurato circa 2 ms con cache. Si tratta del tempo di preparazione/aggiornamento della pagina, non della durata dell'animazione né di una misura dei frame su un iPad reale. Il test ha inoltre verificato zero nuovi rendering durante 600 ms di inerzia e nessun rendering aggiuntivo durante i passaggi fra pagine già in cache.


## Librerie grandi e archiviazione a blocchi

Il database versione 3 separa `bookMeta` (titoli, copertine già esistenti, posizione e altre informazioni leggere) da `bookChunks` (blocchi PDF da 4 MiB). Lo scaffale carica esclusivamente i metadati. Cambiare pagina o rinominare un libro scrive solo i metadati, senza ricopiare o risalvare il PDF.

I libri della versione 2 vengono mantenuti: durante l’aggiornamento si costruisce il piccolo indice uno alla volta, senza caricare insieme tutti i documenti. Alla prima apertura di ogni vecchio libro, il file viene copiato in blocchi. Solo dopo una copia completa il riferimento viene aggiornato e il vecchio record viene rimosso, nella stessa transazione. Un’interruzione o spazio insufficiente lasciano disponibile l’originale; un nuovo tentativo può riprendere riscrivendo i blocchi. Questa conversione iniziale richiede tempo e spazio temporaneo aggiuntivo; le aperture successive accedono direttamente ai blocchi. Note e tratti mantengono gli stessi identificativi.

Le nuove importazioni copiano un blocco alla volta e non aprono il documento né generano anteprime. Le copertine dei nuovi libri sono quindi tipografiche; le vecchie anteprime vengono conservate. PDF.js richiede gli intervalli necessari tramite `PDFDataRangeTransport`; la cache del trasporto conserva al massimo otto blocchi (32 MiB), separatamente dalla memoria interna di PDF.js e dai canvas. Il documento attivo, il worker e i canvas vengono liberati tornando allo scaffale. Le pagine eliminate dalla cache rilasciano anche le risorse PDF quando non più in uso.

## Catalogo incluso

`library/catalog.json` contiene i 10 libri della sezione **Libri inclusi**, indipendente da **I tuoi PDF**. Nessun file del catalogo viene richiesto all’avvio. I due documenti oltre 100 MiB sono conservati senza alterazioni come parti binarie da 4 MiB; il trasporto richiama solo le parti necessarie. Gli altri documenti sono normali PDF. I progressi e le annotazioni sono personali e restano in IndexedDB. Rinomina ed eliminazione si applicano solo ai PDF personali.

Il service worker conserva il catalogo e l’interfaccia, non i file PDF o i blocchi remoti. Le richieste parziali non passano nella cache dell’app. Gli originali forniti sono stati copiati senza aprirli, estrarne testo o generare miniature; i test usano esclusivamente documenti sintetici.

`node tests/library-storage.cjs` prepara un database versione 2 con annotazioni, verifica l’aggiornamento, importa dieci file sintetici da 100 MiB, misura le letture/scritture, controlla riapertura, cancellazione, caricamento dei blocchi e separazione delle sezioni. `STORAGE_TEST_MB` riduce la dimensione dei singoli file per ambienti limitati. Le misure riguardano struttura e accesso ai dati, non la complessità grafica dei libri reali né la fluidità su un iPad fisico.

Nella verifica locale da 1.000 MiB (dieci PDF sintetici da 100 MiB, oltre ai libri di prova migrati), sia Chromium sia WebKit hanno letto zero byte dei PDF per mostrare lo scaffale. L’apertura del documento campione ha richiesto due blocchi, 8 MiB complessivi; otto cambi pagina hanno scritto 1.377 byte di metadati e nessun blocco PDF. Il peso sintetico è ottenuto con uno stream inutilizzato: queste misure verificano l’archivio e non rappresentano i tempi di rendering di libri illustrati o scansionati.


## Visualizzazione immediata e letture concorrenti

Il canvas pronto non attende `getTextContent()` o `renderTextLayer()`. Dopo il commit viene concessa un’occasione di paint al browser; il testo viene costruito in un contenitore scollegato e allegato in un’unica operazione quando il lettore è fermo. Solo le viste effettivamente mostrate avviano questa preparazione; il prefetch prepara i canvas. Una vista mantiene il documento e la generazione della cache che l’hanno creata: cambio libro, ridimensionamento ed espulsione annullano timer e text task, impedendo aggiornamenti tardivi. Finché il testo non è pronto, l’evidenziatore avvisa brevemente senza salvare un tratto libero al posto della selezione prevista.

Le richieste di intervalli indipendenti non condividono più una coda seriale. Richieste sullo stesso blocco in caricamento condividono la lettura; fino a quattro letture diverse possono essere attive. La LRU trattiene otto blocchi da 4 MiB. I 32 MiB riguardano solo la cache: letture in corso, intervalli restituiti a PDF.js, dati interni del worker e canvas occupano memoria separata. Annullare il trasporto interrompe le richieste di rete e scarta anche le risposte locali tardive.

Per gli URL resta `disableStream: true` insieme a `disableAutoFetch: true`, con HTTP Range abilitato. `disableStream` non equivale a `disableRange`: [PDF.js richiede di disattivare lo streaming per impedire il prefetch automatico dei byte](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html).

`node tests/range-transport.cjs` verifica completamento fuori ordine, deduplicazione, limite di concorrenza, LRU, annullamento ed errori. `node tests/reader-async-text.cjs` ritarda artificialmente il testo di un PDF sintetico e verifica che il canvas sia già visibile, che l’evidenziatore non salvi tratti errati, che il testo obsoleto venga scartato e che il prefetch preceda lo sharpening. Quest’ultima suite usa le stesse variabili Playwright degli altri test.
