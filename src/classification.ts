/** Shared sRGB classification colours for every decoder and the category legend. */
const palette: Record<number, readonly [number, number, number]> = {
  2: [180, 145, 95], 3: [140, 200, 80], 4: [70, 180, 65], 5: [35, 145, 50],
  6: [245, 100, 75], 9: [70, 150, 245], 17: [230, 160, 80],
  40: [28, 82, 140],   // Bathymetric bottom: deep blue.
  41: [0, 188, 212],   // Water surface: cyan.
  42: [126, 87, 194],  // Derived water surface: violet.
  43: [213, 70, 153],  // Submerged objects: magenta.
  45: [237, 147, 44],  // No bottom detected: orange.
  65: [92, 115, 145],  // NOAA auxiliary temporal surface: slate blue.
};
const unknown: readonly [number, number, number] = [210, 210, 210];
export function classificationColor(code: number): readonly [number, number, number] {
  return palette[code] ?? unknown;
}
