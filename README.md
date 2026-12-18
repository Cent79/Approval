# Approval · Maturity Watermark

Widget UWA per 3DDashboard. Il file da installare è **[index.html](index.html)**. Contiene JavaScript e CSS, usa la sessione 3DPassport dell’utente e non richiede backend o hosting di risorse. I file storici `index-v011.html` e `uwa-test.html` non servono all’installazione.

**Destinazione prevista** 3DEXPERIENCE Public Cloud R2027x. Il collaudo eseguito è locale, con servizi simulati. La guida 3DSpace disponibile nel progetto fa riferimento a R2026x-FD04. Prima dell’uso in produzione verificare sul tenant di prova lo schema Lifecycle, il nome DB dell’attributo e le autorizzazioni della policy.

## Installazione e utilizzo

1. Come amministratore aprire **Platform Management → Members → Additional Apps**. Creare un’app di tipo **Widget**, scegliere **Internal Storage** e caricare `index.html`. Abilitare l’app per gli utenti interessati. Per le chiamate autenticate occorre un’app trusted.
2. Aggiungere il widget dal Compass al 3DDashboard. La piattaforma è sempre quella corrente del dashboard (`x3dPlatformId`) ed è mostrata in grigio. Il Security Context elenca solo i contesti con ruolo **Owner** (`VPLMProjectAdministrator`) assegnati all’utente: tutte le letture, le scritture e i cambi di stato avvengono come Owner. Se c’è un solo contesto viene selezionato automaticamente. Se l’utente non è Owner in alcun Collaborative Space il widget si ferma con un messaggio. Per cambiare contesto svuotare prima la tabella.
3. Trascinare uno o più Physical Product o Drawing nell’area di rilascio. Il widget scarta i duplicati, segnala gli elementi non validi e rilegge ciascun oggetto da 3DSpace.
4. Controllare le righe selezionate e scegliere le destinazioni. L’elenco raggruppa sotto **Promote** e **Demote** gli stati restituiti da getNextStates. Il primo promote disponibile è preselezionato, altrimenti il demote più vicino. La colonna del nuovo valore mostra `«vuoto»` per la stringa vuota.
5. Con **Dry Run** attivo eseguire il controllo di stato, valore, versione e transizione. Il controllo esegue GET e il POST di consultazione `getNextStates`. Solo l’effettiva scrittura consente di accertare i permessi di modifica.
6. Per modificare i dati disattivare Dry Run, premere **Cambia stato** e confermare quantità, tenant e contesto Owner. Tenere il widget aperto fino al termine. Ogni riga è indipendente. La scelta del Dry Run è memorizzata con `widget.setValue("dryRun")`, senza dichiarare la preferenza nell’XML del widget, e resta valida nelle sessioni successive, anche dopo un’esecuzione. La preferenza viene salvata solo con il widget fissato al dashboard; in anteprima si perde al ricaricamento. La conferma resta obbligatoria per ogni esecuzione reale.
7. **Esporta log** genera un file JSON e mostra il testo copiabile anche se il browser blocca il download. Gli eventi sono in memoria fino alla chiusura del widget e contengono ID, contesto, titoli e valori aziendali. Trattarli come dati riservati. Il widget non registra token, cookie o risposte REST integrali.

Aprendo `index.html` direttamente nel browser si avvia una demo isolata con cinque Physical Product e un Drawing in OBSOLETE. Disattivare Dry Run e scegliere **Simula cambio di stato** per provare gli esiti. La demo non contatta il tenant.

## Regole e gestione dei guasti

Il widget considera gli stati `PRIVATE → IN_WORK → FROZEN → RELEASED → OBSOLETE`. Una destinazione successiva allo stato attuale è un promote, una precedente è un demote. Ogni destinazione, salti inclusi, è disponibile solo se restituita da Lifecycle con il contesto Owner. Promote e demote usano lo stesso servizio `changeState`. Stati personalizzati e tipi diversi da `VPMReference` e Drawing sono esclusi. Le destinazioni scrivono il nome tecnico, tranne `RELEASED` che scrive `""`. Se il valore è già quello richiesto, il PATCH viene omesso.

