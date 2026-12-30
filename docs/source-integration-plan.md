# First new-source integration: NOAA and Environment Agency

Status: implemented in v0.7.9. Two automatic presets use the shared explicit-file index. Documentation/screenshots were published separately in `e6ca871`.

## Reproducible real-data probe

```sh
npm run build
npm run sources:probe -- noaa
npm run sources:probe -- england
# Both, explicitly opting into network access:
npm run sources:probe -- all
```

The diagnostic downloads only bounded HTTP ranges, verifies CORS, reads the real COPC metadata/hierarchy, then passes one compressed node through the **built plugin Worker and WASM**. It checks finite projected positions, source-region placement, matching colours/classes and a second decode with a tight geographic crop. It never falls back to downloading a full cloud. Each source is limited to 8 MiB total network data and 32 requests; raw node decoding obeys the existing 32 MiB/2-million-point limits. Running `npm test` does not invoke this network probe.

These are decoder/transport checks in a Node harness, not a live-browser integration or a verified match to the editor's terrain/vertical datum.

### Measured results, 2026-12-29

| Check | NOAA Southern Tampa Bay | Environment Agency, England |
| --- | --- | --- |
| Sample | `20210126_341500e_3046000n_epsg32617.copc.laz` | `NU0444ne_P_12498_20220119_20220119.copc.laz` |
| Range requests | 7 | 5 |
| Downloaded bytes | 76,412 | 73,817 |
| Whole-file source points | 3,333,495 | 445,702 |
| Decoded node | `3-0-6-1` | `3-1-4-0` |
| Node points decoded | 770 | 1,353 |
| Points retained by tight crop | 4 | 12 |
| Projected origin (lon, lat, source height) | −82.604351878, 27.527924631, −1.46 m | −1.923461951, 55.697052083, 3.68 m |
| Classes in sampled node | 1, 7, 40, 42, 45 | 1, 2, 3 |
| WKT in file | Present | Absent |
| Vertical unit scale used | 1 | 1 |

URLs and dataset-specific rights references are in the [source shortlist](streaming-sources.md). The checked NOAA node is predominantly bathymetric: it does not demonstrate building classification or guarantee useful building coverage throughout this coastal survey. The current plugin exposes separate categories and colours for NOAA classes 40–43, 45 and 65; unknown classes remain under **Other classes**.

## Constraints confirmed by the probe

- **CRS fallback is necessary.** The checked Environment Agency file has no WKT. Set EPSG:27700 explicitly for the source/index. The NOAA file supplied usable WKT; its discovery index must still declare UTM zone 17N independently of individual headers. Do not rely on the current source menu's fallback when switching providers.
- **The Slovenia filename template is insufficient.** Current `CopcGridIndex` reconstructs each filename from a single `{x}/{y}` regular-cell scheme. NOAA names contain date, metre coordinates and CRS; EA names contain British National Grid letters, quadrant and survey/date fields. Multiple acquisitions may overlap.
- **Do not infer NOAA tile bounds from a presumed lower-left corner.** The tested filename contains northing `3046000`, while the COPC cube's northing interval is approximately `3045499.995…3045999.995`. Use documented tile footprints or actual header bounds.
- **Native header bounds differ from the octree cube.** An octree cube may extend beyond the actual survey data and be taller than the ground footprint. Discovery should use recorded tile bounds; the existing octree scheduler retains its own exact node bounds.
- **Heights remain source heights.** Successful reprojection and a scale of 1 do not establish vertical-datum alignment with Mapterhorn/Esri terrain. Verify alignment visually and preserve source height metadata/offsets.

## Implemented discovery

The [version-2 explicit file index](copc-file-index.md) contains exact native 3D bounds and independent file IDs/URLs. `npm run sources:update-files` reads the mirror’s DBF metadata, validates names, CRS, bounds and point counts, then generates 3,180 NOAA and 5,887 EA entries. Bounds come from `bbox3D`, never filename inference. Slovenia’s version-1 compact index remains supported unchanged.

Both profiles share CopcStream/CopcPool, four-file selection, aggregate memory/point/block limits, geographic crop, category filters, offsets and lifecycle cleanup. EA uses an explicit BNG fallback for files missing WKT; NOAA discovery uses EPSG:32617. Indices retain attribution, licence, acquisition and vertical-datum notes. These are selected collections with gaps, not complete national coverage.

## Live editor verification

A separate local editor instance loaded the built plugin and indices over a different origin, exercising CORS and Worker asset resolution. NOAA rendered 816,509 points from four files (32 blocks, approximately 123/128 MiB). Switching to EA cleared the preceding source and rendered 623,766 points from two files (38 blocks, approximately 106/128 MiB) around −1.92346, 55.69705. Both refined to level 3 and reported the budget limit normally. The check used map mode without terrain; it verifies loading, horizontal placement and rendering, not vertical datum alignment or survey accuracy.

Offline tests cover invalid metadata/URLs/bounds, overlapping and non-square files, viewport/offset selection, quota shares, real generated indices, CRS fallbacks, extent fitting, session namespacing and disposal, alongside existing streaming/Slovenia tests.

USGS 3DEP remains a separate EPT adapter task. AHN remains blocked by CORS in the checked hosting configuration. Neither is treated as an ordinary COPC source.
