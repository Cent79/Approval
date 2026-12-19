# Flusso di lavoro

## Sviluppo

1. Lavora su un branch, mai su `main`.
2. Modifica `src/index.src.html`. Per ogni stringa visibile usa `t("testo italiano")`: aggiungi il testo in fondo a `texts` di `src/i18n/it.json` e la traduzione nella stessa posizione in **ogni** altro file di `src/i18n/` (la build si ferma se un file ha un numero di testi diverso o segnaposto `{0}` diversi). I nomi degli stati non si traducono a mano: vanno copiati da `lifecycle/maturity/getStatesAttributes` (vedi `docs/tenant-3dexperience.md`).
3. Esegui `npm install` (solo la prima volta, nell’ambiente dell’agente, mai sul PC del proprietario), poi `npm run build`. Se la build fallisce con un errore acorn (`Unexpected token (riga:colonna)`), quella posizione nello script generato non è ES3.
4. Esegui `npm test`. Se un test fallisce, rilancia solo quello finché non è risolto.
5. Esegui il **controllo con il vero Rhino 1.7R3**, cioè `npm run rhino` (richiede Java e Node.js; scarica il jar da Maven Central in `.rhino/`). Il risultato atteso è `errors=0`. La CI esegue lo stesso controllo.
6. Per verificare lo stile, apri `index.html` in Chromium/Playwright: senza piattaforma parte la demo (`?lang=en` o `?lang=it`). Fai il confronto con screenshot di CE.
7. Aggiorna la documentazione nella stessa PR (vedi `AGENTS.md`).

## Pull request

- Titolo in inglese, descrittivo; corpo in italiano o inglese con riepilogo e verifiche.
- Assegna la PR a `Cent79`.
- Consegna al proprietario il file `index.html` generato: è quello che carica nella piattaforma.
- La CI (`.github/workflows/docs-check.yml`) esegue build, test, il controllo Rhino e il controllo della documentazione. La build deve produrre esattamente l’`index.html` presente nel commit.

## Merge e allineamento del clone locale

1. Fai il merge solo quando il proprietario lo chiede, con squash (`PUT /repos/Cent79/Approval/pulls/N/merge`, `merge_method=squash`).
2. Allinea il clone sul PC del proprietario (`C:\Users\davide.centomo\AI\3DExperience\Approval`):
   - `git status --porcelain`: se ci sono modifiche (escluso `node_modules/`), fermati e riferisci;
   - `git checkout main`;
   - `git pull --ff-only origin main`; se il pull non è fast-forward, fermati;
   - riferisci `git log --oneline -3`.

   Mai delete, reset, stash, force o rebase. Non toccare `lavoro-locale-20261218`. Non eseguire `npm install`.
3. Ricorda al proprietario di ricaricare `index.html` nell’Additional App, perché la piattaforma tiene in cache la versione vecchia.

## Diagnosi rapida

| Sintomo | Causa probabile |
| --- | --- |
| *This Web App cannot be loaded right now*, `WidgetCompilerException` | Lo script non è ES3, oppure qualcuno ha modificato `index.html` a mano. |
| Il proprietario vede un difetto già corretto | Versione in cache: ricaricare l’app e il dashboard. |
| *Fail to create a predicate with invalid arg* nei 6WTags | Predicato 6W non accettato: usa una categoria personalizzata `ds6w:who/<etichetta>`. |
| Lock vuoto sui Drawing | dsdrw non ha la prenotazione: serve l’indice 6W. |
| HTTP 400 *Unique constraint violated* | `MaturityWatermark` è definito come univoco sul tenant. |
| Icone spunta, chiave o lucchetto sottili | Il font WebUX non si è caricato e compaiono gli SVG di riserva. Fino alla PR 24 succedeva sempre, perché il controllo del glifo avveniva fuori dal documento. |
| Tabella lenta con molte righe | Un ridisegno sincrono in un ciclo: usa `render()` (raggruppato per frame), non `draw()`. |
