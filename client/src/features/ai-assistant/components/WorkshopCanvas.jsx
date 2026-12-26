import React, { useEffect, useRef, useState } from 'react';

/**
 * Lightweight 2D CAD & CNC Swarf Sweeper canvas activity for Factory Intelligence.
 * Inspired by subtle cursor-clearing ambience, reimagined for precision manufacturing:
 * - Subtle blueprint dot-grid & hairline CAD nodes
 * - Drifting metal swarf chips, micro hex-rings, and spark motes that gently accumulate while thinking
 * - Cursor acts like an air-blow nozzle / magnetic brush sweeping chips away with live X/Y mm readout
 * - Click/tap emits a subtle radial Ø measurement ping
 */
export default function WorkshopCanvas({ active = true, thinking = false, containerRef }) {
  const canvasRef = useRef(null);
  const pointerRef = useRef({ x: -999, y: -999, active: false });
  const clearedRef = useRef(0);
  const [hud, setHud] = useState({ x: null, y: null, cleared: 0 });
  const thinkingRef = useRef(thinking);
  thinkingRef.current = thinking;

  useEffect(() => {
    if (!active) return undefined;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return undefined;
    }

    const canvas = canvasRef.current;
    const host = containerRef?.current || canvas?.parentElement;
    if (!canvas || !host) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;
    let lastSpawn = 0;
    let lastHudUpdate = 0;

    const particles = [];
    const pings = [];
    const nodes = [];

    function resize() {
      const rect = host.getBoundingClientRect();
      width = Math.max(120, Math.floor(rect.width));
      height = Math.max(120, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Rebuild subtle ambient CAD calibration nodes
      nodes.length = 0;
      const count = Math.min(18, Math.max(8, Math.floor((width * height) / 22000)));
      for (let i = 0; i < count; i += 1) {
        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.22,
          vy: (Math.random() - 0.5) * 0.22,
        });
      }
    }

    function spawnParticle(fromTop = true) {
      const roll = Math.random();
      const kind = roll < 0.52 ? 'chip' : roll < 0.8 ? 'spark' : 'hex';
      particles.push({
        x: Math.random() * width,
        y: fromTop ? -10 - Math.random() * 24 : Math.random() * height,
        vx: (Math.random() - 0.5) * 0.45,
        vy: 0.25 + Math.random() * (thinkingRef.current ? 0.65 : 0.32),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.04,
        size: kind === 'hex' ? 4.5 + Math.random() * 2.5 : kind === 'chip' ? 5 + Math.random() * 4 : 2 + Math.random() * 1.8,
        kind,
        alpha: kind === 'spark' ? 0.65 : 0.38,
        settled: false,
        swept: false,
      });
    }

    function onMove(e) {
      const rect = host.getBoundingClientRect();
      pointerRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        active: true,
      };
    }

    function onLeave() {
      pointerRef.current.active = false;
    }

    function onDown(e) {
      const rect = host.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      pings.push({ x: px, y: py, r: 4, maxR: 54 + Math.random() * 22, alpha: 0.7 });
      // Radial air-blast pushes nearby swarf away
      for (const p of particles) {
        const dx = p.x - px;
        const dy = p.y - py;
        const dist = Math.hypot(dx, dy);
        if (dist < 110 && dist > 0.1) {
          const f = (1 - dist / 110) * 6.5;
          p.vx += (dx / dist) * f;
          p.vy += (dy / dist) * f - 0.6;
          p.settled = false;
          if (!p.swept) {
            p.swept = true;
            clearedRef.current += 1;
          }
        }
      }
    }

    resize();
    for (let i = 0; i < 22; i += 1) spawnParticle(false);

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(host);
    host.addEventListener('pointermove', onMove, { passive: true });
    host.addEventListener('pointerleave', onLeave, { passive: true });
    host.addEventListener('pointerdown', onDown, { passive: true });

    function drawHex(x, y, r, rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (Math.PI / 3) * i;
        const hx = Math.cos(a) * r;
        const hy = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    function frame(ts) {
      ctx.clearRect(0, 0, width, height);

      const isThinking = thinkingRef.current;
      const targetCount = isThinking ? 85 : 34;
      const spawnGap = isThinking ? 110 : 480;
      if (particles.length < targetCount && ts - lastSpawn > spawnGap) {
        spawnParticle(true);
        lastSpawn = ts;
      }

      // 1. Subtle blueprint dot-grid
      ctx.fillStyle = isThinking ? 'rgba(37, 99, 235, 0.13)' : 'rgba(100, 116, 139, 0.10)';
      const step = 28;
      for (let gx = 14; gx < width; gx += step) {
        for (let gy = 14; gy < height; gy += step) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      // 2. Floating CAD nodes & hairline triangulation
      for (const n of nodes) {
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > width) n.vx *= -1;
        if (n.y < 0 || n.y > height) n.vy *= -1;
      }
      ctx.lineWidth = 0.8;
      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
          if (d < 95) {
            ctx.strokeStyle = `rgba(59, 130, 246, ${(1 - d / 95) * (isThinking ? 0.18 : 0.10)})`;
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.stroke();
          }
        }
      }

      // 3. Cursor air-nozzle crosshair + magnetic sweep
      const ptr = pointerRef.current;
      if (ptr.active) {
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.16)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(ptr.x - 18, ptr.y);
        ctx.lineTo(ptr.x + 18, ptr.y);
        ctx.moveTo(ptr.x, ptr.y - 18);
        ctx.lineTo(ptr.x, ptr.y + 18);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(ptr.x, ptr.y, 46, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.11)';
        ctx.stroke();
      }

      // 4. Particles (metal swarf curls, micro hex-nuts, coolant sparks)
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        if (ptr.active) {
          const dx = p.x - ptr.x;
          const dy = p.y - ptr.y;
          const dist = Math.hypot(dx, dy);
          const sweepRadius = 62;
          if (dist < sweepRadius && dist > 0.1) {
            const push = (1 - dist / sweepRadius) * 2.1;
            p.vx += (dx / dist) * push;
            p.vy += (dy / dist) * push - 0.18;
            p.vrot += (Math.random() - 0.5) * 0.08;
            p.settled = false;
            if (!p.swept) {
              p.swept = true;
              clearedRef.current += 1;
            }
          }
        }

        if (!p.settled) {
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.96;
          p.vy = Math.min(isThinking ? 1.15 : 0.7, p.vy + 0.008);
          p.rot += p.vrot;
          p.vrot *= 0.97;
          // Gently settle near bottom during thinking (like CNC chips piling up until swept!)
          if (p.y >= height - 6 - (i % 9) * 1.6 && Math.abs(p.vx) < 0.8) {
            p.y = height - 6 - (i % 9) * 1.6;
            p.settled = true;
            p.vy = 0;
          }
        }

        if (p.swept && (p.x < -30 || p.x > width + 30 || p.y < -40)) {
          particles.splice(i, 1);
          continue;
        }
        if (p.x < -20) p.x = width + 18;
        if (p.x > width + 20) p.x = -18;

        if (p.kind === 'chip') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.strokeStyle = p.swept ? `rgba(37, 99, 235, ${p.alpha})` : `rgba(71, 85, 105, ${p.alpha})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.65, 0.2, Math.PI * 1.35);
          ctx.stroke();
          ctx.restore();
        } else if (p.kind === 'hex') {
          ctx.strokeStyle = p.swept ? `rgba(14, 165, 233, ${p.alpha + 0.1})` : `rgba(100, 116, 139, ${p.alpha})`;
          ctx.lineWidth = 1.1;
          drawHex(p.x, p.y, p.size, p.rot);
        } else {
          ctx.fillStyle = isThinking ? `rgba(245, 158, 11, ${p.alpha})` : `rgba(37, 99, 235, ${p.alpha * 0.7})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 5. Radial Ø measurement pings on click
      for (let i = pings.length - 1; i >= 0; i -= 1) {
        const pg = pings[i];
        pg.r += 1.9;
        pg.alpha -= 0.018;
        if (pg.alpha <= 0 || pg.r >= pg.maxR) {
          pings.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(37, 99, 235, ${pg.alpha})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(pg.x, pg.y, pg.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(15, 23, 42, ${pg.alpha * 0.9})`;
        ctx.font = '600 10px ui-monospace, monospace';
        ctx.fillText(`Ø${Math.round(pg.r)}mm`, pg.x + pg.r * 0.65, pg.y - pg.r * 0.45);
      }

      if (ts - lastHudUpdate > 140) {
        lastHudUpdate = ts;
        setHud({
          x: ptr.active ? Math.round(ptr.x) : null,
          y: ptr.active ? Math.round(ptr.y) : null,
          cleared: clearedRef.current,
        });
      }

      rafId = window.requestAnimationFrame(frame);
    }

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('pointerdown', onDown);
    };
  }, [active, containerRef]);

  if (!active) return null;

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />
      {(hud.x !== null || hud.cleared > 0) && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 10,
            bottom: 8,
            zIndex: 1,
            pointerEvents: 'none',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 10,
            color: '#475569',
            background: 'rgba(255, 255, 255, 0.78)',
            border: '1px solid rgba(203, 213, 225, 0.7)',
            borderRadius: 999,
            padding: '2px 8px',
            backdropFilter: 'blur(4px)',
          }}
        >
          {hud.x !== null ? `X:${hud.x} Y:${hud.y}mm` : 'CAD Ready'}
          {hud.cleared > 0 ? ` · Swept ${hud.cleared}` : ''}
        </div>
      )}
    </>
  );
}
