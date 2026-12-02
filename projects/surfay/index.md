---
description: How I built Surfay’s hourly surf forecasts for Galicia using coastal geometry, an offline wave model and versioned snapshots in Cloudflare D1.
project_link_tracking: true
---

# One offshore swell, two different surf forecasts

*How I built Surfay’s hourly forecast for Galicia with coastal geometry, an offline wave model and a cache that can survive a missed refresh.*

Two beaches a few kilometres apart inside a Galician ría can face different directions, sit behind different headlands and receive swell that has turned over different depths. Open-Meteo gives me the offshore conditions. I built Surfay to estimate what reaches each spot, keep the expensive coastal calculations off the request path, and keep a usable forecast on screen when the weather provider is late.

## Three places to do the work

The coastline changes on a different timescale from the weather. I can calculate which bearings are obstructed before anyone opens the map. The incoming swell changes hourly, so I apply those stored results when the Cloudflare Worker refreshes the forecast. When someone drags a spot in the editor, the old geometry stops being valid immediately. I recalculate it in a browser worker so the map still responds to the drag.

Offline, I run stationary SWAN (nearshore wave model) cases over EMODnet seabed data and trace obstructions against the IHM (Spanish Navy hydrographic) shoreline. The forecast server needs only the resulting lookup tables. The editor can load the full shoreline a tile at a time.

```mermaid
flowchart TB
    accTitle: Where Surfay calculates, stores and displays a forecast
    accDescr: Offline generators produce coastal lookup tables and optional shoreline tiles. The edge Worker scores Open-Meteo forecasts and stores snapshots in D1. The browser reads those snapshots and uses a separate Web Worker to recalculate edited shoreline profiles.

    subgraph Offline["Offline build pipeline"]
        B["EMODnet bathymetry → SWAN runs"]
        S["IHM shoreline → directional rays"]
        T["Generated TypeScript tables"]
        G["Optional shoreline tiles"]
        B --> T
        S --> T
        S --> G
    end

    subgraph Edge["Edge runtime"]
        F["Forecast refresh and TypeScript scorer"]
        D[("D1 · leases, catalogue, snapshots, reports")]
        A["Publication and reports · Better Auth"]
        F <--> D
        A <--> D
    end

    subgraph Browser["Browser runtime"]
        UI["React and MapLibre"]
        C["Per-spot forecast cache"]
        W["Admin shoreline Web Worker"]
        UI --> C
        UI <--> W
    end

    T -.-> F
    G -.-> W
    F <-->|marine and weather batches| M["Open-Meteo"]
    C -->|forecast API| F
    UI -->|edits and observations| A
```

The public map asks for a catalogue summary. Opening a spot fetches its full hourly detail. Both come from the same origin as the React app. The browser shares in-flight requests for the same spot and clears its detail cache when the catalogue version, scoring version or forecast generation changes. A late response from an earlier generation cannot quietly put the old forecast back.

## What reaches the beach

Pantín and Bastiagueiro make a useful test pair. Their stored shore-facing bearings are **349° and 348°**. A model based on beach orientation alone would treat a northwesterly swell much the same at both. The intervening coastline gives a different answer.

I built the geographic profile by casting rays from 100 metres seaward of each spot. I sample every 5°, trace up to 90 kilometres against natural shoreline and artificial coastal structures, then average a fan of rays around each 10° sector. That gives me a directional shelter estimate. For each SWAN run I record how wave height and direction change at the sampling point for the spot. At forecast time I interpolate between sampled periods and bearings, easing back towards the shoreline estimate at the edge of the table.

I transform each swell or wind-wave component separately, combine the local heights by summing their squares and taking the square root, and weight the resulting period by energy.

To turn that into a rating, I chose the four weights below by hand. My starting intuition was that usable wave height should count most, with period and exposure carrying equal weight. I multiply the four terms so a long period can only do so much for a sheltered beach. I haven’t fitted those weights to observed surf sessions.

