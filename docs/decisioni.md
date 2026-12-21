# Decisioni, preferenze del proprietario e storico

## Come lavora il proprietario (Davide, `Cent79`)

- Scrive in italiano e vuole risposte brevi in italiano. Prova il widget caricandolo sul tenant di staging e manda screenshot, spesso con CE a destra per il confronto.
- Per lo stile vuole una copia **rigorosa** di Content Explorer: "Non inventarti nulla. Attieniti a quanto già presente in Content Explorer."
- Unisce le PR solo scrivendo "unisci" o "fai il merge". Dopo il merge il clone locale va allineato (vedi `docs/workflow.md`).
- Nessuna scrittura sul tenant da parte dell’agente senza il suo consenso.
- Offuscamento e minificazione dello script (verificati il 19/12/2026 con `javascript-obfuscator`: passano il controllo ES3 e i test di allora; procedura in `docs/workflow.md`) vanno applicati solo quando chiede codice di produzione, non per debug/sviluppo.

## Decisioni di progetto

| Tema | Decisione | Motivo |
| --- | --- | --- |
| Forma di consegna | Un solo `index.html` come Additional App, Internal Storage | Niente hosting né backend. |
| Linguaggio | Sorgente moderno, build ES3 con Babel e verifica acorn | 3DDashboard compila con Rhino 1.7R3. |
| Piattaforma | Sempre quella corrente del dashboard, preferenza in sola lettura | Richiesta del proprietario (PR 4, PR 13). |
| Contesto | Nelle opzioni del widget, non nell’interfaccia. Si possono scegliere tutti i contesti impersonabili. In esecuzione il ruolo si adatta per ogni oggetto al minimo richiesto | PR 9 e PR 13. |
| Ruolo e stato della scrittura | Attributi modificabili con Contributor, Author o Leader (o più potenti) in PRIVATE e IN_WORK, con Owner o Administrator in FROZEN e RELEASED, solo con l’Administrator in OBSOLETE (tabella del proprietario del 19/12/2026). Potenza: Contributor < Author < Leader < Owner < Administrator, indipendente dal contesto scelto; la destinazione determina il ruolo. Il blocco per ruolo mancante è calcolato al caricamento. Per ogni transizione si scrive nello stato (partenza o destinazione) che richiede il ruolo meno potente che l’utente può assumere, a parità nella partenza. Il cambio di stato usa il ruolo più basso con cui getNextStates offre la destinazione. Se l’utente non può assumere il ruolo la riga è bloccata con il motivo | Richiesta del proprietario del 19/12/2026 (PR 18); sostituisce la regola della PR 8. |
| Watermark | `3D <stato>` per i Physical Product, `2D <stato>` per i Drawing (es. `3D IN WORK`); RELEASED scrive `""` | Richiesta del proprietario (PR 18). |
| Ordine delle scritture | PATCH poi changeState quando si scrive nello stato di partenza; changeState poi PATCH quando si scrive nella destinazione (quando la destinazione richiede un ruolo meno potente) | In OBSOLETE l’attributo non è modificabile (PR 4); regola del ruolo più basso (PR 18). |
| Ripristino | Solo dopo un rifiuto HTTP esplicito e con dati identici; mai dopo timeout, 5xx o dubbi | Sicurezza dei dati. |
| Approvazione | Solo stato corrente: `ApprovedBy` (nome e cognome) e `ApprovedDate` (`GG/MM/AAAA HH:MM:SS`, ora locale) nei Physical Product e nei Drawing a ogni promote verso RELEASED, nello stesso PATCH del watermark; svuotati tornando a PRIVATE/IN_WORK/FROZEN; invariati verso OBSOLETE e da OBSOLETE. Lo storico 01..03 della PR 15 non è più gestito | Cambio di scope del proprietario del 19/12/2026 (PR 18). |
| Velocità | Fino a 6 righe in parallelo, letture indipendenti in parallelo | Richiesta del proprietario (PR 15). |
| Letture per oggetto | La GET con maschera Details resta una per oggetto; `dseng:EngItem/bulkfetch` non si usa | Secondo l’OpenAPI legge l’indice 6W (dati non ancora indicizzati assenti o vecchi) e restituisce gli attributi enterprise con nomi `ds6wg:`: non vale come controllo di cestamp e watermark prima e dopo la scrittura (PR 24). |
| Batch | Letture in batch (PR 16); scritture in gruppo per contesto (bulkupdate) e per contesto + destinazione (changeState), divisione a metà se rifiutate, ripristino per oggetto, esclusione preventiva degli oggetti bloccati da altri (PR 17) | Richiesta del proprietario: minimizzare le chiamate. |
| Dry Run | Interruttore ricordato con `widget.setValue("dryRun")` | PR 4, PR 11. |
| Lingua | `widget.lang`, tutte le 14 lingue di 3DEXPERIENCE; inglese per le altre. Nomi degli stati identici a quelli della piattaforma (es. IN_WORK in italiano è "In corso", non "In lavorazione") | PR 9; richiesta del proprietario del 19/12/2026 (PR 24): "Non sbagliare i nomi degli stati nelle varie lingue". |
| Lock e Is Latest Revision | Dall’indice 6W, come CE | dsdrw non espone la prenotazione (PR 12). |
| Miniature | Colonna Miniatura dopo Titolo, come in CE: 48×36 da `preview_url` della ricerca 6W, icona grande del tipo se manca o è scaduta; URL non rinnovati in automatico (si rinnovano con Aggiorna) | Richiesta del proprietario del 19/12/2026 (PR 28). Il 19/12/2026 il proprietario ha confermato che non serve rinnovarli. Prima nessuna colonna (PR 10). |
| Colonne fissate e menu delle colonne | Menu del clic destro come CE senza Nascondi colonna e Preferenze tabella; Titolo fissato a sinistra di default; colonne fissate e larghezze ricordate; Adatta colonna misura intestazione e celle visibili (massimo 900px) | Richiesta del proprietario del 19/12/2026 (PR 29) con screenshot di CE in cui quelle due voci erano barrate. |
| Testo nelle celle | Una riga sola, altezza fissa 39px, puntini e valore intero nel tooltip | Richiesta del proprietario del 19/12/2026 (PR 28): "word wrap nelle colonne in modo che non aumentino di altezza". Il watermark andava a capo. |
| Nome | **Smart Lifecycle** (prima "Approval · Maturity Watermark") | Richiesta del proprietario del 19/12/2026 (PR 25). |
| Versione | `AA.MM.GG BUILD` nel titolo del widget e nel `<title>`, BUILD progressivo del giorno a 3 cifre (ora italiana). Ogni nuovo `index.html` consegnato è una nuova versione: `npm run release` aggiunge la voce in `src/changelog.json`; la CI rifiuta un `index.html` cambiato con una versione già presente in `main`. Le versioni fino a 26.12.19 006 sono state ricostruite dalle PR 1–24 (una per PR con codice, data di merge in ora italiana) | Richiesta del proprietario del 19/12/2026 (PR 25): "tieni tu il conto di BUILD". |
| Guida e novità | Pannello al posto della griglia, aperto dai pulsanti Guida e Novità delle versioni; ricerca senza maiuscole né accenti su entrambe, filtro per tipo (miglioramento, correzione, modifica incompatibile) nelle novità. Testi in tutte le 14 lingue (`help` e `changes` in `src/i18n/*.json`); nomi di stati, esiti e comandi presi dall’interfaccia con `[[STATO]]` e `{{testo}}`. Nelle novità solo ciò che conta per l’utente | Richiesta del proprietario del 19/12/2026 (PR 25). |
| 6WTags | Tipo e stato con predicati nativi, il resto con categorie personalizzate | `ds6w:who/ds6w:project` viene rifiutato (PR 11). |

