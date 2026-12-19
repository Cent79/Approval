# Flusso di lavoro

## Sviluppo

1. Lavora su un branch, mai su `main`.
2. Modifica `src/index.src.html`. Per ogni stringa visibile usa `t("testo italiano")`: aggiungi il testo in fondo a `texts` di `src/i18n/it.json` e la traduzione nella stessa posizione in **ogni** altro file di `src/i18n/` (la build si ferma se un file ha un numero di testi diverso o segnaposto `{0}` diversi). I nomi degli stati non si traducono a mano: vanno copiati da `lifecycle/maturity/getStatesAttributes` (vedi `docs/tenant-3dexperience.md`).
3. **Nuova versione.** Se la PR produce un nuovo `index.html`, esegui `npm run release -- <id> <enhancement|fix|breaking> [<id> <tipo> …]`: aggiunge in cima a `src/changelog.json` la versione `AA.MM.GG BUILD` (data di oggi in ora italiana, BUILD = 001, 002… nel giorno). Poi scrivi il testo di ogni novità in `changes["<versione>/<id>"]` di ogni file `src/i18n/*.json`, solo ciò che l’utente nota. Nei testi di guida e novità `[[RELEASED]]` diventa il nome dello stato (o dell’esito, es. `[[COMPLETED]]`) e `{{Esporta log}}` il testo dell’interfaccia nella lingua dell’utente; la build si ferma se una lingua ha sezioni, paragrafi, novità o segnaposto diversi dall’italiano. Una sola versione per PR: se la PR cambia ancora dopo, aggiorna la stessa voce. Se un’altra PR è stata unita prima con lo stesso numero, rifai `npm run release` e sposta i testi.
4. Esegui `npm install` (solo la prima volta, nell’ambiente dell’agente, mai sul PC del proprietario), poi `npm run build`. Se la build fallisce con un errore acorn (`Unexpected token (riga:colonna)`), quella posizione nello script generato non è ES3.
5. Esegui `npm test`. Se un test fallisce, rilancia solo quello finché non è risolto.
6. Esegui il **controllo con il vero Rhino 1.7R3**, cioè `npm run rhino` (richiede Java e Node.js; scarica il jar da Maven Central in `.rhino/`). Il risultato atteso è `errors=0`. La CI esegue lo stesso controllo.
7. Per verificare lo stile, apri `index.html` in Chromium/Playwright: senza piattaforma parte la demo (`?lang=en` o `?lang=it`). Fai il confronto con screenshot di CE.
8. Aggiorna la documentazione nella stessa PR (vedi `AGENTS.md`).

## Pull request

- Titolo in inglese, descrittivo; corpo in italiano o inglese con riepilogo e verifiche.
- Assegna la PR a `Cent79`.
- Consegna al proprietario il file `index.html` generato: è quello che carica nella piattaforma. Indica la versione: dopo il caricamento la vede nel titolo del widget.
- La CI (`.github/workflows/docs-check.yml`) esegue build, test, il controllo Rhino e il controllo della documentazione, che verifica anche che un `index.html` cambiato abbia una versione nuova. La build deve produrre esattamente l’`index.html` presente nel commit.

## Merge e allineamento del clone locale

1. Fai il merge solo quando il proprietario lo chiede, con squash (`PUT /repos/Cent79/Approval/pulls/N/merge`, `merge_method=squash`).
2. Allinea il clone sul PC del proprietario (`C:\Users\davide.centomo\AI\3DExperience\Approval`):
   - `git status --porcelain`: se ci sono modifiche (escluso `node_modules/`), fermati e riferisci;
   - `git checkout main`;
   - `git pull --ff-only origin main`; se il pull non è fast-forward, fermati;
   - riferisci `git log --oneline -3`.

   Dall’ambiente dell’agente il clone si raggiunge con una sessione Remote Control nella cartella del clone (git nativo di Windows). Da una VM che monta la cartella tutti i file sembrano modificati per via dei fine riga CRLF: controlla con `git -c core.autocrlf=true status --porcelain`, che è vuoto se il clone è davvero pulito.

   Mai delete, reset, stash, force o rebase. Non toccare `lavoro-locale-20261218`. Non eseguire `npm install`.
3. Ricorda al proprietario di ricaricare `index.html` nell’Additional App, perché la piattaforma tiene in cache la versione vecchia.

## Codice di produzione (offuscamento e minificazione)

Solo quando il proprietario chiede esplicitamente codice di produzione; per sviluppo e debug si consegna l’`index.html` della build normale. Il 19/12/2026 è stato verificato che lo script passato da `javascript-obfuscator` (installato al momento, non è tra le dipendenze) supera il controllo ES3 e i test di allora. Dopo l’offuscamento rilancia `npm test` e `npm run rhino` sul file risultante e non fare il commit dell’`index.html` offuscato: la CI richiede che la build produca esattamente quello presente nel commit.

## Diagnosi rapida

| Sintomo | Causa probabile |
| --- | --- |
| *This Web App cannot be loaded right now*, `WidgetCompilerException` | Lo script non è ES3, oppure qualcuno ha modificato `index.html` a mano. |
| Il proprietario vede un difetto già corretto | Versione in cache: confrontare la versione nel titolo del widget con l’ultima di `src/changelog.json`, poi ricaricare l’app e il dashboard. |
| *Fail to create a predicate with invalid arg* nei 6WTags | Predicato 6W non accettato: usa una categoria personalizzata `ds6w:who/<etichetta>`. |
| Lock vuoto sui Drawing | dsdrw non ha la prenotazione: serve l’indice 6W. |
| HTTP 400 *Unique constraint violated* | `MaturityWatermark` è definito come univoco sul tenant. |
| Icone spunta, chiave o lucchetto sottili | Il font WebUX non si è caricato e compaiono gli SVG di riserva. Fino alla PR 24 succedeva sempre, perché il controllo del glifo avveniva fuori dal documento. |
| Tabella lenta con molte righe | Un ridisegno sincrono in un ciclo: usa `render()` (raggruppato per frame), non `draw()`. |
