# Indici verificati degli altri otto libri

Verifica eseguita sui PDF originali del catalogo il 12 ottobre 2026. Gli originali non sono stati modificati. Ogni mappa è legata allo SHA-256 del proprio PDF; il builder rifiuta edizioni diverse. Le posizioni di note, evidenziazioni e ultima lettura restano numeri PDF assoluti.

I cinque volumi Loescher hanno testo e PageLabels: sono state confrontate le etichette con i folii nei margini (3306 riscontri testuali diretti; le altre 82 pagine includono copertine, frontespizi e aperture prive di folio). I titoli estratti dall’indice sono stati confrontati con il testo della destinazione; tutte le aperture di unità e capitolo sono state anche controllate visivamente.

Amaldi, Chimica e Performer sono scansioni. La verifica usa OCR locale di macOS sugli indici, sui piè di pagina e sulle destinazioni, con controllo visivo delle aperture e degli inserti. I risultati OCR non sono applicati indiscriminatamente: si correggono spezzature, risorse della colonna digitale ed errori dell’indice. Il PDF rimane una scansione: questa operazione non aggiunge testo selezionabile o ricerca integrale.

## Casi particolari

- **Chimica:** PDF 2–6 = XII–XVI; PDF 7–149 = C2–C144; PDF 150–364 = B2–B216; PDF 365–378 = 2–15 (approfondimento sulla regolazione genica); PDF 379–383 = CLIL 1–5; PDF 384–389 = E2–E7; PDF 390 = V (Agenda 2030). C1, B1 e E1 non sono presenti come numeri di pagina: non vengono inventati. Le sigle dei capitoli C1/B1 sono distinte dai folii C2/B2. Il file non contiene un sommario analitico completo: i nove capitoli sono ricostruiti dall’albero dei fondamentali e dalle aperture. Gli esercizi sono collegati alla prima pagina effettiva della sezione.

- **Amaldi:** PDF 2–9 = IV–XI. Le pagine stampate 2–486 sono interrotte da P1–P12 in sei coppie: PDF 36–37, 128–129, 184–185, 280–281, 329–330, 376–377. Non si può usare un solo scarto. I capitoli 22–29 includono collegamenti a formule, test, problemi e Physics Highlights; sono presenti anche Verso l’esame, Le frontiere della ricerca e gli apparati finali.

- **Performer:** PDF 2–9 = III–X; PDF 10–421 = 4–415. Le pagine PDF 422–423 sono l’indice Text Bank, seguito dalle schede 44–105 (PDF 424–650). Le schede non hanno folii progressivi del volume: `TB44.1` significa prima pagina della scheda Text Bank 44, non un numero stampato inventato. `TB105.2` apre PDF 650. I 124 argomenti numerati sono tutti collegati; le 62 schede sono accessibili anche direttamente dall’appendice.

- **Filosofia 3A/3B:** PDF 3–18 = I–XVI e numerazione ordinaria da PDF 19 (pagina 1). Il corpo arriva rispettivamente a 704 e 664, secondo le etichette editoriali, incluse le referenze finali. I numeri dei capitoli ripartono in ciascuna sezione: la gerarchia conserva questa distinzione.

- **Storia 2:** PDF 3–19 = I–XVII; PDF 20–842 = 2–824. **Storia 3A:** PDF 3–17 = I–XV; PDF 18–530 = 2–514. **Storia 3B:** PDF 3–15 = I–XIII; PDF 16–602 = 2–588. Le copertine esterne hanno nomi distinti.

- **Correzione nell’indice originale di Storia 3A:** il paragrafo 10.5 “Il bilancio della guerra: politica e diritto” è indicato a 457, ma il titolo inizia realmente a 456 (PDF 472). Il collegamento usa 456.

## Copertura

| Libro | Pagine PDF | Unità/sezioni | Capitoli | Paragrafi e ripasso | Schede |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chimica organica, biochimica, biotecnologie | 391 | 0 | 9 | 11 | 0 |
| Il nuovo Amaldi · Volume 3 | 507 | 1 | 8 | 52 | 0 |
| Performer Shaping Ideas · Volume 2 | 651 | 0 | 6 | 124 | 62 |
| La forza del pensiero 3A | 724 | 6 | 24 | 108 | 0 |
| La forza del pensiero 3B | 684 | 10 | 29 | 133 | 0 |
| Storia e storiografia PLUS · Volume 2 | 844 | 6 | 18 | 139 | 0 |
| Storia e storiografia PLUS · Volume 3A | 532 | 3 | 10 | 82 | 0 |
| Storia e storiografia PLUS · Volume 3B | 604 | 3 | 10 | 81 | 0 |

