import React from 'react';

// Hand-drawn 2D engineering art in StockPilot's redesign palette:
// navy #0b1220, amber #FF9F1C, cyan #35D6F5, periwinkle #B9C2F0, lime #d4ff24.
const AM = '#FF9F1C';
const CY = '#35D6F5';
const LN = '#B9C2F0';
const BG = '#0b1220';
const FL = '#17223c';

const p = (d, s = LN, f = 'none', w = 2.2) =>
  `<path d="${d}" stroke="${s}" fill="${f}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const re = (x, y, w, h, s = LN, f = FL, r = 3) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" stroke="${s}" fill="${f}" stroke-width="2.2"/>`;
const ci = (x, y, r, s = LN, f = FL) =>
  `<circle cx="${x}" cy="${y}" r="${r}" stroke="${s}" fill="${f}" stroke-width="2.2"/>`;
const tx = (x, y, t, c = LN, z = 11, a = 'middle') =>
  `<text x="${x}" y="${y}" fill="${c}" font-size="${z}" font-weight="800" text-anchor="${a}" font-family="Manrope,Inter,sans-serif">${t}</text>`;
const escXml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cog = (x, y, r, c) => {
  let d = '';
  for (let i = 0; i < 20; i += 1) {
    const a = (i * Math.PI) / 10;
    const k = i % 4 < 2 ? r : r * 0.76;
    d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * k).toFixed(1)} ${(y + Math.sin(a) * k).toFixed(1)}`;
  }
  return `<g class="sp-spin">${p(`${d}Z`, c, FL)}${ci(x, y, r * 0.3, c, BG)}</g>`;
};

// Every motif sits in a 100x100 box, standing on y = 92.
export const MOTIFS = {
  gear: () => cog(40, 62, 28, AM) + cog(72, 36, 18, CY),
  truck: () => `<g class="sp-bob">${re(6, 40, 54, 38, LN)}${p('M60 52h20l12 16v10H60z', CY, FL)}${p('M66 58h12l7 10H66z', CY)}${re(14, 50, 16, 16, AM)}${re(34, 50, 16, 16, AM)}</g>${ci(24, 82, 9)}${ci(76, 82, 9)}`,
  crate: () => p('M50 26L84 44V74L50 92L16 74V44Z', AM, FL) + p('M16 44L50 62L84 44M50 62V92', AM) + p('M38 38L50 30L62 38', CY),
  boxes: () => re(8, 62, 30, 30, AM) + re(42, 62, 30, 30, LN) + re(25, 30, 30, 30, CY) + p('M23 62v8M57 62v8M40 30v8', LN),
  doc: () => p('M24 14h38l16 16v62H24z', LN, FL) + p('M62 14v16h16', LN) + p('M34 44h34M34 56h34M34 68h22', LN) + p('M58 76l6 6 12-14', CY, 'none', 3.5),
  ledger: () => p('M50 30C38 22 20 22 10 28v58c12-5 28-5 40 4 12-9 28-9 40-4V28c-10-6-28-6-40 2z', LN, FL) + p('M50 30v60', LN) + p('M20 42h20M20 54h20M20 66h20M60 42h20M60 54h20', CY) + p('M60 66h20', AM, 'none', 3.5),
  coins: () => [86, 76, 66, 56].map((y) => `<ellipse cx="32" cy="${y}" rx="22" ry="7" fill="${FL}" stroke="${AM}" stroke-width="2.2"/>`).join('') + `<g class="sp-bob">${ci(68, 42, 22, AM)}${tx(68, 50, '₹', AM, 24)}</g>` + [86, 76].map((y) => `<ellipse cx="72" cy="${y}" rx="20" ry="7" fill="${FL}" stroke="${AM}" stroke-width="2.2"/>`).join(''),
  scale: () => p('M50 18v70M30 92h40M16 32h68', LN, 'none', 2.8) + p('M16 32L4 60h24zM84 32L72 56h24z', CY) + p('M4 60c3 10 21 10 24 0M72 56c3 10 21 10 24 0', CY, FL) + ci(50, 20, 5, AM, AM),
  calc: () => re(24, 10, 52, 82, LN, FL, 8) + re(32, 18, 36, 18, CY) + [0, 1, 2].map((r) => [0, 1, 2].map((c) => re(32 + c * 13, 44 + r * 14, 9, 9, c === 2 && r === 2 ? AM : LN, c === 2 && r === 2 ? AM : BG, 2)).join('')).join('') + tx(64, 31, '18%', CY, 10, 'end'),
  bank: () => p('M8 36L50 14l42 22z', AM, FL) + [20, 40, 60, 80].map((x) => p(`M${x} 44v36`, LN, 'none', 5)).join('') + re(8, 82, 84, 10),
  chart: () => p('M10 12v78h82', LN) + re(22, 62, 13, 28, LN) + re(44, 46, 13, 44, CY) + re(66, 26, 13, 64, AM) + p('M22 48l24-18 14 8 24-24M72 14h12v12', AM),
  shield: () => p('M50 12l34 12v26c0 22-16 36-34 42C32 86 16 72 16 50V24z', CY, FL) + p('M34 52l12 12 22-24', AM, 'none', 5),
  person: () => ci(50, 30, 16, LN) + p('M32 24c2-14 34-14 36 0z', AM, AM) + p('M22 92c0-26 10-40 28-40s28 14 28 40z', LN, FL) + p('M40 54l10 14 10-14M50 68v24', CY),
  people: () => [[22, 40, LN], [78, 40, LN], [50, 30, AM]].map(([x, y, c]) => ci(x, y, 11, c) + p(`M${x - 17} 92c0-24 6-34 17-34s17 10 17 34`, c, FL)).join(''),
  clock: () => ci(50, 52, 38, LN) + [0, 90, 180, 270].map((a) => p('M50 18v7', CY).replace('<path ', `<path transform="rotate(${a} 50 52)" `)).join('') + `<g class="sp-hand">${p('M50 52V26', AM, 'none', 4)}</g>` + p('M50 52l16 10', CY, 'none', 4) + ci(50, 52, 4, AM, AM),
  calendar: () => re(14, 20, 72, 70, LN, FL, 8) + p('M14 40h72', LN) + p('M32 12v16M68 12v16', AM, 'none', 4) + [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => re(22 + c * 15, 48 + r * 13, 9, 8, r === 1 && c === 2 ? AM : LN, r === 1 && c === 2 ? AM : BG, 2)).join('')).join(''),
  wallet: () => re(12, 32, 74, 54, LN, FL, 9) + p('M20 32l44-16 6 16', CY) + re(58, 50, 32, 20, AM, BG, 6) + ci(68, 60, 3, AM, AM),
  trophy: () => p('M30 18h40v24c0 14-9 22-20 22s-20-8-20-22z', AM, FL) + p('M30 24H18c0 14 6 20 14 20M70 24h12c0 14-6 20-14 20M50 64v14M34 92h32l-4-14H38z', AM) + p('M50 28l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z', CY),
  pass: () => p('M36 8l14 22L64 8', CY) + re(22, 30, 56, 62, LN, FL, 8) + ci(50, 50, 10, AM) + p('M36 74h28M40 83h20', LN),
  horn: () => `<g class="sp-bob">${p('M16 44h16l40-22v56L32 56H16z', AM, FL)}${p('M28 56l8 30h12l-8-28', LN)}${p('M80 36c8 8 8 20 0 28M90 28c12 14 12 30 0 44', CY)}</g>`,
  clip: () => re(20, 18, 60, 74, LN, FL, 8) + re(36, 10, 28, 16, AM) + [42, 58, 74].map((y, i) => p(`M30 ${y}l4 4 7-8`, i < 2 ? CY : LN) + p(`M48 ${y}h22`, LN)).join(''),
  factory: () => p('M8 92V46l22 14V46l22 14V46l22 14V22h14v70z', LN, FL) + [18, 40, 62].map((x) => re(x, 68, 12, 12, AM, AM, 2)).join('') + `<g class="sp-smoke">${ci(81, 12, 5, LN, BG)}${ci(92, 6, 3.5, LN, BG)}</g>`,
  cnc: () => re(6, 24, 88, 68, LN, FL, 8) + re(14, 34, 50, 38, CY, BG) + `<g class="sp-spin">${ci(32, 54, 11, AM, BG)}${p('M32 43v22M21 54h22', AM)}</g>` + p('M62 54H46l-4 0', LN, 'none', 5) + re(70, 34, 16, 20, LN, BG) + ci(74, 64, 3, AM, AM) + ci(83, 64, 3, CY, CY) + p('M14 82h50', LN),
  arm: () => re(14, 80, 36, 12) + p('M32 80L26 48L62 26', AM, 'none', 9) + ci(32, 80, 7, AM) + ci(26, 48, 7, AM) + `<g class="sp-bob">${ci(62, 26, 7, AM)}${p('M66 32l8 10M72 30l12 6M74 42l-4 8M84 36l4 9', CY, 'none', 3)}</g>` + re(64, 70, 26, 22, CY),
  wrench: () => p('M66 12a22 22 0 00-22 30L14 72a9 9 0 0013 13l30-30a22 22 0 0030-26L74 42l-14-2-2-14z', LN, FL) + ci(22, 78, 3.5, AM, AM) + cog(76, 74, 16, AM),
  caliper: () => p('M6 36h88v12H6z', LN, FL) + p('M12 48v34l12-12V48M46 48v22l12 12V48', CY, FL) + re(40, 30, 30, 22, AM) + tx(55, 45, '32.01', AM, 9) + [14, 22, 30, 78, 86].map((x) => p(`M${x} 36v6`, LN)).join(''),
  lens: () => ci(42, 42, 28, CY) + p('M62 62l26 26', LN, 'none', 8) + cog(42, 42, 15, AM),
  blueprint: () => re(8, 20, 84, 66, CY, FL, 4) + p('M20 72V42h24v-10h16v10h20v30z', LN) + ci(50, 57, 9, AM) + p('M20 79h60M20 76v6M80 76v6M50 34v44', AM, 'none', 1.4),
  tree: () => re(36, 10, 28, 20, AM) + p('M50 30v16M22 62V46h56v16M50 46v16', LN) + [8, 36, 64].map((x, i) => re(x, 62, 28, 24, i === 1 ? CY : LN)).join(''),
  rack: () => p('M8 12v80M92 12v80M8 38h84M8 66h84', LN, 'none', 2.8) + [[16, 20], [40, 20], [66, 20]].map(([x, y]) => re(x, y, 18, 18, AM)).join('') + re(18, 46, 30, 20, CY) + re(58, 48, 22, 18, LN) + re(16, 74, 20, 18, LN) + re(44, 72, 22, 20, AM),
  forklift: () => p('M14 72V40h20l10 20h16v12z', AM, FL) + p('M64 14v64h30', LN, 'none', 3) + re(70, 54, 22, 22, CY) + ci(24, 80, 11) + ci(54, 82, 9),
  swap: () => re(4, 56, 30, 30, AM) + re(66, 56, 30, 30, CY) + p('M20 44c12-24 48-24 60 0M70 40l10 5 3-12', LN, 'none', 3),
  recycle: () => p('M22 40h56l-6 52H28z', LN, FL) + p('M16 40h68M38 30h24', LN) + `<g class="sp-bob">${p('M34 30c-6-14 8-20 12-8M56 24c10-14 22-4 10 6', AM)}</g>` + p('M40 62l10-12 10 12M60 70l-10 10-10-10', CY),
  drill: () => re(34, 8, 32, 30, LN) + p('M40 38h20v42L50 94 40 80z', CY, FL) + p('M40 46l20 10M40 58l20 10M40 70l20 10', CY) + p('M22 92h14M68 92h16', AM),
  press: () => p('M14 92V14h72v78', LN, 'none', 4) + `<g class="sp-bob">${re(38, 14, 24, 26, AM)}${re(28, 40, 44, 14, AM)}</g>` + re(28, 70, 44, 14, CY) + re(20, 84, 60, 8),
  office: () => re(20, 20, 60, 72, LN) + [30, 46, 62].map((y) => [30, 46, 62].map((x) => re(x, y, 9, 9, AM, y === 46 && x === 46 ? AM : BG, 2)).join('')).join('') + re(42, 76, 16, 16, CY) + p('M50 20V6h18l-6 6 6 6H50', CY),
  key: () => ci(32, 52, 22, AM) + ci(26, 52, 6, AM, BG) + p('M54 52h40M80 52v14M92 52v10', AM, 'none', 6),
  toggles: () => [22, 46, 70].map((y, i) => re(18, y, 64, 18, i === 1 ? LN : CY, FL, 9) + ci(i === 1 ? 28 : 72, y + 9, 6, i === 1 ? LN : AM, i === 1 ? LN : AM)).join(''),
  tag: () => p('M14 46L50 12h38v38L52 86z', CY, FL) + ci(72, 28, 6, AM, BG) + p('M36 50l18 18M44 42l18 18', LN),
  scan: () => p('M12 28V14h18M70 14h18v14M88 74v14H70M30 88H12V74', CY, 'none', 4) + p('M28 26h30l14 14v36H28z', LN, FL) + p('M36 46h24M36 58h28', LN) + `<g class="sp-sweep">${p('M16 50h68', AM, 'none', 3)}</g>`,
  mic: () => re(36, 12, 28, 50, AM, FL, 14) + p('M24 46c0 36 52 36 52 0M50 74v16M36 92h28', LN, 'none', 3) + p('M12 36v18M4 42v6M88 36v18M96 42v6', CY, 'none', 3),
};

const ART_MAP = {
  'Executive v2': 'mic chart factory',
  'Finance:gateway': 'bank coins chart',
  'Finance:vouchers': 'ledger doc coins',
  'Finance:invoices': 'doc calc truck',
  DocumentImport: 'scan doc crate',
  'Finance:masters': 'ledger tree people',
  'Finance:statements': 'scale ledger chart',
  'Finance:compliance': 'calc calendar shield',
  'Finance:banking': 'bank swap coins',
  'Finance:costing': 'chart office wallet',
  'Finance v2': 'clip shield doc',
  'HR:overview': 'people office calendar',
  'HR:directory': 'pass people tree',
  'HR:attendance': 'clock calendar person',
  'HR:leaves': 'calendar person clip',
  'HR:payroll': 'wallet coins calc',
  'HR:expenses': 'doc wallet truck',
  'HR:performance': 'trophy chart person',
  'HR:admin': 'pass shield office',
  'HR:notices': 'horn clip people',
  'HR v2': 'lens people trophy',
  Customers: 'people office crate',
  'Sales Orders': 'clip crate coins',
  'Job Work Orders': 'cnc clip gear',
  Dispatches: 'forklift truck boxes',
  'Material Outwards': 'boxes swap truck',
  'Work Orders': 'clip factory gear',
  'Production v2': 'cnc arm gear',
  'Maintenance v2': 'wrench cnc clock',
  'Production Batches': 'boxes tag factory',
  'Setup Operations': 'arm swap cnc',
  'Production Records': 'ledger clock gear',
  Machines: 'cnc press gear',
  Operators: 'person cnc pass',
  Products: 'crate gear tag',
  'Product Master': 'tree caliper blueprint',
  'Manufacturing BOM': 'blueprint tree crate',
  Drawings: 'blueprint lens caliper',
  'Material Lots': 'tag rack lens',
  Inspections: 'caliper lens shield',
  'Quality v2': 'shield caliper chart',
  Inventory: 'rack boxes forklift',
  'Stores v2': 'lens rack tag',
  Warehouses: 'office rack forklift',
  Suppliers: 'factory truck people',
  'Purchase Orders': 'doc coins boxes',
  Receiving: 'truck clip rack',
  Transfers: 'rack swap forklift',
  Movements: 'ledger swap clock',
  'Material Requisitions': 'person clip boxes',
  'Material Indents': 'clip swap doc',
  'Material Issues': 'rack person wrench',
  'Procurement Planning': 'chart calendar truck',
  'Material Inwards': 'truck crate tag',
  'Job Work Scrap': 'recycle gear scale',
  Toolroom: 'drill wrench rack',
  'Toolroom v2': 'press chart wrench',
  Company: 'office key people',
  Team: 'people shield pass',
  Settings: 'toggles gear key',
  'Demo Guide': 'clip chart factory',
};

const at = (n, x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${(MOTIFS[n] || MOTIFS.crate)()}</g>`;

