# Architettura del codice

Tutto il widget sta in `src/index.src.html`: XML UWA (`<widget:preferences>` non dichiarato, vedi `docs/tenant-3dexperience.md`), CSS e un solo blocco script dentro `//<![CDATA[ … //]]>`. `build.cjs` estrae quel blocco, lo converte e lo reinserisce in `index.html`.

## Strati dello script (in ordine nel file)

1. **Lingua.** Tutte le lingue di 3DEXPERIENCE: `it, en, fr, de, es, ja, ko, pt` (portoghese brasiliano), `ru, zh` (cinese semplificato), `zh-TW` (tradizionale), `cs, pl, tr`. Le traduzioni stanno in `src/i18n/<lingua>.json` (`states`: 5 nomi nell’ordine PRIVATE, IN_WORK, FROZEN, RELEASED, OBSOLETE; `texts`: stesso ordine di `it.json`, che contiene le chiavi italiane). `build.cjs` controlla numero di voci e segnaposto e sostituisce `/*I18N*/{}` con `{ keys, langs }`. `setLanguage(value)` normalizza il codice (`it-IT`, `de_DE`, `pt-BR` → `pt`, `zh_TW`/`zh-Hant` → `zh-TW`, altre → `en`) e prepara le tabelle della lingua. `t(testo, ...valori)` traduce e sostituisce `{0}`, `{1}`; `stateLabel(stato)` dà il nome dello stato. `setLanguage` prepara anche `help` (sezioni della guida) e `changes` (testi delle novità per `"<versione>/<id>"`) della lingua.
   **Versione e changelog (PR 25).** `build.cjs` legge `src/changelog.json`, controlla formato (`AA.MM.GG BUILD`, data coerente, ordine decrescente, tipi `enhancement`/`fix`/`breaking`) e che ogni lingua abbia guida e novità con la stessa struttura e gli stessi segnaposto dell’italiano, poi sostituisce `/*RELEASE*/{}` con `{ version, changelog: [{ version, date, items: [{ id: "<versione>/<id>", type }] }] }` e `@VERSION@` nel `<title>`. `appName = "Smart Lifecycle"`.
2. **Regole di dominio.**
   - `states` = `PRIVATE, IN_WORK, FROZEN, RELEASED, OBSOLETE`. `normalize` accetta `IN_WORK`, `In Work`, `dslc:MaturityStateInWork`.
   - `watermarkFor(target, kind)`: `3D <stato>` per i Physical Product, `2D <stato>` per i Drawing (trattino basso → spazio), `""` in `RELEASED`.
   - Approvazione (Physical Product e Drawing): `approvalFor(from, to, user, date)` restituisce `{ ApprovedBy, ApprovedDate }` con utente e data nel promote verso RELEASED, valori vuoti verso PRIVATE/IN_WORK/FROZEN, `undefined` negli altri casi (attributi invariati). `approvalDate(date)` dà `GG/MM/AAAA HH:MM:SS` nell'ora locale. `approvalConfirmed` e `approvalSame` servono alle verifiche. `api.read` restituisce `approval` solo per gli oggetti che hanno i due attributi; `api.write(id, value, stamp, context, extra)` unisce `extra` al PATCH del watermark; `api.user` è il nome per ApprovedBy.
   - `direction(from, to)`: PROMOTE o DEMOTE secondo l’ordine di `states`.
   - Ruoli: `ownerRole = VPLMProjectAdministrator`, `adminRole = VPLMAdmin`. `candidateRoles(me)`: Contributor, Author, Leader, il ruolo corrente se diverso, Owner, Administrator, dal meno potente (Reader escluso). `writeRoles(me, state)`: tutti i candidati in PRIVATE/IN_WORK, Owner e Administrator in FROZEN/RELEASED, solo Administrator in OBSOLETE. `availableRoles(me, item)`: i candidati che l'utente ha nello space. `accessFor(me, item, target, next)` restituisce `{ write: { role, after, state, context }, move: { role, context }, role, label, required, context, error }`: `write` è la coppia stato (partenza o destinazione, `after` = dopo il cambio) e ruolo con il ruolo meno potente che l'utente ha, a parità la partenza; `move` è il ruolo più basso con cui `next[ruolo]` (getNextStates per ruolo) contiene la destinazione. `error` spiega quale ruolo manca.