Le 6 Conceptual Links di Performer sono contate come capitoli principali. La copertura degli altri volumi include i capitoli e i paragrafi principali, non la trascrizione di ogni singolo testo antologico, esercizio o collegamento esterno dell’editore.

## Verifiche ripetibili

- `node tests/catalog-navigation.cjs`: tutti i 6836 round-trip delle etichette nei dieci libri, copertine, gerarchie, confini degli inserti, numero di capitoli e rifiuto di edizioni diverse.
- `node tests/catalog-reader.cjs`: in Chromium e WebKit verifica gli otto libri, collegamenti annidati, salti a numeri stampati/prefissi, note preesistenti, posizione dopo riapertura e limiti della cache. La home carica 10 copertine senza richieste PDF.
- `tests/prepared-reader.cjs`: regressione di personalizzazione, offset, ricerca e memoria, adattata all’indice verificato di filosofia.
- La preparazione completa valida tutte le mappe contro gli SHA-256 originali. I test browser hanno dimensioni 820×1180 e 390×844; non sono una prova su un iPad fisico.

## Aperture verificate

### Chimica organica, biochimica, biotecnologie

SHA-256: `e10ae7f7e1f40c8373ba2626d99d600cc80d03eb6fa2c64a415404bfc9c02c04`.

| Voce | Pagina libro | Pagina PDF |
| --- | --- | ---: |
| C1 · La chimica organica | C2 | 7 |
| C2 · Gli idrocarburi | C28 | 33 |
| C3 · I derivati degli idrocarburi | C82 | 87 |
| B1 · Le biomolecole: struttura e funzione | B2 | 150 |
| B2 · Il metabolismo energetico | B54 | 202 |
| B3 · La fotosintesi | B94 | 242 |
| B4 · Dal DNA all’ingegneria genetica | B114 | 262 |
| B5 · Le applicazioni delle biotecnologie | B162 | 310 |
| B6 · L’Antropocene | B192 | 340 |

### Il nuovo Amaldi · Volume 3

SHA-256: `98715ad4d3d627047a3384f16249b750571b3fbc445e4152b8cfbdae79060eeb`.

| Voce | Pagina libro | Pagina PDF |
| --- | --- | ---: |
| 22 · L’induzione elettromagnetica | 2 | 10 |
| 23 · La corrente alternata | 44 | 54 |
| 24 · Le onde elettromagnetiche | 84 | 94 |
| 25 · La relatività del tempo e dello spazio | 142 | 154 |
| 26 · La relatività ristretta | 186 | 200 |
| 27 · La crisi della fisica classica | 234 | 248 |
| 28 · La fisica quantistica | 276 | 292 |
| 29 · La fisica nucleare | 324 | 342 |
| Le frontiere della ricerca | 380 | 400 |

### Performer Shaping Ideas · Volume 2

SHA-256: `f94aa537146da7f1fc56fbf81ef785ffd3ed6c40363bb8a3d7fcf2c65c0642ee`.

| Voce | Pagina libro | Pagina PDF |
| --- | --- | ---: |
| Conceptual Link 7 · Stability and Morality | 4 | 10 |
| Conceptual Link 8 · A Two-Faced Reality | 80 | 86 |
| Conceptual Link 9 · The Great Watershed | 148 | 154 |
| Conceptual Link 10 · Overcoming the Darkest Hours | 238 | 244 |
| Conceptual Link 11 · Rights and Rebellion | 292 | 298 |
| Conceptual Link 12 · A New Global Perspective | 352 | 358 |

### La forza del pensiero 3A

SHA-256: `fbe8e393c67b2ecf4703584ee0c616b2f68ec084de0a976c97a7cda92cc4aad4`.

