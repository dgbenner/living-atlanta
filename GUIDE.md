# Living MSP & Atlanta — Guide

*What this is, what it does, and what every control on the screen means. Start here before building on it.*

This is the orientation doc. For the code layout see [ARCHITECTURE.md](ARCHITECTURE.md), for writing a feed see [docs/ADAPTERS.md](docs/ADAPTERS.md), for adding a city see [docs/NEW_CITY.md](docs/NEW_CITY.md), and for the exhaustive source list see each city's registry (`cities/<id>/registry/sources.json`) plus the engine-wide `registry/engine.json`.

---

## 1. What it is

A **live 3D model of a real city that runs on the city's own open data.** Every train, bus, plane and ferry on the map is a *real* vehicle, drawn where it was last reported a few seconds ago — not a simulation. The sun, daylight, weather and tide follow the real ones. Click anything and it tells you where the fact came from and how old it is.

It is **not a navigation tool.** It is closer to an *ambient instrument* — a living picture of a city's moving parts that you leave running and glance at, explore, or show off. (Not for navigation, safety or travel decisions; not affiliated with any data provider.)

### What it's good at (pick the audience that fits — that part is still yours to decide)
- **A city, alive, at a glance.** Hundreds of real vehicles moving at once; weather and light that match outside.
- **A NOC-style readout.** The lower-right legend and the ticker turn "589 moving · 39 sources live" into something you can actually read: counts, feed health, what's happening right now.
- **Exploration.** Click a bus to see its route and ride along; open a layer to see what data a city publishes about itself.
- **A showpiece.** The Tour and Ambient mode fly the camera through it on their own.

### What it is *not*
- Not real-time-accurate to the second (vehicles are "last reported", a few seconds behind).
- Not complete (it shows what a city's open feeds publish — gaps are the city's, not bugs).
- Not a map you navigate by.

---

## 2. This repository

