# LiDAR points for OSM Simple 3D Editor

A standalone, view-only plugin for [OSM Simple 3D Editor](https://github.com/FelisPimeja/osm-simple3d-editor). Reads small local LAS/LAZ point clouds and displays them using the editor's point-cloud API. The editor does not depend on this repository or its decoding libraries.

## Install

Requires an editor build with the point-cloud API, docked panels, shared layer offset settings and terrain controls (API 1). Version 0.3.0 also requires adaptive point-size support; update the editor before connecting it.

1. Open **Personal settings → Plugins → Custom** in the editor.
2. Enter `FelisPimeja/osm-simple3d-lidar@v0.3.0` and click **Connect**. Confirm the editor's custom-code prompt if you trust this repository.
3. Under **Map layers → Plugin layers**, check **LiDAR points (prototype)**.
4. Click **Open Lamlash sample**, or select a local LAS/LAZ file and its coordinate system.
5. The source panel opens in the right column, using normal editor controls. When terrain is off it offers **Enable 3D terrain**, without forcing a change. Point size stays in this panel: **Automatic** is the default, with **Pixels** retaining a manual, fixed CSS-pixel size. The manual value survives switching modes and collapsing the panel. Open the disclosure arrow next to the LiDAR layer in **Map layers** for east/north/elevation offsets and reset, using the same controls as imagery. Without terrain the editor's ground is zero, so source elevations generally need a Z offset. Collapsing the panel leaves the cloud visible. Closing it hides the cloud; reopening retains the cloud and offsets for this session. Disabling the plugin frees its resources.

All release assets are checked in under `dist/`; the editor loads the manifest and ES modules through jsDelivr. No npm installation is required to use the plugin.

## Prototype scope

- Local LAS/LAZ, LAS 1.0–1.4 and point formats 0–10; files up to 64 MiB.
- Decoding and projection in a cancellable Worker using loaders.gl's `LAZRsLoader`.
- At most one million displayed points, sampled by record stride when necessary.
- Explicit file CRS: British National Grid (EPSG:27700), WGS84 (EPSG:4326), or Web Mercator (EPSG:3857).
- Manual metre offsets and screen-space point size; colour by classification.
- BNG uses an approximate Helmert transform, without OSTN15/OSGM15 datum grids. Source heights are retained; vertical datums are not transformed.
- View only: no measurements, snapping, edits, inferred tags, automatic alignment, or COPC streaming.

The bundled [Lamlash sample](public/samples/README.md) contains 663,010 points around St George's Church. Data: © Crown copyright Scottish Government, Open Government Licence v3.0. The sample is separate from the software's ISC licence.

## Development

```sh
npm ci
npm test
```

`npm test` builds the plugin and its Worker, tests LAS header validation and projection precision, then decodes and projects the real Lamlash LAZ through the built Worker and WASM.

`src/editor-api.ts` describes only the API surface consumed by this plugin; there is no import from an editor checkout. `src/plugin.ts` owns controls and file selection; `src/decode.ts` owns projection and validation; `src/worker.ts` owns decoding. The plugin and Worker are separate ES-module entries. A local Blob bootstrap imports the remote Worker, and all sample/WASM/chunk URLs resolve relative to the plugin's own modules. This supports an editor and plugin hosted on different origins.

For local testing, serve the repository over HTTPS with CORS enabled and add its `simple3d-plugin.json` URL as a custom plugin. The manifest references `dist/plugin.js`. `npm run dev` serves the repository over HTTP with CORS on port 5180; the editor's normal custom-plugin UI requires an HTTPS URL, so use an HTTPS reverse proxy for that flow. Rebuild after source changes.

Before releasing, run `npm test` and commit the updated `dist/` alongside the source. Tag that commit and pin the tag when installing. The built distribution includes loaders.gl, proj4 and laz-rs WASM; see [THIRD_PARTY.md](THIRD_PARTY.md) and `licenses/` for upstream notices.

## Licence

Software: ISC, see [LICENSE](LICENSE). Sample data: OGL v3.0, see its [provenance](public/samples/README.md).

## Automatic sizing

The worker estimates representative nearest-neighbour spacing from the displayed cloud using 512 distributed queries in 3D. Coincident returns are ignored, and this calculation runs off the UI thread. The physical point diameter is twice the median neighbour distance (about 0.23 m for the Lamlash sample). The editor projects this diameter independently at each point, accounting for distance and camera pitch, and clamps it to 2–16 CSS pixels. Automatic footprints are circular and depth-tested. The existing manual square-pixel mode remains available (1–20 CSS pixels), including on high-DPI displays.

This changes point footprints only; it does not interpolate a surface or add survey data. Extreme close-ups and genuinely sparse regions can still contain gaps. Online COPC streaming is a separate next step.
