# Verifica del lettore — 11 ottobre 2026

Confronto locale su Mac, Chromium, viewport 1024×768, densità 2, service worker disabilitato. Server con HTTP Range per entrambe le versioni. Una sessione browser nuova per ogni libro; apertura della pagina 1 e poi salti a 2, 3, 40, 100, 2. I file originali sono gli stessi del catalogo locale.

Il confronto precedente usa `app.js` presente nel checkout all'inizio dell'intervento, inclusa la modifica locale al testo. La nuova versione usa sezioni da 8 pagine. La cache HTTP del server di test è disabilitata. Le misure sono singole esecuzioni locali: non sono una stima della rete mobile, un benchmark statistico, né una garanzia di fluidità su iPad.

| Libro | Dati all'apertura, prima | Dati all'apertura, dopo | Apertura prima | Apertura dopo |
| --- | ---: | ---: | ---: | ---: |
| Performer 2 | 5.64 MB | 1.31 MB | 229 ms | 213 ms |
| Amaldi 3 | 0.40 MB | 0.97 MB | 185 ms | 191 ms |
| La forza del pensiero 3A | 1.84 MB | 0.39 MB | 261 ms | 201 ms |

I byte sono la somma `encodedBodySize` delle richieste PDF/bin completate quando è visibile la prima pagina; non includono trasferimenti annullati o ancora in corso. I dettagli sono in `benchmark-before.jsonl` e `benchmark-after.jsonl`. Il vantaggio non è uniforme: per Amaldi il trasporto originale con intervalli è già efficiente, e aprire una sezione autonoma può richiedere più byte. La decodifica delle immagini resta un costo anche dopo la suddivisione.

Il miglioramento strutturale è il controllo del lavoro e della memoria: nella sequenza misurata il lettore precedente avviava 9–10 rendering con altri lavori ancora attivi, quello nuovo 5 senza lavori residui. Le pagine in cache si riusano. Nel benchmark sintetico i passaggi già preparati hanno richiesto una mediana di circa 0.55 ms; il test verifica anche che non inizi rendering durante l'inerzia. Questi numeri non rappresentano frame-rate, animazioni o latenza dello schermo.

Il catalogo preparato completo ha 10 libri e 6.836 pagine. Occupa circa 763 MiB, contro circa 634 MiB di sorgenti; la differenza dipende soprattutto dai font condivisi duplicati tra sezioni e dall'indice testuale. La sezione più grande è circa 5.35 MB. Nel sito di pubblicazione gli originali sono esclusi. Per controllare i valori aggiornati usare `build-report.json`, generato a ogni preparazione.

Le verifiche coprono: geometria dello zoom, allineamento del testo, evidenziatore/Pencil simulata, gomma/annullamento, persistenza, canvas prima del testo, cancellazioni, doppia pagina, ridimensionamento, LRU, trasporto a blocchi, sezioni condivise, numeri stampati/romani, ricerca e riapertura. Dopo dodici salti in sezioni lontane, il test su viewport iPhone conserva 6 canvas e 6 documenti protetti; la riapertura riprende la pagina salvata. La ricerca preparata restituisce risultati senza aprire nuove sezioni PDF.

Il test Python confronta testo, geometria e pixel delle sezioni con l'originale sintetico, compresa la trasparenza CMYK. Sui libri reali si confrontano inoltre pagine campione di tutti gli otto originali disponibili in un singolo PDF (32 pagine campione). Non è una verifica visiva di tutte le 6.836 pagine. I file originali rimangono disponibili per ulteriori confronti.

Resta necessaria una prova su iPad/iPhone reale, con il dispositivo e la connessione dell'utente. Il riconoscimento dell'indice è testuale ed euristico; le scansioni richiedono OCR e le proposte devono essere verificate.

Le suite di regressione, testo asincrono e archiviazione da 1.000 MiB sono passate sia in Chromium sia in WebKit. Lo scaffale ha letto zero byte PDF; apertura del campione sintetico: due blocchi, 8 MiB. Il peso sintetico contiene uno stream inutilizzato e verifica il percorso dei dati, non il costo di rendering di un libro illustrato.
