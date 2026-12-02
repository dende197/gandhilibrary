# Scaffale

Lettore PDF per iPad, iPhone e Mac. Note, evidenziazioni, disegni e posizione restano nel browser. I PDF personali vengono importati in blocchi da 4 MiB in IndexedDB; lo scaffale legge solo i metadati, anche con molti libri.

## Lettura online di libri pesanti

Il catalogo può usare due formati:

- PDF originali / parti binarie: il lettore richiede intervalli tramite PDF.js.
- **Libri preparati**: ogni volume è diviso in sezioni PDF indipendenti da 8 pagine (fino a 32 per i volumi testuali indicati dal campo `sectionPages` nel catalogo). Il browser apre le sezioni necessarie e libera quelle non più usate. Un unico worker serve il libro. Non occorre un server applicativo sempre acceso.

I testi restano selezionabili quando presenti nell'originale. Ordine, geometria delle pagine e identificativi dei libri restano invariati: le annotazioni continuano a usare il numero PDF originale. Gli originali non vengono riscritti. La preparazione conserva anche i gruppi di trasparenza dei PDF, necessari per mantenere i colori CMYK.

Durante lo scorrimento dei libri preparati, il lettore usa miniature WebP raggruppate in fogli da 64 pagine, con celle da 128×176 pixel. Un download prepara molte pagine consecutive e non viene riavviato a ogni swipe; a metà del foglio si precarica il successivo nella direzione di lettura. Non deve aprire o decodificare il PDF per ogni gesto. Precarica fino a quattro pagine nella direzione di lettura e una dietro; dopo circa 180 ms senza nuovi cambi pagina avvia il caricamento del testo e dell’alta definizione dall’originale, senza aspettare le pagine vicine. Durante i gesti mostra l’anteprima leggera; una volta fermi, ridisegna la zona visibile del PDF alla risoluzione dello schermo, anche con lo zoom. Il tempo necessario dipende dalla rete e dalla complessità della pagina. Se manca, si usa il PDF come ripiego. Le anteprime non alterano geometria, indici o coordinate delle annotazioni.

La cache conserva al massimo 6 canvas di base, con un budget di 12 milioni di pixel, circa 48 MB RGBA. Ogni pagina visibile ha inoltre un ritaglio ad alta definizione fino a 6 milioni di pixel: non si ingrandisce in memoria tutta la pagina quando si usa lo zoom. Il ritaglio viene liberato al cambio pagina o alla chiusura del libro. Le pagine visibili e un rendering in corso possono richiedere memoria aggiuntiva; i budget non comprendono worker, immagini decodificate, rete e DOM. La cache dei fogli conserva al massimo tre immagini decodificate (circa 17 MiB), più i trasferimenti in corso; il preriscaldamento dei fogli ha una sola richiesta attiva. Il lavoro di preparazione delle pagine ha al massimo due operazioni simultanee; le richieste superate vengono cancellate e solo l’ultima destinazione può aggiornare pagina e stato di caricamento. Le richieste più rapide dello schermo si raggruppano in un solo aggiornamento per frame. Una sola breve animazione accompagna il cambio pagina e viene interrotta al gesto successivo; rispetta la preferenza di movimento ridotto. Anche i PDF personali beneficiano della coda limitata, ma non hanno anteprime precalcolate dal server.

Le sezioni PDF inattive vengono eliminate fino a conservarne 3. Quelle ancora usate dai canvas o dal testo restano protette: molti salti casuali possono mantenerne fino al numero delle viste in cache. Chiudere un libro elimina tutti i documenti e il worker. La ricerca nei libri preparati usa un indice testuale separato scaricato solo alla prima ricerca, senza aprire tutte le sezioni.

## Preparazione e pubblicazione gratuita

```sh
python3 -m venv /tmp/scaffale-env
/tmp/scaffale-env/bin/pip install -r tools/requirements.txt
/tmp/scaffale-env/bin/python tools/prepare_library.py --output /tmp/scaffale-site
python3 tools/serve.py --directory /tmp/scaffale-site --port 8765
```

Aprire `http://127.0.0.1:8765`. La cartella di destinazione deve essere nuova ed esterna al repository. `--only included-amaldi-3` prepara un solo libro; `--section-pages 4` riduce ulteriormente le sezioni, con possibile duplicazione aggiuntiva dei font.

La preparazione legge `library/catalog.json`, ricompone sul disco gli originali conservati in `.bin`, genera sezioni, anteprime leggere, indice testuale e metadati di navigazione e copia l'interfaccia. Il catalogo prodotto usa `prepared: "prepared/<id>/<revisione>/manifest.json"`. Non pubblica anche gli originali: evita di raddoppiare lo spazio. La pipeline rifiuta un output sopra 950 MiB.

