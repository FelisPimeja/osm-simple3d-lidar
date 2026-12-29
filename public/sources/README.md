# Automatic COPC source indices

`slovenia-lss.json` lists actual COPC filenames from the existing public [Flai Open LiDAR Data](https://registry.opendata.aws/open-lidar-data/) dataset `s3://open-lidar-data/data/SI/GURS/LSS_2011-2015/copc/`.

The compact cells `[easting_km, northing_km]` encode the provider's 1 km D96/TM (EPSG:3794) filenames. Regenerate with `npm run sources:update-slovenia`. This index was checked on 2026-12-28 and contains 21,261 cells. No national LAZ/COPC point files are redistributed in this repository. Camera bounds choose files; each COPC header/hierarchy supplies the actual 3D data bounds and LOD.

Attribution: Slovenian Environment Agency (ARSO), classified LiDAR point cloud, 2011–2015, CC BY 4.0. COPC distribution: Flai Open LiDAR Data. [Source terms](https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/SI/GURS/LSS_2011-2015/license/Lidar_pogoji_uporabe.pdf). Keep source/type/date attribution when using these data. Availability and coverage depend on the upstream collection.

## Explicit file indices

`noaa-tampa-2021.json` contains 3,180 files from NOAA NGS Southern Tampa Bay (2021), EPSG:32617. `ea-england-2022.json` contains 5,887 files from the mirrored Environment Agency 2022 collection, EPSG:27700. Coverage is regional/patchy and may include overlapping acquisitions. No cloud point data are redistributed.

Regenerate with `npm run sources:update-files`. The bounded generator reads the mirror’s DBF metadata (at most 16 MiB per collection), taking exact native bounds from `bbox3D`, not inferred filename cells. The resulting version-2 indices include file URLs, IDs, point counts, bounds, acquisition/height notes and provenance. Runtime index downloads are limited to 4 MiB. See the [format](../../docs/copc-file-index.md).

NOAA: NOAA National Geodetic Survey, Southern Tampa Bay topobathymetric LiDAR, 2021; COPC distribution: Flai Open LiDAR Data. [Dataset metadata and use constraints](https://www.fisheries.noaa.gov/inport/item/66913), [NOAA licensing](https://nauticalcharts.noaa.gov/data/data-licensing.html).

England: Environment Agency LiDAR, 2022. Contains public sector information licensed under the Open Government Licence v3.0. COPC distribution: Flai Open LiDAR Data. [Publisher dataset](https://dsp.environment.data.gov.uk/dataset/094d4ec8-4c21-4aa6-817f-b7e45843c5e0), [OGL v3](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

Source height datums are not transformed. BNG uses the existing approximate horizontal transform without OSTN15/OSGM15 grids. Retain the source attribution when using these data; the plugin creates no source tags or edits automatically.
