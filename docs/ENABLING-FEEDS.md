# Enabling the key-gated feeds

Living Atlanta and Living Minneapolis–St. Paul run with **no keys at all** — every always-on
feed is public and keyless. A few more feeds need a **free key** or a **one-time permission**.
This is the walk-through for getting each one. None of them cost money.

This doc is written for Dan to work through the sign-ups (and it's fine to paste into a Claude
chat if you get stuck on a step). Do them in any order; the **recommended order** is EIA →
Georgia 511 → TomTom → Amtrak, since EIA unlocks the most.

---

## How keys get used (read once)

A key is just a line in a file; it never leaves the server.

- **Locally:** keys live in `.env` at the repo root. There's a template, `.env.example`, listing
  every supported variable. Copy it once if you haven't: `cp .env.example .env`. Add your key on
  the matching line, save, and **restart the dev server** (`CITY=atlanta npm run dev`). A key with
  no value is simply ignored, so the feed stays off until you fill it in.
- **On the live sites (Fly):** each key is a secret. You set it per app, e.g.
  `flyctl secrets set TOMTOM_API_KEY=xxxx -a living-atlanta` and again `-a living-msp`. Setting a
  secret restarts that app on its own.
- **Never commit `.env`** — it's git-ignored on purpose.

"**Ready now**" below means the adapter already exists: set the key and the feed turns on.
"**I build it after**" means once you have the key, send it to me and I'll write the adapter.

---

## 1. Amtrak — Amtraker permission (no key, just a yes)

- **Adds:** live Amtrak trains on both maps — the **Crescent** through Atlanta (Peachtree Station)
  and the **Empire Builder** through the Twin Cities (St. Paul Union Depot).
- **Cost:** free. **No API key** — the data is open. What's needed is **permission**, because
  Amtraker's usage terms say map displays of train locations should point people back to
  Amtraker.com unless you've asked.
- **Status:** Ready now (the adapter exists; attribution — a link to amtraker.com — is already in
  the train card).

**Steps**
1. Skim the terms so you know what you're agreeing to: <https://api-v3.amtraker.com/docs>
2. Ask the maintainer for permission. Go to <https://amtraker.com> and find the **Discord**
   (community link in the footer/nav) — that's the usual channel — or open a discussion on their
   GitHub. Say something like:
   > "I run two non-commercial hobby digital-twin maps, Living Atlanta and Living
   > Minneapolis–St. Paul, that show live transit. I'd like to display Amtrak train positions from
   > the Amtraker v3 API on the map, with attribution and a link back to Amtraker.com. Is that OK?"
3. Once they say yes, enable it:
   - Local: add `AMTRAKER_PERMISSION=1` to `.env`, restart the dev server.
   - Fly: `flyctl secrets set AMTRAKER_PERMISSION=1 -a living-atlanta` and `-a living-msp`.

**Env var:** `AMTRAKER_PERMISSION=1`

---

## 2. EIA — U.S. energy grid (free key)

- **Adds:** hourly electricity **demand** and **generation by fuel** (gas, coal, nuclear, wind,
  solar, hydro) for **both** cities — including **Atlanta**, whose grid (Southern Company) has no
  keyless feed. This is the clean path to grid and nuclear-share data for Atlanta, and a second
  source for MSP.
- **Cost:** free. **Key required** (instant, by email).
- **Status:** I build it after. There's no EIA adapter yet; once you have the key I'll write it and
  wire it into the Utilities tab.

**Steps**
1. Go to <https://www.eia.gov/opendata/register.php>
2. Enter your name and email and submit. The API key is emailed to you right away (no approval
   wait, no cost).
3. Send me the key (or just tell me you have it) and I'll build the adapter. You'll set it as:
   - Local: `EIA_API_KEY=xxxx` in `.env`.
   - Fly: `flyctl secrets set EIA_API_KEY=xxxx -a living-atlanta` and `-a living-msp`.

**Env var (once built):** `EIA_API_KEY`
**Terms:** free for public use; attribution to the U.S. Energy Information Administration.

---

## 3. Georgia 511 — Atlanta roads and cameras (free key)

- **Adds (Atlanta only):** GDOT incidents, closures and roadwork, and **traffic camera** stills,
  on the Streets tab and map. (MSP already has MnDOT 511 running keyless.)
- **Cost:** free. **Key required** (developer registration; may take a short while to activate).
- **Status:** I build it after. No GA511 adapter yet; once you have the key I'll write it (and
  generalize the 511 handling so both cities share it).
- **Cameras note:** these are periodic **still images** (a fresh JPEG every few seconds), not live
  video — that's all GDOT publishes. They refresh on their own, so they read as near-live.

**Steps**
1. Go to the Georgia 511 developer portal: <https://511ga.org/developers> (or the "Developers" /
   "Data feeds" link from <https://511ga.org>).
2. Register for a developer account and request an API key. Note the rate limit they give you
   (GDOT's is modest — around 10 requests/minute).
3. Send me the key; I'll build the adapter. You'll set it as:
   - Local: `GA511_API_KEY=xxxx` in `.env`.
   - Fly: `flyctl secrets set GA511_API_KEY=xxxx -a living-atlanta` (Atlanta only).

**Env var (once built):** `GA511_API_KEY`
**Terms:** public-agency data; attribute Georgia DOT / 511GA. Re-read before any public launch.

---

## 4. TomTom — live road congestion (free key)

- **Adds (both cities):** live traffic **speeds** coloured on the roads, plus traffic **incidents**
  with delay estimates, on the Streets tab and map.
- **Cost:** free tier (a daily request allowance that's plenty for this). **Key required.**
- **Status:** Ready now — the adapter already exists (`tomtom-flow`, `tomtom-incidents`). Set the
  key and it turns on. (There's also a HERE adapter as an alternative, `HERE_API_KEY`, if you ever
  prefer it.)

**Steps**
1. Go to <https://developer.tomtom.com/> and create a free developer account.
2. Create an app / API key for the **Traffic** APIs (Traffic Flow + Traffic Incidents).
3. Enable it:
   - Local: add `TOMTOM_API_KEY=xxxx` to `.env`, restart the dev server.
   - Fly: `flyctl secrets set TOMTOM_API_KEY=xxxx -a living-atlanta` and `-a living-msp`.

**Env var:** `TOMTOM_API_KEY`
**Terms:** free tier for non-commercial use; attribution to TomTom (already in the data card).

---

## What stays off regardless (no key would help)

For the record, these were looked at and can't be wired under any free key:

- **Nuclear plant status (NRC):** nrc.gov blocks automated access (HTTP 403). The EIA feed above
  gives nuclear's *share* of generation instead.
- **Wastewater (CDC NWSS):** the public dataset stopped updating (newest data ~Sept 2025).
- **MnDOT snowplows, road-temperature (RWIS), cameras:** no open feed; MnDOT serves these only to
  its own 511 app and gates the data behind a vendor request form.
- **River locks / barge (USACE), lake ice (MN DNR), BirdCast:** not published as live data feeds.