| Voce | Pagina libro | Pagina PDF |
| --- | --- | ---: |
| Sezione 1 · La critica del pensiero dialettico | 1 | 19 |
| 1 · La filosofia dopo Hegel: Destra e Sinistra hegeliane | 6 | 24 |
| 2 · La sfida a Hegel di Schopenhauer e Kierkegaard | 19 | 37 |
| 3 · Marx e la crisi del sistema capitalistico | 55 | 73 |
| Sezione 2 · L’età del positivismo | 145 | 163 |
| 1 · Il positivismo sociale | 150 | 168 |
| 2 · Positivismo ed evoluzionismo | 169 | 187 |
| 3 · Il positivismo in Europa | 182 | 200 |
| Sezione 3 · Il pensiero negativo | 205 | 223 |
| 1 · La crisi della fisica classica | 208 | 226 |
| 2 · Nietzsche: l’affermazione del nichilismo | 220 | 238 |
| 3 · Il nichilismo europeo: un sapere senza fondamenti | 258 | 276 |
| 4 · Il pensiero tragico del nichilismo italiano | 276 | 294 |
| 5 · La grande Vienna della finis Austriae | 287 | 305 |
| 6 · Freud: la rivoluzione dell’inconscio | 302 | 320 |
| 7 · Dagli sviluppi della psicoanalisi al comportamentismo | 326 | 344 |
| 8 · Wittgenstein: i limiti della conoscenza umana | 343 | 361 |
| Sezione 4 · La metafisica di fronte alla crisi | 409 | 427 |
| 1 · Il neoidealismo britannico e italiano | 412 | 430 |
| 2 · Henri-Louis Bergson | 443 | 461 |
| Sezione 5 · La filosofia tra logica e scienza | 483 | 501 |
| 1 · Gli sviluppi delle scienze e della logica | 486 | 504 |
| 2 · L’epistemologia tra Ottocento e Novecento | 505 | 523 |
| 3 · Il neopositivismo | 512 | 530 |
| 4 · Karl Popper | 530 | 548 |
| 5 · L’epistemologia postempirista | 549 | 567 |
| Sezione 6 · La filosofia analitica | 587 | 605 |
| 1 · I padri fondatori: Frege, Russell, Moore | 592 | 610 |
| 2 · Ludwig Wittgenstein | 613 | 631 |
| 3 · La seconda generazione della filosofia analitica | 637 | 655 |

### La forza del pensiero 3B

SHA-256: `fdfc02a7b32544cbd4944adc5a74f2fe8ca88d537298ef97e50440436406b054`.

| Voce | Pagina libro | Pagina PDF |
| --- | --- | ---: |
| Sezione 7 · Dal neocriticismo alla nascita della sociologia | 1 | 19 |
| 1 · Il neocriticismo | 4 | 22 |
| 2 · Lo storicismo | 13 | 31 |
| 3 · Filosofia e sociologia | 26 | 44 |
| Sezione 8 · Il pragmatismo americano | 61 | 79 |
| 1 · Due diversi «pragmatismi»: Peirce e James | 66 | 84 |
| 2 · John Dewey | 77 | 95 |
| Sezione 9 · Fenomenologia ed esistenzialismo | 97 | 115 |
| 1 · Husserl e la nascita della fenomenologia | 100 | 118 |
| 2 · Traiettorie fenomenologiche: Scheler, Plessner, Gehlen | 122 | 140 |
| 3 · Essere ed esistenza: Heidegger, Jaspers, Sartre e Camus | 129 | 147 |
| Sezione 10 · Dal «secondo» Heidegger all’ermeneutica | 191 | 209 |
| 1 · Il «secondo» Heidegger | 194 | 212 |
| 2 · Ontologia ed ermeneutica dell’arte | 204 | 222 |
| 3 · Hans-Georg Gadamer | 220 | 238 |
| Sezione 11 · Tra marxismo occidentale e rivoluzione conservatrice | 255 | 273 |
| 1 · Marxismi del Novecento | 258 | 276 |
| 2 · La rivoluzione conservatrice | 274 | 292 |
| 3 · Benjamin: l’intellettuale, l’avanguardia, la rivoluzione | 287 | 305 |
| 4 · Adorno e la Scuola di Francoforte | 302 | 320 |
| Sezione 12 · Teologia cristiana e pensiero ebraico | 349 | 367 |
| 1 · Le teologie cristiane nel Novecento | 352 | 370 |
| 2 · Il pensiero ebraico del Novecento | 366 | 384 |
| Sezione 13 · Fenomenologia francese e parabola strutturalista | 379 | 397 |
| 1 · Gli albori della fenomenologia francese | 382 | 400 |
| 2 · Due interpreti originali: Merleau-Ponty e Ricoeur | 387 | 405 |
| 3 · Jacques Derrida | 396 | 414 |
| 4 · Lo strutturalismo in Francia | 405 | 423 |
| 5 · Il poststrutturalismo | 412 | 430 |
| Sezione 14 · Etica e diritto | 443 | 461 |
| 1 · L’etica di fronte alle sfide della contemporaneità | 446 | 464 |
| 2 · Per una società giusta | 460 | 478 |
| 3 · L’età dei diritti | 473 | 491 |
| Sezione 15 · Il pensiero femminile del Novecento | 499 | 517 |
| 1 · Le grandi autrici del Novecento: politica, prassi e poetica | 502 | 520 |
| 2 · Il pensiero della differenza sessuale | 526 | 544 |
| Sezione 16 · L’età postmoderna | 555 | 573 |
| 1 · Il postmoderno | 560 | 578 |
| 2 · La società dello spettacolo | 581 | 599 |

### Storia e storiografia PLUS · Volume 2

SHA-256: `2038b5a550695f2ff0544fe8fca572ace6acb8dbd57813b56fa16914a5334289`.

