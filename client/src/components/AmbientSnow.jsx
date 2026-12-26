import React, { useEffect, useRef } from 'react';

/**
 * Subtle, zero-dependency 2D Canvas ambient side activity (inspired by Claude's "Snow day?" effect).
 * - Soft snowflakes drift down and settle lightly onto top edges of visible panels/cards.
 * - Moving the cursor (or swiping on mobile) brushes/scatters snow smoothly away.
 * - Completely pointer-events: none so it never blocks clicking, typing, or scrolling.
 * - Low CPU footprint: caps DPR at 2, pauses when tab is hidden, honors prefers-reduced-motion.
 */
export default function AmbientSnow({ active = true, busy = false }) {
  const canvasRef = useRef(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    if (!active) return undefined;
    if (typeof window === 'undefined') return undefined;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    // Track pointer (mouse or touch) with velocity so fast sweeps kick snow further
    const pointer = { x: -9999, y: -9999, vx: 0, vy: 0, active: false, lastT: 0 };
    const onMove = (x, y) => {
      const now = performance.now();
      const dt = Math.max(8, now - (pointer.lastT || now - 16));
      if (pointer.active) {
        pointer.vx = Math.max(-28, Math.min(28, ((x - pointer.x) / dt) * 16));
        pointer.vy = Math.max(-28, Math.min(28, ((y - pointer.y) / dt) * 16));
      }
      pointer.x = x;
      pointer.y = y;
      pointer.active = true;
      pointer.lastT = now;
    };
    const handleMouse = (e) => onMove(e.clientX, e.clientY);
    const handleTouch = (e) => {
      const t = e.touches?.[0];
      if (t) onMove(t.clientX, t.clientY);
    };
    const handleLeave = () => { pointer.active = false; pointer.x = -9999; pointer.y = -9999; };

    window.addEventListener('pointermove', handleMouse, { passive: true });
    window.addEventListener('touchmove', handleTouch, { passive: true });
    window.addEventListener('pointerleave', handleLeave, { passive: true });
    window.addEventListener('resize', resize, { passive: true });

    // Surface ledges sampled from visible UI panels (refreshed periodically & on scroll)
    const SEG = 12; // px per snow height bucket
    let ledges = []; // [{ x, y, w, isDark, heights: Float32Array }]
    let lastSample = 0;

    function sampleLedges(force = false) {
      const now = performance.now();
      if (!force && now - lastSample < 950) return;
      lastSample = now;

      const prevByKey = new Map(ledges.map((l) => [l.key, l]));
      const next = [];
      const nodes = document.querySelectorAll('.panel, .dash-card, .dash-banner, .erp-sidebar');
      for (const el of nodes) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 90 || rect.height < 40) continue;
        if (rect.bottom < 0 || rect.top > height - 20) continue;
        if (rect.top < 4 || rect.top > height - 30) continue;
        const isDark = el.classList.contains('erp-sidebar') || el.classList.contains('dash-banner');
        const x = Math.max(0, Math.round(rect.left + 8));
        const right = Math.min(width, Math.round(rect.right - 8));
        const w = right - x;
        if (w < 60) continue;
        const count = Math.max(2, Math.floor(w / SEG));
        const key = `${Math.round(rect.left / 16)}:${Math.round(rect.width / 16)}:${el.className.slice(0, 12)}`;
        const old = prevByKey.get(key);
        const heights = old && old.heights.length === count ? old.heights : new Float32Array(count);
        next.push({ key, x, y: Math.round(rect.top), w, count, isDark, heights });
      }
      ledges = next.slice(0, 12);
    }
    sampleLedges(true);

    const onScroll = () => sampleLedges(true);
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });

    // Falling flakes + brushed powder puffs
    const FLAKE_COUNT = width < 640 ? 28 : 48;
    const flakes = Array.from({ length: FLAKE_COUNT }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.5 + Math.random() * 2.4,
      vy: 0.45 + Math.random() * 0.9,
      drift: Math.random() * Math.PI * 2,
      driftSpeed: 0.008 + Math.random() * 0.015,
      alpha: 0.45 + Math.random() * 0.45,
      phase: i,
    }));
    const puffs = [];

    function spawnPuff(x, y, vx, vy, isDark) {
      if (puffs.length > 140) puffs.shift();
      puffs.push({
        x,
        y,
        vx: vx + (Math.random() - 0.5) * 3.5,
        vy: vy - 0.8 - Math.random() * 2.2,
        r: 1.6 + Math.random() * 2.4,
        life: 1,
        isDark,
      });
    }

    let rafId = 0;
    let running = true;

    const tick = () => {
      if (!running) return;
      if (document.hidden) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      sampleLedges(false);
      ctx.clearRect(0, 0, width, height);

      const speedBoost = busyRef.current ? 1.85 : 1;
      const brushRadius = 46;

      // 1. Update & draw snowdrifts settled on panel top edges (wipeable with cursor/touch!)
      for (const l of ledges) {
        let hasSnow = false;
        for (let i = 0; i < l.count; i++) {
          const h = l.heights[i];
          if (h > 0.25) hasSnow = true;
          // Gentle brush/wipe when cursor or finger passes near this snow bucket
          if (pointer.active && h > 0.2) {
            const bx = l.x + i * SEG + SEG / 2;
            const by = l.y - h * 0.5;
            const dx = bx - pointer.x;
            const dy = by - pointer.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < brushRadius * brushRadius) {
              const force = 1 - Math.sqrt(distSq) / brushRadius;
              const removed = Math.min(h, force * 5.2 + 0.8);
              l.heights[i] = Math.max(0, h - removed);
              if (removed > 0.5 && Math.random() < 0.65) {
                spawnPuff(bx, by, pointer.vx * 0.35 + (dx > 0 ? 1.2 : -1.2), pointer.vy * 0.25, l.isDark);
              }
            }
          }
          // Gentle neighbor smoothing so snow settles like real soft drifts
          if (i > 0 && i < l.count - 1) {
            const avg = (l.heights[i - 1] + l.heights[i + 1]) * 0.5;
            if (l.heights[i] > avg + 2.5) l.heights[i] -= 0.04;
          }
        }
        if (!hasSnow) continue;

        ctx.beginPath();
        ctx.moveTo(l.x, l.y + 1);
        for (let i = 0; i < l.count; i++) {
          const px = l.x + i * SEG + SEG * 0.5;
          const py = l.y - l.heights[i];
          ctx.lineTo(px, py);
        }
        ctx.lineTo(l.x + l.count * SEG, l.y + 1);
        ctx.closePath();

        if (l.isDark) {
          ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
          ctx.fill();
        } else {
          // Frosted ice-blue tint so snow reads crisply on white ERP cards
          const grad = ctx.createLinearGradient(0, l.y - 14, 0, l.y + 1);
          grad.addColorStop(0, 'rgba(248, 250, 252, 0.96)');
          grad.addColorStop(0.55, 'rgba(219, 234, 254, 0.92)');
          grad.addColorStop(1, 'rgba(147, 197, 253, 0.68)');
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.strokeStyle = 'rgba(147, 197, 253, 0.55)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }

      // 2. Update & draw drifting falling snowflakes
      for (const f of flakes) {
        f.drift += f.driftSpeed * speedBoost;
        let nextX = f.x + Math.sin(f.drift) * 0.45;
        let nextY = f.y + f.vy * speedBoost;

        // Swirl flakes gently away from cursor/touch
        if (pointer.active) {
          const dx = nextX - pointer.x;
          const dy = nextY - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 64 && dist > 1) {
            const push = (1 - dist / 64) * 3.2;
            nextX += (dx / dist) * push + pointer.vx * 0.1;
            nextY += (dy / dist) * push + pointer.vy * 0.08;
          }
        }

        // Settle lightly onto a visible panel ledge
        let settled = false;
        for (const l of ledges) {
          if (nextX >= l.x && nextX <= l.x + l.count * SEG && f.y <= l.y + 2 && nextY >= l.y - 1) {
            const idx = Math.max(0, Math.min(l.count - 1, Math.floor((nextX - l.x) / SEG)));
            if (l.heights[idx] < 13) {
              l.heights[idx] = Math.min(13, l.heights[idx] + 0.55 * f.r);
            }
            settled = true;
            break;
          }
        }

        if (settled || nextY > height + 10) {
          f.x = Math.random() * width;
          f.y = -8 - Math.random() * 40;
        } else {
          f.x = nextX < -10 ? width + 10 : nextX > width + 10 ? -10 : nextX;
          f.y = nextY;
        }

        const inDark = width >= 960 && f.x < 260; // left dark sidebar on desktop only
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = inDark
          ? `rgba(241, 245, 249, ${f.alpha})`
          : `rgba(147, 197, 253, ${Math.min(0.85, f.alpha + 0.15)})`;
        ctx.fill();
      }

      // 3. Draw brushed powder sparkles
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.12;
        p.vx *= 0.96;
        p.life -= 0.032;
        if (p.life <= 0) {
          puffs.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
        ctx.fillStyle = p.isDark
          ? `rgba(255, 255, 255, ${p.life * 0.85})`
          : `rgba(191, 219, 254, ${p.life * 0.95})`;
        ctx.fill();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      running = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handleMouse);
      window.removeEventListener('touchmove', handleTouch);
      window.removeEventListener('pointerleave', handleLeave);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [active]);

  if (!active) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 9999,
      }}
    />
  );
}
