# LiDAR points for OSM Simple 3D Editor

A standalone, view-only plugin for [OSM Simple 3D Editor](https://github.com/FelisPimeja/osm-simple3d-editor). Reads local LAS/LAZ files and streams regional COPC point clouds, displaying them using the editor's point-cloud API. The editor does not depend on this repository or its decoding libraries.

## AI assistance

This plugin is developed with substantial AI assistance, including implementation, documentation and tests, using [OpenAI Codex](https://openai.com/codex/) / ChatGPT. The project maintainer sets the requirements and direction and is responsible for reviewing, testing and releasing changes. AI-generated code can contain mistakes; this remains an experimental, view-only tool. Bug reports and feedback from real mapping sessions are welcome.

## Install

Requires an editor build with the point-cloud API, layer action buttons (`addOverlayAction`), shared layer offset settings and terrain controls (API 1). Version 0.6.0 also requires adaptive sizing, incremental point-cloud blocks and camera snapshots with geographic bounds/center; reload an updated editor before connecting it. Version 0.6.1 additionally requires the shared status indicator API.

1. Open the editor menu, choose **General**, then **Personal settings → Plugins…**.

   <img src="docs/images/open-plugin-settings.png" alt="General settings: the Plugins link under Personal settings" width="392">

2. Under **Official**, enable **LiDAR points**. The version shown in the screenshot is an example; the catalog selects the current approved release.

   <img src="docs/images/enable-lidar-plugin.png" alt="Official plugins: LiDAR points enabled" width="486">

3. Open **Map layers → Plugin layers**. **Lidar data from file** is available everywhere. Expand its settings and use **Add LAS/LAZ file**. Other controls appear after selecting a file. Loading enables the layer and centres the map on the decoded cloud. Local files must be selected again after reloading.
4. **Open Lamlash Sample** is inside **Lidar data from file** settings, beside **Add LAS/LAZ file**, and is available before selecting a file. It creates an independent **Lamlash** layer, loads the sample and centres the map on it. Clicking again centres the loaded sample, or retries a failed load. Its visibility, category filters and offsets are independent of local files; an enabled sample reloads after refreshing the editor.
5. Automatic sources appear as separate layers where the **map centre** is inside actual file coverage: **Slovenia — LSS / ARSO tiles**, **USA — NOAA Southern Tampa Bay (2021)**, or **England — Environment Agency (2022)**. Check a layer to start streaming. An enabled source stays listed outside coverage so it can be switched off. Dataset gaps are preserved; an overall country bounding box is not used.
6. Layer settings contain **Point size**, **Settings**, **Source information**, collapsed **Point categories** and **Offset** sections. Automatic sizes follow screen density; Pixels uses a fixed manual size. Enabling any LiDAR layer automatically enables 3D terrain, including when restoring enabled layers after reloading. Turning a layer off leaves terrain enabled; you can still adjust elevation manually to match source heights. **Show extent**, **Cancel/Resume loading** and **Clear** work from the same settings. Clearing a local file hides its controls until another file is selected. There is no separate LiDAR panel or source selector.
7. Automatic sources have independent visibility, filters, offsets and streaming budgets. Visibility, category filters and offsets are saved per browser/editor origin; previous preferences migrate to the corresponding layer. Disabling the plugin frees every layer’s resources and removes its action button. Manual COPC URL, multiple-file tile and tile-index controls have been removed from the interface; their transport modules remain available to developers.

Version 0.7.14 requires the editor’s coverage-toggle API. Height colouring and EDL additionally require its appearance API; the sample button no longer requires `addOverlayAction`. Reload the current editor before enabling this plugin.

Editors with the coverage-toggle API can also connect `FelisPimeja/osm-simple3d-lidar@v0.7.14` under **Custom**. Confirm the editor's custom-code prompt if you trust this repository. An older editor may still require an update for the rendering API used by this plugin.

All release assets are checked in under `dist/`; the editor loads the manifest and ES modules through jsDelivr. No npm installation is required to use the plugin.

## Prototype scope

- Local LAS/LAZ, LAS 1.0–1.4 and point formats 0–10; files up to 64 MiB.
- Decoding and projection in a cancellable Worker using loaders.gl's `LAZRsLoader`.
- At most one million points per local file, sampled by record stride when necessary; streaming sources have a two-million-point aggregate limit.
- Shared CRS registry: British National Grid (EPSG:27700), Slovenia D96/TM (EPSG:3794), WGS84 / UTM 17N (EPSG:32617), WGS84 (EPSG:4326), Web Mercator (EPSG:3857), or custom PROJ/WKT.
- Manual metre offsets and screen-space point size; colour by classification.
- BNG uses an approximate Helmert transform, without OSTN15/OSGM15 datum grids. Source heights are retained; vertical datums are not transformed.
- Point data remain read only: no point edits, inferred tags, automatic alignment or registration. Updated editor builds support measurements and geometry-tool snapping to displayed points through the separate **LiDAR points** snap type.

The bundled [Lamlash sample](public/samples/README.md) contains 663,010 points around St George's Church. Data: © Crown copyright Scottish Government, Open Government Licence v3.0. The sample is separate from the software's ISC licence.

## Feedback

Please [open an issue](https://github.com/FelisPimeja/osm-simple3d-lidar/issues) for bugs or feature requests. For rendering/loading problems, include the plugin and editor versions, source name, camera/map URL, relevant category filters and XYZ offsets, and a screenshot or reproduction steps.

## Additional data sources

See the [streaming-source shortlist](docs/streaming-sources.md) for NOAA and USGS in the USA, Environment Agency in England, AHN in the Netherlands, and IGN in France. It includes licence references, checked COPC URLs, browser-access results and integration work still needed. Version 0.7.9 includes automatic NOAA Southern Tampa Bay (2021) and Environment Agency England (2022) profiles. These represent selected regional/year collections, not nationwide complete coverage. USGS, AHN and IGN remain research candidates.

## Development

```sh
npm ci
npm test
```

For opt-in network checks of candidate NOAA/England sources, run `npm run sources:probe -- all` after building. See the [integration investigation](docs/source-integration-plan.md); this is separate from the offline test suite. Regenerate the explicit file indices with `npm run sources:update-files`. See the [index format](docs/copc-file-index.md).

`npm test` builds the plugin and its Worker, tests LAS header validation and projection precision, then decodes and projects the real Lamlash LAZ through the built Worker and WASM.

`src/editor-api.ts` describes only the API surface consumed by this plugin; there is no import from an editor checkout. `src/plugin.ts` owns per-layer controls and file selection; `src/decode.ts` owns projection and validation; `src/worker.ts` owns decoding. The plugin and Worker are separate ES-module entries. A local Blob bootstrap imports the remote Worker, and all sample/WASM/chunk URLs resolve relative to the plugin's own modules. This supports an editor and plugin hosted on different origins.

For local testing, serve the repository over HTTPS with CORS enabled and add its `simple3d-plugin.json` URL as a custom plugin. The manifest references `dist/plugin.js`. `npm run dev` serves the repository over HTTP with CORS on port 5180; the editor's normal custom-plugin UI requires an HTTPS URL, so use an HTTPS reverse proxy for that flow. Rebuild after source changes.

Before releasing, run `npm test` and commit the updated `dist/` alongside the source. Tag that commit and pin the tag when installing. The built distribution includes loaders.gl, proj4 and laz-rs and laz-perf WASM; see [THIRD_PARTY.md](THIRD_PARTY.md) and `licenses/` for upstream notices.

## Licence

Software: ISC, see [LICENSE](LICENSE). Sample data: OGL v3.0, see its [provenance](public/samples/README.md).

## Measurements and snapping

In editor builds with LiDAR snapping, expand the snapping button’s arrow and enable **LiDAR points** (**Точки LiDAR** in Russian). It starts enabled with a small **3 CSS pixel** radius, independent of the displayed point size. The tape measure uses exact 3D point coordinates; geometry tools such as push/pull use them as reference targets along their movement axis. The editor’s global snapping switch and temporary Alt suspension also apply.

Only displayed, loaded blocks participate, respecting layer visibility, category filters, building clipping and XYZ offsets. This uses the sampled points currently retained in the browser, without downloading additional survey data. Snapping does not correct source registration, classification or vertical datums. Point-cloud data remain unchanged.

## Changeset sources

In editor builds with `registerSource`, the plugin registers each layer as a LiDAR reference source. An OSM data operation made while a layer has visible, loaded points records `source=lidar` and its public dataset name in `source:lidar`. Multiple used datasets are joined with semicolons. The registry uses stable English dataset names regardless of UI language; local files are recorded as **Local LAS/LAZ**, without file names or paths. Lamlash is attributed as **Scottish Government LiDAR — Lamlash**.

Hidden, empty, cleared or fully filtered/clipped layers do not count as active sources. Cached points in an enabled layer still count when loading is paused. Activation alone, browsing and measurements do not record a source. The check is layer-based; it does not test camera-frustum visibility or occlusion. Sources already recorded for pending edits remain after hiding a layer or disabling the plugin. The editor saves them with its edit snapshots. No source tags are added to individual OSM objects.

Changeset source registration is available since plugin 0.7.11 and requires an editor with the registration API; older builds continue to display clouds but cannot provide this automatic changeset attribution.

## Automatic sizing

The worker estimates representative nearest-neighbour spacing from the displayed cloud using 512 distributed queries in 3D. Coincident returns are ignored, and this calculation runs off the UI thread. The plugin derives the physical point diameter from this spacing (1.15 times the reported spacing). The editor projects this diameter independently at each point, accounting for distance and camera pitch, and applies a screen-density cap with a 1–6 CSS pixel range. Automatic footprints are circular and depth-tested. The existing manual square-pixel mode remains available (1–20 CSS pixels), including on high-DPI displays.

This changes point footprints only; it does not interpolate a surface or add survey data. Extreme close-ups and genuinely sparse regions can still contain gaps. COPC refinement adds actual source points as you zoom in. For online clouds the automatic diameter follows the finest visible loaded block.

## COPC transport (developer reference)

The shared `openSource({ kind: 'copc', url }, context)` transport remains available internally. The current layer interface has no manual URL field. The server must support byte ranges (206 responses) and allow CORS from the editor's origin, including the `Range` header. A server that returns the entire file is rejected. Ordinary remote LAZ and EPT are not COPC and are not supported by this URL loader. Public URLs and signed URLs work; cross-origin cookies are not sent.

The plugin reads the LAS header, WKT and COPC hierarchy, fits the source extent, then requests only nodes intersecting the camera frustum, including height, pitch and manual XYZ offsets. CRS comes from the source WKT, falling back to the selected CRS only if WKT is absent. Horizontal and declared height units are converted to metres; vertical datums are not transformed. Terrain or a manual Z offset may be necessary, especially at close zooms.

Levels are additive: coarse parent points remain visible while finer nodes arrive. Screen-space spacing drives refinement, with coarse nodes first and central nodes preferred at the same depth. Loading is debounced during camera movement and decoding runs one node at a time in a Worker. Obsolete decoded results are discarded. Unchecking the layer pauses requests and retains the bounded cache; checking it resumes. Collapsing its settings leaves the cloud visible. **Cancel loading** pauses the source and becomes **Resume loading**. **Clear** releases the previous stream; an internal caller can also dispose a session when replacing it.

**Cloud memory (MiB)** defaults to 128, adjustable from 64 to 512. The estimate reserves 32 MiB for metadata/decoder work and conservatively counts 96 bytes per resident point, capped at two million points and 128 resident blocks. Hidden nodes form an LRU cache; they are removed, freeing editor CPU/GPU geometry, before new allocations exceed the point budget. Lowering the budget evicts surplus blocks. Hierarchy metadata has its own 8 MiB bound. This bounds retained cloud data, not the browser process, map tiles, driver allocations or garbage collector timing. The status shows points, blocks, deepest visible level, estimated usage and whether detail is limited by the budget.

Each request is limited to 8 MiB, each hierarchy page to 1 MiB, and decoded LAS records for one node to 32 MiB. Sources with larger indivisible nodes/pages fail with an explicit error instead of bypassing these limits. Unsupported projections need further CRS support. No network point-cloud files are bundled. Automatic profiles retain dataset-specific attribution and licence references; other URLs need their own provenance review.

For a public smoke test, the COPC project uses [Autzen](https://s3.amazonaws.com/hobu-lidar/autzen-classified.copc.laz). Testing fetches ranges only; this repository does not redistribute that dataset. Automated tests cover HTTP range rejection, frustum/LOD selection, additive parents, cache eviction and stale camera results; historical browser smoke checks also covered real COPC decoding and switching back to Lamlash through the former source selector.

## Other sources

[CLSS (Slovenia) and PNOA 3D (Spain): checked formats, access limits and proposed integration paths](docs/source-feasibility.md).

## Source and CRS infrastructure

Source descriptions live in `src/sources/catalog.ts`; they declare a stable ID, translated name, transport kind, default CRS, attribution, portal and an optional tile-index URL. Add a source using an existing transport by adding one descriptor. `src/sources/open.ts` constructs transport sessions through the shared `SourceSession` lifecycle: camera, budget, pause/resume, extent and disposal. New transport implementations belong in that directory. File picking remains a local-file UI operation.

`src/crs.ts` owns projection definitions for all paths: local files, COPC hierarchy selection, streamed nodes and whole-file tiles. Add a CRS there for a named UI option, or choose **Custom PROJ / WKT**. Definitions are validated before loading and resolved before sending them to a Worker. Arbitrary EPSG codes are not fetched automatically. Declared units are converted to metres; no vertical datum or geoid transformation is performed. D96/TM uses the approximate zero-parameter ETRS89-SVN → WGS84 transform; the BNG approximation still has no OSTN15/OSGM15 grids.

## Ordinary LAS/LAZ tile transport (developer reference)

The tile transport and CLSS metadata remain internal modules; the layer interface no longer exposes multi-file selection or a tile-index URL. Open a downloaded CLSS file through **Lidar data from file**, then choose EPSG:3794 under **Settings** to decode it again. The separate **Slovenia — LSS / ARSO tiles** layer automatically streams the earlier survey (see below).

Only headers of local files are read initially. The tile session selects visible files using 3D camera bounds and manual XYZ offsets, loads/decodes one file at a time, and allocates a point quota across visible tiles. Plain LAS is sampled directly; LAZ is decoded sequentially with laz-perf, retaining only sampled records instead of allocating the full uncompressed tile. Workers are terminated after each tile, releasing their WASM heap. Hidden geometry uses a bounded cache and is disposed when evicted. As fewer tiles become visible, undersampled files can be decoded again with a larger quota. Ordinary LAZ still requires a whole-file read; COPC remains the efficient option for spatial refinement within a file.

The tile budget conservatively reserves **32 MiB + twice the largest selected compressed file**, then counts 96 bytes per retained/displayed point. The estimate includes input bytes and a WASM copy; it does not cap total browser/driver memory or garbage-collector timing. At most 32 visible tiles, 128 cached blocks, one million sampled points per tile and two million per source are retained. Individual tile files are limited to 192 MiB and are skipped if their indivisible input cannot fit the selected budget. Increasing memory can enable those files. Local single-file mode keeps its previous 64 MiB limit.

For programmatic remote tile sessions, `loadTileIndex` accepts a direct JSON index URL. Its server and tile servers need CORS. Indexes are versioned, limited to 4 MiB / 10,000 entries, with explicit native-coordinate 3D bounds and file byte lengths:

```json
{
  "version": 1,
  "name": "My point-cloud tiles",
  "crs": "EPSG:3794",
  "attribution": "Data producer and applicable attribution",
  "tiles": [
    {
      "id": "tile-1",
      "url": "tile-1.laz",
      "bytes": 12345678,
      "bounds": [462000, 102000, 250, 463000, 103000, 500]
    }
  ]
}
```

This is a schema example, not a CLSS endpoint or an actual tile. URLs resolve relative to the index. Bounds are `[minX,minY,minZ,maxX,maxY,maxZ]` in the declared CRS, and `bytes` must be the actual tile length. A CRS can also be a full PROJ/WKT definition; when omitted, the selected CRS is used. Incorrect or oversized indexes and downloads are rejected before bypassing the budget. Adding official CLSS discovery later requires a provider/index adapter, without a new editor rendering API.

## Layer settings layout

The local-file layer initially shows **Add LAS/LAZ file** and **Open Lamlash Sample**. Selecting a file reveals point sizing, **Settings**, **ⓘ Source information**, loading actions, **Point categories** and **Offset**. Coordinate-system controls and the automatic layers’ cloud memory budget are under **Settings**. Changing the file CRS decodes the retained local file again; for a custom definition, commit the PROJ/WKT field to apply it. Source information, categories and offsets are collapsed by default. Attribution and source links remain visible. The sample has its own layer and credit; automatic regional layers have no file picker.

## Loading status

Loading status appears in the editor’s bottom status bar alongside API loading, using the same pulsing dot and colors. Reading, downloading and decoding details are available in the tooltip; reported percentages appear in the message. Completion briefly shows statistics and then hides, while errors remain visible. Collapsing layer settings keeps loading and status active; turning the layer off clears its status. Regional layers load the visible area automatically; local files are selected individually.

## Automatic LSS / ARSO loading (v0.6)

Reload an updated editor, enable LiDAR and choose **Slovenia — LSS / ARSO tiles**. Automatic loading starts on selection. Move to Slovenia and zoom to **16 or closer** in overview mode. When clipping to a focused building, its bounded area loads at any zoom. The loader selects the closest visible grid cells, requests only relevant COPC octree blocks via HTTP Range, and refines them as you approach. In overview mode, existing tile sessions are retained down to zoom 15 to avoid reloading around the zoom-16 boundary; below that it releases them and asks you to zoom in; it does not start downloading the country. After cancellation, **Resume loading** continues the current stream (or restarts a local file/sample/header read). After clearing, **Load again** restarts the current source. LSS/ARSO has no manual file/index or start controls; loading begins automatically. Changing source stops the previous stream.

Data are streamed directly from the existing [Flai Open LiDAR Data collection](https://registry.opendata.aws/open-lidar-data/), dataset `data/SI/GURS/LSS_2011-2015/copc/`. This is the earlier ARSO/LSS survey, separate from CLSS 2023–2025. The tested mirror supports anonymous CORS and HTTP Range, so no proxy, server, cloud account or new infrastructure is needed. The editor/plugin remain static GitHub-hosted assets. Availability depends on this third-party mirror.

The repository contains only a **~200 KiB index of 21,261 actual tile names**, not the national point clouds. `npm run sources:update-slovenia` rebuilds it from the public S3 listing, without downloading point data; normal builds/tests need no network. Tile filenames encode 1 km cells in EPSG:3794. Geographic camera bounds select candidates, then each file's own 3D hierarchy provides precise visibility and detail selection. Manual XYZ offsets are accounted for in discovery and rendering.

There are at most four active files (fewer at small memory budgets), one shared Worker/WASM heap, one compressed-block fetch/decode job at a time, and 128 total retained blocks. The estimate reserves 48 MiB for decoder, compressed input and up to 2 MiB metadata per active file; the remaining budget is divided between file sessions at 96 bytes per point, with two million points aggregate maximum. Quotas are reduced before opening more sessions. Queued work checks current visibility and memory again before fetching; obsolete results are discarded. Leaving a file's selected area disposes its buffers. The status reports aggregate points, loaded/selected files, depth, blocks and estimated memory.

On an older editor, manual files and COPC URLs still work, while automatic discovery explicitly requests an editor update. Current snapshots must include `bounds` and `center`; no new renderer or decoder was added to the editor.

Attribution: **Slovenian Environment Agency (ARSO), classified LiDAR point cloud, 2011–2015, CC BY 4.0**. COPC distribution: **Flai Open LiDAR Data**. [Dataset terms](https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/SI/GURS/LSS_2011-2015/license/Lidar_pogoji_uporabe.pdf) confirm commercial/non-commercial use, sharing and processing with source/type/date attribution. No OSM objects are edited or source-tagged automatically; changeset reference attribution is handled separately by updated editors as described above.

## Clip to building (v0.7)

Reload the updated editor. In building mode, point-cloud clipping follows the editor’s **Show Surroundings** control (Shift+N): with surroundings hidden, points are clipped to the focused building footprint and its 2 m horizontal buffer; with surroundings shown, clipping is removed. There is no separate clipping checkbox. Reload an updated editor to receive surroundings changes; older editor builds keep building clipping enabled. Concave outlines, holes and multiple polygons are supported. Clipping follows building edits, newly streamed blocks and manual XY offsets. It changes displayed points only; cached point data remain available when surroundings are shown. Outside building mode clipping is removed and the cloud is not clipped.

## Stable detail while moving (v0.7.1)

Loaded blocks receive priority at the same octree depth and a lower LOD exit threshold. Cached blocks stay displayed during rotation and zooming, until evicted under the memory/block limits. The shared memory/block limits still apply. Replacement evicts old geometry only after the new block has decoded, immediately before upload. Visible-file discovery also has a small retention margin to avoid switching files near a grid boundary.

Camera updates no longer continually postpone the loader; updates received while busy request a subsequent pass. A failed block does not stop other pending work. Temporary block/hierarchy failures retry automatically up to three times with 1/2/4-second delays; Resume allows another attempt. The point count includes retained displayed blocks, which may extend beyond the viewport or building clip.

## Foreground coverage and zoom (v0.7.2)

File selection now tests conservative 3D tile bounds against the camera frustum and ranks their visible screen intersection, including boxes crossing the near plane. It no longer relies solely on geographic distance between tile centres and the map centre. The Slovenia index uses a conservative elevation range of −100…3200 m for initial discovery; each loaded file supplies its own exact hierarchy bounds.

With surroundings hidden in building mode, the building’s buffered geographic extent also constrains file and octree discovery. The same building keeps its tile set during zoom, and the memory budget is spent on that area. Clipping still uses the exact polygon in the renderer; the discovery extent is a conservative rectangle.

Dense nodes are uniformly sampled in the Worker to fit a bounded share of the point budget, rather than rejected wholesale. Raw compressed nodes still obey the existing fetch/decoder limits. If a tile’s share shrinks, its cached decoded geometry can be resampled locally without a network round trip, retaining spatial coverage. Sampling is indicated by **detail limited by budget**; it trades density for coverage and does not guarantee every original point is shown.

## Building-area density and budget fixes (v0.7.3)

With building clipping enabled, the Worker filters decoded points to a conservative rectangle around the building before sampling. The point budget therefore prioritizes the building area; exact polygon clipping remains in the editor. Changing the building region or manual XY offset reloads cropped blocks; changing zoom alone keeps them. Geographic search padding is approximately one metre regardless of the source CRS units. If the budget shrinks during decoding, the result is sampled again before upload.

## Default building clipping and low-zoom retention (v0.7.4)

Building clipping (+2 m) is enabled by default. A focused building loads at any map zoom, avoiding tile disposal when a low, pitched camera crosses zoom 16. In overview, loading starts at zoom 16 and existing sessions remain eligible down to zoom 15, subject to visibility and memory limits.

## Follow Show Surroundings (v0.7.5)

Point-cloud clipping now follows the editor’s Show Surroundings control (Shift+N). Hiding surroundings clips points to the focused building with a 2 m buffer and restricts COPC discovery to that area. Showing surroundings removes both restrictions. The separate clipping checkbox has been removed. Update and reload the editor to receive surroundings state; older builds retain building clipping.

## Point categories (v0.7.6)

Expand LiDAR layer settings in **Map layers → Plugin layers** to toggle unclassified points, ground, low/medium/high vegetation, buildings, water, noise and other classes. All categories start enabled. Expand **Point categories** to change individual categories; there is no separate category reset button. Filters apply immediately to cached and newly loaded LAS/LAZ, tile and COPC data without downloading them again, and combine with Show Surroundings clipping. Selected categories, XYZ offsets and layer visibility are saved in this browser and restored after reloading. Automatic sources resume when the layer is restored; local files must be selected again. Missing classification is treated as unclassified; classification errors in source data are retained. Update the editor to use this feature.

## Reloading and close-up coverage (v0.7.7)

The plugin stores category filters, XYZ offsets, layer visibility and per-layer preferences in browser localStorage. Restoring an enabled automatic source resumes its visible-area loading. Local file contents and downloaded points are not stored. Storage failures leave the current session usable. These preferences belong to the browser profile and editor origin, rather than the OSM account.

At close zoom, COPC file discovery prioritizes horizontal overlap with the visible area before ranking tall 3D discovery boxes. This prevents nearby files whose bounding boxes cross the camera near plane from displacing the file directly under the viewport. The point and file budgets remain bounded.

## Screen density and visible-area refinement (v0.7.8)

Automatic sizing uses projected screen density to limit crowded footprints, with a 1–6 CSS pixel range. A bounded sample of displayed points estimates local density; hidden classes and building clipping are respected. Fixed Pixels mode retains its manual size. This requires an updated editor for the screen-density cap.

COPC decoding crops to a padded, quantized viewport area before sampling in map mode. Minor camera movements reuse that area; approaching or moving beyond it refines the new area. Nodes and hierarchy pages are prioritized by projected detail error, including distance, while retaining the additive ancestors. Most of the file budget goes to files overlapping the viewport; surrounding files retain a small share. Previously sampled nodes can refine when their allocation increases. Point, block and decoder limits still apply: this improves visible density but does not promise every source point or remove occluded/background returns.

## Explicit-file automatic profiles (v0.7.9)

**USA — NOAA Southern Tampa Bay (2021)** indexes 3,180 COPC files; **England — Environment Agency (2022)** indexes 5,887 files. Their explicit native 3D bounds support irregular filenames, partial tiles and overlapping surveys. Both reuse the shared streaming Worker, camera selection, category filters, offsets and bounded memory/block budgets. NOAA classes 40–43, 45 and 65 have separate category toggles and colours (see below). EA files without WKT use the profile’s EPSG:27700 fallback.

Indices and provenance are described in [public/sources](public/sources/README.md). Height alignment is manual: source heights are retained, and BNG remains approximate without OSTN15 grids. These profiles have been loaded and rendered in the editor; that check does not establish survey accuracy or vertical alignment.

## Regional layers (v0.7.9)

Coverage is tested against exact native file rectangles (or compact Slovenia cells), using the unshifted map centre, independently of zoom and category filters. Indices are bounded and loaded once per plugin activation for discovery; point clouds load only for enabled layers. Inside data gaps an unchecked source disappears. On index failure the layer remains accessible and its status reports the error, rather than silently claiming no coverage. Enabled sources continue to use viewport/frustum selection and pause when unchecked. Each source’s memory setting applies to that layer; simultaneously enabled layers have separate budgets.

## NOAA topobathymetric categories

The category list includes separate controls and colour swatches for the Southern Tampa Bay classes:

| Code | Category | Colour |
| --- | --- | --- |
| 40 | Bathymetric bottom | Deep blue |
| 41 | Water surface | Cyan |
| 42 | Derived water surface | Violet |
| 43 | Submerged objects | Magenta |
| 45 | No bottom detected | Orange |
| 65 | Auxiliary temporal surface | Slate blue |

These colours are shared by local LAS/LAZ, whole-file tiles and streamed COPC decoding. Unknown classes remain grey under **Other classes**; class 44 is not declared by this NOAA collection and remains there. Class meanings follow the dataset metadata rather than inferring objects from geometry. Saved filters use numeric class codes, so previously hidden NOAA classes remain hidden in their new categories. Re-enable them individually if an earlier **Other classes** filter had hidden them. Reload an updated plugin build to receive the new palette and categories.

Reference: [NOAA Southern Tampa Bay metadata](https://www.fisheries.noaa.gov/inport/item/66913).

## Height colouring and Eye-Dome Lighting

Open a layer’s **Settings → Colouring** and switch between **Classification** and **Elevation Z — Viridis**. The height legend runs from dark violet (low) through green to yellow (high). The numerical limits below it describe source elevation plus the layer’s Z offset, in metres. This is not height above ground or a conversion to sea-level height.

By default, the range is estimated from the 2nd–98th percentile of currently displayed loaded points, using one bounded sample across the whole layer. Category filters, building clipping and hidden blocks are respected. New streamed data or filtering can change the automatic range. Enable **Fix elevation range** to capture the current range, then edit **Minimum Z (m)** and **Maximum Z (m)**. Limits must be finite and minimum must be below maximum; points outside them use the endpoint colours. Disable the checkbox to return to automatic limits. Fixed limits, colouring mode and EDL are saved independently for local files, Lamlash and each regional layer.

**Eye-Dome Lighting (EDL)** is an independent checkbox under the same settings. It enhances depth discontinuities with screen-space shading and combines with either colouring mode. It is off by default, adds a GPU depth pass and uses an additional viewport-sized render target. It preserves building/map occlusion and wireframe behaviour, and does not change point coordinates, filters, snapping or measurements. Disabling EDL on all layers or disabling the plugin releases its render targets.

These controls require an editor build with `setAppearance` and `getHeightRange`. Older editors keep displaying classification colours and show an update notice in the appearance settings. Height colouring, fixed ranges and EDL are available since plugin 0.7.12.
