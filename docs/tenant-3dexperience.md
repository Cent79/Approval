# Conoscenza verificata sul tenant 3DEXPERIENCE

I dati sono stati verificati sul tenant di staging **OI000670130**, 3DSpace `https://oi000670130-eu1-space.3dexperience.3ds.com/enovia`, nel dicembre 2026, con sole letture. Le credenziali preferite dell’utente di prova sono VPLMProjectAdministrator (Owner) · Company Name · Design. Per le prove di lettura si possono usare il Drawing BL002-2 (id `2486AD87377F2B006B11FB0600003745`, riservato da Davide) e il prodotto BL002 (3DPart, riservato).

## On Premise (21/12/2026)

- Il proprietario ha caricato il widget (versione 26.12.19 011) su un ambiente On Premise di prova (`https://qas26x-3ddashboard.cappellotto.com/3ddashboard`): Compass restituisce il 3DSpace, ma il widget si fermava con *URL 3DSpace Cloud non valida.* perché accettava solo host `*.3dexperience.3ds.com` senza porta.
- Dalla versione 26.12.21 001 un 3DSpace fuori da `.3dexperience.3ds.com`, o con piattaforma `OnPremise`, è trattato come On Premise (`onPremise()` nel sorgente): https obbligatorio, host e porta liberi. Secondo la documentazione 3DSpace On Premise c’è un solo tenant, `OnPremise`, e il parametro `tenant` viene ignorato dal server: il widget lo invia comunque.
- 3DSearch: On Premise l’URL si chiede a Compass (`getServiceUrl({ serviceName: "3DSearch", platformId })`, attesa massima 10 s); se non risponde si usa `https://<host di 3DSpace>/federated`. Se la ricerca non funziona le colonne dell’indice restano vuote, come sul Cloud.
- Icone e miniature dell’indice sono accettate solo dagli host di 3DSpace e 3DSearch o dal loro dominio (es. `*.cappellotto.com`).
- **Collaudo del 21/12/2026 (versione 26.12.21 001):** Compass e Get Me funzionano On Premise e la griglia si riempie con gli oggetti trascinati, ma ogni Physical Product risulta bloccato con *Attributo MaturityWatermark assente o non testuale*: l’attributo non esiste con quel nome in `dseno:EnterpriseAttributes`. Da allora l’errore elenca, tra parentesi quadre, le chiavi degli attributi presenti nella risposta, per trovare i nomi DB dell’ambiente. Un oggetto è risultato di *Tipo non supportato* (non VPMReference).
- **Non ancora verificato On Premise:** release e FD dei servizi dseng, dsdrw, dslc (`bulkupdate` compreso); chiavi degli attributi di impresa e nomi DB (On Premise possono venire da TXO o Specialization); URL di 3DSearch; risorse `webapps` e `snresources` usate per le icone.

## Caricamento del widget (Additional App)

- **Rhino 1.7R3 ed ES3.** 3DDashboard compila lo script lato server con Rhino 1.7R3. Qualsiasi sintassi oltre ES3 produce `WidgetCompilerException: Compilation produced N syntax errors` e il messaggio *This Web App cannot be loaded right now*. Si è visto anche con getter/setter negli object literal. Per questo esistono `build.cjs` e il test ES3.
- **Niente `<widget:preferences>` dichiarato nell’XML.** La dichiarazione impediva il caricamento (PR 5). Le preferenze si dichiarano a runtime con `widget.addPreference`.
- **Cache.** La piattaforma serve a lungo la versione caricata in precedenza. Quando il proprietario segnala un problema già risolto, è quasi sempre la versione vecchia: chiedigli di ricaricare `index.html` nell’Additional App e di ricaricare il dashboard.
- **`widget.lang`** dà la lingua di 3DEXPERIENCE. Il parametro `lang` dell’URL del frame è la riserva.

## Contesto e ruoli

