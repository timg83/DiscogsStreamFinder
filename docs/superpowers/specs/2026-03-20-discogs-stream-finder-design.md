# DiscogsStreamFinder — Design Spec

**Datum:** 2026-03-20
**Status:** Goedgekeurd

---

## Overzicht

Een browser-extension voor Chromium, Edge en Firefox die werkt op Discogs-pagina's met listings. De extension zoekt op basis van artiest en titel van elk artikel naar het bijbehorende album op Spotify. Als een match gevonden wordt, toont de extension een klikbare pill-knop inline naast de listing-rij. Als er geen match is, toont de extension niets.

---

## Scope

- Werkt op alle Discogs-pagina's met listings:
  - Seller-profielpagina's (`discogs.com/seller/*/profile`)
  - Marketplace-lijstpagina's (`discogs.com/sell/list`)
  - Release-pagina's en andere pagina's met listings
- Initiële streaming provider: Spotify
- Architectuur is uitbreidbaar naar extra providers (bijv. Apple Music, Tidal)

---

## UI

- **Gevonden:** een groen pill-knopje met Spotify-icoon + "Play" tekst, inline naast elke listing-rij
- **Niet gevonden:** niets tonen
- **Klik op knop:** opent het Spotify-album in een nieuw browsertabblad (web player)
- **Extension popup:** minimale UI — inlogstatus, "Verbind met Spotify"-knop, "Uitloggen"-knop

---

## Architectuur

Manifest V3 WebExtension met vier lagen:

### 1. Content Script — `content/discogs-injector.js`

- Draait op alle `discogs.com`-pagina's
- Gebruikt `MutationObserver` voor dynamisch geladen listings (infinite scroll, paginering)
- Extraheert `{ artist, title }` per listing-rij via DOM-selectors (zie DOM-selectors sectie)
- Stuurt zoekverzoeken via `chrome.runtime.sendMessage` naar de service worker
- **Throttling:** verzoeken worden gebatcht in een wachtrij met max 3 gelijktijdige Spotify-verzoeken; nieuwe rijen worden sequentieel verwerkt om API-rate limits te vermijden
- Injecteert pill-knop bij positief antwoord; doet niets bij geen resultaat
- Verstoort de Discogs-pagina nooit met foutmeldingen (altijd stil falen)

**Pill-knop injectie:**
- De knop wordt toegevoegd **na** de prijskolom (laatste `<td>` of equivalent in de listing-rij)
- Stijlen zijn volledig via een scoped CSS-klasse met namespace-prefix (`dsf-pill`) om conflicten met Discogs-CSS te vermijden
- Geen shadow DOM (overkill voor één knop)

### 2. Service Worker — `background.js`

- Ontvangt zoekverzoeken van het content script
- Controleert eerst de persistente cache (`chrome.storage.local`)
- Bij cache-miss: roept de actieve provider aan (`providers/spotify.js`)
- Slaat alle resultaten op in cache, inclusief "not_found" entries (voorkomt herhaalde lege zoekopdrachten)
- Beheert OAuth tokens: opslaan, automatisch verversen bij verlopen token
- Bij authenticatiefout: stuurt `not_authenticated` terug

### 3. Popup — `popup/popup.html` + `popup/popup.js`

- Toont inlogstatus van de gebruiker
- "Verbind met Spotify"-knop (start OAuth PKCE flow)
- "Uitloggen"-knop (verwijdert alle opgeslagen tokens en cache)
- Uitbreidbaar voor toekomstige provider-instellingen

### 4. Spotify Provider — `providers/spotify.js`

- Bevat alle Spotify-specifieke logica
- OAuth PKCE flow (zie OAuth sectie)
- Zoekstrategie: eerst exact (`artist:{artist} album:{title}`), bij geen resultaat fuzzy (`{artist} {title}`)
- Resultaatparsing en album-URL constructie (`https://open.spotify.com/album/...`)
- Exporteert de standaard provider-interface (zie Provider Interface sectie)

---

## manifest.json

De extension gebruikt **één manifest** voor alle browsers. Aanpassingen per browser worden via feature detection in de code afgehandeld.