| Voce | Pagina libro | Pagina PDF |
| --- | --- | ---: |
| Unità 1 · Dall’ancien régime alle monarchie illuminate | 2 | 20 |
| 1 · La società di ancien régime | 4 | 22 |
| 2 · Il sistema internazionale: l’Europa e il mondo | 33 | 51 |
| 3 · La cultura dell’Illuminismo e l’età delle riforme | 70 | 88 |
| Unità 2 · L’età delle Rivoluzioni | 110 | 128 |
| 4 · La Rivoluzione americana: la nascita di una nazione | 112 | 130 |
| 5 · La Rivoluzione francese | 152 | 170 |
| 6 · L’età napoleonica | 206 | 224 |
| 7 · La Prima rivoluzione industriale | 246 | 264 |
| Unità 3 · I sistemi politici della prima metà dell’Ottocento | 288 | 306 |
| 8 · L’età della Restaurazione | 290 | 308 |
| 9 · Il nuovo pensiero politico | 324 | 342 |
| 10 · I moti rivoluzionari dal 1820 al 1848 | 364 | 382 |
| Unità 4 · Il Risorgimento italiano | 422 | 440 |
| 11 · La formazione della coscienza nazionale | 424 | 442 |
| 12 · L’Unità d’Italia: Cavour, Garibaldi e Mazzini | 466 | 484 |
| Unità 5 · L’età del capitale e della mondializzazione | 516 | 534 |
| 13 · La Seconda rivoluzione industriale | 518 | 536 |
| 14 · L’Europa nella seconda metà dell’Ottocento | 566 | 584 |
| 15 · America, Giappone e Cina nel XIX secolo | 618 | 636 |
| 16 · Il colonialismo e l’imperialismo | 662 | 680 |
| Unità 6 · La costruzione dello Stato unitario italiano | 714 | 732 |
| 17 · La Destra storica | 716 | 734 |
| 18 · Dalla Sinistra storica alla crisi di fine secolo | 760 | 778 |

### Storia e storiografia PLUS · Volume 3A

SHA-256: `5357b71cfb51e25d4e3c4a5dce91547980053a4dc67e8da8cafacb211e8091fc`.

| Voce | Pagina libro | Pagina PDF |
| --- | --- | ---: |
| Unità 1 · L’età della mondializzazione e della società di massa | 2 | 18 |
| 1 · La società di massa nella Belle époque | 4 | 20 |
| 2 · L’urto dei nazionalismi e le grandi potenze mondiali | 47 | 63 |
| 3 · L’età giolittiana | 88 | 104 |
| 4 · La Prima guerra mondiale | 128 | 144 |
| Unità 2 · La crisi del dopoguerra: il nuovo scenario geopolitico | 194 | 210 |
| 5 · La Rivoluzione russa | 196 | 212 |
| 6 · Il dopoguerra in Europa e nei domini coloniali | 233 | 249 |
| 7 · L’avvento del fascismo in Italia | 274 | 290 |
| 8 · Crisi economica e spinte autoritarie nel mondo | 320 | 336 |
| Unità 3 · Totalitarismi e guerra totale | 368 | 384 |
| 9 · Il totalitarismo: comunismo, fascismo e nazismo | 370 | 386 |
| 10 · La Seconda guerra mondiale | 430 | 446 |

### Storia e storiografia PLUS · Volume 3B

SHA-256: `7e0234a813fb91e5acd2da55e06068c6f323c194fc70417f143719881f352cf4`.

| Voce | Pagina libro | Pagina PDF |
| --- | --- | ---: |
| Unità 4 · L’ordine bipolare e i nuovi attori della storia | 2 | 16 |
| 11 · La Guerra fredda | 4 | 18 |
| 12 · L’Italia dalla nascita della Repubblica al boom economico | 58 | 72 |
| 13 · Decolonizzazione, Terzo mondo e sottosviluppo | 120 | 134 |
| 14 · La «coesistenza pacifica» e la contestazione | 168 | 182 |
| Unità 5 · Dal mondo bipolare al mondo multipolare | 244 | 258 |
| 15 · Il crollo del comunismo e la fine del bipolarismo | 246 | 260 |
| 16 · Economia e società di fine millennio e del nuovo millennio | 303 | 317 |
| 17 · L’Italia dagli «anni di piombo» a oggi | 364 | 378 |
| 18 · La politica nell’Occidente contemporaneo e l’europeismo | 441 | 455 |
| Unità 6 · Geopolitica e geoeconomia nel mondo globale | 490 | 504 |
| 19 · Globalizzazione politica e geopolitica del caos | 492 | 506 |
| 20 · La globalizzazione economica e gli scenari internazionali | 540 | 554 |