- **Partenza da OBSOLETE.** L’ordine si inverte: prima `changeState`, poi una lettura conferma il nuovo stato, quindi il PATCH del watermark viene eseguito nello stato di destinazione con il `cestamp` letto dopo il cambio. Se il cambio è rifiutato senza modifiche l’esito è **Cambio stato rifiutato**. Se il PATCH fallisce dopo il cambio, lo stato non viene riportato indietro in automatico: la riga va in **Da verificare** con l’indicazione di aggiornare l’attributo a mano.
- Prima di ogni operazione vengono ricontrollati stato, valore originale, `cestamp` e disponibilità della destinazione. Dopo il PATCH, una lettura senza cache deve confermare il valore, lo stato precedente e il `cestamp` restituito dal PATCH.
- Se la policy vieta la scrittura, anche in FROZEN o RELEASED, il widget interrompe la riga. Non cambia ruolo, non demuove e non forza i permessi.
- Dopo `changeState` una nuova GET deve confermare sia stato sia watermark. Anche in caso di risposta persa, questa verifica può confermare il risultato.
- Il ripristino automatico richiede un rifiuto HTTP esplicito (400, 401, 403, 404, 405, 409, 412 o 422), un PATCH precedente e una rilettura identica a quella dopo il PATCH, incluso il `cestamp`. Il PATCH di ripristino usa quel `cestamp` e viene verificato tramite GET.
- Timeout, 5xx, risposte ambigue, modifiche concorrenti o letture fallite non autorizzano un ripristino. **Da verificare** e **Ripristino fallito** bloccano la riga anche con Aggiorna. Esportare il log, controllare stato, cronologia e attributo in 3DSpace, accertare la conclusione delle operazioni pendenti e concordare l’eventuale correzione con il responsabile. Solo in seguito svuotare e ricaricare.

Le due scritture REST non sono atomiche. Un’interruzione del browser dopo il PATCH può lasciare il watermark aggiornato. Il widget non offre recupero automatico dopo la chiusura e non impedisce l’uso del comando standard.

## Contratti verificati e limiti

Riferimenti locali sotto `docs/ds` nel progetto 3DExperience.

| Funzione | Riferimento e contratto |
| --- | --- |
| App, sessione e drop | `Widget/3DEXPERIENCEDashboardWidgetJSKnowledge.md` e `Widget/3DEXPERIENCEJavaScriptAPIReference.md`. UWA onLoad e onRefresh, Compass getServiceUrl, WAFData authenticatedRequest, DataDragAndDrop droppable. Formato 3DXContent con data.items, objectId, objectType, envId, serviceId e displayName. |
| Contesto e token | `Detailed MD/3DSpace/06_PeopleAndOrganization.md` e `02_Common_Principles_cont.md`. GET `/resources/modeler/pno/person?current=true&select=collabspaces`, coppie ruolo/organizzazione per spazio, header SecurityContext codificato UTF-8, GET `/resources/v1/application/CSRF`, header ENO_CSRF_TOKEN. |
| Engineering | `openapi_json/CAAEngineeringWS/dseng_v1.openapi.json`, GET e PATCH `/resources/v1/modeler/dseng/dseng:EngItem/{ID}`, maschera `dsmveng:EngItemMask.Details`, proprietà `member[].dseno:EnterpriseAttributes`, schema `dseng_EngItem_PATCH` con cestamp. Il nome DB `MaturityWatermark` è fornito dal committente. Una proprietà assente non equivale a una stringa vuota. |
| Drawing | `openapi_json/CAADrawingWSDoc/dsdrw_v1.openapi.json`, GET e PATCH `/resources/v1/modeler/dsdrw/dsdrw:Drawing/{ID}`, maschera `dsmvdrw:DrawingMask.Details`, lettura da `member[].dsdrw:DrawingEnterpriseAttributes`. Lo schema `dsdrw_Drawing_PATCH` mette gli attributi enterprise al primo livello: il widget invia `{ cestamp, MaturityWatermark }`. Il tipo viene dal drop (`Drawing` o `dsdrw:Drawing`); senza tipo il widget prova Engineering e, se rifiutato, Drawing. |
| Lifecycle | `Detailed MD/3DSpace/04_Engineering_ImplementLinks_IPClassification_IPConfig_Lifecycle_ManufItem.md`, sezione Collaborative Lifecycle 1.2.4. POST `/resources/v1/modeler/dslc/maturity/getNextStates` e `/resources/v1/modeler/dslc/maturity/changeState`. |