- Get Me: `GET {space}/resources/modeler/pno/person?current=true&select=preferredcredentials&select=collabspaces`. Restituisce `preferredcredentials.{role,organization,collabspace}.name` e `collabspaces[].couples[].{role,organization}.name`.
- Il Security Context è `ruolo.organizzazione.space`, nell’header `SecurityContext` (codificato UTF-8). Il token CSRF si ottiene con `GET /resources/v1/application/CSRF` e va nell’header `ENO_CSRF_TOKEN`.
- **Regola dei ruoli** (richiesta del proprietario del 19/12/2026, PR 18, che sostituisce quella delle PR 8 e 13):
  - gli attributi si modificano con Contributor, Author o Leader (o più potenti) in PRIVATE e IN_WORK, con l’Owner (`VPLMProjectAdministrator`) o l’Administrator (`VPLMAdmin`, confermato dal proprietario il 19/12/2026) in FROZEN e RELEASED, solo con l’Administrator in OBSOLETE. Tabella data dal proprietario il 19/12/2026, non letta dal tenant;
  - per ogni transizione si scrive nello stato (partenza o destinazione) che richiede il ruolo meno potente che l’utente può assumere (Contributor < Author < Leader < Owner < Administrator, indipendentemente dal contesto scelto), a parità nella partenza;
  - il cambio di stato usa il ruolo meno potente, tra i ruoli candidati, con cui getNextStates offre la destinazione;
  - i ruoli si applicano nello space dell’oggetto. Se l’utente non ha il ruolo necessario in quello space, la riga è bloccata con il motivo.
- Le opzioni del widget elencano tutti i contesti impersonabili (`contexts`), non solo quelli Owner. Il predefinito sono le credenziali preferite.

## Engineering (Physical Product)

- `GET/PATCH {space}/resources/v1/modeler/dseng/dseng:EngItem/{id}?$mask=dsmveng:EngItemMask.Details`.
- L’attributo si trova in `member[].dseno:EnterpriseAttributes.MaturityWatermark`, e il PATCH richiede `cestamp`. Il PATCH accetta `$mask` (OpenAPI): il widget chiede `dsmveng:EngItemMask.Details` (Drawing: `dsmvdrw:DrawingMask.Details`) e usa l’oggetto restituito come verifica; se la risposta non contiene gli attributi rilegge con GET. Da verificare sul tenant che la risposta li contenga.
- **Collaudo del proprietario il 18/12/2026:** l’esecuzione in batch (PR 17) funziona sul tenant di staging.
- `dseng:EngItem/bulkupdate` (POST, array di `{ id, cestamp, dseno:EnterpriseAttributes }`, fino a 50, accetta `$mask`) è usato dalla PR 17 per le scritture in gruppo. **Da verificare sul tenant:** forma della risposta (il widget accetta `member[]` o un array), se è tutto-o-niente e se un rifiuto parziale lascia scritture applicate (in quel caso i ritentativi falliscono per `cestamp` e le righe finiscono in «Da verificare», senza azioni alla cieca).
- Non usati: `bulkfetch` (fino a 1000, ma dall’indice) e, per i Drawing, `dsdrw:Drawing/getItems`.
- **Approvazione (PR 18):** il widget scrive `ApprovedBy` e `ApprovedDate` in `dseno:EnterpriseAttributes` dei Physical Product e, dalla PR 20, in `dsdrw:EnterpriseAttributes` dei Drawing: il 19/12/2026 il proprietario ha aggiunto i due attributi ai Drawing e alla mappatura CAD (MaturityWatermark, ApprovedBy, ApprovedDate verso il CAD). **Non ancora verificato sul tenant:** nomi, tipo stringa e accettazione del formato `GG/MM/AAAA HH:MM:SS`.
- **Storico dei rilasci, non più gestito dalla PR 18** (verificato il 18/12/2026 sul prodotto BL002): in `dseno:EnterpriseAttributes` ci sono `Revision01..03`, `Approver01..03`, `ApprovedDate01..03`, tutti stringhe (vuote se non valorizzate). Le date tornano nel formato `12/22/2026 6:15:47 PM`. Il 18/12 il Drawing BL002-2 esponeva solo `MaturityWatermark` (il 19/12 il proprietario ha aggiunto `ApprovedBy` e `ApprovedDate` ai Drawing). **Non ancora verificato:** che il PATCH accetti la data in quel formato (il widget la scrive in UTC) e il fuso con cui il server la restituisce.
- Get Me accetta `select=firstname&select=lastname`: il widget usa nome e cognome per `ApprovedBy` (riserva: `name`, il login).
- La prenotazione è nella chiave **`reservedby`**, tutta minuscola, e contiene il login, non il nome. Il codice accetta anche `reservedBy`.
- `modified` ha il formato `12/18/2026 9:18:30 PM`.