export function ModuleBanner({ moduleId, groupLabel, title, desc, children }) {
  const [a, b, c] = (ART_MAP[moduleId] || 'crate gear doc').split(' ');
  const inner =
    p('M0 136H420', '#2b3a60') +
    `<path class="sp-belt" d="M0 143H420" stroke="#3b4c78" stroke-width="3" stroke-dasharray="10 9" fill="none"/>` +
    at(b, 18, 56, 0.87) +
    at(a, 140, 9, 1.38) +
    at(c, 305, 52, 0.92);

  return (
    <div className="sp-banner">
      <div>
        <div className="sp-crumb">{groupLabel}</div>
        <h2>{title}</h2>
        {desc && <p>{desc}</p>}
        {children}
      </div>
      <svg
        viewBox="0 0 420 150"
        preserveAspectRatio="xMaxYMax meet"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: inner }}
      />
    </div>
  );
}

const fmtINRCompact = (n) =>
  `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

export function FactoryStreet({ sections = [], prod, hr, fin, tool, orders, onJump }) {
  const h = new Date().getHours();
  const day = h >= 7 && h < 18;
  const sky = day ? '#132247' : '#070c18';

  const hasHR = sections.includes('hr') && hr;
  const hasProd = sections.includes('production') && prod;
  const hasOrders = sections.includes('pendingOrders') && orders;
  const hasTool = sections.includes('toolroom') && tool;
  const hasFin = sections.includes('finance') && fin;

  const lock = (x, w, y, hh) =>
    re(x, y, w, hh, '#3b4c78', '#121b31') +
    Array.from({ length: Math.floor(hh / 14) }, (_, i) => p(`M${x + 5} ${y + 10 + i * 14}h${w - 10}`, '#2b3a60')).join('') +
    tx(x + w / 2, y + hh / 2, 'NO ACCESS', '#66759e', 10);

  const zone = (id, label, val, x, w, body, c, ok) =>
    `<g${ok ? ` data-zone="${id}" tabindex="0" role="button"` : ''} class="sp-zone">` +
    `<rect x="${x}" y="30" width="${w}" height="270" fill="transparent"/>` +
    (ok ? body : lock(x + 12, w - 24, 130, 160)) +
    `<g transform="translate(${x + w / 2} 326)">${tx(0, 0, escXml(label), '#8d9bc4', 11)}${tx(0, 24, ok ? escXml(val) : '—', ok ? c : '#66759e', 20)}</g></g>`;

  // Shift gate
  const totalEmp = hr?.totalEmployees || 0;
  const presentEmp = hr?.presentToday || 0;
  const shownDots = Math.min(8, Math.max(totalEmp, 0));
  const litDots = totalEmp > 0 ? Math.min(shownDots, Math.round((presentEmp / totalEmp) * shownDots)) : 0;
  let gateBody = p('M24 290V150M196 290V150', LN, 'none', 6) + re(20, 128, 180, 24, AM, FL) + tx(110, 145, 'SHIFT GATE', AM, 11);
  for (let i = 0; i < (shownDots || 7); i += 1) {
    const x = 44 + (i % 4) * 40 + (i > 3 ? 20 : 0);
    const y = i > 3 ? 236 : 178;
    const on = i < litDots;
    gateBody += ci(x, y, 9, on ? CY : '#4a5a85', on ? CY : 'none') + p(`M${x - 12} ${y + 44}c0-22 5-30 12-30s12 8 12 30z`, on ? CY : '#4a5a85', on ? '#14506a' : 'none');
  }

  // Sawtooth factory + 4 setup cards
  const firstBatchSetups = prod?.setupBreakdown?.[0]?.setups || [];
  let factBody =
    p('M222 290V150l52-38v38l52-38v38l52-38v38l52-38v38l52-38v38l52-38v38l52-38v38l28 0V290z', LN, FL) +
    re(560, 62, 24, 70, LN) +
    `<g class="sp-smoke">${ci(574, 48, 9, LN, 'none')}${ci(590, 32, 6, LN, 'none')}${ci(602, 20, 4, LN, 'none')}</g>`;
  ['cnc', 'arm', 'press', 'boxes'].forEach((n, i) => {
    const x = 238 + i * 94;
    const done = firstBatchSetups[i]?.completed ?? 0;
    factBody += re(x, 166, 82, 92, '#3b4c78', BG, 6) + at(n, x + 9, 174, 0.64) + tx(x + 41, 276, `SETUP ${i + 1} · ${done}`, LN, 10);
  });

  // Dispatch dock
  const dockBody =
    p('M628 290V172h70v118', LN, FL) +
    [190, 208, 226, 244].map((y) => p(`M634 ${y}h58`, '#3b4c78')).join('') +
    at('truck', 690, 196, 1.02) +
    re(700, 160, 26, 26, AM) +
    re(730, 160, 26, 26, AM) +
    re(715, 134, 26, 26, CY);

  // Tool shed
  let toolBody = re(820, 150, 120, 140, LN, FL) + p('M812 150l68-32 68 32', AM);
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      toolBody += re(832 + c * 26, 168 + r * 38, 18, 28, '#ff6b81', 'none', 4).replace('stroke-width="2.2"', 'stroke-width="1.6" stroke-dasharray="3 3"');
    }
  }

  // Accounts vault
  const accBody = re(968, 182, 110, 108, LN, FL) + p('M960 182h126l-14-30H974z', CY, FL) + at('coins', 990, 196, 0.72);

  const skySvg = day
    ? ci(1040, 52, 17, AM, AM) + `<g class="sp-cloud">${p('M120 62h64a12 12 0 00-10-20 18 18 0 00-32-4 14 14 0 00-22 24z', '#3b4c78', '#1a2a52')}</g>`
    : p('M1046 34a20 20 0 100 36 22 22 0 010-36z', LN, LN) + [60, 240, 420, 610, 820, 930].map((x, i) => ci(x, 40 + (i % 3) * 17, 1.6, LN, LN)).join('');

  const fullSvg =
    `<rect width="1100" height="366" rx="18" fill="${sky}"/>` +
    skySvg +
    '<rect y="290" width="1100" height="8" fill="#22315a"/>' +
    zone('hr', 'PRESENT TODAY', `${presentEmp} of ${totalEmp}`, 10, 200, gateBody, CY, hasHR) +
    zone('prod', 'FINISHED TODAY', `${Number(prod?.finalMadeToday || 0).toLocaleString('en-IN')} pcs`, 215, 400, factBody, AM, hasProd) +
    zone('orders', 'WAITING TO LEAVE', `${Number(orders?.totalPendingQty || 0).toLocaleString('en-IN')} pcs`, 618, 190, dockBody, AM, hasOrders) +
    zone('tool', 'TOOLS TO REORDER', `${Number(tool?.belowReorderCount || 0)}`, 808, 142, toolBody, '#ff6b81', hasTool) +
    zone('fin', 'NET PROFIT', fmtINRCompact(fin?.netProfit || 0), 955, 140, accBody, '#4ade9b', hasFin);

  function handleClick(e) {
    const g = e.target.closest?.('[data-zone]');
    if (!g) return;
    const z = g.getAttribute('data-zone');
    if (z === 'hr') onJump('HR & Admin', 'attendance');
    else if (z === 'prod') onJump(prod?.setupMode ? 'Production v2' : 'Production Records');
    else if (z === 'orders') onJump('Sales Orders');
    else if (z === 'tool') onJump('Toolroom');
    else if (z === 'fin') onJump('Finance & Tally', 'gateway');
  }

  return (
    <div className="sp-street">
      <svg
        viewBox="0 0 1100 366"
        role="img"
        aria-label="Your factory today: shift gate, shop floor, dispatch dock, tool room, and accounts"
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') handleClick(e);
        }}
        dangerouslySetInnerHTML={{ __html: fullSvg }}
      />
    </div>
  );
}

export function WorkerPersonArt({ size = 86 }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: MOTIFS.person() }}
    />
  );
}

export function StockPilotLimeMark({ size = 20 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z" />
      <path d="m7 16.5-4.74-2.85" />
      <path d="m7 16.5 5-3" />
      <path d="M7 16.5v5.17" />
      <path d="M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z" />
      <path d="m17 16.5-5-3" />
      <path d="m17 16.5 4.74-2.85" />
      <path d="M17 16.5v5.17" />
      <path d="M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z" />
      <path d="M12 8 7.26 5.15" />
      <path d="m12 8 4.74-2.85" />
      <path d="M12 13.5V8" />
    </svg>
  );
}
