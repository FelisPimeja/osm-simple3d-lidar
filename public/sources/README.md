# Slovenia LSS / ARSO tile index

`slovenia-lss.json` lists actual COPC filenames from the existing public [Flai Open LiDAR Data](https://registry.opendata.aws/open-lidar-data/) dataset `s3://open-lidar-data/data/SI/GURS/LSS_2011-2015/copc/`.

The compact cells `[easting_km, northing_km]` encode the provider's 1 km D96/TM (EPSG:3794) filenames. Regenerate with `npm run sources:update-slovenia`. This index was checked on 2026-12-28 and contains 21,261 cells. No national LAZ/COPC point files are redistributed in this repository. Camera bounds choose files; each COPC header/hierarchy supplies the actual 3D data bounds and LOD.

Attribution: Slovenian Environment Agency (ARSO), classified LiDAR point cloud, 2011–2015, CC BY 4.0. COPC distribution: Flai Open LiDAR Data. [Source terms](https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/SI/GURS/LSS_2011-2015/license/Lidar_pogoji_uporabe.pdf). Keep source/type/date attribution when using these data. Availability and coverage depend on the upstream collection.