## Drawing

- `GET/PATCH {space}/resources/v1/modeler/dsdrw/dsdrw:Drawing/{id}?$mask=dsmvdrw:DrawingMask.Details`.
- **La chiave reale è `dsdrw:EnterpriseAttributes`**, mentre l’OpenAPI indica `dsdrw:DrawingEnterpriseAttributes`. Il PATCH invia `{ cestamp, "dsdrw:EnterpriseAttributes": { MaturityWatermark, ApprovedBy?, ApprovedDate? } }`. Dal 19/12/2026 anche i Drawing hanno `ApprovedBy` e `ApprovedDate` (estensione `XP_Drawing_Ext`), mappati verso il CAD come `MaturityWatermark`.
- Chiavi restituite: name, title, description, id, type, modified, created, revision, state, owner, organization, collabspace, dsdrw:EnterpriseAttributes, cestamp. **Non c’è alcun campo di prenotazione**: Lock va letto dall’indice 6W.
- getNextStates su un Drawing IN_WORK con ruolo Owner restituisce `data[]` con PRIVATE, FROZEN e RELEASED, quindi anche il demote.

## Lifecycle (dslc)

- `POST {space}/resources/v1/modeler/dslc/maturity/getNextStates` con corpo `{ "data": [{ "id": "…" }] }`. La risposta ha `results[]` o `data[]`, con `nextStates` come array di stringhe.
- `POST {space}/resources/v1/modeler/dslc/maturity/changeState` con corpo `{ "data": [{ "id": "…", "nextState": "RELEASED" }] }`. Lo stesso servizio fa promote e demote.
- **Batch verificato il 18/12/2026** (sola lettura): getNextStates con due oggetti in `data[]` risponde `data[]` con un elemento per oggetto (`id`, `nextStates`, `maturityState`, `policy`). Con un id inesistente nella lista **l’intera chiamata è rifiutata** (HTTP 404 `LCERROR404000`), quindi il widget ripiega su chiamate singole. changeState in batch è usato dalla PR 17 (stesso Security Context e stessa destinazione); il comportamento con un oggetto non valido nel gruppo è da provare su oggetti sacrificabili.
- **Collaudo del proprietario il 18/12/2026:** la versione con letture in batch e verifica dalle risposte (PR 16) funziona sul tenant di staging ed è decisamente più veloce. Non è stato ancora controllato nel log se la verifica viene dalle risposte (`source: "PATCH"` / `"changeState"`) o dalle riletture.
- La risposta di changeState dovrebbe contenere `results[]` con `maturityState` (specifiche dslc); se manca, il widget rilegge l’oggetto. Da verificare sul tenant.
- Si invia sempre `Accept-Language: en`, perché `state` è tradotto secondo la lingua. Verifica del 19/12/2026: la GET dseng (anche con maschera Details) e `dseng:EngItem/search` restituiscono comunque lo stato tecnico (`IN_WORK`) con `Accept-Language: it` o `de`.
- **Nomi degli stati nelle lingue (19/12/2026).** Content Explorer li prende da `POST {space}/resources/lifecycle/maturity/getStatesAttributes` con corpo `{ "policies": ["VPLM_SMB_Definition_MajorRev"] }`, `SecurityContext` e `Accept-Language`: per ogni stato `stateSysName`, `stateUserName` (nome nella lingua) e i colori `activeColor`/`inactiveColor`. Letti con sola lettura per le 14 lingue (en, fr, de, es, it, ja, ko, pt-BR, ru, zh-CN, cs, zh-TW, pl, tr) e copiati in `src/i18n/*.json`. Italiano: Bozza / In corso / Congelato / Rilasciato / Obsoleto. `pt` senza regione risponde in inglese; `zh` risponde come `zh-CN`. La ricerca federata con `with_nls: true` non restituisce questi nomi.
- Non si invia `DS-Change-Authoring-Context`: gli oggetti sotto Change Control verranno rifiutati.
- L’attributo `MaturityWatermark` deve essere **non univoco**, altrimenti il server risponde HTTP 400 `Unique constraint violated`.

