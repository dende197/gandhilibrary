# Matematica blu 2.0 · Volume 5

Mappa verificata il 12 ottobre 2026 sul file originale del catalogo, 935 pagine.
SHA-256: `6bad162a397af4554890fbd5f8609af68f8521b1cc6f41f99d60fc9c3fe89b52`.

Il PDF è una scansione senza PageLabels e senza segnalibri. Sono state lette le pagine dell’indice con OCR locale macOS Vision, confrontate le aperture dei capitoli e controllati i piè di pagina. L’OCR dei numeri ordinari ha confermato tutte le 800 pagine PDF 21–820 e le 25 pagine PDF 875–899. I prefissi greci e romani sono stati controllati anche visivamente, perché l’OCR confonde σ con altre lettere. Le 34 pagine C210–C243 sono coerenti con i piè di pagina. Nessuna immagine è stata inviata a servizi OCR esterni.

## Numerazione

| Pagine PDF | Numeri stampati / nome descrittivo |
| --- | --- |
| 1 | Copertina, senza numero |
| 2–12 | V–XV |
| 13–20 | I1–I8, INVALSI |
| 21–820 | 1337–2136 |
| 821–874 | σ1–σ54 |
| 875–899 | 2137–2161 |
| 900 | Costanti fisiche, senza numero |
| 901–934 | C210–C243 |
| 935 | Crediti, senza numero |

## Capitoli

| Capitolo | Titolo | Pagina del libro | Pagina PDF | Esercizi |
| --- | --- | --- | --- | --- |
| 21 | Funzioni, successioni e loro proprietà | 1337 | 21 | 1358 |
| 22 | Limiti | 1413 | 97 | 1443 |
| 23 | Calcolo dei limiti e continuità | 1487 | 171 | 1521 |
| 24 | Derivate | 1593 | 277 | 1620 |
| 25 | Derivabilità e teoremi del calcolo differenziale | 1689 | 373 | 1706 |
| 26 | Massimi, minimi e flessi | 1755 | 439 | 1775 |
| 27 | Studio delle funzioni | 1835 | 519 | 1855 |
| 28 | Integrali indefiniti | 1931 | 615 | 1949 |
| 29 | Integrali definiti | 2003 | 687 | 2033 |
| 30 | Equazioni differenziali | 2101 | 785 | 2110 |
| σ | Distribuzioni di probabilità | σ1 | 821 | σ30 |
| C11 | Geometrie e fondamenti | C210 | 901 | C229 |
| C12 | Successioni e serie | C233 | 924 | C239 |

Sono presenti anche collegamenti a copertina, indice originale, INVALSI, simulazioni d’esame, tavole e crediti. I titoli dei capitoli C11 e C12 e le loro pagine sono stati ricavati dalle pagine effettive: l’indice iniziale li indica solo come disponibili nell’eBook.

## Riproducibilità e limiti

`tests/math-navigation.cjs` controlla tutte le 935 corrispondenze in entrambe le direzioni, le aperture e gli esercizi dei 13 capitoli, oltre al rifiuto dei metadati di un’altra edizione. `tests/test_prepare.py` controlla l’integrazione della mappa nella preparazione e l’invalidazione degli asset quando cambia. `tests/math-reader.cjs` verifica copertine, assenza di richieste PDF dalla home, salti per capitoli e numeri stampati, persistenza della posizione e note preesistenti in coordinate PDF.

Questa è una mappa revisionata per questo specifico volume, non un riconoscimento OCR automatico per ogni nuovo libro. Non modifica il PDF originale né aggiunge un livello testuale alle scansioni. La verifica WebKit desktop non sostituisce una prova su iPad fisico.
