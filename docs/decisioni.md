# Decisioni, preferenze del proprietario e storico

## Come lavora il proprietario (Davide, `Cent79`)

- Scrive in italiano e vuole risposte brevi in italiano. Prova il widget caricandolo sul tenant di staging e manda screenshot, spesso con CE a destra per il confronto.
- Per lo stile vuole una copia **rigorosa** di Content Explorer: "Non inventarti nulla. Attieniti a quanto già presente in Content Explorer."
- Unisce le PR solo scrivendo "unisci" o "fai il merge". Dopo il merge il clone locale va allineato (vedi `docs/workflow.md`).
- Nessuna scrittura sul tenant da parte dell’agente senza il suo consenso.

## Decisioni di progetto

| Tema | Decisione | Motivo |
| --- | --- | --- |
| Forma di consegna | Un solo `index.html` come Additional App, Internal Storage | Niente hosting né backend. |
| Linguaggio | Sorgente moderno, build ES3 con Babel e verifica acorn | 3DDashboard compila con Rhino 1.7R3. |
| Piattaforma | Sempre quella corrente del dashboard, preferenza in sola lettura | Richiesta del proprietario (PR 4, PR 13). |
| Contesto | Nelle opzioni del widget, non nell’interfaccia. Si possono scegliere tutti i contesti impersonabili. In esecuzione il ruolo si adatta per ogni oggetto al minimo richiesto | PR 9 e PR 13. |
| Ruolo minimo | Ruolo corrente in uscita da PRIVATE, IN_WORK, FROZEN; Owner in uscita da RELEASED e OBSOLETE | PR 8. Solo l’Owner modifica l’attributo in quegli stati. |
| Watermark | Nome tecnico dello stato; RELEASED scrive `""` | Requisito iniziale. |
| Ordine delle scritture | PATCH poi changeState, tranne da OBSOLETE dove è changeState poi PATCH | Da OBSOLETE l’attributo non è modificabile prima del cambio (PR 4). |
| Ripristino | Solo dopo un rifiuto HTTP esplicito e con dati identici; mai dopo timeout, 5xx o dubbi | Sicurezza dei dati. |
| Storico dei rilasci | Solo promote verso RELEASED dei Physical Product, nello stesso PATCH del watermark; scala se Revision01 ≠ revisione corrente; Approver = nome e cognome | Richiesta del proprietario (PR 15), un solo PATCH per la velocità. |
| Velocità | Fino a 6 righe in parallelo, letture indipendenti in parallelo | Richiesta del proprietario (PR 15). |
| Batch | Letture in batch (PR 16); scritture in gruppo per contesto (bulkupdate) e per contesto + destinazione (changeState), divisione a metà se rifiutate, ripristino per oggetto, esclusione preventiva degli oggetti bloccati da altri (PR 17) | Richiesta del proprietario: minimizzare le chiamate. |
| Dry Run | Interruttore ricordato con `widget.setValue("dryRun")` | PR 4, PR 11. |
| Lingua | `widget.lang`: italiano se `it`, inglese altrimenti | PR 9. |
| Lock e Is Latest Revision | Dall’indice 6W, come CE | dsdrw non espone la prenotazione (PR 12). |
| Miniature | Nessuna | CE usa URL DOS firmati senza un’API pubblica (PR 10). |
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

## Domande aperte

- **Retrocessione da RELEASED a FROZEN:** con la regola attuale richiede l’Owner, perché si esce da RELEASED. Il proprietario non ha confermato se è l’interpretazione voluta.
- **Demote non elencati nei requisiti originali:** oggi sono ammessi tutti quelli restituiti da getNextStates. Da confermare.
- **Storico dei rilasci:** il formato e il fuso orario di `ApprovedDate01` accettati dal PATCH non sono verificati; i Drawing restano esclusi finché non hanno gli attributi; da OBSOLETE → RELEASED (demote) lo storico non si scrive.
- **Scritture in batch** (PR 17): funzionano sul tenant (collaudo del 18/12/2026). Resta da documentare con un log reale la forma della risposta di `bulkupdate` e il comportamento con un oggetto rifiutato nel gruppo.
- Le verifiche sul tenant ancora da fare sono elencate in fondo a `docs/tenant-3dexperience.md`.
