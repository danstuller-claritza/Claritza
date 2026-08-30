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

