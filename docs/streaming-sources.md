# Additional streaming LiDAR sources

Research checked 2026-12-29. No new runtime sources or release assets were changed. Small HTTP metadata/header checks establish transport and format, not a complete browser/rendering test. Automatic discovery still needs a source-specific index adapter.

## Shortlist

| Source | OSM reuse evidence | Streaming and current integration fit |
| --- | --- | --- |
| USA — NOAA NGS Southern Tampa Bay, 2021 | [Dataset metadata](https://www.fisheries.noaa.gov/inport/item/66913) identifies NOAA NGS and lists no access restrictions; use constraints concern age and critical-use limitations. The [Flai catalog](https://github.com/flai-ai/open-lidar-data) links its NOAA datasets to [NOAA licensing](https://nauticalcharts.noaa.gov/data/data-licensing.html). Keep dataset-specific provenance rather than assuming every NOAA-hosted third-party dataset has identical rights. | COPC on the same public mirror already used by the Slovenia source. Tested file: 206, CORS `*`, valid LAS/COPC header. Best US candidate for an existing COPC URL workflow; coastal regional coverage, not nationwide. |
| USA — USGS 3DEP | [USGS National Map terms](https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map) state public domain; [AWS registry](https://registry.opendata.aws/usgs-lidar/) identifies the public streaming resource and its licence. | Free anonymous **EPT**, with a STAC catalog. An EPT sample returned 200 and CORS `*`. Requires an EPT hierarchy/transport adapter: `ept.json` is not a COPC URL. The separate raw-LAZ `usgs-lidar` bucket is Requester Pays; use `usgs-lidar-public` for this candidate. |
| England — Environment Agency | [Publisher's point-cloud dataset](https://dsp.environment.data.gov.uk/dataset/094d4ec8-4c21-4aa6-817f-b7e45843c5e0) specifies the Open Government Licence; [mirror catalog](https://github.com/flai-ai/open-lidar-data) identifies OGL v3 and Environment Agency attribution. [OSMF guidance](https://osmfoundation.org/wiki/Licence/Licence_Compatibility#Open_Government_Licence_(OGL)_based_licences) recognises OGL v3 compatibility, subject to provenance. | COPC on the existing mirror. Tested 2022 file: 206, CORS `*`, valid LAS/COPC header. Existing BNG projection support applies, with its documented approximate horizontal transformation and unchanged source heights. |
| Netherlands — AHN | [AHN publication](https://www.ahn.nl/dataroom) links its sheet index. [AHN Streamer documentation](https://github.com/jvdkwast/ahn-streamer) distinguishes AHN1–4 CC0 from AHN5–6 CC BY 4.0; the [OSM contributor register](https://wiki.openstreetmap.org/wiki/Contributors#AHN_/_Dataroom_Caribisch_Nederland_/_Het_Waterschapshuis) records AHN permission. Prefer AHN4 CC0 for an initial integration. | Official 1 km COPC sheets in RD New, EPSG:28992. Tested AHN4 file: 206 and COPC confirmed, **no Access-Control-Allow-Origin** for either localhost or the published editor origin. Browser access is blocked until the provider enables CORS or a suitably licensed CORS-enabled mirror is identified. |
| France — IGN LiDAR HD | [Official dataset record](https://www.data.gouv.fr/datasets/nuages-de-points-lidar-hd) specifies Licence Ouverte 2.0. Preserve IGN attribution and acquisition/update metadata; document OSM attribution handling before approving an automatic preset. | Direct COPC, tested 206 and CORS `*`. Technically promising for the existing URL loader; needs tile discovery and a source-specific attribution review. |

## Reproducible transport checks

Only the first **589 bytes** of each COPC below were requested, with `Range: bytes=0-588` and `Origin: http://127.0.0.1:5173`. Responses were checked for `LASF` and the `copc` VLR. Total sizes below are response Content-Range totals, not downloaded bytes. Servers and availability can change.

### NOAA, Southern Tampa Bay

```text
https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/US/NOAA/NGS_Topobathy_Lidar_2021_South_Tampa_Bay/copc/20210126_341500e_3046000n_epsg32617.copc.laz
```

HTTP 206; 589 bytes received; total 23,429,127 bytes; `Access-Control-Allow-Origin: *`. The mirror documents UTM zone 17N, EPSG:32617. The source has bathymetric classifications beyond the usual land classes; these appear under **Other classes** in the current plugin. Source heights must retain their documented datum: no automatic vertical-datum conversion is performed.

Other US NOAA mirror prefixes found in the public listing:

```text
data/US/NOAA/NGS_Topobathy_Lidar_2021/copc/
data/US/NOAA/NGS_Topobathy_Coastal_VA_NC_SC/copc/
```

Their individual metadata and files were not checked in this pass. Do not equate this coastal coverage with all of USGS 3DEP.

### Environment Agency, England

```text
https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/UK/DEFRA/LIDAR_2022/copc/NU0444ne_P_12498_20220119_20220119.copc.laz
```

HTTP 206; 589 bytes received; total 2,048,828 bytes; CORS `*`. Mirror CRS: EPSG:27700. Retain Environment Agency / OGL attribution and survey date. This is a point cloud, unlike a raster DTM/DSM or a WMS shaded-relief layer.

### USGS 3DEP, EPT example

```text
https://s3-us-west-2.amazonaws.com/usgs-lidar-public/NV_Humboldt_1_2021/ept.json
```

HTTP 200; 2,534-byte JSON metadata; CORS `*`; `dataType: laszip`, `hierarchyType: json`, horizontal CRS EPSG:3857. No point nodes were downloaded. Dataset selection can start from the STAC catalog linked by the [AWS registry](https://registry.opendata.aws/usgs-lidar/). The plugin currently supports COPC, not EPT.

### AHN4, browser blocker

```text
https://basisdata.nl/hwh-ahn/AHN4_KM/01_LAZ/AHN4_C_098000_477000.COPC.LAZ
```

The official URL returned 307 to:

```text
https://fsn1.your-objectstorage.com/hwh-ahn/AHN4_KM/01_LAZ/AHN4_C_098000_477000.COPC.LAZ
```

The final server returned 206; total 248,534,833 bytes; COPC confirmed. CORS permission was absent for both `http://127.0.0.1:5173` and `https://felispimeja.github.io`. A successful curl/QGIS download therefore does not establish browser compatibility. The official index is linked from the AHN Dataroom; its GeoPackage is not the plugin's current JSON tile-index schema.

### IGN, France

```text
https://data.geopf.fr/telechargement/download/LiDARHD-NUALID/NUALHD_1-0__LAZ_LAMB93_OO_2025-03-14/LHD_FXX_0877_6382_PTS_LAMB93_IGN69.copc.laz
```

HTTP 206; 589 bytes received; total 229,729,892 bytes; COPC confirmed; CORS `*`. Filename indicates Lambert-93 / IGN69; confirm the actual WKT and height metadata before a preset. No full decoding or visual alignment test was performed.

## Follow-up decoder check

The NOAA and Environment Agency example files passed bounded real-node decoding through the built Worker, including crop-before-sampling. Version 0.7.9 includes explicit-bound automatic profiles for Southern Tampa Bay (2021) and the mirrored EA 2022 collection, verified loading and rendering in the editor. See the [integration notes](source-integration-plan.md). Vertical alignment remains manual; these profiles require the updated editor’s coverage-toggle API.

## Remaining integrations

USGS needs an EPT adapter. Revisit AHN after CORS is resolved; complete source-specific attribution and tile discovery for IGN before adding its automatic preset. Other NOAA collections require their own indices and provenance checks.