## Indice 6W (ricerca federata): Lock, Is Latest Revision, tipo

Content Explorer legge queste colonne dall’indice, non da dseng/dsdrw. Il widget fa lo stesso.

- URL: `POST https://<tenant>-eu1-fedsearch.3dexperience.3ds.com/federated/search?tenant=<id>`. Il widget lo deriva dall’host di 3DSpace (`-space.` → `-fedsearch.`, `/enovia` → `/federated`), perché `i3DXCompassServices.getServiceUrl` si bloccava. L’host viene validato: https e `.3dexperience.3ds.com`.
- Più oggetti in una ricerca: `query: "physicalid:A OR physicalid:B"` (verificato il 18/12/2026, anche la forma `physicalid:(A OR B)`).
- Corpo: `{ label, locale: "en", query: "physicalid:<id>", select_predicate: [...], select_file: ["icon"], nresults, start: "0", order_by, order_field: "relevance", source: ["3dspace"], tenant, with_indexing_date, with_nls, with_synthesis }`. **Non serve SecurityContext.**
- Gli attributi tornano con il percorso completo:
  - `when/ds6w:isLastRevision=true`
  - `what/ds6w:status/ds6w:reserved=TRUE`
  - `who/ds6w:responsible/ds6w:reservedBy=<Nome Cognome>`
  - `what/ds6w:kind=3DPart`
  - `type_icon_url=…/I_3DPart.png`
  - `resourceid`

  `searchInfo` li riconosce per suffisso.
- Se l’indice non risponde, le colonne restano vuote e Lock usa `reservedby` di dseng.

## 6WTags (`DS/TagNavigatorProxy`)

- Il proxy si crea con `createProxy({ widgetId, filteringMode: "WithFilteringServices" })`. Seguono `setSubjectsTags`, `unsetTags`, `activate`, l’evento `onFilterSubjectsChange` (con `allfilters` e `filteredSubjectList`) e soggetti `pid://<physical id>`.
- Predicati accettati: `ds6w:what/ds6w:type` e `ds6w:what/ds6w:status`.
- **`ds6w:who/ds6w:project` viene rifiutato** con *Fail to create a predicate with invalid arg. Id is 'ds6w:who/ds6w:project'*. Per lo space si usa la categoria personalizzata `ds6w:who/` + t("Spazio collaborativo"). Anche Destinazione, Ruolo ed Esito sono categorie personalizzate.

## Drag & drop

- **In ingresso:** `DataDragAndDrop.droppable` su tutta la griglia, con protocollo 3DXContent, `data.items[]` contenente `objectId`, `objectType`, `envId`, `serviceId`, `displayName`.
- **In uscita:** `DataDragAndDrop.draggable` su ogni riga. `dragContent` produce lo stesso formato, con `objectType` `VPMReference` o `Drawing` e `contextId`. Se la riga trascinata è selezionata, si trascinano tutte le righe selezionate.

