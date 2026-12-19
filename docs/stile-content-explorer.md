# Stile: copia rigorosa di ENOVIA Content Explorer

Il proprietario vuole che il widget sia **identico a Content Explorer (CE)**: stessi colori, misure, nomi delle colonne, etichette degli stati e icone. Non inventare nulla. Se un dettaglio non è presente in CE, non aggiungerlo; nel dubbio misura CE oppure chiedi uno screenshot. I valori sotto sono stati misurati sugli stili calcolati di CE (WebUX DataGridView) sul tenant di staging.

## Griglia

| Elemento | Valore |
| --- | --- |
| Font | Arial 12px, testo `#3d3d3d` |
| Intestazione | 38px totali (37px + bordo inferiore 1px `#b4b6ba`), sfondo `#f1f1f1`, separatori verticali `#b4b6ba`, testo allineato a sinistra, rientro 7px, peso normale |
| Righe | 39px (38px + bordo inferiore 1px `#e2e4e3`), testo 12px/36px centrato in altezza, rientro 7px, nessun separatore verticale |
| Righe alterne | bianco / `#f4f5f6` |
| Riga con la casella spuntata | `#d1d4d4` |
| Riga selezionata con clic (come la selezione di CE) | `#d5e8f2`, misurato su uno screenshot di CE del 19/12/2026; resta anche con il mouse sopra |
| Hover | `#e2e4e3` (valore presunto, non misurato) |
| Revisione | testo blu link `#368ec4` |
| Area di rilascio | tutta la griglia: bordo blu, contenuto sbiadito, "+ Aggiungi" al centro |

## Colonne (nomi, ordine e larghezze come in CE)

Selezione · Title (Titolo) 155 · Thumbnail (Miniatura) 100 · Revision (Revisione) 73 · Is Latest Revision (È l’ultima revisione) 100 · Lock (Blocco) 58 · Maturity State (Stato di maturità) 100 · Modification Date (Data di modifica) 100 · Collaborative Space (Spazio collaborativo) 105. Seguono le colonne del widget: Ruolo per l’operazione 150, Destinazione, Watermark, Esito.

- Le colonne si possono ridimensionare (la maniglia è sul bordo destro dell’intestazione, `right:0`) e ordinare con un clic.
- Menu del clic destro sull’intestazione come CE (`wux-menu`, misurato il 19/12/2026): sfondo bianco, ombra `0 1px 2px #b4b6ba`, voci da 24px, Arial 12px `#3d3d3d`, colonna icone da 44px con icone 22px, voce sotto il mouse `#f1f1f1`, separatore 1px `#e2e4e3` dopo Fissa colonna; sottomenu a scelta singola con la voce corrente `#f4f5f6` (il widget aggiunge una barra blu a sinistra, come nello screenshot del proprietario). Icone `{space}/webapps/IPClassifyUXUtil/assets/icons/22/`: `I_CommonIcon_Pin_22.png`, `fit_column_size.png`, `fit_all_columns_size.png`, `I_CommonIcon_ClearView_22.png` (SVG se non si caricano). Voci di CE non riprese su richiesta del proprietario: Nascondi colonna, Preferenze tabella.
- Testi del menu presi dai file NLS di CE in tutte le lingue: `{space}/webapps/DataGridView/assets/nls/translation_<lingua>.json` (`ContextualMenuBuilder.PinMenu`, `PinLeft`, `PinRight`, `NoPin`, `SizeToFit`, `SizeAllToFit`) e `FolderEditor/assets/nls/FolderEditor_<lingua>.json` (`CMDClearSort`). Il portoghese non c’è sul tenant: tradotto a mano.
- Colonne fissate con `position:sticky`; linea `#b4b6ba` di 1px sul bordo interno dell’ultima colonna fissata a sinistra e della prima fissata a destra.
- Colonna Miniatura come in CE (PR 28, misurata il 19/12/2026): immagine 48×36 (l’originale è 144×108) a 1px dal bordo sinistro e superiore della cella, colonna da 100px, righe sempre da 39px. Non si ordina. URL da `preview_url` della ricerca 6W; se manca o non si carica (URL scaduto dopo circa 2 ore), icona grande del tipo `{space}/snresources/images/icons/large/I_VPMNavProduct108x144.png`, `I_3DPart108x144.png` o `I_VPMNavDrawing108x144.png`. Dettagli in `docs/tenant-3dexperience.md` → "Miniature".
- Testo su una riga in tutte le celle (`white-space:nowrap`, puntini con `text-overflow:ellipsis`) e valore intero nel tooltip di ogni cella. Prima della PR 28 il watermark usava `white-space:pre-wrap` e con la colonna stretta andava a capo, alzando la riga fino a 145px; ora `white-space:pre`.
- La colonna Titolo mostra l’icona del tipo da `type_icon_url` dell’indice 6W. In alternativa usa `{space}/snresources/images/icons/small/I_VPMNavProduct.png`, `I_3DPart.png` o `I_VPMNavDrawing.png`.