```ts
// Surf potential is conjunctive: usable size, period, exposure and a clean
// spectrum all have to be present. A weighted geometric mean makes a weak
// physical component a bottleneck instead of letting another one erase it.
const score =
  Math.pow(heightScore, 0.42) *
  Math.pow(periodScore, 0.24) *
  Math.pow(exposure, 0.24) *
  Math.pow(consistency, 0.1)

const wavePowerKwM = wavePowerKwPerM(effectiveHeightM, period > 0 ? period : null)
```

I gave both spots the same swell from 310°, with 1.6 m total offshore wave height.

| Model output | Pantín | Bastiagueiro |
| --- | ---: | ---: |
| Shoreline transmission at 310° | 1.00 | 0.18 |
| Effective wave height | 1.58 m | 0.44 m |
| Surf rating | 5/5 | 3/5 |
| Model confidence | High | Medium |

This regression fixture shows how my scorer handles the same offshore swell at two beaches with nearly identical bearings. Wind angle, gusts and the spot’s tide preference can also reduce the rating. I show tide trend and local daylight separately so a surfer can inspect the hour behind the score. I use “High” and “Medium” as rough labels for the available inputs, the forecast horizon and how well I know the spot, with a cap for particularly sheltered water.

## What happens when a refresh fails

I store one compressed D1 snapshot per spot, but refresh the published catalogue as a group. That distinction matters when several Worker instances notice an expired forecast at once. A lock in JavaScript memory would cover only one instance. I have every contender try the same conditional write in D1.

```sql
INSERT INTO forecast_refresh_lease (id, token, expires_at) VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET token = excluded.token, expires_at = excluded.expires_at
    WHERE forecast_refresh_lease.expires_at <= ?
```

The winning write grants a 60-second lease. The holder fetches the marine and weather batches, checks that the catalogue version still matches the inputs it used, then writes the snapshots. It releases the lease with its own token. If it dies, the lease expires. If it merely runs long, another refresh can start, but the old holder cannot delete its successor’s lease.

A snapshot is fresh for 30 minutes. After that, the Worker can return a compatible forecast for up to eight hours from creation and refresh in the background. For the map summary, I require a single snapshot group covering **every published spot**. I can fall back to an older complete group. If the provider fails and all I have is a partial catalogue, the API returns `503` with a retry hint. Showing only the beaches whose writes succeeded would make a storage failure look like a change in surf conditions.

Compatibility goes beyond successful decompression. I can read older plain JSON as well as gzip-encoded payloads, but the row still needs the right catalogue and scoring versions, a matching spot and nonempty hours. I used a model-version change when I switched to absolute UTC timestamps even though the scoring equations stayed the same. A reader in another timezone should see the same Galician forecast hour.

I apply the same rule to edits. Publication prepares candidate forecasts first. A single D1 batch then checks the expected spot revision and catalogue version, promotes the draft and its exposure profile, advances the version and writes the new snapshots. An intervening edit rejects the candidate. A provisional spot can be published explicitly, with its rating capped at 3/5.

## Moving a marker without blocking the map

In the admin editor, drawing the coastline and computing exposure need different amounts of data. The MapLibre overlay fetches a 3×3 neighbourhood of tiles. The calculation worker reads the larger footprint required by the ray length, deduplicates segments across tile boundaries and traces against the natural and artificial shoreline layers. Low-water lines remain available for display.

I wait 650 milliseconds after an edit before starting the calculation and terminate obsolete work when the inputs change. Before displaying a result, the editor checks that it still belongs to the current inputs and shoreline dataset.

```ts
const currentExposure =
  exposure?.inputFingerprint === fingerprint &&
  exposure.datasetVersion === SHORELINE_DATASET_VERSION
    ? exposure
    : null
const geographicOpening = useMemo(
  () => (currentExposure ? deriveSwellParameters(currentExposure) : null),
  [currentExposure],
)
```

The fingerprint includes latitude, longitude and shore-facing angle. Rotating the beach in place invalidates the result just as moving the pin does. The checked-in profiles are sufficient to serve the seeded spots. Recalculating an edited spot requires the optional shoreline tiles.

