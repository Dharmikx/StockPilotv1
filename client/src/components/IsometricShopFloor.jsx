import React from 'react';

// Lightweight 3D-style isometric shop floor SVG (zero WebGL overhead — instant render on any device).
const iso = (x, y, z = 0) => [310 + (x - y) * 0.866, 132 + (x + y) * 0.5 - z];

const poly = (pts, fill, key) => (
  <polygon key={key} points={pts.map((pt) => iso(...pt).join(',')).join(' ')} fill={fill} />
);

function IsoBox({ x, y, z, w, d, h, colors }) {
  return (
    <>
      {poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], colors[1], 'f')}
      {poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], colors[2], 's')}
      {poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], colors[0], 't')}
    </>
  );
}

const PAL = {
  body: ['#eef1ff', '#c8ceee', '#a7aeda'],
  violet: ['#9b7eff', '#7c5dfa', '#5c3ee0'],
  blue: ['#6ea0ff', '#3b7bff', '#2159d6'],
  orange: ['#ffb45c', '#f58b1f', '#cf6e0a'],
  teal: ['#38d6bf', '#14b8a6', '#0d8f82'],
  dark: ['#394266', '#28304d', '#1c2238'],
  beltTop: ['#667199', '#4c557a', '#3a4162'],
  carton: ['#f5d29c', '#dfb06d', '#c3904c'],
  glow: ['#ffe066', '#ffc933', '#f59e0b'],
};

const DEFAULT_STATIONS = [
  { key: 'cnc', label: '1 · CNC turning' },
  { key: 'vmc', label: '2 · VMC milling' },
  { key: 'hard', label: '3 · Hardening' },
  { key: 'pack', label: '4 · Assembly & pack' },
];

