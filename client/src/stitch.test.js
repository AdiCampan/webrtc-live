import {
  MOTIFS,
  motifCells,
  stitchPath,
  levelsFromBytes,
  litRows,
  staticLevels,
} from "./stitch";

test("los tres motivos tienen 9 filas del mismo ancho", () => {
  Object.values(MOTIFS).forEach((rows) => {
    expect(rows).toHaveLength(9);
    rows.forEach((r) => expect(r).toHaveLength(rows[0].length));
  });
});

test("motifCells cuenta las celdas marcadas", () => {
  expect(motifCells(["#.", ".#"])).toEqual([
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ]);
});

test("stitchPath dibuja dos diagonales por celda", () => {
  const d = stitchPath([{ x: 0, y: 0 }], 10);
  expect(d.match(/M/g)).toHaveLength(2);
  expect(d.match(/L/g)).toHaveLength(2);
});

test("levelsFromBytes devuelve silencio con datos vacios", () => {
  expect(levelsFromBytes(new Uint8Array(0), 4)).toEqual([0, 0, 0, 0]);
  expect(levelsFromBytes(new Uint8Array(64), 4)).toEqual([0, 0, 0, 0]);
});

test("levelsFromBytes sube con la senal y nunca pasa de 1", () => {
  const loud = new Uint8Array(64).fill(255);
  levelsFromBytes(loud, 8).forEach((v) => {
    expect(v).toBeGreaterThan(0.9);
    expect(v).toBeLessThanOrEqual(1);
  });
});

test("litRows ignora el ruido y respeta el maximo", () => {
  expect(litRows(0.01, 7)).toBe(0);
  expect(litRows(0.05, 7)).toBe(1);
  expect(litRows(0.5, 7)).toBe(4);
  expect(litRows(1, 7)).toBe(7);
  expect(litRows(5, 7)).toBe(7);
});

test("staticLevels es estable y esta entre 0 y 1", () => {
  const a = staticLevels(16);
  expect(a).toEqual(staticLevels(16));
  a.forEach((v) => {
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThanOrEqual(1);
  });
});