## Storico delle PR

| PR | Contenuto |
| --- | --- |
| 1 | Mostra il motivo restituito dal server quando una chiamata REST è rifiutata. |
| 2 | Legge `results[]` di getNextStates, accetta i nomi di stato dslc, forza NLS inglese. |
| 3 | Interfaccia allineata al design system 3DEXPERIENCE. |
| 4 | Drawing, promote e demote, ordine da OBSOLETE, contesto Owner, Dry Run ricordato, piattaforma corrente. |
| 5 | Rimossa la dichiarazione `widget:preferences` che impediva il caricamento. |
| 6 | Build ES5/ES3 per il compilatore Rhino di 3DDashboard. |
| 7 | Attributi dei Drawing da `dsdrw:EnterpriseAttributes`; piattaforma in grigio. |
| 8 | Ruolo minimo per oggetto e transizione; colonne Space e Ruolo. |
| 9 | Lingua di 3DEXPERIENCE, stile nativo, trascinamento verso altri widget, contesto nelle opzioni. |
| 10 | Tutta la griglia come area di rilascio, colonne ridimensionabili e ordinabili, niente miniature, righe da 39px. |
| 11 | Stili esatti di CE, colonne CE, barra a icone, Dry Run a interruttore, filtro 6WTags. |
| 12 | Icone di CE nella barra; Lock, Is Latest Revision e tipo dall’indice 6W; filtri di tipo; Trova e Cerca. |
| 13 | Tutti i contesti impersonabili nelle opzioni, piattaforma in sola lettura, SVG di riserva più marcati. |
| 14 | Documentazione per gli agenti (`AGENTS.md`, `docs/`), controllo Rhino e CI che verifica build, test e documentazione. |
| 15 | Storico dei rilasci (Revision/Approver/ApprovedDate 01..03) scritto prima del rilascio con scalatura; righe in parallelo (6). |
| 16 | Letture in batch (getNextStates fino a 100, ricerca 6W con OR), caricamento 20 righe alla volta, verifica dalle risposte di PATCH e changeState (4 chiamate per oggetto invece di 6). Collaudata dal proprietario sul tenant: funziona ed è decisamente più veloce. |
| 17 | Esecuzione in batch: bulkupdate per le parti, changeState multiplo, divisione a metà dei gruppi rifiutati, oggetti bloccati da altri esclusi prima di scrivere. Collaudata dal proprietario sul tenant: funziona. |
| 18 | Nuovo scope: solo stato corrente (Contributor/Author/Leader in PRIVATE e IN_WORK, Owner o Administrator in FROZEN e RELEASED, Administrator in OBSOLETE). Watermark `3D`/`2D <stato>`, `ApprovedBy` e `ApprovedDate` sui Physical Product all’approvazione (svuotati tornando in lavorazione), tolto lo storico 01..03; scrittura nello stato che richiede il ruolo più basso, cambio di stato con il ruolo più basso offerto da getNextStates, blocco con motivo se il ruolo manca. |
| 19 | Demote verso PRIVATE, IN_WORK o FROZEN di un Physical Product senza `ApprovedBy`/`ApprovedDate` nella lettura: in uscita da RELEASED od OBSOLETE la riga è bloccata invece di saltare lo svuotamento in silenzio. |
| 20 | `ApprovedBy` e `ApprovedDate` anche sui Drawing (`dsdrw:EnterpriseAttributes`), con le stesse regole dei Physical Product: il proprietario ha aggiunto gli attributi ai Drawing il 19/12/2026. |
| 21 | Documentazione: CAD integration SOLIDWORKS (mappatura, `ea_releaseddate` non formattabile, 3DPlay e note singole), stato delle verifiche dopo le PR 18–20. |
| 22 | Documentazione: 3DPlay non mostra più le note `$PLMPRP` se una nota passa da una custom property collegata a un attributo custom (probabile bug); workaround: note collegate direttamente agli attributi. |
| 23 | Documentazione: offuscamento e minificazione dello script solo per il codice di produzione, su richiesta del proprietario. |
| 24 | Prestazioni dell’interfaccia: ridisegni raggruppati per frame, righe inserite in un colpo solo, payload di trascinamento e formattatori calcolati una volta (488 righe: caricamento da 25,8 s a 0,5 s, Dry Run da 46,6 s a 0,4 s). Corretto il controllo dei glifi WebUX della griglia, che finiva sempre sugli SVG di riserva. Nessun cambio alle chiamate REST. Interfaccia in tutte le 14 lingue di 3DEXPERIENCE (`src/i18n/`), con i nomi degli stati letti sul tenant. |
| 25 | Nome **Smart Lifecycle**; versione `AA.MM.GG BUILD` nel titolo (prima versione numerata: 26.12.19 007); pannello Guida e Novità delle versioni, ricercabile e in 14 lingue; changelog ricostruito dalle PR 1–24; `npm run release` e controllo CI sulla versione. Analisi degli URL delle miniature di CE (nessuna colonna aggiunta). |
| 26 | Trova: Invio seleziona tutte le righe evidenziate e selezionabili; se lo sono già tutte, le deseleziona (prima Invio scorreva alla successiva). Versione 26.12.19 008. Richiesta del proprietario del 19/12/2026. |
| 27 | Selezione delle righe come in CE, separata dalle caselle (clic, Ctrl+clic, Maiusc+clic, azzurro `#d5e8f2` anche sotto il mouse). Le righe selezionate diventano la selezione del dashboard con lo stesso messaggio di Content Explorer (`DS/PADUtils/PADCommandProxy/select` e `DS/ENO/select`), così il pannello ENOVIA - Information mostra l’oggetto selezionato. Versione 26.12.19 009. Richiesta del proprietario del 19/12/2026. |
| 28 | Colonna Miniatura come CE (`thumbnail_2d` nella ricerca 6W, 48×36, icona grande del tipo se manca); celle sempre su una riga con puntini e tooltip (il watermark andava a capo e alzava le righe). Versione 26.12.19 010. Richiesta del proprietario del 19/12/2026. |
| 29 | Menu delle colonne come CE (clic destro): Fissa colonna a sinistra o a destra, Adatta colonna, Adatta tutte le colonne, Cancella ordinamento; Titolo fissato a sinistra di default. Versione 26.12.19 011. Richiesta del proprietario del 19/12/2026. |
| — | **On Premise** (richiesta del proprietario del 21/12/2026, errore *URL 3DSpace Cloud non valida.* su `qas26x-3ddashboard.cappellotto.com`): il widget accettava solo 3DSpace su `*.3dexperience.3ds.com`. Ora un 3DSpace fuori da quel dominio (o con piattaforma `OnPremise`) è On Premise: host e porta liberi in https, 3DSearch da Compass (`serviceName: "3DSearch"`, 10 s) o `/federated` sullo stesso server, icone e miniature dell’indice accettate solo dagli host di 3DSpace/3DSearch o dal loro dominio. Messaggio diventato *URL 3DSpace non valida.* Versione 26.12.21 001. |
| — | **Prova dei servizi esterni** (richiesta del proprietario del 21/12/2026, "aggiungi un pulsante di prova per ognuno dei 2 test"): pulsante con l’icona del collegamento che apre un riquadro con due prove di sola lettura, diretta a httpbin.org (`WAFData.request`, CORS) e via proxy di 3DDashboard a Frankfurter (`WAFData.proxifiedRequest`, cambi BCE). Servizi pubblici proposti per capire quale strada usare verso sistemi aziendali come l’ERP. Versione 26.12.21 002. |

