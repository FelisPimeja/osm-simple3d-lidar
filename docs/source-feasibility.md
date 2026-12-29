# CLSS and PNOA 3D source feasibility

For the later USA/England/Netherlands/France investigation, see [Additional streaming LiDAR sources](streaming-sources.md).

Checked after the v0.4.0 COPC release and updated for v0.5.0. Slovenia local-tile profiles are implemented; automatic discovery from CLSS and rendering of PNOA meshes remain pending.

| Source | Confirmed delivery | Integration path |
| --- | --- | --- |
| [CLSS, Slovenia](https://clss.si/) | Classified LAZ downloads in 1 × 1 km sheets; live viewer transport unverified | Local tiles and EPSG:3794 supported in v0.5; identify the public streaming endpoint for automatic discovery |
| [PNOA OV 3D, Spain](https://github.com/osmlab/editor-layer-index/pull/3129) | Nested OGC 3D Tiles, b3dm containing textured glTF triangle meshes | Separate 3D Tiles plugin and a minimal editor mesh-rendering API |

## CLSS

[GURS's official announcement](https://www.gov.si/novice/2026-06-03-lidarski-podatki-za-celotno-slovenijo-dostopni-v-pregledovalniku-3d-podatkov/) confirms nationwide 2023–2025 coverage, free access without registration, sheets of 1 × 1 km, and downloads of up to ten sheets per operation. [The official data description](https://www.e-prostor.gov.si/podrocja/drzavni-topografski-sistem/daljinsko-zaznavanje/) lists GKOT classified point clouds at 10 points/m², plus DMR and DMP as LAZ, with the grid available through Javni geodetski podatki.

Both an HTTP client and a normal test browser received a Cloudflare security verification page (HTTP 403). No challenge was solved. Consequently the viewer's actual point transport, a direct COPC/EPT/Potree URL, its CORS/Range behavior and a sample tile's header/size have **not** been verified. A `.laz` download suffix alone does not establish COPC compatibility.

A [secondary description by a converter author](https://www.linkedin.com/posts/znidaricmarcel_lidar-pointcloud-e57-activity-7468005141686980608-y90O) identifies D96/TM (EPSG:3794) and CC BY 4.0. [EPSG:3794](https://epsg.io/3794) is the Slovene National Grid. Confirm CRS, height datum and source licensing from an actual sheet/header and the portal's data terms before adding a preset; the generic [E-prostor terms](https://www.e-prostor.gov.si/pogoji-uporabe/) do not by themselves establish that dataset's specific licence.

Version 0.5 exposes EPSG:3794 and custom PROJ/WKT definitions through a shared registry. The Slovenia profiles accept multiple downloaded LAS/LAZ files, up to 192 MiB per tile subject to the selected memory budget, while ordinary single-file mode retains its 64 MiB limit. Actual CLSS file sizes and headers remain unmeasured. If the portal supplies only ordinary LAZ, online spatial refinement needs an available spatial index/streaming service or prior conversion to COPC. A direct, Range/CORS-enabled COPC URL with supported WKT would already fit the v0.4.0 URL loader.

Next useful evidence: one GKOT sheet, its download URL and the viewer's metadata request for that sheet. Then verify header/WKT, `copc` VLR, Range/CORS and height alignment. Additional editor API work is unlikely for a point-cloud format adapter.

## PNOA OV 3D

[ELI issue #3127](https://github.com/osmlab/editor-layer-index/issues/3127) links the [root tileset](https://servicios3d.idee.es/pnoa-ma/json/tileset.json). PR #3129 adds a `3dtiles` source type and describes photogrammetric urban scenes. The [IGN November 2026 bulletin](https://www.ign.es/web/resources/acercaDe/Boletines/Boletin_IGN_nov_2026.pdf) announces this service.

Direct checks:

- Root asset version 1.1, additive country-level root with external city tilesets; tested city subtree uses replacement refinement.
- Tested subtree: `AND_2025_04003_ADR/tileset.json` → `L9/NP/0496_4063_-001_lv9_0.json`.
- That subtree references b3dm and further JSON children. It includes a large ECEF translation, approximately `[5109747.93, -268598.88, 3795006.73]` metres.
- A 2 KiB Range read of `L9/NP/0496_4063_-001_lv9_0.b3dm` returned 206, total tile size 7,512 bytes. Magic `b3dm`; embedded payload magic `glTF`, version 2. JSON has indexed triangle primitives, UVs, an embedded JPEG and `KHR_materials_unlit`.
- Tested JSON and b3dm responses allow `Access-Control-Allow-Origin: *`; b3dm also supplies `Content-Range`. No token was needed for these tested URLs.

The current point-cloud API cannot represent these textured surfaces. A separate 3D Tiles adapter should handle external tilesets, ECEF → local Mercator placement, geometric-error LOD, replacement coverage while children load, glTF/b3dm decoding and bounded geometry/texture caches. The editor would need an owned mesh overlay with shared depth rendering, visibility, XYZ offsets and explicit disposal; loading and scheduling should remain in the plugin. A library such as a Three.js 3D Tiles renderer is a candidate to evaluate before implementing traversal ourselves.

The PR's `license_url` points to a service directory. [IGN's published usage conditions](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf) describe CC BY 4.0 and visible source attribution; preserve the PNOA/producer/date attribution for the chosen dataset. This assessment concerns display, and does not establish OSM tracing permission.

PNOA is technically the more immediately verifiable online service, but its integration is a larger rendering task than adding another point-cloud source. CLSS remains the closer fit to the existing LiDAR plugin once an actual tile and streaming endpoint can be inspected.

## Follow-up: QGIS downloader cross-check

The supplied [nejcd/LidarSloveniaDataDownloader](https://github.com/nejcd/LidarSloveniaDataDownloader) was inspected at `d07bc9c510295ca708edf6f3ac9fcbef6a0be929` (2017-03-25). It concerns the earlier LSS/ARSO data, not the CLSS 2023–2025 portal. Its tile grid is bundled as Shapefiles, rather than fetched from CLSS. Fields `NAME` and `BLOK` identify the easting/northing tile and acquisition block. Its D96 `.prj` confirms EPSG:3794 parameters; the README also offers D48/GK (EPSG:3912). No QGIS plugin code or bundled grid was copied into this repository.

One actual grid record, `NAME=393_73`, `BLOK=b_11`, resolves to:

`https://gis.arso.gov.si/lidar/GKOT/laz/b_11/D96TM/TM_393_73.laz`

The original HTTP URL redirects to HTTPS. A header request returned 200, length 13,144,867 bytes; a 375-byte Range GET returned 206 and a valid LAS 1.2 / format 1 header with 2,888,217 points. The tested response to the editor Origin had no `Access-Control-Allow-Origin`, so direct browser access cannot be assumed. The tile was downloaded to a temporary directory for local testing, not redistributed in the repository. This is a useful earlier-survey integration test, not an address template for modern CLSS.

Version 0.5 adds shared source/CRS infrastructure, a CLSS profile defaulting to D96/TM and a separate LSS/ARSO profile. Both accept local tiles and the plugin's explicit remote tile-index format. Actual CLSS automatic discovery remains pending portal access. Mesh/3D Tiles sources remain a separate plugin proposal.

## Automatic access without new infrastructure (v0.6)

A live recheck confirmed that the original ARSO file still has no browser CORS, and the official ArcGIS fishnet endpoint returned HTTP 503. A separate server was rejected because hosting should remain within GitHub's free static setup. No server/proxy was deployed or included in the repository.

The existing [Flai Open LiDAR Data collection on AWS](https://registry.opendata.aws/open-lidar-data/) solves this for LSS: `data/SI/GURS/LSS_2011-2015/copc/`. Its public listing contains 21,261 COPC files. A Range request from the editor Origin returned HTTP 206 with `Access-Control-Allow-Origin: *`. The test file `TM_462_101.copc.laz` is 60,915,364 bytes, with 12,165,128 points; only header, hierarchy and selected node ranges were read. The mirror also hosts the original [ARSO usage conditions](https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/SI/GURS/LSS_2011-2015/license/Lidar_pogoji_uporabe.pdf), confirming CC BY 4.0 attribution of source, data type and date.

Version 0.6 uses this direct mirror with a small checked-in filename/cell index. No point-data mirror or paid cloud resource is created. Real browser checks around Ljubljana covered four selected files at 128 MiB, a single file at 64 MiB (about 63 MiB estimated while refining), switching adjacent cells, stopping below zoom 16, resuming after zooming in and cancellation. The editor API adds geographic bounds and center to existing camera snapshots; the complete streaming implementation remains in the plugin.
