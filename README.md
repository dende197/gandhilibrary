# Scaffale

Libreria PDF personale per iPad e Mac. I file restano sul dispositivo (IndexedDB), nessun server, nessun upload.

## Messa online (GitHub Pages)

1. Crea un repo, es. `scaffale`, e carica il contenuto di questa cartella nella root.
2. Settings → Pages → Source: `Deploy from a branch` → branch `main`, cartella `/ (root)`.
3. Apri `https://<utente>.github.io/scaffale/` su iPad (Safari) → Condividi → **Aggiungi a Home**.
   Su Mac (Safari): File → Aggiungi al Dock. Su Chrome: icona installa nella barra indirizzi.

Il service worker mette in cache l'app e pdf.js: dopo la prima apertura funziona offline.
Se il repo è privato, GitHub Pages richiede un piano a pagamento: in alternativa tieni il repo pubblico —
i PDF non stanno nel repo, quindi resta solo il codice.

## Uso

- **Aggiungi PDF**: `+` in alto, oppure trascina i file sulla finestra (Mac).
- **Rinomina/elimina**: tieni premuto (iPad) o tasto destro (Mac) sulla copertina.
- **Evidenzia**: seleziona il testo → scegli il colore. Tocca un'evidenziazione per cambiarla, aggiungere una nota o eliminarla.
- **Note**: icona pagina in alto a destra — elenco per pagina, tocca per saltare.
- **Cerca**: lente in alto (o ⌘F su Mac).
- **Pagine**: frecce, slider, swipe, frecce ← → da tastiera. Doppio tocco sul foglio: nasconde le barre.

## Nota sui PDF

Funziona con PDF non protetti. I file scaricati da zBook/MyLIM con DRM attivo non sono leggibili da pdf.js:
usa la stampa/esportazione in PDF quando l'app dell'editore lo consente.

## Struttura

| file | ruolo |
|---|---|
| `index.html` | struttura libreria + lettore |
| `style.css` | tema chiaro/scuro, tipografia di sistema |
| `app.js` | IndexedDB, libreria, rendering pdf.js, evidenziazioni, note, ricerca |
| `sw.js` | cache offline |
| `manifest.webmanifest` | installazione come app |