L’[esempio Dassault Systèmes per changeState](https://3dswym.3dexperience.3ds.com/wiki/delmia-process-engineering/change-maturity-of-objects-using-ekl-and-web-services__5uND6t0Ttul4mR7ontltQ) documenta il payload `{ "data": [{ "id": "...", "nextState": "RELEASED" }] }`. Per getNextStates il corpo `{ "data": [{ "id": "..." }] }` è riscontrabile anche in un [esempio pubblico di integrazione](https://beam-cube.github.io/WB3_module_Api/plateform_main_3dspace_api.js.html). Il corpus locale elenca i due endpoint ma manca lo schema OpenAPI completo del servizio dslc. Le specifiche Portfolio e Sourcing riguardano altri domini.

**Verifica necessaria su R2027x** tramite la [guida sviluppatori DS](https://www.3ds.com/support/documentation/developer-guides). Il lettore di getNextStates richiede una sola voce in `results` (accettato anche `data`), con `id` corrispondente e `nextStates` come array di stringhe. La forma `results[]` è quella delle specifiche `dslc` presenti nel corpus (`CAAXPortfolioWS/dsxpfl_dscpfl_lifecycle_v1` e `CAASourcingLifecycleWS/dssrc_lifecycle_v1`), che condividono path e corpo della richiesta. Gli stati sono riconosciuti come `IN_WORK`, `In Work` o `dslc:MaturityStateInWork`. changeState riceve lo stato nella stessa forma restituita da getNextStates. Tutte le chiamate inviano `Accept-Language: en`, perché `state` è un valore NLS tradotto secondo la lingua (`02_Common_Principles_cont.md`, Locale/Language). Sono condizioni di compatibilità da confermare sul tenant. In caso di difformità resta visibile la lettura Engineering e il cambio di stato è bloccato. Verificare anche la restituzione della stringa vuota dopo il PATCH e i payload di drop dei tre widget sorgente. Per i Drawing verificare sul tenant che il PATCH accetti `cestamp` e l’attributo al primo livello, e che `MaturityWatermark` abbia lo stesso nome DB dell’estensione dei Physical Product. Verificare anche che getNextStates restituisca gli stati di demote per il ruolo Owner. Il widget non invia `DS-Change-Authoring-Context`: su prodotti sotto Change Control il PATCH verrà rifiutato.

**Attributo `MaturityWatermark` non univoco.** L’attributo deve essere definito senza vincolo di unicità. Più oggetti avranno lo stesso watermark, per esempio `FROZEN`. Con il vincolo attivo il PATCH viene rifiutato con HTTP 400 e messaggio `Unique constraint violated`. Il widget mostra ora il messaggio restituito dal server.

## Test

Eseguire `node --test approval.test.cjs` con Node.js 20 o successivo. I test usano lo script incorporato e servizi simulati senza dipendenze esterne.

Per il collaudo su un tenant di prova usare oggetti sacrificabili. Controllare prima le letture con Dry Run dai tre widget sorgente. Verificare poi i passaggi richiesti, promote e demote, per Physical Product e Drawing, inclusa la partenza da OBSOLETE, con il comando di conferma e una lettura indipendente in 3DSpace, inclusi il salto IN_WORK → RELEASED, i rifiuti di scrittura in FROZEN e RELEASED e un rifiuto del lifecycle a watermark già scritto. I test di timeout e concorrenza sono riproducibili offline.