Per GitHub Pages:

1. Caricare le modifiche nel repository.
2. In **Settings → Pages → Build and deployment**, selezionare **GitHub Actions**.
3. In **Actions → Publish prepared library**, avviare **Run workflow**.

Il workflow è manuale. Esegue i test di preparazione e dei moduli, genera il sito e pubblica solo l'output. Non viene avviato semplicemente modificando i file locali. Lasciando Pages in modalità "Deploy from a branch" si ottengono le correzioni del lettore, ma il catalogo continua a usare gli originali.

[GitHub Pages limita il sito pubblicato a 1 GB e la banda a una soglia indicativa di 100 GB/mese](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). Il catalogo locale comprende 15 libri; il peso esatto è riportato in `build-report.json`: rientra nel limite, ma non c'è spazio gratuito illimitato. Per biblioteche più grandi, i file `prepared` possono stare su uno storage HTTP separato con CORS; `prepared` accetta anche un URL HTTPS assoluto. Si deve verificare il piano dello storage prima della pubblicazione. Il frontend e la numerazione non richiedono modifiche.

## Indice e numeri del libro

Il pulsante **Indice e pagine** apre capitoli e impostazioni di numerazione.

- Vengono usate le etichette `PageLabels` del PDF, inclusi numeri romani, copertine e numerazioni che ricominciano. Tutti i quindici libri del catalogo hanno ora una mappa verificata che integra o corregge queste etichette.
- Nel selettore si digita la pagina stampata, ad esempio `25` o `IV`. Per una posizione assoluta si scrive `PDF 25`. Etichette duplicate richiedono la posizione PDF esplicita.
- **Imposta il numero stampato su questa pagina** salva una corrispondenza manuale continua, utile nei libri senza etichette. La si può annullare per tornare ai metadati PDF. Se la numerazione ricomincia a metà libro, un singolo scarto non basta: usare le etichette native oppure il numero PDF.
- Si usano prima i segnalibri incorporati. In loro assenza, **Riconosci indice dalle prime pagine** analizza il testo delle prime 24 pagine, cercando titoli e numeri nelle pagine di indice. Nei libri preparati questa analisi avviene sul computer durante la preparazione.
- Le voci estratte sono proposte da controllare, con link cliccabili. **Salva le voci riconosciute** conserva quelle che hanno una pagina corrispondente. Con **Modifica** si correggono titolo e pagina, oppure si lascia vuoto il titolo per eliminare una voce. Si possono anche aggiungere capitoli manualmente dalla pagina corrente.

Il riconoscimento è euristico: indici su più colonne, titoli spezzati o numerazioni particolari possono richiedere correzioni. Non c'è OCR automatico nel browser. Tutti gli undici libri inclusi hanno mappe verificate con confronto del testo oppure OCR locale e controllo visivo. Amaldi, Chimica e Performer sono stati indicizzati a partire dalle scansioni. Per futuri PDF personali il riconoscimento resta una proposta da verificare, non un indice automaticamente certificato. La preparazione non inventa testo selezionabile nelle scansioni.

## Matematica blu 2.0, volume 5

Il catalogo include una mappa verificata di tutte le 935 pagine e 13 capitoli: 21–30, σ, C11 e C12. Ogni capitolo ha collegamenti a teoria ed esercizi; dove presenti, anche verifica delle competenze e preparazione all’esame. Le sezioni si espandono nell’indice.

Nel selettore si possono scrivere `1337`, `σ1` (anche `sigma 1`), `C210` o `PDF 21`. La pagina 1337 corrisponde alla pagina PDF 21. La numerazione riprende da 2137 dopo σ54: un singolo scarto non sarebbe corretto. Le pagine senza numero conservano nomi descrittivi, senza inventare numeri stampati.

La mappa è in `library/navigation/matematica-blu-5.json`, collegata da `navigationUrl` nel catalogo originale. La preparazione ne verifica l’hash SHA-256 rispetto al PDF completo e la incorpora nel manifest. Se si sostituisce il PDF con un’altra edizione, la preparazione si interrompe finché la mappa non viene aggiornata. Il lettore controlla struttura, numero di pagine e hash dichiarato; non riscarica l’intero libro per calcolarlo sul dispositivo. Le modifiche personali all’indice restano salvate nel browser; **Personalizza indice e pagine → Ripristina l’indice verificato** ripristina i capitoli forniti.

Gli undici libri del catalogo mostrano miniature della prima pagina, larghe 420 pixel. Lo scaffale carica solo queste immagini, senza aprire i PDF. La preparazione rigenera automaticamente le miniature; il catalogo degli originali usa `library/covers/`. Questo non aggiunge un riconoscimento automatico della copertina ai futuri PDF personali importati.

