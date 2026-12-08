# Dashboard progetto: estensione per Trimble Connect

Estensione di progetto (Extension App) per Trimble Connect for Browser. Mostra:

- spazio occupato dal progetto contando tutte le versioni, e quanto pesano le versioni precedenti
- MB caricati al giorno (ogni nuova versione è un caricamento) e crescita dello spazio nel tempo
- attività giornaliere, attività per tipo e utenti attivi
- spazio per tipo di file e per cartella
- chi carica di più e i file più pesanti, con numero di versioni
- filtri per periodo (7 giorni – 12 mesi), cartella e utente; clic su una cartella o su un utente per filtrare
- esportazione CSV dell'elenco file (separatore `;`, si apre direttamente in Excel)

Stack: TypeScript + Vite, Chart.js, `trimble-connect-workspace-api`. Nessun backend: è un sito statico che gira nell'iframe di Connect e chiama la Core API con il token dell'utente.

## Sviluppo in locale

```bash
npm install
npm run dev        # http://localhost:5173, modalità demo con dati di esempio
npm run build      # genera dist/ da pubblicare
```

Fuori da Trimble Connect la pagina usa i dati finti di `src/mock.ts`. Dentro Connect si collega da sola.

## Messa in funzione

1. **Developer Console** (https://console.developer.trimble.com/home/applications): Create App → prodotto API *Trimble Connect* → tipo *Extension App*. Annotare Client ID.
2. **Hosting HTTPS**: pubblicare il contenuto di `dist/` (GitHub Pages, Netlify, Azure Static Web Apps, un vostro server…).
3. **Manifest**: in `public/manifest.json` sostituire `https://TUO-HOST/tc-dashboard/` con l'indirizzo reale, rifare la build e ripubblicare.
4. **Installazione nel progetto** (serve essere amministratori del progetto): Trimble Connect for Browser → progetto → Impostazioni → *Apps & Capabilities* → *+ Add Custom* → incollare l'URL di `manifest.json`.
5. Aprire la voce *Dashboard* nel menu a sinistra e dare il consenso all'uso del token.

## Struttura

| File | Cosa fa |
|---|---|
| `src/tc.ts` | collegamento Workspace API: menu, consenso, token (`extension.accessToken`), dati del progetto |
| `src/api.ts` | client REST Core API 2.0: progetto, visita ricorsiva delle cartelle, attività paginate (`lastId`) |
| `src/metrics.ts` | calcolo di KPI e serie giornaliere |
| `src/main.ts` | grafici e tabelle |
| `src/mock.ts` | dati di esempio per la modalità demo |

## Da verificare sul primo progetto reale

Alcuni dettagli non sono documentati nelle pagine pubbliche lette finora; il codice li gestisce in modo difensivo ma vanno confermati:

- **URL base EU**: usato `https://app21.connect.trimble.com/tc/api/2.0` (Core API 2.0). La nuova Core v2 sta su `https://eu.api.trimble.com/connect/v2` con modifiche non compatibili; se conviene passare lì basta impostare `VITE_TC_API_BASE` e adattare i percorsi. Valore di `project.location` per i progetti EU (atteso `europe`).
- **CORS**: che la Core API accetti chiamate dal dominio dove ospitiamo l'estensione. Se no, serve un piccolo proxy.
- **Campi dei file**: `size`, `createdOn`, `modifiedOn`, `createdBy`, `modifiedBy` in `GET /folders/{id}/items`.
- **Attività**: struttura di `GET /activities?projectId=…` (campo data e utente) e pagine da 25.
- **Versioni**: `GET /files/{id}/versions` (campi `size` e data per ogni versione). Se il campo `revision` dei file è presente, i file con una sola versione non vengono interrogati. Se la lettura fallisce, per quel file si conta solo l'ultima versione.
- **Spazio occupato**: somma di tutte le versioni. Confrontarlo con il dato di occupazione mostrato da Trimble Connect, se disponibile (es. `footprint` su `GET /projects/{id}`).
- **Tipi di attività**: i codici reali di `action` e `objectType` vengono tradotti in categorie leggibili in `src/metrics.ts` (`ACTION_LABELS`); i codici non riconosciuti compaiono così come sono.

## Idee per i passi successivi

- Issue/Topic BCF e To-do: aperte, chiuse, in ritardo, per assegnatario
- Membri del progetto inattivi da tempo
- Versione multi-progetto (vista per account) con app Server-to-Server e un piccolo backend che salva lo storico ogni notte

---

# Cronoprogramma dal modello (estensione del visualizzatore 3D)

Prototipo in `cronoprogramma/` e `src/crono/`. Legge gli oggetti del modello caricato nel visualizzatore 3D e genera una **bozza** di cronoprogramma:

1. classe IFC → lavorazione (`src/crono/rules.ts`), muri portanti distinti con `LoadBearing`
2. piano di appartenenza (IfcBuildingStorey) e quantità IFC (volumi, aree, lunghezze); se mancano, stima dall'ingombro
3. un'attività per piano × lavorazione; sequenza: fondazioni → per ogni piano solaio → pilastri/setti → travi; murature, serramenti, impianti e finiture sotto il solaio superiore; la stessa squadra sale di piano in piano
4. durata = quantità ÷ (produttività × squadre), giorni lavorativi lun–ven; percorso critico
5. Gantt, simulazione 4D nel modello, esportazione CSV (Excel) e XML (MS Project)

Installazione: visualizzatore 3D del progetto → Impostazioni → Estensioni → aggiungi l'URL
`https://andreasitech.github.io/tc-dashboard/cronoprogramma/manifest.json`

Limiti del prototipo: niente festività né calendario cantiere; regole di sequenza fisse (modificabili nel codice); produttività salvate solo nel browser.