```json
{
  "manifest_version": 3,
  "name": "DiscogsStreamFinder",
  "version": "1.0.0",
  "description": "Vindt Spotify-albums voor Discogs-listings",
  "permissions": ["storage", "identity"],
  "host_permissions": [
    "https://www.discogs.com/*",
    "https://discogs.com/*",
    "https://api.spotify.com/*",
    "https://accounts.spotify.com/*"
  ],
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "content_scripts": [
    {
      "matches": [
        "https://www.discogs.com/*",
        "https://discogs.com/*"
      ],
      "js": ["content/discogs-injector.js"]
    }
  ],
  "action": {
    "default_popup": "popup/popup.html"
  },
  "web_accessible_resources": [
    {
      "resources": ["oauth-callback.html"],
      "matches": ["https://accounts.spotify.com/*"]
    }
  ],
  "browser_specific_settings": {
    "gecko": {
      "id": "discogs-stream-finder@example.com",
      "strict_min_version": "109.0"
    }
  }
}
```

**Noot over `"identity"`-permissie en Firefox:** Firefox ondersteunt `browser.identity` niet en zal deze permissie negeren zonder fout bij normale gebruik. AMO-validatie accepteert onbekende permissies. De permissie is functioneel alleen actief in Chrome/Edge. De Firefox OAuth-flow gebruikt `browser.tabs` in plaats van `browser.identity` (zie OAuth sectie).

---

## OAuth PKCE Flow

### Chrome / Edge
- Gebruikt `chrome.identity.launchWebAuthFlow`
- `redirect_uri`: `https://<extension-id>.chromiumapp.org/` (automatisch gegenereerd door Chrome)
- De `client_id` wordt opgeslagen als constante in `providers/spotify.js` (ingesteld bij registratie van de Spotify Developer App)
- Flow: PKCE code verifier/challenge genereren → redirect naar Spotify authorization → authorization code opvangen → inwisselen voor access + refresh token → opslaan in `chrome.storage.local`

### Firefox
- `chrome.identity.launchWebAuthFlow` is niet beschikbaar in Firefox
- Firefox-strategie:
  1. `redirect_uri` = `moz-extension://<extension-id>/oauth-callback.html` (extension-interne pagina)
  2. Service worker opent de Spotify authorization URL in een nieuw tabblad via `browser.tabs.create`
  3. `oauth-callback.html` leest de authorization code uit `window.location.search` en stuurt die via `browser.runtime.sendMessage` naar de service worker
  4. Service worker sluit het auth-tabblad via `browser.tabs.remove` en wisselt de code in voor tokens
- De `webextension-polyfill` verzorgt de `browser.*` namespace-mapping voor alle andere API's; OAuth wordt apart afgehandeld per browser via feature detection: `if (typeof chrome !== 'undefined' && chrome.identity)` voor Chromium, anders de Firefox tab-flow

### Token opslag (`chrome.storage.local`)
```json
{
  "spotify_access_token": "...",
  "spotify_refresh_token": "...",
  "spotify_token_expiry": 1234567890
}
```
- Tokens worden opgeslagen in browser storage (gesandboxed per extension)
- Bij uitloggen worden access token, refresh token en expiry verwijderd

---

## Provider Interface

Elke provider implementeert de volgende interface:

```typescript
interface StreamProvider {
  // Naam van de provider
  name: string;

  // Controleert of de gebruiker geauthenticeerd is
  isAuthenticated(): Promise<boolean>;

  // Start de OAuth login flow
  login(): Promise<void>;

  // Verwijdert alle opgeslagen tokens
  logout(): Promise<void>;

  // Zoekt naar een album
  // Geeft { found: true, url: string } of { found: false, url: null } terug
  search(artist: string, title: string): Promise<{ found: boolean; url: string | null }>;
}
```

**Provider registratie:** de service worker importeert providers via een registry-object:
```javascript
import spotify from './providers/spotify.js';
const providers = { spotify };
const activeProvider = providers['spotify']; // uitbreidbaar naar meerdere providers
```

---

## DOM-selectors

Discogs-listings gebruiken verschillende HTML-structuren afhankelijk van de paginatype. De selector-logica werkt met een prioriteitslijst van fallbacks:

**Artiest:**
1. `.item_description_title a` (marketplace)
2. `.seller_info .artist` (seller profiel)
3. `[data-artist]` attribuut

**Titel:**
1. `.item_description_title` (tekst na artiest-link)
2. `.seller_info .title`
3. `[data-title]` attribuut

