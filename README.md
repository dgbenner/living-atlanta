# Living Atlanta and Living Minneapolis–St. Paul

> **Development paused.** This repository runs two live digital-twin cities — miniature 3D cities that run on the real cities' open data, with live planes, trains, buses and weather. Both stay live (scale-to-zero, so the first visit takes a few seconds to wake).
>
> - **Living Atlanta** — https://living-atlanta.fly.dev
> - **Living Minneapolis–St. Paul** — https://living-msp.fly.dev
>
> New here, or want to know what every control does? Start with **[GUIDE.md](GUIDE.md)**.

**A live 3D model of a real city that runs on the city's own open data.** Every train, bus, plane and ferry on the map is a real vehicle, drawn where it was last reported a few seconds ago — not a simulation. The sun, weather and tide follow the real ones. Click anything and it tells you where the fact came from and how old it is. Not for navigation, safety or travel decisions; not affiliated with or endorsed by any data provider.

## Run it

Needs Node 22.12 or newer (20.19+ also works).

```sh
npm install
CITY=atlanta tools/get-city.sh    # download the baked map pinned in cities/atlanta/tiles.env
CITY=atlanta npm run dev          # http://localhost:5173
```

Swap `atlanta` for `msp` to run the other city. `CITY` is baked into the web bundle, so changing a city's `city.json` needs a dev-server restart (web `src` and CSS hot-reload normally). Without the tile pack the map is empty but the server still starts; to run with no live feeds either, use `DISABLE_ADAPTERS=. npm run dev`.

To rebuild a city's tile pack yourself:

```sh
CITY=atlanta npm run bake
```

### API keys (optional)

Both cities run with no keys at all — every always-on feed is keyless. A few free keys turn on more of the map (live traffic speeds, extra air-quality sensors, venue events). Copy the template and fill in the ones you have:

```sh
cp .env.example .env
```

`.env` is git-ignored; never commit it, and each server needs its own copy. The authoritative source list — what each feed needs, its licence and its status — is each city's `cities/<id>/registry/sources.json` plus the engine-wide `registry/engine.json`; the running list is also at `/api/sources`.

## Layout

| Path | Purpose |
|---|---|
| `web/` | The WebGL city (shared engine) |
| `server/` | The Node process that polls feeds and streams updates (shared engine) |
| `shared/` | Types and geo (shared engine) |
| `cities/<id>/` | Everything specific to one city: `city.json`, `registry/sources.json`, `adapters/`, baked tiles |
| `registry/engine.json` | Source records for the engine-wide feeds |
| `tools/bake/` | Offline map-tile bake |

See **[GUIDE.md](GUIDE.md)** for orientation and **[ARCHITECTURE.md](ARCHITECTURE.md)** for the code layout.

## Licence

MIT — see [LICENSE](LICENSE).