## Risorse grafiche di 3DSpace usate dal widget

Vedi `docs/stile-content-explorer.md`. Il CSS dei glifi è `{space}/webapps/Core/wux-3ds-fonticons.css`, con il font DSFontIcon. Non è verificato che il font si carichi dentro l’iframe del widget (può darsi che un font cross-origin venga bloccato). Per questo ci sono SVG di riserva per spunta, chiave e lucchetto.

## CAD integration SOLIDWORKS (ricerca del 19/12/2026, non verificata sul tenant)

Contesto: le tavole SOLIDWORKS mostrano nel cartiglio watermark, approvatore e data tramite custom properties mappate sugli attributi della piattaforma. Il widget non tocca il CAD; queste note servono a capire perché in tavola un valore può non aggiornarsi.

- **Mappatura attributi** (Platform Management → CAD integration, oggetto Drawing ⇄ drawing): `Description` ⇄, `MaturityWatermark` →, `Title` ←, `ApprovedBy` →, `ApprovedDate` → (la freccia indica il verso piattaforma → CAD). Per i 3D la mappatura equivalente usa gli stessi nomi.
- **Attributi nativi `ea_`**: `ea_releasedby.i`, `ea_releaseddate.i`, `ea_releasedtask.i` (i = ordine dell’approvazione) sono calcolati dalla piattaforma all’approvazione e si leggono in tavola con `$PLMPRP:"ea_releaseddate.1"`. **Il formato di `ea_releaseddate` non è modificabile** sul Public Cloud: dà solo la data (`GG/MM/AAAA` secondo la regione del profilo, senza ora; dalla 2026x FD01 SOLIDWORKS usa il formato ISO `AAAA-MM-GG`). Le custom properties non riformattano i valori `$PLMPRP`. Per questo l’ora di approvazione viene dall’attributo `ApprovedDate` scritto dal widget (`GG/MM/AAAA HH:MM:SS`).
- **3DPlay** non legge la tavola dal CAD: mostra la visualizzazione (UDL o PDF) generata all’ultimo salvataggio. Secondo la documentazione (What’s New 2025) aggiorna da sé gli attributi `ea_` al cambio di maturità solo se sono in una **nota singola** che contiene soltanto `$PLMPRP:"ea_…"` (non in tabelle né in testo combinato) e con uscita UDL o PDF. **Nel collaudo del proprietario del 19/12/2026 non ha funzionato:** la nota scritta a mano mostrava il testo letterale; la nota creata con *Collega a proprietà* mostrava `-` in IN_WORK e l’aggiornamento in 3DPlay dopo il rilascio non si è visto. Le proprietà non `ea_` (Maturity, Revision, watermark) possono aggiornarsi in ritardo.
- Una tavola RELEASED non si può risalvare: le modifiche alle note vanno fatte in uno stato modificabile.
- **Probabile bug della piattaforma (osservato dal proprietario il 19/12/2026):** se in tavola c’è una nota collegata a una custom property che a sua volta punta con `$PLMPRP` a un attributo custom, 3DPlay smette di visualizzare **tutte** le note collegate a `$PLMPRP`, sia gli attributi custom sia quelli standard (es. lo stato). **Workaround:** usare solo note collegate direttamente agli attributi (`$PLMPRP:"…"` nella nota), senza passare da custom properties.

## Selezione condivisa con il dashboard (pannello ENOVIA - Information)

Letto il 19/12/2026 dal codice di Content Explorer (`webapps/FolderEditor/FolderEditor.js`, modulo `DS/FolderEditor/xBookDocument`, e `webapps/IPClassifyUtil/IPClassifyUtil.js`, modulo `DS/IPClassifyUtil/PlatformAPIWrapper`). Non c’è documentazione pubblica.

