// Puntada de cruz: motivos y funciones puras del medidor.
// Motivos propios (rombo, cruz, zigzag), inspirados en los registros de la ie rumana.
export const MOTIFS = {
  rombo: [
    "....#....",
    "...###...",
    "..##.##..",
    ".##...##.",
    "##..#..##",
    ".##...##.",
    "..##.##..",
    "...###...",
    "....#....",
  ],
  cruz: [
    ".......",
    ".......",
    "...#...",
    "...#...",
    "#######",
    "...#...",
    "...#...",
    ".......",
    ".......",
  ],
  zig: [
    ".......",
    "#.....#",
    ".#...#.",
    ".#...#.",
    "..#.#..",
    "...#...",
    "..#.#..",
    ".#...#.",
    "#.....#",
  ],
};

export const MOTIF_ROWS = 9;

export function motifCells(rows) {
  const cells = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === "#") cells.push({ x, y });
    }
  });
  return cells;
}

// Trazo SVG de una cruz por celda (dos diagonales).
export function stitchPath(cells, size, ox = 0, oy = 0) {
  const inset = size * 0.2;
  const f = (n) => Math.round(n * 10) / 10;
  return cells
    .map(({ x, y }) => {
      const X = ox + x * size;
      const Y = oy + y * size;
      return (
        `M${f(X + inset)} ${f(Y + inset)}L${f(X + size - inset)} ${f(Y + size - inset)}` +
        `M${f(X + size - inset)} ${f(Y + inset)}L${f(X + inset)} ${f(Y + size - inset)}`
      );
    })
    .join("");
}

// Pasa los bytes de un AnalyserNode (0-255) a `columns` niveles 0..1.
// Usa la parte baja del espectro (voz) y una curva suave para que se note la voz baja.
export function levelsFromBytes(bytes, columns) {
  const levels = new Array(columns).fill(0);
  if (!bytes || bytes.length === 0 || columns <= 0) return levels;
  const usable = Math.max(columns, Math.floor(bytes.length * 0.6));
  const per = usable / columns;
  for (let c = 0; c < columns; c += 1) {
    const from = Math.floor(c * per);
    const to = Math.max(from + 1, Math.floor((c + 1) * per));
    let sum = 0;
    for (let i = from; i < to && i < bytes.length; i += 1) sum += bytes[i];
    const avg = sum / (to - from) / 255;
    levels[c] = Math.min(1, Math.sqrt(avg));
  }
  return levels;
}

// Cuántas filas de puntadas se coserán para un nivel 0..1.
export function litRows(level, rows) {
  if (!(level > 0.03)) return 0;
  return Math.max(1, Math.min(rows, Math.round(level * rows)));
}

// Alturas fijas (sin movimiento) para prefers-reduced-motion y para la franja decorativa.
export function staticLevels(columns) {
  return Array.from({ length: columns }, (_, c) => {
    const v = 0.35 + 0.3 * Math.abs(Math.sin((c + 1) * 1.7));
    return Math.min(1, v);
  });
}