3. **Drop.** `parseDrop(raw, tenant)` accetta il protocollo `3DXContent`, scarta tenant diversi, tipi non supportati e duplicati. `kinds` elenca i tipi accettati: product (`VPMReference`, `dseng:EngItem`, `Physical Product`) e drawing (`Drawing`, `dsdrw:Drawing`).
4. **Anteprima ed esecuzione.**
   - `preview(api, id)` legge l’oggetto, aggiunge i dati dell’indice 6W (`api.info`), chiama getNextStates con ogni ruolo disponibile (tutti i candidati), salva le liste in `plan.next` e prepara le opzioni (unione; prima i promote, poi i demote dal più vicino).
   - `execute(api, plan, dryRun, record)` è il cuore. Segue `README.md` → "Regole e gestione dei guasti". Gli esiti possibili sono `DRY_RUN`, `COMPLETED`, `BLOCKED`, `STALE`, `FAILED`, `REVIEW`, `ROLLED_BACK`, `ROLLBACK_FAILED`. Usa `access.write.context` per letture e PATCH e `access.move.context` per getNextStates e changeState. Se `access.write.after` (quando la destinazione richiede un ruolo meno potente) usa `changeThenWrite`: prima il cambio di stato, poi il PATCH, e lo stato non viene mai ripristinato.
5. **Piattaforma.**
   - `discover(compass)` e `currentPlatform` usano solo la piattaforma corrente del dashboard.
   - `transport(waf, service, context)` fa le chiamate WAFData con CSRF, `SecurityContext` e `Accept-Language: en`. Un rifiuto HTTP esplicito diventa un errore con `rejected: true`, che è l’unico caso in cui è ammesso il ripristino.
   - `credentials(waf, service)` restituisce `{ preferred, couples, contexts }`, letti da Get Me.
   - `onPremise(service)`, `serviceBase` e `trustedUrls` distinguono Public Cloud (host `*.3dexperience.3ds.com`, porta standard) e On Premise (host e porta liberi in https; icone e miniature solo dagli host di 3DSpace/3DSearch o dal loro dominio). `discoverSearch` chiede a Compass l’URL di 3DSearch solo On Premise.
   - `searchService`, `searchRequest` e `searchInfo` gestiscono la ricerca federata 6W (`searchInfo` restituisce anche `typeIcon` e `thumbnail`, cioè `preview_url`).
   - `cloud(waf, service, me, searchUrl)` è l’API reale: `read`, `info`, `nextStates`, `write`, `promote`, `me`.
   - `probe(waf, kind, now)` e `probes` (PR prova servizi esterni): `direct` → `waf.request` verso httpbin.org (CORS dal browser), `proxy` → `waf.proxifiedRequest` con `proxy: "ajax"`, `cache: -1`, `timeout: 25000` verso Frankfurter. Restituisce sempre `{ kind, label, url, ok, ms, data, detail }` (mai una promessa rifiutata: errori, timeout ed eccezioni diventano `ok: false`). In `mount` il pulsante `.tool.probes` apre il riquadro `.probe`; ogni prova disabilita i due pulsanti finché non termina e registra l’esito con `record`.
   - `demo()` è l’API finta usata aprendo `index.html` fuori dalla piattaforma.
6. **Integrazioni di piattaforma.**
   - `subjectTags(rows)` e `filteredIds(event)` gestiscono i 6WTags.
   - `dragContent(items, env)` crea il contenuto 3DXContent per trascinare le righe su altri widget.