- Quando cambia la selezione nella griglia, CE aspetta 300 ms e pubblica con `DS/PlatformAPI/PlatformAPI` lo stesso messaggio su due topic: `DS/ENO/select` e `DS/PADUtils/PADCommandProxy/select`.
- Messaggio: `{ metadata: { uid: <uuid v4>, timestamp: Date.now(), appid: "/" + (x3dSharedId || x3dAppId || appId + "_" + widget.id), xappid: x3dAppId || "default-app-id", originWidgetId: widget.id }, data: { paths: [[<physicalid>], …], tenant: <platformId>, attributes: { <physicalid>: { type, label, i3dx, serviceId, source } }, version: "1.1", source, sharedID: x3dSharedId || -1, focusOn: false } }`. `paths` contiene il percorso di occorrenza; per un oggetto non in struttura è il solo physicalid.
- Il widget pubblica lo stesso messaggio (PR 27) con `type` `VPMReference` o `Drawing`, `serviceId: "3DSpace"`, `source: "3dspace"`. Verificato dal proprietario il 19/12/2026: il pannello ENOVIA - Information mostra l’oggetto selezionato nel widget ("Funziona"), poi la selezione è stata separata dalle caselle come in CE.

## Miniature (thumbnail) di Content Explorer (verifica del 19/12/2026, sola lettura)

Analisi chiesta dal proprietario il 19/12/2026. Dalla PR 28 il widget mostra la colonna Miniatura come CE, con `select_file: ["icon", "thumbnail_2d"]` nella ricerca 6W in batch.

- **CE non costruisce l’URL: lo riceve dalla ricerca federata 6W.** La colonna `ThumbnailColumn` di CE (modulo `DS/FolderEditor`) chiede alla ricerca anche il file `thumbnail`. Con `select_file: ["thumbnail_2d"]` ogni risultato contiene l’attributo `preview_url`; con `select_file: ["icon"]` (quello che il widget chiede oggi) arriva solo `type_icon_url`; senza `select_file` nessuno dei due. Stessa ricerca, stesso corpo: non serve SecurityContext.
- **Struttura di `preview_url`:**

  `https://<tenant>-eu1-dos.3dexperience.3ds.com/dos/webservices/file/ldvspace2dt/<id>/downloadurl?signature=…&expiration=…&keyID=…&signVersion=1&clusterid=…&redirect=true&tenant=<TENANT>`

  - host **DOS** (Distributed Object Storage) del tenant: quello di 3DSpace con `-space.` → `-dos.`;
  - `ldvspace2dt`: l’archivio delle miniature 2D di 3DSpace;
  - `<id>`: per i Drawing è il physicalid del Drawing (BL002, `2486AD8790B307006B26841A000014F3`); per il Physical Product BL002 (VPMReference `…F9E40000370F`) è un **altro id** (`…F9E400003717`), cioè l’oggetto che porta la miniatura (probabilmente la rappresentazione). Non si ricava dal physicalid: va letto dalla ricerca;
  - `signature`, `keyID`, `signVersion=1`: firma del server, che rende l’URL utilizzabile senza header di autenticazione;
  - `expiration`: scadenza in millisecondi epoch, **circa 2 ore** dopo la ricerca (verificato: +7201 s);
  - `redirect=true`: la richiesta risponde con un redirect al file (con `fetch` si vede un `opaqueredirect`);
  - `clusterid`, `tenant`.