Changing a profile is only useful if I can later tell whether it helped. A surfer with reporting permission can record observed quality, whether the waves were smaller or larger than forecast, and whether the wind matched. I bind that observation to the displayed snapshot and UTC hour. The server checks both and copies the scored hour into the report. Even after the snapshot is pruned, I can recover the prediction the surfer actually saw.

## Measuring the wait behind the loading screen

I test the loading state by holding the summary request open. At widths of 1440, 390 and 320 pixels, Playwright checks that pending markers carry no score and that the forecast sheet’s height and vertical position each move by at most two pixels when the data arrives. The browser suite runs the built React assets and production Worker bundle against an ephemeral Miniflare D1 database with the real migrations. Weather replies are synthetic, and the external basemap is replaced for the test.

For API timing, I stop the clock after consuming the response body.

```ts
async function measured(path: string) {
  const start = performance.now()
  const response = await runtime.mf.dispatchFetch(`${SMOKE_ORIGIN}${path}`)
  const body = await response.arrayBuffer()
  const ms = performance.now() - start
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  return { ms, bytes: body.byteLength, json: JSON.parse(new TextDecoder().decode(body)) }
}
```

The **recorded local sample** used 13 spots, 168 hours per spot, four immediate synthetic provider replies and 20 sequential cached reads per endpoint.

| Operation | First uncached request | Cached p50 | Cached p95 | Uncompressed JSON |
| --- | ---: | ---: | ---: | ---: |
| Catalogue summary | 115.31 ms | 20.34 ms | 23.10 ms | 684,443 bytes |
| Baldaio detail | — | 5.35 ms | 7.93 ms | 198,234 bytes |

The benchmark excludes process startup, network transit and production D1 latency. The most useful number to me is **684,443 bytes**. The summary still decompresses per-spot snapshots and carries hourly score rows across the whole catalogue. That gives me a concrete place to profile before changing databases.

CI also scans tracked files and fetched Git history for credential patterns and private deployment files. The hosted build keeps its instance configuration private, and deploying code does not apply remote migrations. One check I still keep separate is the full shoreline regression. It compares Pantín and Bastiagueiro against the stored transmission arrays and checks obstacle distances within 0.1 km. I need the external shoreline tiles to run that comparison. The portable geometry tests use synthetic obstructions. [CI run](https://github.com/carlosmezquita/surfay/actions/runs/39876181320)

## What I’d improve next

The SWAN table models refraction and shoaling at a representative water level. Its roughly 115-metre seabed grid cannot resolve a shifting beach bar, and the accepted runs omit diffraction, currents, breaking and harbour reflections. I’d start at a sheltered spot and compare the local height estimate with a simple offshore baseline using in-water measurements.

For the rating, I’d keep the inputs and the rest of the scorer fixed and give all four factors equal weight. I could then see which version comes closer to surfers’ session ratings. I’d hold out whole storms when testing any revisions, since neighbouring hours often share the same swell.

On the infrastructure side, I’d measure the effect of a smaller summary on a deployed instance first. If reports became write-heavy, I’d measure contention at D1’s primary as a separate problem. D1 can serve reads from replicas and sends writes to the primary. [D1 replication model](https://developers.cloudflare.com/d1/best-practices/read-replication/#primary-database-instance-vs-read-replicas)

To inspect Surfay, open a spot on the map, pick an hour and compare its offshore inputs with its local estimate. The rating notes explain the transformation. The Worker code shows which stored forecast was eligible to reach the screen.

[Try Surfay](https://surfay.carlosmezquita.dev) · [GitHub repository](https://github.com/carlosmezquita/surfay){: data-content-link="surfay_code" data-project-target="surfay" data-github-target="surfay"} · [Engineering decisions](https://github.com/carlosmezquita/surfay/blob/main/docs/engineering.md){: data-content-link="surfay_notes" data-project-target="surfay" data-github-target="surfay-engineering"} · [Rating model](https://github.com/carlosmezquita/surfay/blob/main/docs/rating-model.md) · [Forecast Worker](https://github.com/carlosmezquita/surfay/blob/main/worker/forecast.ts)