## Badge di maturità

Altezza 20px, rientro `1px 3px`, raggio 4px, 12px peso normale, testo bianco.

| Stato | Etichetta en / it | Colore |
| --- | --- | --- |
| PRIVATE | Draft / Bozza | `#9b2c98` |
| IN_WORK | In Work / In corso | `#007da3` |
| FROZEN | Frozen / Congelato | `#757575` |
| RELEASED | Released / Rilasciato | `#018308` |
| OBSOLETE | Obsolete / Obsoleto | sfondo bianco, testo nero |

## Is Latest Revision e Lock

- Glifi WebUX (font DSFontIcon) da `{space}/webapps/Core/wux-3ds-fonticons.css`: `wux-ui-3ds-check` (spunta) e `wux-ui-3ds-key` (oggetto bloccato) in verde `#57b847`, `wux-ui-3ds-lock-open` (libero) in grigio `#b4b6ba`, in un riquadro da 22px.
- Il tooltip di Lock mostra chi ha bloccato l’oggetto.
- Se il font non si carica, compaiono gli SVG di riserva (tratto marcato, PR 13). Fino alla PR 24 la griglia mostrava sempre gli SVG, anche con il font caricato: il controllo del glifo avveniva su righe non ancora nel documento.

## Barra comandi (in alto a destra, icone 22px di CE)

| Comando | Icona |
| --- | --- |
| Cambia stato | `{space}/webapps/IPClassifyUXUtil/assets/icons/22/I_Lifecycle22.png` |
| Esporta log | `…/IPClassifyUXUtil/assets/icons/22/I_CommonIcon_Export_22.png` |
| Svuota | `…/IPClassifyUXUtil/assets/icons/22/I_CommonIcon_DeleteRecoverable_22.png` |
| Trova (evidenzia; Invio seleziona le righe trovate, un altro Invio le deseleziona) | `…/IPClassifyUXUtil/assets/icons/22/I_CommonIcon_Find_22.png` |
| Cerca (filtra le righe) | `…/IPClassifyUXUtil/assets/icons/22/I_CommonIcon_Search_22.png` |
| Novità delle versioni (PR 25) | `{space}/webapps/ContentExplorer/assets/icons/22/I_CommonIcon_Clock_22.png` (icona Recent di CE) |
| Guida (PR 25) | glifo WebUX `wux-ui-3ds-help` (CE non ha un’icona Guida a 22px: `I_CommonIcon_Help_22.png` non esiste; esiste `I_CommonIcon_Information_22.png`) |
| Filtro assiemi / parti / tavole | `{space}/webapps/ContentExplorer/assets/icons/22/I_ProductFilter_22.png`, `I_PartFilter_22.png`, `I_DrawingFilter_22.png` |

- Dry Run è un interruttore a forma di occhio: premuto significa nessuna scrittura.
- Aggiorna non è nella barra ma nel menu del widget (`onRefresh`), come per i widget cloud.
- Il numero di oggetti selezionati compare nel titolo del widget.
- Gli strumenti hanno hover `#e2e4e3` senza bordo.