**Listing-rij container:**
1. `tr.shortcut_navigable` (tabel-layout)
2. `.item_description` (div-layout)

**Opmerking:** deze selectors worden bevestigd en aangevuld tijdens implementatie via inspectie van de actuele Discogs-DOM. Ze worden bijgehouden in `content/selectors.js` als apart configuratiebestand voor eenvoudig onderhoud bij DOM-wijzigingen door Discogs.

---

## Cache

**Sleutel-normalisatie:**
```javascript
function cacheKey(artist, title) {
  return 'cache:' + (artist + '|||' + title).toLowerCase().trim();
}
```
- Altijd lowercase
- Gecombineerd met `|||` als scheidingsteken (onwaarschijnlijk in titels)
- Leading/trailing whitespace verwijderd
- Meerdere artiesten worden samengevoegd zoals ze uit de DOM komen

**Cache-structuur (`chrome.storage.local`):**
```json
{
  "cache:artist|||title": {
    "url": "https://open.spotify.com/album/xxx",
    "timestamp": 1234567890
  },
  "cache:artist|||not found title": {
    "url": null,
    "timestamp": 1234567890
  }
}
```

**Cache-verlooplogica (service worker):**
Bij elke cache-hit wordt de timestamp gecontroleerd:
```javascript
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dagen
const isExpired = (Date.now() - entry.timestamp) > CACHE_TTL_MS;
if (isExpired) { /* behandel als cache-miss, verwijder entry */ }
```
Verlopen entries worden als cache-miss behandeld en direct verwijderd bij ophalen.

**Cache-grootte beheer:**
`chrome.storage.local` heeft een standaard limiet van 10 MB. Bij het opslaan van een nieuwe entry wordt gecontroleerd of de opslag meer dan 80% vol is. Zo ja, worden de 20% oudste entries (op basis van timestamp) verwijderd vóór de nieuwe entry wordt opgeslagen. Dit voorkomt dat de limiet bereikt wordt.

---

## Data Flow

```
Gebruiker opent Discogs-pagina
        |
        v
Content Script detecteert listing-rijen (MutationObserver)
        |
        |-- Per rij: extraheer { artist, title }
        |   Voeg toe aan verwerkingswachtrij (max 3 gelijktijdig)
        |
        v
Service Worker ontvangt zoekverzoek
        |
        |-- Cache hit? --> geef gecachte URL terug
        |
        |-- Cache miss + niet ingelogd? --> stuur "not_authenticated" terug
        |
        +-- Cache miss + ingelogd:
                |
                v
        Provider.search(artist, title)
                |
        Spotify API: exacte zoekopdracht
        "artist:{artist} album:{title}"
                |
                |-- Resultaat gevonden? --> cache + geef album-URL terug
                |
                +-- Geen resultaat:
                        |
                        v
                Spotify API: fuzzy zoekopdracht
                "{artist} {title}"
                        |
                        |-- Resultaat gevonden? --> cache + geef album-URL terug
                        |
                        +-- Nog steeds niets? --> cache "not_found" + geen knop
        |
        v
Content Script ontvangt URL
        |
        |-- URL aanwezig --> injecteer pill-knop na prijskolom in rij
        |
        +-- Geen URL --> niets tonen
```

---

## Error Handling

**OAuth / authenticatie**
- Token verlopen → automatisch vernieuwen via refresh token
- Refresh mislukt → stuur `not_authenticated`, geen knoppen tonen, popup toont "Opnieuw verbinden"-knop
- Niet ingelogd → zelfde gedrag

**Spotify API fouten**
- `429 Too Many Requests` → exponential backoff, max 3 pogingen, daarna 60 seconden pauzeren; gecombineerd met de content script throttling om 429's zoveel mogelijk te vermijden
- `401 Unauthorized` → token vernieuwen en 1x opnieuw proberen
- `5xx Server Error` → stille mislukking, niet cachen
- Netwerk onbereikbaar → stille mislukking, niet cachen

**DOM-parsing**
- Wisselende Discogs DOM-structuur → fallback-selectors in `content/selectors.js`
- Listing zonder artiest of titel → overslaan

**Principe:** de extension faalt altijd stil. Geen foutmeldingen die de Discogs-pagina verstoren.

---

## Privacy & Security