- L’URL funziona come `src` di un `<img>`: immagine **144×108** (circa 1,4 s la prima volta, 40 ms dopo). Non si può costruire a mano né riusare dopo la scadenza: va chiesto di nuovo alla ricerca.
- L’icona di tipo resta `type_icon_url` = `{space}/snresources/images/icons/small/I_<tipo>.png` (es. `I_VPMNavDrawing.png`, `I_3DPart.png`); la versione grande è `…/icons/large/I_<tipo>108x144.png`.
- **Verifica del 19/12/2026 (PR 28), ricerca con `select_file: ["icon", "thumbnail_2d"]`:** arrivano sia `type_icon_url` sia `preview_url`. `preview_url` c’è per **ogni** oggetto: per quelli senza miniatura vera è un URL DOS a un’immagine generata (la sfera grigia di CE) oppure direttamente l’icona grande del tipo (`…/icons/large/I_TeamWorkspace108x144.png`). L’host può avere la porta `:443` (`https://oi000670130-eu1-dos.3dexperience.3ds.com:443/dos/…`) e `type_icon_url` l’host in maiuscolo: il widget accetta entrambi.
- In CE la cella misura 100×38 e l’immagine 48×36 (`wux-tweakers-image-img`), a 1px dal bordo; senza miniatura CE usa `…/icons/large/I_VPMNavProduct108x144.png` (esistono anche `I_VPMNavDrawing108x144.png` e `I_3DPart108x144.png`).
- **Scadenza:** il widget non rinnova gli URL. Dopo circa 2 ore l’immagine non si carica più e la cella mostra l’icona grande del tipo; Aggiorna rilegge gli oggetti e ottiene URL nuovi.

## Verificato nel dashboard il 19/12/2026 (osservazione, sola lettura)

- Il titolo `Smart Lifecycle <versione>` di `widget.setTitle` compare nel dashboard (visto con 26.12.19 009 e 010), così come le icone di CE nella barra, il glifo della Guida e l’orologio delle Novità.
- Colonna Miniatura (PR 28): il proprietario conferma che le miniature compaiono correttamente nel widget.

## Servizi esterni (verifica del 21/12/2026, sola lettura, versione 26.12.21 002)

Provati dal proprietario sul tenant di staging `OI000670130` (Edge 159, Windows):

- **Diretta, `WAFData.request` → `https://httpbin.org/get`**: riuscita in 439 ms. Il servizio riceve `Origin` e `Referer` = `https://oi000670130-eu1-ifwe.3dexperience.3ds.com` (è l’origine da autorizzare nel CORS di un sistema aziendale), `Sec-Fetch-Mode: cors`, `Accept: application/json` e la lingua del browser. Non arrivano cookie né token della piattaforma: un sistema esterno richiede una sua autenticazione. WAFData aggiunge all’URL il parametro `xrequestedwith=xmlhttprequest`. L’IP di uscita è quello del PC dell’utente, quindi la chiamata diretta raggiunge anche sistemi della rete aziendale o in VPN.
- **Proxy, `WAFData.proxifiedRequest` (`proxy: "ajax"`) → `https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD,GBP,CHF`**: riuscita in 143 ms, risposta JSON già convertita (`{ amount, base, date, rates }`). La chiamata parte dai server di 3DDashboard, quindi raggiunge solo servizi pubblici su Internet, non la rete interna.

## Da verificare ancora sul tenant

- Su On Premise il proxy di 3DDashboard può essere limitato dall’amministratore o dal firewall: le prove dei servizi esterni non sono ancora state eseguite lì.
- Il cambio di contesto dalle opzioni (`endEdit`) che rilegge le righe.
- Se 3DDashboard rispetta `readonly`/`disabled` sulla preferenza Piattaforma.
- Le scritture reali, cioè promote e demote di Physical Product e Drawing e la partenza da OBSOLETE: non sono mai state eseguite da un agente (il proprietario collauda con il widget).
- Released → In Work: il proprietario ha segnalato il 19/12/2026 che il watermark non si aggiornava; manca l’esito o il log della riga.
- `ApprovedBy`/`ApprovedDate`: che il PATCH accetti la data `GG/MM/AAAA HH:MM:SS` su Physical Product e Drawing.
- Che le icone del menu delle colonne (`IPClassifyUXUtil/assets/icons/22/`) si carichino nel widget e che `position:sticky` funzioni nel dashboard (PR 29).