7. **Parallelismo e batch.**
   - `inPool(items, limit, worker)`: caricamento e rilettura con `loadParallel = 20`, esecuzione con `parallel = 6`.
   - `batcher(send, max, window)`: le richieste arrivate entro `window` ms con la stessa chiave partono insieme (`send(key, [{ id, arg }])` → Map id → valore); se la chiamata multipla fallisce il gruppo si divide a metà e si ritenta, fino al singolo oggetto, che riceve l’errore. Usato da `nextStates` (chiave = Security Context, 100, 40 ms), `info` (ricerca 6W con `OR`, 50, 40 ms), `write` dei Physical Product (`writeBatch` → `bulkupdate`, chiave = Security Context, 50, 150 ms; un solo oggetto usa `patchOne`) e `promote` (`promoteBatch` → `changeState`, chiave = Security Context + destinazione, 100, 150 ms).
   - `execute` resta per riga e non sa nulla dei batch: le righe girano in parallelo (`parallel = 50`) e le loro chiamate confluiscono nei batch. I controlli esistenti (cestamp, rilettura, ripristino solo con rifiuto esplicito) coprono anche i casi di batch parzialmente applicati.
   - `preview` imposta `lockedBy` se l’indice 6W dice che l’oggetto è bloccato da un altro utente; `execute` blocca la riga prima di scrivere.
   - `toItem(id, kind, m)` trasforma una risposta (GET o PATCH) nell’oggetto del widget. `write` restituisce `{ stamp, item }` e `promote` lo stato raggiunto secondo la risposta; `execute` li usa come verifica (`written`) e rilegge solo se mancano o in caso di errore.
   - `transport` condivide una sola promessa CSRF tra le chiamate parallele. `preview` ed `execute` lanciano lettura e transizioni insieme.
8. **UI: `mount(host, platform)`.** Costruisce la barra comandi, la griglia (colonne in `columns`, celle in una mappa `cells` aggiunte in ordine di colonna), l’ordinamento, il ridimensionamento, Trova/Cerca (in Trova, Invio seleziona tutte le righe evidenziate e selezionabili, o le deseleziona se lo sono già tutte), i filtri di tipo, il proxy 6WTags, il drag & drop e le preferenze. `thumbnail(kind, plan)` crea l’immagine della colonna Miniatura; `allColumns` è l’elenco predefinito, `columns` l’ordine mostrato, ricalcolato da `columnLayout(allColumns, pins)` (funzione pura, esportata e testata) in `buildHeader()`; `applyWidths()` scrive in un `<style>` le regole `position:sticky` per posizione di colonna; `columnMenu()` apre il menu del clic destro, `fitWidth()` misura il contenuto in una tabella invisibile a larghezza automatica; alla fine di ogni riga le celle senza tooltip ricevono il loro testo come tooltip.
   - `render()` non disegna subito: chiede un ridisegno e le richieste ravvicinate diventano un solo `draw()` al frame successivo (`requestAnimationFrame`, con un timer da 100 ms per gli iframe nascosti). `flush()` esegue subito un ridisegno in sospeso. Chiama `draw()` direttamente solo dove il codice legge il DOM subito dopo (es. il focus su Annulla nella conferma).
   - `draw()` costruisce le righe in un `DocumentFragment` e le inserisce in un colpo solo; il payload di trascinamento delle righe selezionate è serializzato una volta per ridisegno (`dragText`) e condiviso; ordinamento e date usano un `Intl.Collator` e un `Intl.DateTimeFormat` creati una volta; il titolo del widget si aggiorna solo se cambia.
   - `resolveIcons(tbody)` gira dopo l’inserimento delle righe: su un elemento fuori dal documento `getComputedStyle(…, "::before")` è vuoto e il widget sceglieva sempre gli SVG di riserva.
   - Misura con la demo portata a 488 righe (Chromium, PR 24): caricamento da 25,8 s a 0,5 s, Dry Run da 46,6 s a 0,4 s. Prima ogni riga che cambiava ridisegnava tutta la tabella e ogni riga ricalcolava la selezione per il trascinamento (costo quadratico o peggio).
   - `preference(name, label, value, options)` dichiara una preferenza UWA a runtime, in sola lettura se ha meno di due opzioni.
   - `chooseContext()` e `contextChanged()` gestiscono il contesto scelto nelle opzioni (`approvalContext`).
   - `useNativeAssets(space)` carica le icone di Content Explorer e il CSS dei glifi WebUX da 3DSpace.
   - Titolo: `baseTitle = appName + " " + release.version`, più il numero di oggetti selezionati; nella demo va in `document.title`.
   - **Guida e novità** (PR 25): pulsanti `.tool.help` (glifo `wux-ui-3ds-help`) e `.tool.changes` (icona Recent di CE) aprono `openDocs(tab)`, che nasconde la griglia e mostra il pannello `.docs` con le schede Guida e Novità, la casella di ricerca e, nelle novità, i filtri per tipo. `drawDocs()` ridisegna il pannello: `expand` sostituisce `[[STATO]]`/`[[ESITO]]` con `stateLabel`/`t(statuses[…])` e `{{testo}}` con `t(testo)`; `fold` toglie maiuscole e accenti latini mantenendo le posizioni, così `marked` evidenzia i termini con `<mark>`. Una sezione o una novità compare se contiene tutte le parole cercate (nelle novità valgono anche versione, data e tipo). Esc, la X o lo stesso pulsante tornano alla griglia.
   - **Selezione delle righe** (PR 27): `r.active`, separata dalle caselle (`r.selected`, che decide cosa si esegue). `pick(r, event)` gestisce clic (solo quella riga), Ctrl/Cmd+clic (aggiunge o toglie) e Maiusc+clic (intervallo dall’ultima riga cliccata, `anchor`, nell’ordine mostrato `shownOrder`); i clic su caselle, elenchi e pulsanti sono ignorati; un clic nell’area vuota toglie la selezione. Classe `active`, colore `#d5e8f2`.
   - **Selezione del dashboard** (PR 27): `draw()` chiama `shareSelection` con le righe `active` visibili; se gli id selezionati cambiano, dopo 300 ms `selectionMessage(items, env)` viene pubblicato con `DS/PlatformAPI/PlatformAPI` (caricato alla prima pubblicazione) sui topic di `selectTopics`, come fa Content Explorer: così il pannello ENOVIA - Information mostra l’oggetto selezionato. Non avviene nella demo.
   - `connect()`, `initialize()` e `reload()` gestiscono l’avvio. Eventi UWA: `onRefresh` → `reload`, `endEdit` → `contextChanged`.