La verifica delle corrispondenze è documentata in [docs/matematica-blu-5.md](docs/matematica-blu-5.md).

## Letteratura, visione del mondo, volume 2

Il volume ha un indice verificato con **6 sezioni, 20 capitoli e 106 collegamenti** ai paragrafi principali, alle sintesi e agli spunti di lavoro presenti nell’indice. La gerarchia segue il libro: sezione → capitolo → argomento. Si includono anche scenari storici, glossario, indice degli autori, bibliografia e referenze delle immagini.

Le 964 pagine hanno etichette distinte. La numerazione editoriale del corpo va da `2` (pagina PDF 30) a `933` (PDF 961); i preliminari usano `I`–`XXVII`. Le aperture dei capitoli conservano la numerazione editoriale anche quando il numero non è visibile. La pagina PDF 962, completamente bianca, è indicata come **Pagina bianca**; copertina e altre pagine esterne hanno nomi descrittivi. `PDF 962` resta sempre utilizzabile.

Esempi: `285` apre la vita di Goldoni, `640` I Promessi Sposi, `777` L’infinito. La mappa `library/navigation/letteratura-2.json` è verificata contro lo SHA-256 dell’originale durante la preparazione, come per matematica. La [scheda di verifica](docs/letteratura-2.md) documenta le corrispondenze. Le risorse della colonna azzurra dell’indice, accessibili solo sulla piattaforma dell’editore, non sono presentate come pagine del PDF.

## Altri otto libri: indici e numerazione verificati

Anche Chimica, Amaldi 3, Performer 2, La forza del pensiero 3A/3B e Storia e storiografia PLUS 2/3A/3B hanno indici verificati, con unità, capitoli e numeri reali del libro. Le mappe comprendono **114 capitoli principali**, oltre a paragrafi, ripasso e appendici. Le copertine restano immagini leggere e non richiedono l’apertura dei PDF nella home.

Esempi nel selettore: `B114` (o `B 114`) in chimica; `P1` in fisica; `TB44.1` per la prima pagina della scheda Text Bank 44 in inglese. Gli inserti hanno numerazione distinta e non alterano i salti alle pagine successive del volume. `PDF 25` resta sempre disponibile per una posizione assoluta.

La [scheda di verifica degli otto libri](docs/catalog-navigation.md) documenta aperture, intervalli, hash e correzioni. Le modifiche personali precedenti restano salvate: per adottare l’indice fornito, usare **Personalizza indice e pagine → Ripristina l’indice verificato**. I PDF originali e le annotazioni non vengono spostati.

## Lettura e annotazioni

- **Aggiungi PDF** importa sul dispositivo; non invia file a un server.
- **Rinomina/elimina**: pressione prolungata o clic destro sulla copertina dei PDF personali.
- **Zoom**: pinch o Ctrl+rotellina. La percentuale riporta al 100%.
- **Pagine**: swipe orizzontale, frecce o selettore in basso. Doppia pagina tramite il pulsante nella barra.
- **Evidenziatore/Penna/Gomma**: palette Pencil con colori base e selettore per scegliere un colore personalizzato, condiviso tra penna ed evidenziatore; selezione del testo con il dito. **Solo Pencil** si può disattivare per disegnare col dito.
- **Note** elenca evidenziazioni e commenti con le pagine del libro. I salvataggi interni usano sempre le pagine PDF.
- **Cerca** cerca nel testo disponibile; le scansioni senza OCR non producono risultati testuali.

Il service worker conserva l'interfaccia e PDF.js. GitHub Actions assegna a ogni pubblicazione un build ID univoco; l'app controlla gli aggiornamenti all'apertura, al ritorno in primo piano e ogni ora. Un aggiornamento pronto si attiva quando l'app è sullo scaffale e non sta importando o scrivendo dati, quindi la pagina si riavvia solo quando le operazioni locali sono terminate. Le cache dell'interfaccia vengono versionate e ripulite senza toccare le cache dei download offline o IndexedDB, che contiene PDF personali, annotazioni e posizione. La build installata è indicata nello scaffale. Non è possibile aggiornare un'app mentre il browser è completamente chiuso: il controllo riparte alla successiva apertura. Il comportamento effettivo delle PWA installate varia tra browser e richiede una verifica sui dispositivi iOS e Android di destinazione.

Il service worker non conserva automaticamente i PDF del catalogo o le sezioni preparate: per quelli occorre Internet. I PDF personali già importati possono essere letti offline dopo che l'interfaccia è stata caricata. La disponibilità dei dati locali dipende anche dallo spazio e dalle politiche del browser.

## Test e misure

