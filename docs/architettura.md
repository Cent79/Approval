# Architettura del codice

Tutto il widget sta in `src/index.src.html`: XML UWA (`<widget:preferences>` non dichiarato, vedi `docs/tenant-3dexperience.md`), CSS e un solo blocco script dentro `//<![CDATA[ … //]]>`. `build.cjs` estrae quel blocco, lo converte e lo reinserisce in `index.html`.

## Strati dello script (in ordine nel file)

1. **Lingua.** `english` è un dizionario con chiave la stringa italiana. `setLanguage(value)` sceglie `it` se il valore inizia con "it", altrimenti `en`. `t(testo, ...valori)` traduce e sostituisce `{0}`, `{1}`. Ogni nuova stringa visibile va scritta in italiano dentro `t()` e aggiunta a `english`. `stateLabels` dà le etichette degli stati (Bozza/Draft, In lavorazione/In Work, Congelato/Frozen, Rilasciato/Released, Obsoleto/Obsolete).
2. **Regole di dominio.**
   - `states` = `PRIVATE, IN_WORK, FROZEN, RELEASED, OBSOLETE`. `normalize` accetta `IN_WORK`, `In Work`, `dslc:MaturityStateInWork`.
   - `watermarkFor(target)`: il nome tecnico, tranne `RELEASED` che scrive `""`.
   - Storico dei rilasci: `releaseKeys` (Revision/Approver/ApprovedDate × 01..03), `releaseDate(date)` (formato 3DSpace in UTC), `releaseHistory(history, revision, approver, date)` (scalatura e slot 01), `historyConfirmed` e `historySame` per le verifiche. `api.read` restituisce `history` solo se l’oggetto ha tutti e nove gli attributi; `api.write(id, value, stamp, context, extra)` unisce `extra` al PATCH del watermark; `api.user` è il nome per Approver01.
   - `direction(from, to)`: PROMOTE o DEMOTE secondo l’ordine di `states`.
   - Ruoli: `ownerRole = VPLMProjectAdministrator`. `needsOwner(from)` è vero in uscita da RELEASED o OBSOLETE. `accessFor(me, item, target)` restituisce `{ role, label, required, context, error }`, con `context = ruolo.organizzazione.space` dell’oggetto. `widestContext` (Owner se disponibile, altrimenti il ruolo corrente) serve solo per leggere le transizioni.
3. **Drop.** `parseDrop(raw, tenant)` accetta il protocollo `3DXContent`, scarta tenant diversi, tipi non supportati e duplicati. `kinds` elenca i tipi accettati: product (`VPMReference`, `dseng:EngItem`, `Physical Product`) e drawing (`Drawing`, `dsdrw:Drawing`).
4. **Anteprima ed esecuzione.**
   - `preview(api, id)` legge l’oggetto, aggiunge i dati dell’indice 6W (`api.info`), poi chiama getNextStates e prepara le opzioni (prima i promote, poi i demote dal più vicino).
   - `execute(api, plan, dryRun, record)` è il cuore. Segue `README.md` → "Regole e gestione dei guasti". Gli esiti possibili sono `DRY_RUN`, `COMPLETED`, `BLOCKED`, `STALE`, `FAILED`, `REVIEW`, `ROLLED_BACK`, `ROLLBACK_FAILED`. Da OBSOLETE usa `changeThenWrite`: prima il cambio di stato, poi il PATCH, e lo stato non viene mai ripristinato.
5. **Piattaforma.**
   - `discover(compass)` e `currentPlatform` usano solo la piattaforma corrente del dashboard.
   - `transport(waf, service, context)` fa le chiamate WAFData con CSRF, `SecurityContext` e `Accept-Language: en`. Un rifiuto HTTP esplicito diventa un errore con `rejected: true`, che è l’unico caso in cui è ammesso il ripristino.
   - `credentials(waf, service)` restituisce `{ preferred, couples, contexts }`, letti da Get Me.
   - `searchService`, `searchRequest` e `searchInfo` gestiscono la ricerca federata 6W.
   - `cloud(waf, service, me, searchUrl)` è l’API reale: `read`, `info`, `nextStates`, `write`, `promote`, `me`.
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
8. **UI: `mount(host, platform)`.** Costruisce la barra comandi, la griglia (colonne in `columns`, celle in una mappa `cells` aggiunte in ordine di colonna), l’ordinamento, il ridimensionamento, Trova/Cerca, i filtri di tipo, il proxy 6WTags, il drag & drop e le preferenze.
   - `preference(name, label, value, options)` dichiara una preferenza UWA a runtime, in sola lettura se ha meno di due opzioni.
   - `chooseContext()` e `contextChanged()` gestiscono il contesto scelto nelle opzioni (`approvalContext`).
   - `useNativeAssets(space)` carica le icone di Content Explorer e il CSS dei glifi WebUX da 3DSpace.
   - `connect()`, `initialize()` e `reload()` gestiscono l’avvio. Eventi UWA: `onRefresh` → `reload`, `endEdit` → `contextChanged`.
9. **`start(uwa)`.** Punto d’ingresso. In piattaforma usa `widget` e i moduli AMD `DS/WAFData/WAFData`, `DS/DataDragAndDrop/DataDragAndDrop`, `DS/i3DXCompassServices/i3DXCompassServices`, `DS/TagNavigatorProxy/TagNavigatorProxy`. Fuori dalla piattaforma avvia `demo()`.

## Esportazioni per i test

In fondo allo script, se esiste `module`, vengono esportate:

`execute, preview, demo, parseDrop, credentials, accessFor, cloud, discover, currentPlatform, watermarkFor, direction, setLanguage, t, stateLabel, dragContent, subjectTags, filteredIds, searchInfo, searchService, releaseHistory, releaseDate`

`approval.test.cjs` carica `index.html`, cioè il file generato, quindi i test girano sul codice ES5 reale. I mock simulano dseng, dsdrw, dslc, Get Me, CSRF e `/federated/search`. Uno dei test verifica con acorn che `index.html` sia ES3.

## Valori memorizzati nel widget

| Chiave | API | Contenuto |
| --- | --- | --- |
| `dryRun` | `widget.setValue` | Stato dell’interruttore Dry Run. |
| `columns` | `widget.setValue` | Larghezze delle colonne. |
| `approvalContext` | preferenza runtime | Contesto scelto, nel formato `ruolo.organizzazione.space`. |
| `approvalPlatform` | preferenza runtime | Piattaforma corrente, in sola lettura. |

I valori si salvano solo se il widget è fissato al dashboard.
