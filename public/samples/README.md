# Lamlash prototype sample

`lamlash-st-georges.laz` is a crop of the Scottish Land LiDAR Programme point cloud around St George's Church, Lamlash, Isle of Arran. It contains 663,010 points (LAS 1.4, point format 6), approximately 3.7 MiB.

Source: https://srsp-open-data.s3.eu-west-2.amazonaws.com/lidar/national-lidar-programme/laz/27700/gridded/NS0331_10PPM_LAZ_ScotlandNationalLiDAR.laz

Dataset: https://registry.opendata.aws/scottish-lidar/

© Crown copyright Scottish Government. Contains public sector information licensed under the Open Government Licence v3.0: https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/

Accessed 2026-12-28. Modified by cropping only; original coordinates, heights and point attributes are retained. The source tile's creation year is 2025.

CRS: British National Grid, EPSG:27700; source vertical datum is retained. The prototype uses an approximate Helmert transform, without OSTN15/OSGM15 grids. Manual horizontal and vertical alignment may be necessary. Without terrain the editor's ground is zero; use the Z offset to align the cloud.

Reproduce with Python (`pip install laspy lazrs`):

```python
import laspy

source = laspy.read('NS0331_10PPM_LAZ_ScotlandNationalLiDAR.laz')
mask = ((source.x >= 203180) & (source.x <= 203330)
        & (source.y >= 631700) & (source.y <= 631880))
crop = laspy.LasData(source.header.copy())
crop.points = source.points[mask].copy()
crop.write('lamlash-st-georges.laz')
```
