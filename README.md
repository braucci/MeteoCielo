# Cielo di Biagio Raucci — Il meteo, in un paesaggio

Webapp meteo in italiano di Biagio Raucci, con un paesaggio animato in pixel art disegnato proceduralmente, senza immagini esterne o dipendenze JavaScript.

**Apri l’app:** [Cielo di Biagio Raucci](https://braucci.github.io/MeteoCielo/)

## Avvio locale su Linux

Con Python 3 già installato, dalla cartella del progetto:

```bash
python3 -m http.server 8000
```

Aprire `http://localhost:8000`. Serve una connessione a Internet per recuperare le previsioni. Aprire il file HTML direttamente tramite `file://` non è supportato, poiché l’app usa moduli ES.

## Funzioni

- Località iniziale Frattaminore; ricerca globale, località recenti e scelta persistente nel browser.
- Geolocalizzazione solo su comando esplicito, con permesso del browser e contesto sicuro (HTTPS o localhost).
- Oggi e domani, selezione di un’ora tramite grafico, tasti freccia o schede; riproduzione automatica della giornata.
- Temperature attuali e orarie, percepita, probabilità di precipitazioni, vento, umidità, minima e massima, alba e tramonto.
- Paesaggio con luce, nuvole, pioggia, neve e temporali in funzione della previsione; animazioni sospese con pagina nascosta, pausa manuale o preferenza di movimento ridotto.
- Tempi Unix e formattazione nel fuso della località; giornate da 23/24/25 ore e assenza di eventi solari gestite.
- Dati memorizzati per 10 minuti; eventuale recupero esplicito di previsioni precedenti fino a 6 ore in caso di rete assente. I dati precedenti sono indicati nell’interfaccia. Nessun dato dimostrativo viene presentato come reale.

## Struttura

- `index.html`: interfaccia e contenuto accessibile.
- `style.css`: stile responsive.
- `app.js`: stato e interazioni.
- `weather.js`: API, validazione, cache, descrizioni WMO e fusi orari.
- `scene.js`: rendering Canvas 2D a 384 × 252 pixel, animazioni a 18 fps.
- `manifest.webmanifest` e `favicon.svg`: identità dell’app.
- `.nojekyll`: pubblicazione diretta dei file statici su GitHub Pages.

Non c’è un service worker: l’app non promette il funzionamento offline al primo accesso. Non sono presenti analytics o tracker aggiuntivi. Le API ricevono nome della località/coordinate e i normali metadati della richiesta di rete.

## Fonti e licenze dei dati

- Previsioni: https://open-meteo.com/en/docs
- Località: https://open-meteo.com/en/docs/geocoding-api (GeoNames)
- Dati CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
- Servizio gratuito per uso personale e non commerciale: https://open-meteo.com/en/terms

L’attribuzione e le modifiche di presentazione (arrotondamento e rappresentazione grafica) sono dichiarate anche nell’app. Le condizioni attuali sono valori da modello, non osservazioni di una stazione locale. Il paesaggio è illustrativo e non rappresenta la geografia della città.

## Pubblicazione su GitHub Pages

Il sito è pubblicato dalla radice del branch `main`: in **Settings → Pages**, selezionare **Deploy from a branch**, branch **main** e cartella **/ (root)**. Non è richiesta una fase di compilazione. I percorsi delle risorse sono relativi e compatibili con il percorso `/MeteoCielo/`.