9. **`start(uwa)`.** Punto d’ingresso. In piattaforma usa `widget` e i moduli AMD `DS/WAFData/WAFData`, `DS/DataDragAndDrop/DataDragAndDrop`, `DS/i3DXCompassServices/i3DXCompassServices`, `DS/TagNavigatorProxy/TagNavigatorProxy`. Fuori dalla piattaforma avvia `demo()`.

## Esportazioni per i test

In fondo allo script, se esiste `module`, vengono esportate:

`execute, preview, demo, parseDrop, credentials, accessFor, cloud, discover, currentPlatform, discoverSearch, watermarkFor, direction, setLanguage, t, stateLabel, dragContent, subjectTags, filteredIds, searchInfo, searchService, approvalFor, approvalDate, release, probe, probes, guide, selectionMessage, columnLayout, defaultPins` (`guide()` restituisce `{ help, changes }` della lingua corrente)

`approval.test.cjs` carica `index.html`, cioè il file generato, quindi i test girano sul codice ES5 reale. I mock simulano dseng, dsdrw, dslc, Get Me, CSRF e `/federated/search`. Uno dei test verifica con acorn che `index.html` sia ES3.

## Valori memorizzati nel widget

| Chiave | API | Contenuto |
| --- | --- | --- |
| `dryRun` | `widget.setValue` | Stato dell’interruttore Dry Run. |
| `columns` | `widget.setValue` | Larghezze delle colonne. |
| `pins` | `widget.setValue` | Colonne fissate: `{ chiave: "left" \| "right" }`. Se manca vale `defaultPins` (`{ title: "left" }`); `{}` vuol dire nessuna colonna fissata. In locale `localStorage` `approval.pins`. |
| `approvalContext` | preferenza runtime | Contesto scelto, nel formato `ruolo.organizzazione.space`. |
| `approvalPlatform` | preferenza runtime | Piattaforma corrente, in sola lettura. |

I valori si salvano solo se il widget è fissato al dashboard.
