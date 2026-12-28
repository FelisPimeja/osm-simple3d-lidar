# CLSS and PNOA 3D source feasibility

Checked 2026-12-28 after the v0.4.0 COPC release. These are integration findings; neither source has been added to the plugin.

| Source | Confirmed delivery | Integration path |
| --- | --- | --- |
| [CLSS, Slovenia](https://clss.si/) | Classified LAZ downloads in 1 × 1 km sheets; live viewer transport unverified | Add source CRS/local-file support first; identify the viewer's public streaming endpoint before choosing an online adapter |
| [PNOA OV 3D, Spain](https://github.com/osmlab/editor-layer-index/pull/3129) | Nested OGC 3D Tiles, b3dm containing textured glTF triangle meshes | Separate 3D Tiles plugin and a minimal editor mesh-rendering API |

## CLSS

[GURS's official announcement](https://www.gov.si/novice/2026-06-03-lidarski-podatki-za-celotno-slovenijo-dostopni-v-pregledovalniku-3d-podatkov/) confirms nationwide 2023–2025 coverage, free access without registration, sheets of 1 × 1 km, and downloads of up to ten sheets per operation. [The official data description](https://www.e-prostor.gov.si/podrocja/drzavni-topografski-sistem/daljinsko-zaznavanje/) lists GKOT classified point clouds at 10 points/m², plus DMR and DMP as LAZ, with the grid available through Javni geodetski podatki.

Both an HTTP client and a normal test browser received a Cloudflare security verification page (HTTP 403). No challenge was solved. Consequently the viewer's actual point transport, a direct COPC/EPT/Potree URL, its CORS/Range behavior and a sample tile's header/size have **not** been verified. A `.laz` download suffix alone does not establish COPC compatibility.

A [secondary description by a converter author](https://www.linkedin.com/posts/znidaricmarcel_lidar-pointcloud-e57-activity-7468005141686980608-y90O) identifies D96/TM (EPSG:3794) and CC BY 4.0. [EPSG:3794](https://epsg.io/3794) is the Slovene National Grid. Confirm CRS, height datum and source licensing from an actual sheet/header and the portal's data terms before adding a preset; the generic [E-prostor terms](https://www.e-prostor.gov.si/pogoji-uporabe/) do not by themselves establish that dataset's specific licence.

The current local-file UI has three explicit CRS options and a 64 MiB limit. It does not yet expose EPSG:3794 or inspect local WKT automatically. Small, cropped CLSS LAZ files could use the existing decoder/renderer after that CRS addition. Full 1 km sheets may exceed the local-file limit; actual size remains unmeasured. If the portal supplies only ordinary LAZ, online spatial refinement needs an available spatial index/streaming service or prior conversion to COPC. A direct, Range/CORS-enabled COPC URL with supported WKT would already fit the v0.4.0 URL loader.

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
