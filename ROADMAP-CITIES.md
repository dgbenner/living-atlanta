# City roadmap

The cities on the [landing page](landing/index.html), their status, and the planned order.

| City | Status | Notes |
|---|---|---|
| Atlanta | **Live** | `living-atlanta.fly.dev` |
| Minneapolis–St. Paul | **Live** | `living-msp.fly.dev` |
| Los Angeles | Planned — **next** | US city; same recipe as Atlanta/MSP |
| London | Planned | First non-US city; see feasibility below |
| Paris | Planned | Second non-US city; see feasibility below |

**Order:** Los Angeles next (a straightforward US build), then London, then Paris. Nothing below is built yet.

---

## London & Paris — feasibility (research only)

The engine was written for the United States, so a non-US city keeps everything that is global and loses the feeds that are US-only. Most of the *scene* (map, aircraft, ships, weather, sky) works abroad unchanged; the *civic* feeds (alerts, rivers, aviation, outages) go quiet or need local substitutes.

### Feeds that work anywhere (no change)
- **Aircraft** (adsb.fi / global ADS-B), **Ships** (AIS), **Earthquakes** (USGS is global), **Wildlife** (iNaturalist).
- **Weather model** and **live air-quality (AQI)** — both come from **Open-Meteo** (global, keyless): Open-Meteo's forecast model and its CAMS air-quality model cover Europe, so the sky, cloud, rain, snow and the AQI number all work in London and Paris out of the box.
- **Sky** (sun, moon, planets, satellites, ISS passes) — astronomical, global.

### Feeds that are US-only (will be empty abroad)
These read US government APIs and should be turned off for a non-US city (they stay empty rather than show the wrong country):
- **NWS weather alerts** (api.weather.gov), **FEMA IPAWS** emergency alerts.
- **RCC-ACIS** climate records (the `areas.climate` normals/records).
- **AirNow** EPA monitors + reporting areas (the *live AQI* still works via Open-Meteo above; only the EPA station layer is US-only).
- **FAA** delays / D-ATIS / TFRs / pilot reports, **TSA** waits.
- **USGS stream/tide gauges** + **NWS flood stages**, **ORNL/ODIN power outages**, **NPS parks**, **Amtrak**, **Wallops/Cape launches**.

### Transit — both are arrivals-based, like MARTA rail
Neither agency clearly publishes GTFS-realtime **vehicle positions**; both publish **arrival predictions**, so both would use the **same timetable/estimate approach** we built for MARTA rail (place trains/buses from the schedule, upgrade to live where a position feed exists).
- **London — TfL Unified API** ([tfl.gov.uk/.../unified-api](https://tfl.gov.uk/info-for/open-data-users/unified-api)): live **arrival predictions** per stop (Tube, bus, DLR, Overground, Elizabeth line). Free; works without a key at a low rate limit, a free registered **app key** raises it to ~500 req/min. Open data under TfL's terms. No confirmed vehicle-position feed → arrivals → timetable/estimate.
- **Paris — Île-de-France Mobilités via PRIM** ([prim.iledefrance-mobilites.fr](https://prim.iledefrance-mobilites.fr/en/catalogue-data)): **PRIM account + API token** (header), per-second/day quotas. Realtime is **SIRI-Lite "next departures"** (arrivals) + traffic messages — again no confirmed vehicle positions. Static **GTFS** available (Licence Mobilité / ODbL). Realtime and GTFS-download keys may be separate. → arrivals → timetable/estimate.

### Local substitutes for the US-only feeds
- **UK:** [Met Office Weather DataHub](https://datahub.metoffice.gov.uk/) (forecasts + weather **warnings**; free tier ~1 GB/mo, requires "Powered by Met Office data" attribution) · **DEFRA UK-AIR** (air-quality stations) · **Environment Agency** flood/river API (open, keyless) · National Rail / TfL for transit.
- **France:** **Météo-France** open data (forecasts + *vigilance* warnings; registration) · **Airparif** / Atmo France (air quality) · **Hub'Eau** (keyless river/water API) · transport.data.gouv.fr + PRIM for transit.
- These are optional polish — the global Open-Meteo feeds already give a live sky and AQI without any of them.

### Building heights (Overture / OSM)
- **Paris:** strong. Overture has a height for ~**81%** of buildings (partly Microsoft ML estimates), OSM footprint coverage ~97% in central Paris, and OSM/Overture agree well in the centre. Expect a good skyline with landmark overrides for the tallest (Tour Montparnasse; the Eiffel Tower is a structure, not an extruded footprint).
- **London:** no clean completeness figure found; central London has good OSM building coverage and Overture builds on OSM + Microsoft, so expect decent-to-good heights — **verify with a `height`/`building:levels` box count** over the City/Canary Wharf before baking, and plan landmark overrides for the Shard, 22 Bishopsgate, One Canada Square, etc.
- Both, like Atlanta/MSP, will want a handful of `bake.json` `landmarks` height overrides for the signature towers, and the new rule (real heights uncapped to 500 m; explicit landmarks bypass) already supports that.

### Other known gaps abroad (from the engine docs)
Seasons/foliage and snow are tuned to a northern-US calendar (fine for London/Paris, both northern temperate); temperatures default to °F; "cars on the right" and some Boston/US vocabulary remain. None blocks a build — they're polish.
