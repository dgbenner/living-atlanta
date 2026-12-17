# Living DC

> **Living Cities — development paused.** This repository runs two live digital-twin cities: miniature cities rendered in 3D that run on the real cities' open data, with live planes, trains, buses and weather.
>
> - **Living Atlanta** — https://living-atlanta.fly.dev
> - **Living Minneapolis–St. Paul** — https://living-msp.fly.dev
>
> Built on [Living Boston](https://github.com/RealMithrandir/living-boston) by Philip Anderson and [Living DC](https://github.com/asbadatala/living-dc) by Ankit Badatala. Active development is paused; both apps stay live (scale-to-zero, so the first visit takes a few seconds to wake).
>
> New here, or trying to understand what the thing is and what every control does? Start with **[GUIDE.md](GUIDE.md)** — the orientation doc. The rest of this README is the upstream engine's.

**Live at [https://living-dc.fly.dev](https://living-dc.fly.dev)**

Not affiliated with or endorsed by WMATA or the District of Columbia. Not for navigation.

**A miniature of Washington, DC that runs on the real city's data.** Built on [Living Boston](https://github.com/RealMithrandir/living-boston) by Philip Anderson. Part of [Living World](https://world.pja.fyi).

By [Ankit Badatala](https://github.com/asbadatala). This repository tracks the DC port; the upstream engine is merged from [RealMithrandir/living-boston](https://github.com/RealMithrandir/living-boston) via an `upstream` remote.

https://github.com/user-attachments/assets/df351490-0fdf-45ce-907e-e9026027ff2f

*The in-app tour at 1.4x: the White House, Washington Monument, Jefferson Memorial and Pentagon, a real plane landing at Reagan National, a Metro train over the Potomac, the boats at the Wharf, a summer sunset and the turn to winter. Every vehicle in it is live data.*

**Status:** running locally on a baked tile pack (OpenStreetMap, Overture, DC 3D buildings and USGS LiDAR) with live aircraft, boats, Metrorail, buses, bikeshare, traffic and weather. Live at https://living-dc.fly.dev

## Run it

Needs Node 22.12 or newer (20.19+ also works).

```sh
git clone https://github.com/asbadatala/living-dc && cd living-dc
npm install
tools/get-city.sh    # download the baked DC map (the pack pinned in cities/dc/tiles.env)
npm run dev          # http://localhost:5173
```

`tools/get-city.sh` downloads the tile pack from this repo's `city` release, checks it against the checksum in `cities/dc/tiles.env`, and installs it in `web/public/city`. To rebuild the pack yourself, see `npm run bake` below.

### API keys (optional)

The city runs with no keys at all. A few free keys turn on more of the map. Copy the template and fill in the ones you have:

```sh
cp .env.example .env
```

| Key | What it adds | Get one |
|---|---|---|
| `WMATA_API_KEY` | Metrorail trains and Metrobus | [developer.wmata.com](https://developer.wmata.com/) |
| `TOMTOM_API_KEY` | Live traffic speeds on the roads | [developer.tomtom.com](https://developer.tomtom.com/) |
| `NPS_API_KEY` | National Park Service events on the Mall | [nps.gov/subjects/developer](https://www.nps.gov/subjects/developer/get-started.htm) |
| `CONGRESS_API_KEY` | Congressional hearings, pinned to the Hill buildings | [api.data.gov/signup](https://api.data.gov/signup/) (the same key as `NPS_API_KEY` works) |
| `TICKETMASTER_API_KEY` | Concerts, games and shows at DC venues | [developer.ticketmaster.com](https://developer.ticketmaster.com/) |

`.env` is ignored by git; never commit it. Each server needs its own copy. Every source and the key it needs is listed in [`cities/dc/DATA_SOURCES.md`](cities/dc/DATA_SOURCES.md).

To run without any live feeds (just the map), start with `DISABLE_ADAPTERS=. npm run dev`.

Without the tile pack the map is empty, but the server still starts. DC is the default city. Click **Tour** at the left of the toolbar for the guided flight in the video above. Boston is still in the tree:

```sh
CITY=boston npm run dev
```

## Washington DC plug-in

| Path | Purpose |
|------|---------|
| `cities/dc/city.json` | Centre (Washington Monument), bounds, airport, views, the Tour (`showcase`) |
| `cities/dc/bake/` | Offline bake: shell, OSM landmarks, CC3D landmarks |
| `cities/dc/bake/SCHEMA.md` | Frozen neutral landmark mesh contract |
| `cities/dc/bake/landmarks.json` | Nine Mall landmarks: cut radii and source assignment |
| `cities/dc/DATA_SOURCES.md` | Every data source behind the map, baked and live, with the keys they need |
| `cities/dc/DATA_LICENSES.md` | Licence and credit for each source |
| `DECISIONS.md` / `SPEC.md` | Product and licence decisions |

```sh
CITY=dc npm run bake    # the full bake; it normally runs on GitHub Actions (dc-bake workflow)
```

### Record the demo video

With the app running (`npm run dev`), in a second terminal:

```sh
node tools/dev/tour-film.mjs            # demo/living-dc-tour-1.4x-1080p60.mp4, about 10 minutes
node tools/dev/tour-film.mjs --readme   # also a copy under 10 MB for this README
node tools/dev/tour-film.mjs --help     # every flag: --speed, --full, --readme-only, --out, --fps
```

The tour is the `showcase` section of `cities/dc/city.json`. Videos go in `demo/`, which git ignores.

## Licence

MIT — see [LICENSE](LICENSE) (Living Boston contributors and Ankit Badatala).

## Living Boston

The full Boston feature set, deployment guide, and architecture notes remain in this tree from upstream. See Philip's README sections under `docs/` and [boston.pja.fyi](https://boston.pja.fyi) for the reference city.
