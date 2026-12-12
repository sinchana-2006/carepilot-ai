import React, { useEffect, useRef } from 'react';

interface AmbientHeroCanvasProps {
  isDark: boolean;
  className?: string;
}

interface Particle3D {
  x: number;
  y: number;
  z: number;
  baseX: number;
  baseY: number;
  phase: number;
  radius: number;
  tone: 'teal' | 'emerald' | 'slate';
}

/**
 * Subtle 3D perspective particle-wave lattice representing calm clinical voice telemetry.
 * Respects `prefers-reduced-motion` and avoids heavy WebGL/dependency overhead.
 */
export const AmbientHeroCanvas: React.FC<AmbientHeroCanvasProps> = ({ isDark, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;

    const cols = 14;
    const rows = 8;
    const particles: Particle3D[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const nx = (c / (cols - 1) - 0.5) * 2.1;
        const ny = (r / (rows - 1) - 0.5) * 1.45;
        particles.push({
          x: nx,
          y: ny,
          z: 0,
          baseX: nx,
          baseY: ny,
          phase: c * 0.42 + r * 0.55,
          radius: (c + r) % 3 === 0 ? 2.5 : 1.7,
          tone: (c + r) % 5 === 0 ? 'emerald' : (c + r) % 3 === 0 ? 'teal' : 'slate',
        });
      }
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const onPointerMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      pointerRef.current = {
        x: ((e.clientX - rect.left) / rect.width - 0.5) * 0.28,
        y: ((e.clientY - rect.top) / rect.height - 0.5) * 0.22,
      };
    };
    window.addEventListener('mousemove', onPointerMove, { passive: true });

    const drawFrame = (timeMs: number) => {
      const t = timeMs * 0.00055;
      ctx.clearRect(0, 0, width, height);

      const rotY = pointerRef.current.x + Math.sin(t * 0.6) * 0.06;
      const rotX = pointerRef.current.y + Math.cos(t * 0.5) * 0.04;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      const projected: Array<{ sx: number; sy: number; scale: number; p: Particle3D }> = [];

      for (const p of particles) {
        const waveZ =
          Math.sin(p.baseX * 2.3 + t * 2.1 + p.phase * 0.2) * 0.22 +
          Math.cos(p.baseY * 2.7 - t * 1.6) * 0.16;

        // 3D rotation
        const x1 = p.baseX * cosY - waveZ * sinY;
        const z1 = p.baseX * sinY + waveZ * cosY;
        const y2 = p.baseY * cosX - z1 * sinX;
        const z2 = p.baseY * sinX + z1 * cosX;

        const fov = 2.6;
        const scale = fov / (fov + z2 + 1.2);
        const sx = width * 0.5 + x1 * width * 0.44 * scale;
        const sy = height * 0.52 + y2 * height * 0.42 * scale;
        projected.push({ sx, sy, scale, p });
      }

      // Subtle connecting lattice lines
      ctx.lineWidth = 0.85;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const cur = projected[idx];
          if (c + 1 < cols) {
            const right = projected[idx + 1];
            const alpha = Math.max(0.03, Math.min(0.18, cur.scale * 0.15));
            ctx.strokeStyle = isDark
              ? `rgba(45, 212, 191, ${alpha})`
              : `rgba(15, 118, 110, ${alpha * 0.85})`;
            ctx.beginPath();
            ctx.moveTo(cur.sx, cur.sy);
            ctx.lineTo(right.sx, right.sy);
            ctx.stroke();
          }
          if (r + 1 < rows) {
            const down = projected[idx + cols];
            const alpha = Math.max(0.03, Math.min(0.16, cur.scale * 0.13));
            ctx.strokeStyle = isDark
              ? `rgba(45, 212, 191, ${alpha})`
              : `rgba(15, 118, 110, ${alpha * 0.8})`;
            ctx.beginPath();
            ctx.moveTo(cur.sx, cur.sy);
            ctx.lineTo(down.sx, down.sy);
            ctx.stroke();
          }
        }
      }

      // Draw depth-ordered nodes
      for (const item of projected) {
        const { sx, sy, scale, p } = item;
        const r = Math.max(1.1, p.radius * scale * 1.15);
        const alpha = Math.max(0.18, Math.min(0.68, scale * 0.62));
        if (p.tone === 'emerald') {
          ctx.fillStyle = isDark
            ? `rgba(52, 211, 153, ${alpha})`
            : `rgba(5, 150, 105, ${alpha})`;
        } else if (p.tone === 'teal') {
          ctx.fillStyle = isDark
            ? `rgba(45, 212, 191, ${alpha})`
            : `rgba(15, 118, 110, ${alpha})`;
        } else {
          ctx.fillStyle = isDark
            ? `rgba(148, 163, 184, ${alpha * 0.48})`
            : `rgba(100, 116, 139, ${alpha * 0.38})`;
        }
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (reducedMotion) {
      drawFrame(1200);
    } else {
      const tick = (now: number) => {
        drawFrame(now);
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onPointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isDark]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
};
