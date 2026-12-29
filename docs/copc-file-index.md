# Explicit COPC file index

Version 2 supports irregular filenames, partial footprints and overlapping surveys. The existing compact Slovenia version-1 grid remains supported. A source descriptor’s `automaticIndex` resolves relative to the built plugin.

```json
{
  "version": 2,
  "name": "Example survey",
  "crs": "EPSG:32617",
  "baseUrl": "https://example.org/copc/",
  "attribution": "Provider, survey and date",
  "licenseUrl": "https://example.org/licence",
  "sourceUrl": "https://example.org/survey",
  "acquisition": "2021",
  "verticalDatum": "Source heights; no vertical transformation",
  "files": [
    {"id": "survey-a", "url": "survey-a.copc.laz",
     "bounds": [341500, 3045500, -70, 342000, 3046000, 65],
     "pointCount": 3333495}
  ]
}
```

Required fields are version, name, CRS, base URL, attribution and a nonempty files array. CRS must resolve through the plugin registry or a supported PROJ/WKT definition; it drives discovery and provides the missing-WKT fallback. File WKT takes precedence when present. Bounds are `[minX,minY,minZ,maxX,maxY,maxZ]` in the declared native coordinate system. Use actual survey metadata, not octree cube bounds or guessed filename coordinates. Each file needs a unique stable ID and URL; pointCount is optional metadata, not an allocation instruction.

The parser permits at most 50,000 entries, checks finite ordered bounds and projected XY corners, validates metadata lengths and rejects duplicate/unsafe IDs or non-HTTP(S)/credential-bearing URLs. Relative file URLs resolve against baseUrl. Index responses are bounded to 4 MiB; source metadata and cloud ranges have separate bounds. The index is metadata, not executable code.

Camera bounds plus a retention margin select candidates; exact 3D boxes, the camera frustum and focused-building region filter them. Visible horizontal coverage takes priority, followed by screen distance/depth. Up to four file streams share the existing point, block and memory budgets. Overlapping files stay independent; no return deduplication is performed. Ninety percent of point allocation follows viewport overlap and ten percent retains surrounding coverage. Clear/switch/dispose releases all sessions; pause/resume uses the existing shared pool.

`npm run sources:update-files` generates the checked-in NOAA and EA indices from bounded mirror DBF metadata. It validates expected CRS, record layout, filenames, bounds and point counts. Generated metadata includes the upstream metadata URL; runtime discovery does not fetch DBF files. No whole point-cloud download is needed for generation. After regeneration, build/test and review the changed metadata before release.
