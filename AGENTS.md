# Istruzioni per gli agenti (AI) che lavorano su questo repository

Questo file è il punto di ingresso per qualsiasi assistente AI (Claude Code, Codex, Copilot, Cursor…) che subentra nello sviluppo. Leggilo per intero prima di toccare il codice, poi leggi i file in `docs/` che riguardano il tuo compito. `CLAUDE.md` rimanda qui.

## Cos’è il progetto

Widget UWA per 3DDashboard (3DEXPERIENCE Public Cloud, R2027x) che cambia la maturità di Physical Product e Drawing e scrive in modo verificato gli attributi dello stato corrente: `MaturityWatermark` (`3D <stato>`/`2D <stato>`, vuoto in RELEASED), `ApprovedBy` e `ApprovedDate` (all’approvazione, svuotati tornando in lavorazione), scegliendo lo stato e il ruolo meno potente con cui scriverli. Lo storico delle revisioni non è gestito. È un unico file `index.html`, caricato come **Additional App** (Platform Management → Members → Additional Apps → Widget → Internal Storage). Non c’è backend. Il proprietario è Davide (GitHub `Cent79`) e comunica in italiano.

## Regole che non si possono violare

1. **Non modificare `index.html` a mano.** Si modifica `src/index.src.html`, poi si esegue `npm run build` (cioè `node build.cjs`).
2. **3DDashboard compila lo script con Rhino 1.7R3, che accetta solo ES3.** La build converte con Babel e verifica con acorn `ecmaVersion: 3`. Nel sorgente puoi scrivere JS moderno, ma evita ciò che Babel non converte in ES3:
   - niente getter o setter negli object literal (`{ get x() {} }`): la build fallisce. Usa funzioni (`isDry()` / `setDry()`);
   - niente parole riservate come nomi di proprietà se non passano dai plugin Babel (sono già attivi `member-expression-literals`, `property-literals`, `reserved-words`);
   - Babel converte la sintassi ma non aggiunge polyfill: le API successive a ES5 (es. `Object.entries`, `Array.prototype.includes`) funzionano solo se il browser le ha. Rhino serve solo a compilare; lo script gira nel browser.
   Se lo script non compila, il widget mostra *This Web App cannot be loaded right now* (`WidgetCompilerException`).
3. **Prima di ogni commit:** `npm run build`, poi `npm test` (36 test con Node 20+, tutti verdi). Se puoi, esegui anche il controllo Rhino descritto in `docs/workflow.md`.
4. **Non scrivere sul tenant** (PATCH, changeState, altro) senza il consenso esplicito del proprietario. Le letture (GET, getNextStates, ricerca federata) sono ammesse.
5. **Unisci una PR solo quando il proprietario lo chiede** ("unisci", "fai il merge"). Usa lo squash.
6. **Sul clone locale del proprietario** (`C:\Users\davide.centomo\AI\3DExperience\Approval`):
   - niente delete, reset, stash, force o rebase;
   - non toccare il branch `lavoro-locale-20261218`;
   - fermati e riferisci se ci sono file modificati o non tracciati (escluso `node_modules/`);
   - niente `npm install` su quella macchina.
7. **Aggiorna la documentazione nella stessa PR del codice** (vedi "Tenere la conoscenza allineata" sotto). Il controllo CI `docs-check` fallisce se cambi `src/`, `build.cjs` o i test senza toccare `AGENTS.md`, `docs/` o `README.md`.

## Mappa del repository

| Percorso | Contenuto |
| --- | --- |
| `src/index.src.html` | Sorgente unico: XML UWA, CSS, script (i18n, REST, logica di esecuzione, UI). |
| `src/i18n/<lingua>.json` | Traduzioni: `it.json` elenca i testi italiani (chiavi) e i nomi degli stati; le altre lingue hanno gli stessi elenchi nello stesso ordine. |
| `build.cjs` | Inserisce le traduzioni, Babel (target ie11 + plugin ES3) → acorn ES3 → scrive `index.html`. |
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
