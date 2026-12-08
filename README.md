# Dashboard progetto: estensione per Trimble Connect

Estensione di progetto (Extension App) per Trimble Connect for Browser. Mostra:

- spazio occupato dal progetto (totale e per tipo di file)
- MB caricati al giorno nel periodo scelto (7 / 30 / 90 giorni)
- attività giornaliere del progetto e utenti attivi
- chi carica di più e i file più pesanti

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
- **Spazio occupato**: oggi è la somma delle dimensioni dell'ultima versione di ogni file. Le versioni precedenti non sono contate: se il progetto espone un campo di occupazione (es. `footprint` su `GET /projects/{id}`, oppure `GET /projects/{id}/metrics`) va usato quello.
- **"Caricati nel periodo"**: conta i file la cui ultima versione cade nel periodo. Per contare ogni singolo caricamento (anche le revisioni) si possono usare le attività di tipo file aggiunto/aggiornato.

## Idee per i passi successivi

- Filtro per cartella e per utente
- Esportazione CSV dei dati
- Crescita cumulativa dello spazio nel tempo
- Versione multi-progetto (vista per account) con app Server-to-Server e un piccolo backend che salva lo storico ogni notte
