import React, { useId } from "react";
import { MOTIFS, MOTIF_ROWS, motifCells, stitchPath } from "./stitch";

// Franja de puntadas. `name`: rombo | cruz | zig. Hereda el color del texto (currentColor).
function Motif({ name, cell = 9, repeat = true, dashed = false, faded = false }) {
  const id = useId().replace(/:/g, "");
  const rows = MOTIFS[name] || MOTIFS.rombo;
  const cols = rows[0].length;
  const gap = 2;
  const tileW = (cols + gap) * cell;
  const h = MOTIF_ROWS * cell;
  const d = stitchPath(motifCells(rows), cell);
  const path = (
    <path
      d={d}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeDasharray={dashed ? "1 4" : undefined}
      opacity={faded ? 0.45 : 1}
    />
  );
  if (!repeat) {
    return (
      <svg
        className="motif"
        width={cols * cell}
        height={h}
        viewBox={`0 0 ${cols * cell} ${h}`}
        aria-hidden="true"
        focusable="false"
      >
        {path}
      </svg>
    );
  }
  return (
    <svg className="motif motif-band" width="100%" height={h} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={id} width={tileW} height={h} patternUnits="userSpaceOnUse">
          {path}
        </pattern>
      </defs>
      <rect width="100%" height={h} fill={`url(#${id})`} />
    </svg>
  );
}

export default Motif;
