# Istruzioni per gli agenti (AI) che lavorano su questo repository

Questo file è il punto di ingresso per qualsiasi assistente AI (Claude Code, Codex, Copilot, Cursor…) che subentra nello sviluppo. Leggilo per intero prima di toccare il codice, poi leggi i file in `docs/` che riguardano il tuo compito. `CLAUDE.md` rimanda qui.

## Cos’è il progetto

Widget UWA **Smart Lifecycle** (fino alla PR 24 "Approval · Maturity Watermark") per 3DDashboard (3DEXPERIENCE Public Cloud R2027x e, dalla versione 26.12.21 001, On Premise) che cambia la maturità di Physical Product e Drawing e scrive in modo verificato gli attributi dello stato corrente: `MaturityWatermark` (`3D <stato>`/`2D <stato>`, vuoto in RELEASED), `ApprovedBy` e `ApprovedDate` (all’approvazione, svuotati tornando in lavorazione), scegliendo lo stato e il ruolo meno potente con cui scriverli. Lo storico delle revisioni non è gestito. Il titolo del widget porta la versione `AA.MM.GG BUILD`; i pulsanti Guida e Novità delle versioni aprono la guida utente e il changelog, ricercabili e in 14 lingue. La griglia copia Content Explorer: colonna Miniatura, testo su una riga con tooltip, selezione delle righe condivisa con il dashboard (il pannello ENOVIA - Information segue la riga selezionata), menu delle colonne con il clic destro e Titolo fissato a sinistra. È un unico file `index.html`, caricato come **Additional App** (Platform Management → Members → Additional Apps → Widget → Internal Storage). Non c’è backend. Il proprietario è Davide (GitHub `Cent79`) e comunica in italiano.

## Regole che non si possono violare

1. **Non modificare `index.html` a mano.** Si modifica `src/index.src.html`, poi si esegue `npm run build` (cioè `node build.cjs`).
2. **3DDashboard compila lo script con Rhino 1.7R3, che accetta solo ES3.** La build converte con Babel e verifica con acorn `ecmaVersion: 3`. Nel sorgente puoi scrivere JS moderno, ma evita ciò che Babel non converte in ES3:
   - niente getter o setter negli object literal (`{ get x() {} }`): la build fallisce. Usa funzioni (`isDry()` / `setDry()`);
   - niente parole riservate come nomi di proprietà se non passano dai plugin Babel (sono già attivi `member-expression-literals`, `property-literals`, `reserved-words`);
   - Babel converte la sintassi ma non aggiunge polyfill: le API successive a ES5 (es. `Object.entries`, `Array.prototype.includes`) funzionano solo se il browser le ha. Rhino serve solo a compilare; lo script gira nel browser.
   Se lo script non compila, il widget mostra *This Web App cannot be loaded right now* (`WidgetCompilerException`).
3. **Prima di ogni commit:** `npm run build`, poi `npm test` (41 test con Node 20+, tutti verdi). Se puoi, esegui anche il controllo Rhino descritto in `docs/workflow.md`.
4. **Non scrivere sul tenant** (PATCH, changeState, altro) senza il consenso esplicito del proprietario. Le letture (GET, getNextStates, ricerca federata) sono ammesse.
5. **Unisci una PR solo quando il proprietario lo chiede** ("unisci", "fai il merge"). Usa lo squash.
6. **Sul clone locale del proprietario** (`C:\Users\davide.centomo\AI\3DExperience\Approval`):
   - niente delete, reset, stash, force o rebase;
   - non toccare il branch `lavoro-locale-20261218`;
   - fermati e riferisci se ci sono file modificati o non tracciati (escluso `node_modules/`);
   - niente `npm install` su quella macchina.
7. **Ogni nuovo `index.html` è una nuova versione.** Esegui `npm run release -- <id> <enhancement|fix|breaking> [...]` (aggiunge in cima a `src/changelog.json` la versione `AA.MM.GG BUILD` di oggi, BUILD progressivo del giorno) e scrivi il testo di ogni novità in `changes["<versione>/<id>"]` di **tutti** i 14 file `src/i18n/*.json`. Nel changelog va solo ciò che l’utente nota (miglioramenti, correzioni, modifiche incompatibili), non refactoring o documentazione. Se cambi il comportamento descritto nella guida, aggiorna `help` in tutte le lingue. La CI rifiuta un `index.html` cambiato con una versione già presente in `main`. Se due PR aperte prendono lo stesso numero, quella unita per seconda deve rifare `npm run release`.
8. **Aggiorna la documentazione nella stessa PR del codice** (vedi "Tenere la conoscenza allineata" sotto). Il controllo CI `docs-check` fallisce se cambi `src/`, `build.cjs` o i test senza toccare `AGENTS.md`, `docs/` o `README.md`.
9. **Offuscamento e minificazione** dello script solo quando il proprietario chiede codice di produzione, mai per sviluppo o debug (vedi `docs/workflow.md` → "Codice di produzione").

## Mappa del repository

| Percorso | Contenuto |
| --- | --- |
| `src/index.src.html` | Sorgente unico: XML UWA, CSS, script (i18n, REST, logica di esecuzione, UI). |
| `src/i18n/<lingua>.json` | Traduzioni: `it.json` elenca i testi italiani (chiavi) e i nomi degli stati; le altre lingue hanno gli stessi elenchi nello stesso ordine. In più `help` (guida: sezioni `[titolo, paragrafi…]`) e `changes` (testo di ogni novità del changelog). |
| `src/changelog.json` | Versioni e novità, dalla più recente: `{ version, date, pr, items: [{ id, type }] }`. La prima voce è la versione del widget. |
| `scripts/release.cjs` | `npm run release`: aggiunge la versione successiva al changelog. |
| `build.cjs` | Controlla e inserisce traduzioni, guida, changelog e versione (anche nel `<title>`), Babel (target ie11 + plugin ES3) → acorn ES3 → scrive `index.html`. |
| `index.html` | **Generato.** È il file da caricare nella piattaforma. |
| `approval.test.cjs` | Test `node:test` che eseguono `index.html` con UWA, WAFData e REST simulati. |
| `README.md` | Manuale utente e contratti REST (in italiano). |
| `docs/architettura.md` | Struttura del codice, funzioni principali, flusso di esecuzione. |
| `docs/tenant-3dexperience.md` | Ciò che è stato verificato sul tenant: chiavi reali, endpoint, stranezze. |
| `docs/stile-content-explorer.md` | Misure, colori e icone copiati da Content Explorer. |
| `docs/workflow.md` | Build, test, controllo Rhino, PR, merge, consegna, allineamento del clone locale. |
| `docs/decisioni.md` | Storico delle richieste del proprietario, decisioni prese e domande aperte. |
| `index-v011.html`, `uwa-test.html` | File storici, non usati. |

## Tenere la conoscenza allineata

- Ogni PR che cambia comportamento, endpoint, chiavi, stile o regole aggiorna il file di `docs/` pertinente e, se cambia l’uso, `README.md`.
- Ogni PR aggiunge una riga in `docs/decisioni.md` → "Storico delle PR".
- Quello che scopri sul tenant (risposte reali, chiavi, errori) va in `docs/tenant-3dexperience.md` con la data della verifica.
- Le domande aperte vanno in `docs/decisioni.md` → "Domande aperte"; toglile quando hanno risposta.
- La CI (`.github/workflows/docs-check.yml`) esegue build, test e `scripts/check-docs.cjs`. Per una PR che davvero non richiede documentazione, metti `[no-docs]` nel titolo.