export default function IsometricShopFloor({ prod, onOpenModule }) {
  const activeBatch = prod?.setupBreakdown?.[0] || null;
  const setups = activeBatch?.setups || [];
  const finishedToday = Number(prod?.finalMadeToday || 0);
  const titleProduct = activeBatch?.productName || prod?.basicBreakdown?.[0]?.productName || 'Active Line';
  const batchSubtitle = activeBatch?.batchNumber
    ? `Batch ${activeBatch.batchNumber} · select a machine to open it`
    : 'Select any station to open shopfloor tracking';

  const stations = DEFAULT_STATIONS.map((st, idx) => {
    const live = setups[idx];
    const shortName = live?.name ? `${idx + 1} · ${live.name.length > 20 ? `${live.name.slice(0, 19)}…` : live.name}` : st.label;
    return {
      ...st,
      title: shortName,
      done: live?.completed ?? (idx === 3 ? finishedToday : 0),
      waiting: live?.waiting ?? 0,
    };
  });

  const beltStart = iso(-45, 121, 14);
  const beltEnd = iso(420, 121, 14);
  const motionPath = `M${beltStart[0]} ${beltStart[1]} L${beltEnd[0]} ${beltEnd[1]}`;

  return (
    <section className="sp-iso-card">
      <div className="sp-iso-head">
        <div>
          <h3>Shop floor · {titleProduct}</h3>
          <p className="muted">{batchSubtitle}</p>
        </div>
        <span className="sp-iso-badge">{finishedToday} finished today</span>
      </div>

      <div className="sp-iso-stage">
        <svg viewBox="0 0 800 400" role="img" aria-label={`3D isometric shop floor for ${titleProduct}`}>
          {/* Floor plate + faint grid */}
          {poly([[-60, 0], [440, 0], [440, 170], [-60, 170]], 'var(--sp-iso-floor, #f8fafc)', 'floor')}
          {Array.from({ length: 11 }, (_, i) => {
            const x = -60 + i * 50;
            const a = iso(x, 0, 0);
            const b = iso(x, 170, 0);
            return <line key={`gx-${i}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--sp-line)" strokeWidth="1" opacity="0.55" />;
          })}

          {/* Conveyor Belt */}
          <IsoBox x={-55} y={112} z={0} w={485} d={26} h={10} colors={PAL.dark} />
          {Array.from({ length: 21 }, (_, i) => (
            <IsoBox key={`sl-${i}`} x={-45 + i * 22} y={113} z={10} w={8} d={24} h={1.5} colors={PAL.beltTop} />
          ))}

          {/* Station 1: CNC Turning */}
          <g className="sp-iso-machine" role="button" tabIndex={0} onClick={() => onOpenModule?.('Setup Operations')}>
            <IsoBox x={-30} y={30} z={0} w={80} d={55} h={46} colors={PAL.body} />
            <IsoBox x={-30} y={30} z={46} w={80} d={55} h={8} colors={PAL.violet} />
            <IsoBox x={-20} y={85} z={14} w={40} d={3} h={24} colors={PAL.dark} />
            <IsoBox x={30} y={85} z={22} w={10} d={3} h={10} colors={PAL.teal} />
            <StationPill cx={iso(10, 30, 114)[0]} cy={iso(10, 30, 114)[1]} title={stations[0].title} sub={`${stations[0].done} nos done`} />
          </g>

          {/* Station 2: VMC Milling */}
          <g className="sp-iso-machine" role="button" tabIndex={0} onClick={() => onOpenModule?.('Setup Operations')}>
            <IsoBox x={90} y={28} z={0} w={75} d={60} h={30} colors={PAL.body} />
            <IsoBox x={90} y={28} z={30} w={75} d={18} h={48} colors={PAL.blue} />
            <IsoBox x={118} y={46} z={62} w={20} d={22} h={12} colors={PAL.blue} />
            <IsoBox x={125} y={54} z={44} w={6} d={6} h={18} colors={PAL.dark} />
            <IsoBox x={106} y={58} z={30} w={44} d={26} h={6} colors={PAL.dark} />
            <StationPill cx={iso(130, 30, 118)[0]} cy={iso(130, 30, 118)[1]} title={stations[1].title} sub={`${stations[1].done} nos done`} />
          </g>

          {/* Station 3: Hardening Furnace */}
          <g className="sp-iso-machine" role="button" tabIndex={0} onClick={() => onOpenModule?.('Production v2')}>
            <IsoBox x={210} y={28} z={0} w={78} d={60} h={52} colors={PAL.orange} />
            <IsoBox x={224} y={88} z={8} w={46} d={3} h={28} colors={PAL.dark} />
            <IsoBox x={229} y={91} z={13} w={36} d={1.5} h={18} colors={PAL.glow} />
            <IsoBox x={264} y={36} z={52} w={14} d={14} h={30} colors={PAL.dark} />
            <StationPill cx={iso(250, 30, 112)[0]} cy={iso(250, 30, 112)[1]} title={stations[2].title} sub={`${stations[2].done} nos done`} />
          </g>

          {/* Station 4: Assembly & Pack */}
          <g className="sp-iso-machine" role="button" tabIndex={0} onClick={() => onOpenModule?.('Dispatches')}>
            <IsoBox x={330} y={34} z={22} w={82} d={50} h={8} colors={PAL.teal} />
            {[[336, 38], [398, 38], [336, 72], [398, 72]].map(([lx, ly], li) => (
              <IsoBox key={`leg-${li}`} x={lx} y={ly} z={0} w={8} d={8} h={22} colors={PAL.dark} />
            ))}
            <IsoBox x={340} y={42} z={30} w={24} d={24} h={22} colors={PAL.carton} />
            <IsoBox x={372} y={50} z={30} w={28} d={26} h={16} colors={PAL.carton} />
            <StationPill cx={iso(372, 34, 102)[0]} cy={iso(372, 34, 102)[1]} title={stations[3].title} sub={`${stations[3].done} nos done`} />
          </g>

          {/* Animated parts gliding down the belt */}
          {[0, 1, 2, 3, 4].map((k) => (
            <g key={`part-${k}`}>
              <ellipse rx="10" ry="6" fill="#d4ff24" stroke="#4c557a" strokeWidth="1.2" />
              <ellipse rx="4" ry="2.4" fill="#4c557a" />
              <animateMotion dur="14s" begin={`-${k * 2.8}s`} repeatCount="indefinite" path={motionPath} />
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}

function StationPill({ cx, cy, title, sub }) {
  return (
    <g>
      <rect
        x={cx - 64}
        y={cy - 34}
        width="128"
        height="38"
        rx="12"
        className="sp-iso-pill-bg"
      />
      <text x={cx} y={cy - 18} textAnchor="middle" fontSize="11.5" fontWeight="700" className="sp-iso-pill-title">
        {title}
      </text>
      <text x={cx} y={cy - 4} textAnchor="middle" fontSize="10.5" className="sp-iso-pill-sub">
        {sub}
      </text>
    </g>
  );
}
