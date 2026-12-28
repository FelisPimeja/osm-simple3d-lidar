# Third-party software and data

The plugin distribution bundles software from:

- [loaders.gl](https://github.com/visgl/loaders.gl), including its LAS/LAZ loader and laz-rs WASM decoder. The loaders.gl MIT notice is in `licenses/loaders.gl-MIT.txt`. Decoder sources: [laz-rs](https://github.com/tmontaigu/laz-rs) and [laz-rs-wasm](https://github.com/tmontaigu/laz-rs-wasm).
- [Proj4js](https://github.com/proj4js/proj4js), with its bundled projection support. Licence and author notices: `licenses/proj4js.md`.
- [mgrs](https://github.com/proj4js/mgrs) and [wkt-parser](https://github.com/proj4js/wkt-parser), used by Proj4js. Notices: `licenses/mgrs.md` and `licenses/wkt-parser.md`.

- [copc.js](https://github.com/connormanning/copc.js), COPC metadata and LAS record parsing: `licenses/copc.txt`.
- [laz-perf](https://github.com/hobuinc/laz-perf), COPC chunk decompression and WASM: `licenses/laz-perf.txt` (Apache-2.0).

The Lamlash point cloud is data, separately licensed under OGL v3.0. Its source, attribution, crop bounds and reproduction instructions are in `public/samples/README.md` and copied into `dist/samples/README.md`.
