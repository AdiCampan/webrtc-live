import React, { useEffect, useRef } from "react";
import { levelsFromBytes, litRows, staticLevels } from "./stitch";

const ROWS = 7;

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function drawCross(ctx, x, y, size) {
  const i = size * 0.2;
  ctx.moveTo(x + i, y + i);
  ctx.lineTo(x + size - i, y + size - i);
  ctx.moveTo(x + size - i, y + i);
  ctx.lineTo(x + i, y + size - i);
}

/**
 * Medidor de puntadas. Cada columna se cose de abajo arriba segun el nivel.
 * - analyserRef: ref a un AnalyserNode real (nivel real de la señal).
 * - ambient: sin señal real; animacion decorativa suave (solo si `active`).
 * Con prefers-reduced-motion se dibujan alturas fijas, sin animar.
 */
function StitchMeter({ analyserRef, active = true, ambient = false, columns = 32, label }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    const reduce = prefersReducedMotion();
    let raf = 0;
    let bytes = null;
    const smooth = new Array(columns).fill(0);

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const paint = (levels) => {
      const { w, h } = resize();
      const color = getComputedStyle(canvas).color;
      const cell = Math.min(w / columns, h / ROWS);
      const offX = (w - cell * columns) / 2;
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = Math.max(1.4, cell * 0.14);
      ctx.lineCap = "round";
      ctx.strokeStyle = color;
      // Hilo suelto: fila inferior apagada.
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      for (let c = 0; c < columns; c += 1) drawCross(ctx, offX + c * cell, h - cell, cell);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      for (let c = 0; c < columns; c += 1) {
        const n = litRows(levels[c], ROWS);
        for (let r = 0; r < n; r += 1) drawCross(ctx, offX + c * cell, h - (r + 1) * cell, cell);
      }
      ctx.stroke();
    };

    if (!active) {
      paint(new Array(columns).fill(0));
      return undefined;
    }
    if (reduce) {
      paint(staticLevels(columns));
      return undefined;
    }

    const tick = (t) => {
      let target;
      const analyser = analyserRef && analyserRef.current;
      if (analyser) {
        if (!bytes || bytes.length !== analyser.frequencyBinCount) {
          bytes = new Uint8Array(analyser.frequencyBinCount);
        }
        analyser.getByteFrequencyData(bytes);
        target = levelsFromBytes(bytes, columns);
      } else if (ambient) {
        target = staticLevels(columns).map(
          (v, c) => Math.max(0.1, v * (0.55 + 0.45 * Math.sin(t / 700 + c * 0.6)))
        );
      } else {
        target = new Array(columns).fill(0);
      }
      for (let c = 0; c < columns; c += 1) {
        // Sube rapido, baja despacio: se lee mejor.
        smooth[c] += (target[c] - smooth[c]) * (target[c] > smooth[c] ? 0.5 : 0.12);
      }
      paint(smooth);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [analyserRef, active, ambient, columns]);

  return (
    <canvas
      ref={canvasRef}
      className="stitch-meter"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : "true"}
    />
  );
}

export default StitchMeter;
