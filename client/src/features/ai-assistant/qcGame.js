// "Spot the defect" conveyor that lives inside the loading box. No dependencies, no app state.
// const mini = mountQCGame(element);  mini.destroy();
export function mountQCGame(root) {
  root.innerHTML = `<canvas class="qc-cv" aria-label="Optional mini activity: tap the damaged parts"></canvas>
    <div class="qc-note"><span>Tap the damaged parts while you wait</span><span data-s>0 caught</span></div>`;
  const cv = root.querySelector('canvas'), g = cv.getContext('2d'), out = root.querySelector('[data-s]');
  const H = 132, Y = 72, BELT = 92, SPEED = 55, TAU = Math.PI * 2;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 600, parts = [], sparks = [], labels = [], score = 0, combo = 0, spawn = 0, dist = 0, last = 0, raf, bag = [];

  // drawing helpers
  const metal = (a = '#f8fafc', b = '#94a3b8', c = '#475569') => {
    const m = g.createLinearGradient(-16, -20, 16, 20);
    m.addColorStop(0, a); m.addColorStop(.5, b); m.addColorStop(1, c); return m;
  };
  const paint = fill => { g.fillStyle = fill || metal(); g.fill(); g.strokeStyle = '#1e293b'; g.lineWidth = 1.2; g.stroke(); };
  const disc = (x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, TAU); paint(fill); };
  const box = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); paint(fill); };
  const line = (pts, color, width) => {
    g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
  };
  const crack = pts => { line(pts, '#fecaca', 4); line(pts, '#7f1d1d', 2); };

  const PARTS = {
    gear(bad) {
      g.beginPath();
      for (let i = 0; i < 20; i++) {
        const r = i % 2 === 0 && !(bad && (i === 12 || i === 14 || i === 16)) ? 20 : 14.5, t = i / 20 * TAU;
        g.lineTo(Math.cos(t - .11) * r, Math.sin(t - .11) * r);
        g.lineTo(Math.cos(t + .11) * r, Math.sin(t + .11) * r);
      }
      g.closePath(); paint(); disc(0, 0, 8, metal('#64748b', '#cbd5e1', '#f8fafc')); disc(0, 0, 3.5, '#0f172a');
    },
    bearing(bad) {
      disc(0, 0, 20); disc(0, 0, 14.5, '#1e293b');
      for (let i = 0; i < 8; i++) {
        if (bad && (i === 5 || i === 6)) continue;
        disc(Math.cos(i / 8 * TAU) * 11, Math.sin(i / 8 * TAU) * 11, 3.6, metal('#fff', '#cbd5e1', '#64748b'));
      }
      disc(0, 0, 7.5); disc(0, 0, 3.5, '#0f172a');
    },
    bolt(bad) {
      g.save();
      box(-12, -20, 24, 10, 3); line([[-4, -20], [-4, -10]], '#64748b', 1); line([[4, -20], [4, -10]], '#64748b', 1);
      box(-6, -10, 12, 12, 1);
      if (bad) { g.translate(0, 2); g.rotate(-.55); g.translate(0, -2); }
      box(-6, 2, 12, 18, 2);
      for (let y = 5; y < 19; y += 3.5) line([[-6, y + 2], [6, y]], '#334155', 1.3);
      g.restore();
    },
    spring(bad) {
      const coil = [];
      for (let i = 0; i <= 10; i++) coil.push([i % 2 ? 12 : -12, -18 + i * 3.6]);
      const pieces = bad ? [coil.slice(0, 5), coil.slice(6).map(([x, y]) => [x + 6, y + 1])] : [coil];
      pieces.forEach(p => { line(p, '#0c4a6e', 5.5); line(p, '#38bdf8', 3); });
    },
    piston(bad) {
      box(-17, -20, 34, 22, 5, metal('#fef3c7', '#d6a94a', '#92600f'));
      [-15, -11].forEach(y => line([[-17, y], [17, y]], '#451a03', 1.6));
      box(-4.5, 2, 9, 12, 2); disc(0, 14, 6); disc(0, 14, 2.5, '#0f172a');
      if (bad) crack([[5, -20], [-1, -12], [6, -7], [1, 2]]);
    },
    nut(bad) {
      g.beginPath();
      for (let i = 0; i < 6; i++) g.lineTo(Math.cos(i * TAU / 6) * 20, Math.sin(i * TAU / 6) * 20);
      g.closePath(); paint(bad ? metal('#fbbf24', '#b45309', '#7c2d12') : null);
      disc(0, 0, 10, bad ? '#92400e' : metal('#475569', '#94a3b8', '#e2e8f0')); disc(0, 0, 6.5, '#0f172a');
      if (bad) [[-11, -7], [11, 7], [8, -11], [-7, 12], [-14, 3]].forEach(([x, y], i) => { g.fillStyle = '#451a03'; g.beginPath(); g.arc(x, y, i % 2 ? 2 : 3, 0, TAU); g.fill(); });
    }
  };

  function size() {
    W = cv.clientWidth || 600; const d = window.devicePixelRatio || 1;
    cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
  }
  function add(x = -28) {
    if (!bag.length) bag = Object.keys(PARTS).sort(() => Math.random() - .5);
    parts.push({ x, type: bag.pop(), bad: Math.random() < .35, shake: 0, out: false, y: Y, vy: 0, a: 0 });
  }
  function background() {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0b1426'); sky.addColorStop(1, '#172554');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(148,163,184,.09)';
    for (let x = 0; x < W; x += 24) g.fillRect(x, 0, 1, BELT);
    for (let y = 16; y < BELT; y += 24) g.fillRect(0, y, W, 1);
    for (let x = 30; x < W; x += 130) { g.fillStyle = '#334155'; g.fillRect(x, BELT + 24, 8, 16); }
  }
  function belt() {
    g.fillStyle = '#334155'; g.beginPath(); g.roundRect(-20, BELT, W + 40, 28, 14); g.fill();
    g.fillStyle = '#0f172a'; g.fillRect(0, BELT, W, 7);
    g.fillStyle = '#64748b'; for (let x = dist % 14 - 14; x < W; x += 14) g.fillRect(x, BELT + 1, 8, 3);
    for (let x = 14; x < W + 20; x += 34) {
      g.fillStyle = '#94a3b8'; g.beginPath(); g.arc(x, BELT + 17, 8, 0, TAU); g.fill();
      g.save(); g.translate(x, BELT + 17); g.rotate(dist / 8);
      line([[-6, 0], [6, 0]], '#334155', 2); line([[0, -6], [0, 6]], '#334155', 2);
      g.restore();
      g.fillStyle = '#e2e8f0'; g.beginPath(); g.arc(x, BELT + 17, 2.2, 0, TAU); g.fill();
    }
    for (let x = 0; x < W; x += 16) {
      g.fillStyle = '#f59e0b'; g.beginPath();
      g.moveTo(x, H); g.lineTo(x + 6, H - 5); g.lineTo(x + 14, H - 5); g.lineTo(x + 8, H); g.fill();
    }
  }
  function scanner(ts) {
    const x = W / 2, sweep = calm ? 0 : Math.sin(ts / 420) * 26;
    const beam = g.createLinearGradient(0, 18, 0, BELT);
    beam.addColorStop(0, 'rgba(34,211,238,.38)'); beam.addColorStop(1, 'rgba(34,211,238,0)');
    g.fillStyle = beam; g.beginPath(); g.moveTo(x - 9, 18); g.lineTo(x + 9, 18); g.lineTo(x + 36, BELT); g.lineTo(x - 36, BELT); g.fill();
    line([[x + sweep, 20], [x + sweep * 1.2, BELT - 2]], 'rgba(165,243,252,.7)', 1.5);
    g.fillStyle = '#475569'; g.fillRect(x - 3, 0, 6, 9);
    g.fillStyle = '#e2e8f0'; g.beginPath(); g.roundRect(x - 18, 7, 36, 12, 4); g.fill();
    g.fillStyle = ts % 900 < 450 ? '#22d3ee' : '#0e7490'; g.beginPath(); g.arc(x, 13, 3, 0, TAU); g.fill();
  }
  function frame(ts) {
    const dt = Math.min(.05, (ts - last) / 1000 || 0); last = ts;
    dist += SPEED * dt; spawn -= dt;
    if (spawn <= 0) { add(); spawn = 1.35; }
    background(); scanner(ts); belt();
    for (const p of parts) {
      if (p.out) { p.vy += 420 * dt; p.y += p.vy * dt; p.x += 90 * dt; p.a += 9 * dt; }
      else p.x += SPEED * dt;
      p.shake = Math.max(0, p.shake - dt);
      if (!p.out) { g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(p.x, BELT + 1, 18, 3, 0, 0, TAU); g.fill(); }
      g.save(); g.translate(p.x + Math.sin(p.shake * 60) * p.shake * 12, p.y); g.rotate(p.a);
      PARTS[p.type](p.bad); g.restore();
    }
    parts = parts.filter(p => p.x < W + 30 && p.y < H + 30);
    sparks = sparks.filter(s => (s.t -= dt) > 0);
    sparks.forEach(s => { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 300 * dt; line([[s.x, s.y], [s.x - s.vx * .03, s.y - s.vy * .03]], s.c, 2); });
    labels = labels.filter(l => (l.t -= dt) > 0);
    g.textAlign = 'center'; g.font = '800 13px system-ui';
    labels.forEach(l => { g.globalAlpha = Math.min(1, l.t * 2); g.fillStyle = l.c; g.fillText(l.text, l.x, 26 + l.t * 14); });
    g.globalAlpha = 1;
    raf = requestAnimationFrame(frame);
  }
  cv.addEventListener('pointerdown', e => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const p = parts.find(p => !p.out && Math.abs(p.x - x) < 30 && Math.abs(p.y - y) < 34);
    if (!p) return;
    const lx = Math.min(W - 50, Math.max(50, p.x));
    if (p.bad) {
      p.out = true; p.vy = -170; score++; combo++;
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * TAU, v = 60 + Math.random() * 130;
        sparks.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, t: .3 + Math.random() * .3, c: i % 2 ? '#fde047' : '#fb923c' });
      }
      labels.push({ x: lx, t: .9, c: '#4ade80', text: combo > 2 ? 'COMBO x' + combo : 'CAUGHT!' });
    } else { p.shake = .35; combo = 0; labels.push({ x: lx, t: .9, c: '#f87171', text: 'GOOD PART' }); }
    out.textContent = score + ' caught';
  });
  const ro = new ResizeObserver(size); ro.observe(cv);
  size(); for (let x = W - 40; x > 0; x -= SPEED * 1.35) add(x);
  raf = requestAnimationFrame(frame);
  return { destroy() { cancelAnimationFrame(raf); ro.disconnect(); root.innerHTML = ''; } };
}