## Domande aperte

- **Demote non elencati nei requisiti originali:** oggi sono ammessi tutti quelli restituiti da getNextStates. Da confermare.
- **Released → In Work (19/12/2026):** il proprietario segnala che il watermark non si aggiorna sul tenant; nel simulatore funziona. In attesa dell’esito o del log della riga (Esporta log) dopo aver caricato l’ultima versione.
- **Da guardare nel dashboard dopo la PR 29** (le miniature della PR 28 funzionano, confermato dal proprietario il 19/12/2026): che le icone di CE compaiano nel menu delle colonne e che le colonne fissate restino ferme scorrendo in orizzontale. Nella demo locale funziona tutto.
- **Approvazione (PR 18 e 20):** da verificare sul tenant che `ApprovedBy` e `ApprovedDate` siano stringhe in `dseno:EnterpriseAttributes` (Physical Product) e `dsdrw:EnterpriseAttributes` (Drawing) e che il PATCH accetti la data `GG/MM/AAAA HH:MM:SS`. Da verificare anche se getNextStates cambia davvero secondo il ruolo.
- **Scritture in batch** (PR 17): funzionano sul tenant (collaudo del 18/12/2026). Resta da documentare con un log reale la forma della risposta di `bulkupdate` e il comportamento con un oggetto rifiutato nel gruppo.
- **Data con ora nel cartiglio 2D:** il formato di `ea_releaseddate` della CAD integration non è modificabile e 3DPlay non ha aggiornato le note `ea_` nel collaudo del 19/12/2026 (dettagli in `docs/tenant-3dexperience.md` → CAD integration SOLIDWORKS). Soluzione adottata: `ApprovedDate` scritto dal widget anche sui Drawing (PR 20).
- **On Premise (21/12/2026):** da verificare sull’ambiente QAS del proprietario: release e FD (servono dseng, dsdrw e dslc con `bulkupdate`), URL di 3DSearch restituito da Compass, chiavi `dseno:`/`dsdrw:EnterpriseAttributes` e nomi DB `MaturityWatermark`, `ApprovedBy`, `ApprovedDate` (On Premise gli attributi possono venire da TXO/Specialization con nomi diversi), ruoli e policy.
- Le verifiche sul tenant ancora da fare sono elencate in fondo a `docs/tenant-3dexperience.md`.