- De extension stuurt **geen gebruikersdata naar eigen servers** — alles verloopt direct tussen browser en Spotify API
- OAuth tokens worden opgeslagen in `chrome.storage.local` (gesandboxed per extension, niet toegankelijk voor andere extensions of websites)
- De extension leest alleen de tekst van Discogs-listings (artiest/titel); geen persoonlijke data, geen cookies, geen browse-geschiedenis
- Bij uitloggen worden access token, refresh token en de volledige cache verwijderd
- De Spotify `client_id` is een publieke identifier (geen geheim) en kan veilig in de broncode staan
- Content Security Policy: de extension gebruikt geen dynamische code-uitvoering (Manifest V3 compliant)

---

## Testing

### Unit tests (Jest)
- `providers/spotify.js`: zoeklogica, exact → fuzzy fallback, resultaatparsing, URL-constructie
- Cache-logica: hit/miss, verloop na 30 dagen, "not_found" opslaan, sleutel-normalisatie
- DOM-selector helpers: artiest/titel extractie uit Discogs HTML-fragmenten
- Throttling/wachtrij logica: max 3 gelijktijdige verzoeken

### Integratie tests
- Gemockte Spotify API responses → volledige flow van zoekverzoek tot pill-injectie
- OAuth PKCE flow met gemockte `chrome.identity` API

### Handmatige test checklist
- [ ] Seller-profielpagina: knoppen verschijnen correct
- [ ] Marketplace-lijstpagina: knoppen verschijnen correct
- [ ] Release-pagina's: knoppen verschijnen correct
- [ ] Infinite scroll / paginering: nieuwe rijen krijgen ook knoppen
- [ ] Niet ingelogd: geen knoppen, popup toont login
- [ ] Knop klikken: opent correct Spotify-album in nieuw tabblad
- [ ] Pagina met 50+ listings: geen rate limit errors, knoppen verschijnen geleidelijk
- [ ] Chrome: werkt correct
- [ ] Edge: werkt correct
- [ ] Firefox: werkt correct (via Firefox OAuth-flow + `webextension-polyfill`)

---

## Browsercompatibiliteit

- **Chrome / Edge:** Manifest V3, `chrome.identity.launchWebAuthFlow` voor OAuth
- **Firefox:** Manifest V3 met `browser_specific_settings` in manifest; eigen OAuth redirect-flow via `browser.tabs`; `webextension-polyfill` voor overige API's
- Één codebase voor alle drie browsers met feature detection voor OAuth

---

## Packaging & Distributie

- **Modules:** de service worker is gedeclareerd als ES module (`"type": "module"` in manifest). Alle bestanden gebruiken ES module `import`/`export` syntax. `importScripts()` wordt **niet** gebruikt (incompatibel met ES module service workers).
- **Build:** een `build.sh` / `build.ps1` script zipt de extension-bestanden voor store-indiening
- **Chrome Web Store:** zip uploaden via Chrome Developer Dashboard
- **Firefox Add-ons (AMO):** zip uploaden via Firefox Add-on Developer Hub
- **Edge Add-ons:** Chrome-versie werkt zonder aanpassingen in de Microsoft Edge Add-ons store
- **Versienummering:** semantisch versioned (`MAJOR.MINOR.PATCH`) in `manifest.json`

---

## Bestandsstructuur

```
DiscogsStreamFinder/
├── manifest.json
├── background.js                  # Service Worker
├── content/
│   ├── discogs-injector.js        # Content Script
│   └── selectors.js               # DOM-selector configuratie
├── popup/
│   ├── popup.html
│   └── popup.js
├── providers/
│   └── spotify.js                 # Spotify provider
├── oauth-callback.html            # Firefox OAuth redirect pagina
├── icons/
│   ├── icon-16.png
│   ├── icon-48.png
│   └── icon-128.png
├── tests/
│   ├── spotify.test.js
│   ├── cache.test.js
│   ├── dom-selectors.test.js
│   └── throttle.test.js
├── package.json                   # Jest + webextension-polyfill
└── docs/
    └── superpowers/
        └── specs/
            └── 2026-03-20-discogs-stream-finder-design.md
```

---

## Toekomstige uitbreidingen

- Extra streaming providers toevoegen via nieuwe bestanden in `providers/` die de provider-interface implementeren
- Provider-selectie in de popup-UI
- Instelbare cache-duur
- Ondersteuning voor tracknummer-links naast album-links
