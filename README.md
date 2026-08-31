# Claritza v0.1

**Claritza** is your in-home DJ and music curator — your record collection, with an opinion.

## What is in this test build

- Full 584-record collection seeded from the Discogs CSV
- Dynamic mood matrix with configurable axes
- 5 / 7 / 10 contender curation with controlled variety
- Standard ↔ Eclectic as an optional matrix dimension
- “Why Claritza picked it” rationale for contenders
- “Heads up” notes for misleading/atypical records (for example, Miles Davis — *On The Corner*)
- Party Crate generator for 5–10 records
- Collection crate browsing, genre filtering, and pod/folder filtering
- My Listening history stored locally on the device
- Editable Claritza profiles and scores

## Important v0.1 limitation

The contender explanations are currently generated from Claritza's local music profile/rules. The future AI-backed version will generate richer context-specific explanations from the album profile + selected map coordinates. No private API key is embedded in this build.

## Upload to GitHub

Upload **all files in this folder to the root of the `Claritza` repository**. Do not upload the ZIP itself into the repo.

Expected root files:

- index.html
- styles.css
- app.js
- collection.json
- manifest.webmanifest
- sw.js
- icon-192.png
- icon-512.png
- README.md

After committing them, the repository is ready to connect to Vercel as a plain static site. No build command is required.


## v0.2 local changes included

- Claritza logo added to the header using the app icon lockup
- Holiday mode control with Exclude / Mix it in / Holiday only
- Holiday detection based on record titles containing Christmas, Holiday, Xmas, or Noel
- Live preview tray directly below the mood map so current contenders remain visible while exploring
- Album cover rendering improvements: if a cover URL exists it is shown throughout the app; otherwise Claritza uses a styled sleeve fallback



## v0.3

- Holiday filtering now changes the matrix itself: Exclude removes holiday records from the map; Holiday only shows only holiday records; Mix it in shows both.
- Holiday recognition uses a broader safe keyword set and each record now has an Auto / Holiday / Not holiday override in Tune Claritza.
- Added secure Discogs cover-art integration through `/api/discogs-covers.js`. Add a Vercel environment variable named `DISCOGS_TOKEN`, then redeploy. The app will retrieve the signed-in Discogs user's collection in pages and cache cover URLs locally for 24 hours.
- Cover art is tied to exact Discogs release IDs already present in Claritza.


## v0.3.1 logo swap

- Replaced the temporary app icon/header logo with the uploaded orange Claritza logo asset.
- The same logo now appears in the app header, Apple touch icon, and PWA manifest icons.


## v0.3.2 runtime fix
- Restored collection edit/clone/cover helpers accidentally dropped in v0.3.
- Fixed initialization ordering for holiday detection.
- Holiday filtering now changes the records actually drawn on the matrix.
- Discogs genre/style metadata can also identify Holiday records once artwork metadata is connected.
- Manual Holiday/Not holiday overrides immediately update the matrix and party pool.


## v0.4 — iPad listening console

- Home becomes a two-column console on iPad/desktop: matrix and controls on the left; live contender list and the selected-record explanation on the right.
- Three curated picks are visible alongside the matrix without page scrolling on typical iPad viewports.
- Phones and narrow browser windows keep the stacked layout.
- Exact cover art, when available from the lightweight Discogs enrichment endpoint, appears in contender rows, Collection, Party Crate, and directly on the mood matrix. Current contenders are enlarged on the map.
- Cover metadata is cached locally after retrieval; Claritza does not need to call Discogs every time you move around the matrix.


## v0.5 — Concierge pass

- Home recommendations reduced from 7 to a fixed 3.
- Holiday mode moved beneath the X/Y map controls and reframed as an optional listening preference.
- Matrix points receive small deterministic album/axis offsets so dense score clusters spread out.
- The same effective positions are used in recommendation distance, so the spacing changes curation rather than merely the drawing.
- Recommendation neighborhood tightened for more localized, distinct picks as you move around the map.
- iPad layout remains split-screen with matrix, three picks, and rationale visible together.


## v0.6 — spread + hero contender

- Reworked matrix placement around collection-relative percentile ranks so hundreds of records do not collapse into a few dense score islands.
- Claritza now uses those same displayed matrix coordinates when choosing the three nearest contenders.
- Reduced normal matrix tiles on iPad while keeping nearby and contender tiles prominent.
- Added a large selected-record sleeve above the contender metadata and rationale. Real Discogs artwork automatically replaces the styled fallback sleeve whenever cover enrichment is available.


## v0.6.1 logo update

- Swapped the header branding to the new Claritza rainbow wordmark (`logo-wordmark.png`).
- Replaced the app icons (`icon-192.png` and `icon-512.png`) with the new icon-only mark.


## v0.6.2 share-ready layout tweak

- On iPad/desktop, the selected hero contender now sits directly beneath the three Claritza suggestions in the right-hand concierge column.
- No scoring, matrix, holiday, cover-art, or branding logic changed.


## v0.6.3 — granular concierge matrix

- Reduced the header wordmark so the core listening console gets more vertical space on iPad.
- Added deterministic local repulsion to separate records that would otherwise overlap while preserving their semantic axis neighborhoods.
- Tightened the contender neighborhood from 18 to 10 nearby records.
- Matrix clicks are now primarily location-driven: the same exact location is stable, while small movements can surface different nearby trios.
- `Reshuffle nearby` remains the explicit way to ask for alternatives without moving the target.