A fork of [living-dc](https://github.com/asbadatala/living-dc) (itself built on [living-boston](https://github.com/RealMithrandir/living-boston), MIT). It adds and runs two cities:

| City | Command | Live |
|---|---|---|
| **Living Minneapolis–St. Paul** | `CITY=msp npm run dev` | living-msp.fly.dev |
| **Living Atlanta** | `CITY=atlanta npm run dev` | living-atlanta.fly.dev |

The engine names no place. Everything specific to a city lives in `cities/<id>/` — its `city.json` (bounds, opening view, landmarks, transit, look, text overrides), its `registry/sources.json`, its `adapters/` (city-only feeds), and its baked map tiles. `CITY` picks the folder. The shared engine is `web/` (the WebGL city), `server/` (the Node process that polls feeds and streams updates), and `shared/` (types and geo).

> **Baked tiles.** The 3D map geometry is *pre-baked* from the city bounds (`tools/bake/`). Changing the bounds or a building's height therefore means re-baking, not editing a config — a heavy step, not instant.

---

## 3. Reading the screen

The interface is a set of overlays on the 3D map. Here is every one, where it sits, and what it does.

### Top-left — the masthead
- **Title**, then the **clock and date** in the city's timezone, then a **weather line** (temperature, conditions, wind).
- **Headline line** (amber): one real-feed sentence when something notable is live — an NWS/emergency alert first, else an FAA ground-stop/delay, with an "until" time. Hidden when nothing is notable. It never invents.

### Top-right — the toolbar
Each button opens a panel or toggles a mode. Hover for the tooltip and keyboard shortcut.

| Button | Key | What it does |
|---|---|---|
| **Tour** | — | Flies the camera between live vehicles one at a time (weighted to buses), with Next / Stop. Keeps the UI on screen. |
| **Home** | `R` `0` | Returns to the city's opening view. (Also how you recover if you get turned around — see §6.) |
| **Search** | `/` | Find a place, layer, saved view, or vehicle. |
| **Layers** | `L` | Turn every data layer on and off, grouped (Moving, Streets, Harbor & sky, City life…). The full switchboard. |
| **Places** | `P` | Preset and saved camera views, and neighborhoods. |
| **Time** | `T` | Time-of-day & season preview (lighting only — vehicles stay live), and playback of recorded history. |
| **Ambient** | `M` | Cinematic auto-fly that hides the UI and goes fullscreen. |
| **Settings** | — | Render quality, "Miniature Focus" depth-of-field, notifications, and the controls reference. |
| **About** | `?` | What it is, how it knows, sources, and the standing disclaimer. |
| **Cities** | `C` | Switch between the cities this build serves. |

### Lower-left — City Events feed and status
- **City Events**: the event feed — things that *happen* (not the vehicles). Alerts, games, satellite passes, outages, and road incidents. It only surfaces what's notable and current; it can be quiet on a calm day. Collapsible.
- **Status line**: `N Moving · N Sources Live` — total live vehicles and healthy feeds right now.

### Lower-right — the Live Now legend (the NOC readout)
A persistent panel that makes the live data legible. One row per moving category and for 511:

- A map-coloured **icon**, the live **count**, a **health dot** (green ok / amber stale / red error), and a **LIVE / SCHED / SIM** badge drawn from the data's *basis*.
- **Click a row to toggle that layer** on the map.
- The header shows the total and collapses the panel.

> This panel is becoming the project's main control surface — the plan is to fold more toggles (winter conditions, automotive, ticker filtering) into it so the Layers panel can recede.

### Bottom — the ticker
A scrolling strip built only from live feeds: active alerts/delays/crashes first, then per-category counts with an action word ("533 Buses on Road", "Aircraft Active"), then conditions, wind + gusts, barometer, and the live-source count. It only re-renders when the line changes.

### Lower-right corner — the compass
A dial that tracks the camera heading so you always know where north is. **Drag it to rotate** the view; **double-click to face north.**

### On the map itself
- **Vehicles**: real, drawn where last reported. Short fading **trails** behind planes and boats; a soft **shadow** under airborne aircraft.
- **Road condition segments** (where a DOT feed exists): roads coloured by surface — sky-blue snow, cyan ice, blue-violet slush.
- **Incident icons**: crashes, closures, road work, obstructions — click for a card.
- **Buildings & labels**: baked from open map data; heights from real sources where available (estimated heights are capped at 120 m, real ones at a 500 m ceiling, named landmarks set explicitly).

### Keyboard
`Drag` pan · `Right-drag` turn/tilt · `Scroll` zoom · `WASD` move · `QE` turn · `YF` tilt · `R`/`0`/`Home` recenter · `N` face north · `U` underground · `M` ambient · `H` hide interface · `/` search.

### The URL remembers your camera
The view position is written into the page URL (`#x,z,dist,az,tilt`) so a link shares an exact view — but it also means a refresh restores wherever you were. If you get stuck, press `R` or edit the `#…` off the URL.

---

## 4. The data: what's "real" and how to tell

Everything carries a **basis**, shown as a badge and used throughout:

| Basis / badge | Means |
|---|---|
| **observed** / `LIVE` | Reported by a sensor, vehicle or authority. |
| **estimated** / `LIVE` | Computed from real data (e.g. a satellite pass from orbital elements). |
| **scheduled** / `SCHED` | A published plan, not confirmed happening (e.g. timetable-run rail). |
| **simulated** / `SIM` | Representative only — no real counterpart (e.g. ambient street cars). |

So the screen never pretends a model is an observation. If a category reads `SCHED` or `SIM`, that is the honest label.

### Where the feeds come from
Each city pulls from dozens of public sources, grouped by category. The authoritative list with endpoints, licenses and status is the registry (`cities/<id>/registry/sources.json` + `registry/engine.json`); the running list is also at `/api/sources`. In brief, the feed categories are:

**Moving things** — aircraft (ADS-B), transit vehicles (GTFS-realtime), Amtrak, vessels (AIS). **Weather & sky** — current weather and forecast (Open-Meteo), airport stations, lightning, aurora/space weather, satellite passes, the Moon/planets/meteors. **Streets** — traffic flow and incidents (HERE/TomTom, key-gated), and state 511 where wired. **City life** — concerts, games, theater, festivals (Ticketmaster/SeatGeek/PredictHQ/NPS). **Emergencies** — NWS alerts, AMBER/evacuation/hazmat, earthquakes, tsunami. **Infrastructure** — power and internet outages. **Nature & air** — wildlife/bird sightings, air-quality sensors.

**MSP-specific feeds:**
- **Metro Transit** (`transit-metrotransit`) — live Blue/Green light rail, buses and BRT (GTFS-realtime, no key).
- **MnDOT 511** (`mndot511`, `cities/msp/adapters/roads/mndot511.ts`) — the public CARS feed, no key: incidents (crashes, closures, road work, obstructions, restrictions) as map events on the **511** layer, and **winter road conditions** (snow/slush/ice) as the coloured road segments. Companion WZDx work-zone feed is CC0. Attribute MnDOT 511 / 511mn.org.

---

## 5. How it runs (the short version)

One Node process (`server/`) polls the feed adapters, keeps a SQLite history, and streams 1 Hz deltas to the browser over SSE. The browser (`web/`) draws the baked WebGL city and the live overlays. In dev, Vite serves the page on `:5173` and proxies `/api` to the server on `:8787`. `CITY=<id> npm run dev` runs both. Because `CITY` is baked into the web bundle, **changing a city's `city.json` needs a dev-server restart** (web `src` and CSS hot-reload normally).

Adapters auto-load from `server/src/adapters/` (all cities) and `cities/<id>/adapters/` (that city only). Each adapter's `id` must match a registry record. An adapter emits **events** (`ctx.setEvents`, things that happen → feed/ticker/icons), **entities** (`ctx.setEntities`, things that exist → map markers, road segments), or **env** values (`ctx.env`, city-wide like weather). See [docs/ADAPTERS.md](docs/ADAPTERS.md).

---

## 6. If you get disoriented

- **Press `R`** (or click **Home**) to fly back to the opening view.
- **Double-click the compass** to face north.
- A hard refresh will *not* fix a stuck view — the camera is saved in the URL. Clear the `#…` from the address bar and reload for a clean start.

---

*Living MSP & Atlanta. An independent experiment on top of the Living World engine. Not affiliated with or endorsed by any data provider.*