```sh
node tests/navigation.cjs
node tests/math-navigation.cjs
node tests/literature-navigation.cjs
node tests/catalog-navigation.cjs
node tests/range-transport.cjs
node tests/prepared-book.cjs
node tests/service-worker.cjs
python -m unittest discover -s tests -p 'test_*.py'
```

Con Playwright installato e server locale attivo:

```sh
node tests/reader-regressions.cjs
node tests/reader-performance.cjs
node tests/reader-rapid-turns.cjs
node tests/reader-quality.cjs
node tests/reader-async-text.cjs
node tests/library-storage.cjs
TEST_URL=http://localhost:8766 node tests/prepared-reader.cjs
TEST_URL=http://localhost:8766 node tests/math-reader.cjs
TEST_URL=http://localhost:8766 node tests/literature-reader.cjs
TEST_URL=http://localhost:8766 node tests/real-books.cjs
```

`TEST_WEBKIT=1` seleziona WebKit nelle suite del lettore (tranne il benchmark `real-books`). `PLAYWRIGHT_MODULE` indica il modulo installato; `CHROME_BIN` un Chromium locale. `PDFJS_TEST_DIR` indica una cartella con `pdf.min.js` e `pdf.worker.min.js` 3.11.174 per evitare la rete durante i test; è obbligatoria per `prepared-reader`. `STORAGE_TEST_MB` regola la dimensione dei file sintetici nel test di archiviazione. I test dei libri reali leggono soltanto il catalogo indicato da `TEST_URL` e non inviano i libri a servizi esterni.

Dati e limiti del confronto sono descritti in [docs/performance.md](docs/performance.md). I test desktop e WebKit non misurano i frame o la latenza di Apple Pencil su un iPad fisico.

`reader-quality` controlla il ritorno alla risoluzione nativa con le anteprime vicine bloccate, lo zoom al 300% e un caricamento che termina durante il gesto successivo. `reader-rapid-turns` verifica gesti ripetuti sui libri reali, richieste più frequenti dei frame, destinazione finale, coda limitata e ripiego sul PDF se manca un’anteprima. Sono misure locali, non una garanzia di latenza su un dispositivo fisico.

## Il nuovo Amaldi, volume 2

La copertina fornita separatamente è la miniatura e la prima pagina del PDF integrato. Seguono tutte le 494 pagine originali, senza ricampionamento: 495 pagine complessive, 10 capitoli (12–21), 134 collegamenti e indice analitico. Il selettore riconosce IV–XI, 2–470 e gli inserti P1–P16. La [verifica del volume](docs/amaldi-2.md) documenta le corrispondenze. Il volume è una scansione: il riconoscimento locale ha costruito indice e mappa delle pagine, non un nuovo livello di testo selezionabile.

## Itinerario nell’arte, versione arancione, volume 4

La copertina fornita apre il volume **Dal Barocco al Postimpressionismo**, quinta edizione. Il PDF integrato ha **334 pagine**, con numeri preliminari V–X, pagine stampate 1–326 e crediti. L’indice verificato comprende due unità, otto capitoli (22–29), 145 collegamenti a paragrafi, artisti, sintesi e itinerari, oltre alle appendici. Esempi: `10` per Caravaggio, `116` per Canova, `282` per Van Gogh. La verifica è descritta in [docs/itinerario-arte-4.md](docs/itinerario-arte-4.md).

L’originale con copertina supera 100 MB ed è conservato su GitHub in blocchi binari da 4 MiB, ricomposti durante la preparazione. La pubblicazione elimina oggetti duplicati e comprime la struttura interna dei PDF senza ricampionare o ricomprimere le immagini. I volumi testuali usano sezioni da 16 pagine per ridurre la ripetizione delle risorse; le anteprime di scorrimento restano identiche e il PDF usa richieste HTTP parziali.

## Identità visiva Scaffale

Interfaccia in verde petrolio, avorio e champagne, con font di sistema Apple (`-apple-system`, San Francisco su iOS/macOS) e fallback di sistema sulle altre piattaforme. Non distribuisce font proprietari. Copertine e griglia conservano posizione e dimensioni; il vetro usa CSS, riflessi statici e sfocature limitate ai comandi. Nessun filtro viene applicato al PDF o alle sue animazioni. La barra superiore del lettore usa un riflesso statico per evitare una sfocatura a tutta larghezza durante gli swipe.

Il tema scuro usa un unico fondo nero uniforme per libreria, barre, comandi e pannelli, senza gradienti, trasparenze o superfici grafite. Sono previsti temi chiaro/scuro, movimento ridotto, trasparenza ridotta e contrasto aumentato. Le icone installabili e il marchio riprendono i tre dorsi della libreria. Lo stile è ispirato ai materiali Apple, senza usare API native Liquid Glass o marchi Apple.
