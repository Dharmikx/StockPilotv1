import { GoogleGenAI } from '@google/genai';
import { Machine, ManufacturingBOM, ManufacturingWorkOrder, Operator, ProcessRouting } from '../../../models/index.js';
import { normalizeTimeHHMM } from '../../../lib/peopleSync.js';
import { ProductionAIDraft, ProductionEntryV2, REJECTION_REASONS, WorkOrderProgress } from '../models.js';
import { getWorkOrderMaterialAndFlags, getOrgRejectionBaselineAndSpikes } from './material.service.js';
import { recalculateWorkOrderProgress } from './delay.service.js';

const MODEL_CANDIDATES = [
  process.env.GEMINI_MODEL || '',
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
].filter((v, i, a) => v && a.indexOf(v) === i);

const DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    warnings: { type: 'array', items: { type: 'string' } },
    rows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rawWorkOrder: { type: 'string', description: 'Work order or batch reference read from log, or empty' },
          rawProduct: { type: 'string', description: 'Product name mentioned e.g. Screw Jack' },
          rawOperation: { type: 'string', description: 'Operation or setup step read (e.g. Setup 1, Turning, VMC)' },
          rawMachine: { type: 'string', description: 'Machine name or number (e.g. CNC-01, Machine 3)' },
          rawOperator: { type: 'string', description: 'Operator name if legible' },
          inTime: { type: 'string', description: 'Shift start time HH:MM 24h e.g. 09:00' },
          outTime: { type: 'string', description: 'Shift end time HH:MM 24h e.g. 21:00' },
          shift: { type: 'string', description: 'Day, Night, A, B, or C' },
          date: { type: 'string', description: 'YYYY-MM-DD if written/spoken, else empty' },
          goodQty: { type: 'number', description: 'Good / OK count, or -1 if illegible/unclear' },
          rejectQty: { type: 'number', description: 'Rejected count (default 0 if absent, -1 if illegible)' },
          scrapQty: { type: 'number', description: 'Scrap count (default 0 if absent, -1 if illegible)' },
          reasonText: { type: 'string', description: 'Rejection reason text in English/Hindi/regional if any' },
          unclearFields: { type: 'array', items: { type: 'string' }, description: 'Field names that are smudged, ambiguous, or unclear' },
          confidence: { type: 'number', description: '0-100 confidence score' },
        },
      },
    },
  },
  required: ['rows'],
};

const QUERY_INTENT_SCHEMA = {
  type: 'object',
  properties: {
    intent: {
      type: 'string',
      enum: [
        'today_output_by_machine',
        'delayed_work_orders',
        'rejection_by_machine',
        'material_shortages',
        'abnormal_consumption',
        'shift_output_summary',
      ],
    },
    machineFilter: { type: 'string', description: 'Optional machine number/code/name mentioned, e.g. 3 or CNC-01' },
    shiftFilter: { type: 'string', description: 'Optional shift filter e.g. Day, Night, A, B, C' },
  },
  required: ['intent'],
};

const clean = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function matchEntity(raw, items, keys) {
  const target = clean(raw);
  if (!target) return null;
  let exact = items.find((it) => keys.some((k) => clean(it[k]) === target));
  if (exact) return exact;
  // Number / code suffix match (e.g. "machine 3" matching "CNC-03" or "Haas 3")
  const tokens = target.split(' ').filter(Boolean);
  return items.find((it) => {
    const hay = clean(keys.map((k) => it[k]).join(' '));
    return tokens.every((t) => hay.includes(t));
  }) || null;
}

function mapReasonCode(reasonText = '') {
  const t = clean(reasonText);
  if (!t) return 'none';
  if (t.includes('over')) return 'dimensional_oversize';
  if (t.includes('under')) return 'dimensional_undersize';
  if (t.includes('finish') || t.includes('rough') || t.includes('chatter')) return 'surface_finish';
  if (t.includes('tool') || t.includes('insert') || t.includes('break')) return 'tool_breakage';
  if (t.includes('burr') || t.includes('dent') || t.includes('scratch')) return 'burr_dent';
  if (t.includes('blow') || t.includes('crack') || t.includes('material') || t.includes('casting')) return 'material_defect';
  if (t.includes('setup') || t.includes('first') || t.includes('trial')) return 'setup_trial';
  const exact = REJECTION_REASONS.find((r) => clean(r.label).includes(t));
  return exact ? exact.code : 'other';
}

export function parseNaturalProductionNote(transcript = '', { workOrders = [], machines = [], operators = [] } = {}) {
  const txt = String(transcript || '').trim();
  const low = txt.toLowerCase();
  const qtyMatch = txt.match(/(\d+)\s*(?:nos?|pcs?|pieces?|qty|units?|banay[ae]|ok|achha)?/i);
  const setupMatch = txt.match(/(?:setup|step|op)[\s\-_]*(\d+)/i);
  const timeMatch = txt.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm))\s*(?:to|se|-|–)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm))/i);
  const woHit = workOrders.find((w) => w.number && low.includes(String(w.number).toLowerCase())) ||
    workOrders.find((w) => w.productId?.name && low.includes(String(w.productId.name).toLowerCase())) ||
    null;
  const machHit = machines.find((m) => (m.code && low.includes(String(m.code).toLowerCase())) || (m.name && low.includes(String(m.name).toLowerCase()))) || null;
  const opHit = operators.find((o) => o.name && low.includes(String(o.name).toLowerCase().split(' ')[0])) || null;
  return {
    rows: [
      {
        rawWorkOrder: woHit?.number || '',
        rawProduct: woHit?.productId?.name || '',
        rawOperation: setupMatch ? `Setup ${setupMatch[1]}` : '',
        rawMachine: machHit?.code || machHit?.name || '',
        rawOperator: opHit?.name || '',
        inTime: timeMatch ? normalizeTimeHHMM(timeMatch[1]) : '',
        outTime: timeMatch ? normalizeTimeHHMM(timeMatch[2]) : '',
        shift: low.includes('night') ? 'Night' : 'Day',
        date: '',
        goodQty: qtyMatch ? Number(qtyMatch[1]) : -1,
        rejectQty: 0,
        scrapQty: 0,
        reasonText: '',
        unclearFields: [],
        confidence: woHit && qtyMatch ? 85 : 55,
      },
    ],
    warnings: [],
  };
}

export async function extractProductionDraft({ organizationId, userId, type, buffer, mimeType, transcript = '' }) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey && !transcript) {
    throw Object.assign(new Error('GEMINI_API_KEY is missing on server for image/audio transcription'), { status: 503 });
  }

  const [workOrders, machines, operators, routings, boms] = await Promise.all([
    ManufacturingWorkOrder.find({ organizationId, status: { $nin: ['completed', 'cancelled'] } }).populate('productId', 'name sku').lean(),
    Machine.find({ organizationId }).lean(),
    Operator.find({ organizationId, active: true }).lean(),
    ProcessRouting.find({ organizationId, active: true }).lean(),
    ManufacturingBOM.find({ organizationId, active: true }).lean(),
  ]);

  let aiResult = { rows: [], warnings: [] };

  if (apiKey && (buffer?.length || transcript)) {
    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 18000 } });
    const prompt = [
      'Extract factory shopfloor production log entries from the handwritten sheet photo, voice audio, or Hindi/regional transcript.',
      'Rules:',
      '1. NEVER invent or guess blurred/missing numbers. Put -1 for unclear quantities and include that field name in unclearFields.',
      '2. Understand Hindi/Gujarati/Marathi terms cleanly (e.g. "ok/achha/banaya" -> goodQty, "reject/kharab/kat" -> rejectQty, "scrap/bhangar" -> scrapQty, "machine/M-3" -> rawMachine, "setup 1" -> rawOperation).',
      '3. Extract shift inTime/outTime as 24h HH:MM if spoken (e.g. "9am to 9pm" -> inTime="09:00", outTime="21:00").',
      '4. Available active work orders:', JSON.stringify(workOrders.map((w) => ({ number: w.number, part: w.productId?.name, sku: w.productId?.sku }))),
      '5. Available machines:', JSON.stringify(machines.map((m) => ({ name: m.name, code: m.code }))),
      '6. Available operators:', JSON.stringify(operators.map((o) => ({ name: o.name, code: o.employeeCode }))),
    ].join('\n');

    const parts = [{ text: transcript ? `${prompt}\nTranscript:\n${transcript}` : prompt }];
    if (buffer?.length) {
      parts.push({ inlineData: { mimeType: mimeType || 'image/jpeg', data: buffer.toString('base64') } });
    }

    let parsed = null;
    for (const model of MODEL_CANDIDATES) {
      try {
        const resp = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config: { responseMimeType: 'application/json', responseJsonSchema: DRAFT_SCHEMA, temperature: 0.1, abortSignal: AbortSignal.timeout(18000) },
        });
        parsed = JSON.parse(resp.text || '{}');
        break;
      } catch {
        // try next model or deterministic fallback below
      }
    }
    aiResult = parsed || (transcript ? parseNaturalProductionNote(transcript, { workOrders, machines, operators }) : { rows: [], warnings: ['AI service unavailable'] });
  } else if (transcript) {
    aiResult = parseNaturalProductionNote(transcript, { workOrders, machines, operators });
  }

  const today = new Date().toISOString().slice(0, 10);
  const extractedRows = (aiResult.rows || []).map((row) => {
    let wo = matchEntity(row.rawWorkOrder, workOrders, ['number']);
    if (!wo && row.rawProduct) {
      wo = workOrders.find((w) => clean(w.productId?.name || '').includes(clean(row.rawProduct)) || clean(row.rawProduct).includes(clean(w.productId?.name || ''))) || null;
    }
    const mach = matchEntity(row.rawMachine, machines, ['code', 'name']);
    const opUser = matchEntity(row.rawOperator, operators, ['name', 'employeeCode']);

    // Match operation inside selected work order routing or BOM (including "Setup 1", "Setup-2")
    let opMatch = null;
    if (wo) {
      const rSteps = routings.find((r) => String(r._id) === String(wo.routingId))?.steps || [];
      const bOps = boms.find((b) => String(b._id) === String(wo.bomId))?.operations || [];
      const candidateOps = rSteps.length ? rSteps : bOps;
      opMatch = matchEntity(row.rawOperation, candidateOps, ['name']);
      if (!opMatch && row.rawOperation) {
        const sm = String(row.rawOperation).match(/(?:setup|step|op)[\s\-_]*(\d+)/i);
        if (sm) opMatch = candidateOps[Number(sm[1]) - 1] || null;
      }
    }

    const unclear = new Set(Array.isArray(row.unclearFields) ? row.unclearFields : []);
    if (!wo) unclear.add('workOrderId');
    if (!mach) unclear.add('machineId');
    if (Number(row.goodQty) < 0) unclear.add('goodQty');
    if (Number(row.rejectQty) < 0) unclear.add('rejectQty');
    if (Number(row.scrapQty) < 0) unclear.add('scrapQty');

    return {
      rawWorkOrder: row.rawWorkOrder || row.rawProduct || '',
      workOrderId: wo ? String(wo._id) : '',
      rawOperation: row.rawOperation || '',
      operationId: opMatch ? String(opMatch._id) : '',
      operationName: opMatch?.name || row.rawOperation || '',
      rawMachine: row.rawMachine || '',
      machineId: mach ? String(mach._id) : '',
      operatorId: opUser ? String(opUser._id) : '',
      inTime: normalizeTimeHHMM(row.inTime) || '',
      outTime: normalizeTimeHHMM(row.outTime) || '',
      shift: ['Day', 'Night', 'A', 'B', 'C'].includes(row.shift) ? row.shift : 'Day',
      date: /^\d{4}-\d{2}-\d{2}$/.test(row.date || '') ? row.date : today,
      goodQty: Number(row.goodQty) >= 0 ? Math.round(Number(row.goodQty)) : '',
      rejectQty: Number(row.rejectQty) >= 0 ? Math.round(Number(row.rejectQty)) : 0,
      scrapQty: Number(row.scrapQty) >= 0 ? Math.round(Number(row.scrapQty)) : 0,
      reasonCode: mapReasonCode(row.reasonText),
      unclearFields: Array.from(unclear),
      confidence: Number(row.confidence || 0),
    };
  });

  const draft = await ProductionAIDraft.create({
    organizationId,
    userId,
    type,
    sourceSummary: transcript ? transcript.slice(0, 240) : `${type} upload (${extractedRows.length} rows)`,
    extractedRows,
    warnings: aiResult.warnings || [],
    status: 'draft',
  });

  return draft.toObject();
}

export function fallbackClassifyQuestion(question = '') {
  const q = clean(question);
  let intent = 'today_output_by_machine';
  if (q.includes('delay') || q.includes('late') || q.includes('risk') || q.includes('red') || q.includes('kab') || q.includes('deri')) {
    intent = 'delayed_work_orders';
  } else if (q.includes('reject') || q.includes('scrap') || q.includes('kharab') || q.includes('defect')) {
    intent = 'rejection_by_machine';
  } else if (q.includes('short') || q.includes('material') || q.includes('kami') || q.includes('stock')) {
    intent = 'material_shortages';
  } else if (q.includes('consum') || q.includes('waste') || q.includes('bom') || q.includes('zyada') || q.includes('abnormal')) {
    intent = 'abnormal_consumption';
  } else if (q.includes('shift') || q.includes('pali')) {
    intent = 'shift_output_summary';
  }

  const mMatch = question.match(/(?:machine|cnc|vmc|m)[\s-]*([a-z0-9]+)/i);
  const machineFilter = mMatch ? mMatch[1] : '';
  return { intent, machineFilter, shiftFilter: '' };
}

export async function askProductionQuery({ organizationId, question }) {
  const cleanQ = String(question || '').trim().slice(0, 300);
  if (!cleanQ) throw Object.assign(new Error('Enter a production question'), { status: 400 });

  let classification = fallbackClassifyQuestion(cleanQ);
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 10000 } });
      const resp = await ai.models.generateContent({
        model: MODEL_CANDIDATES[0] || 'gemini-2.5-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Map this Indian factory shopfloor question (Hindi/Hinglish/English) strictly to one safe read-only intent:\nQuestion: ${cleanQ}`,
              },
            ],
          },
        ],
        config: { responseMimeType: 'application/json', responseJsonSchema: QUERY_INTENT_SCHEMA, temperature: 0 },
      });
      const parsed = JSON.parse(resp.text || '{}');
      if (parsed.intent) classification = parsed;
    } catch {
      // Deterministic Hinglish/English router fallback always keeps Ask Production responsive
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const { intent, machineFilter } = classification;

  if (intent === 'today_output_by_machine') {
    const entries = await ProductionEntryV2.find({ organizationId, isDeleted: false, date: todayStr })
      .populate('machineId', 'name code')
      .lean();
    const byMachine = new Map();
    for (const e of entries) {
      const code = e.machineId?.code || '';
      const mName = e.machineId?.name || 'Machine';
      if (machineFilter && !clean(`${code} ${mName}`).includes(clean(machineFilter))) continue;
      const key = String(e.machineId?._id || mName);
      const cur = byMachine.get(key) || { machine: `${mName}${code ? ` (${code})` : ''}`, goodQty: 0, rejectQty: 0, scrapQty: 0, entries: 0 };
      cur.goodQty += Number(e.goodQty || 0);
      cur.rejectQty += Number(e.rejectQty || 0);
      cur.scrapQty += Number(e.scrapQty || 0);
      cur.entries += 1;
      byMachine.set(key, cur);
    }
    const rows = Array.from(byMachine.values());
    const totalGood = rows.reduce((s, r) => s + r.goodQty, 0);
    return {
      intent,
      answer: rows.length
        ? `Today (${todayStr}): ${totalGood} OK pieces recorded across ${rows.length} machine(s)${machineFilter ? ` matching "${machineFilter}"` : ''}.`
        : `No production entries recorded today (${todayStr})${machineFilter ? ` matching machine "${machineFilter}"` : ''}.`,
      rows,
    };
  }

  if (intent === 'delayed_work_orders') {
    const progress = await WorkOrderProgress.find({ organizationId, risk: { $in: ['red', 'yellow'] } })
      .populate('productId', 'name sku')
      .sort({ risk: -1, dueDate: 1 })
      .lean();
    return {
      intent,
      answer: progress.length
        ? `${progress.length} open work order(s) currently have Delay/At-Risk warnings.`
        : 'All tracked open work orders are currently Green / on schedule.',
      rows: progress.map((p) => ({
        orderNumber: p.orderNumber,
        product: p.productId?.name || '',
        plannedQty: p.plannedQty,
        completedGoodQty: p.totalGoodQty,
        risk: p.risk,
        expectedFinish: p.expectedFinish ? p.expectedFinish.toISOString().slice(0, 10) : 'N/A',
        dueDate: p.dueDate ? p.dueDate.toISOString().slice(0, 10) : 'Not set',
        reasons: (p.reasons || []).join('; '),
      })),
    };
  }

  if (intent === 'rejection_by_machine') {
    const from7 = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
    const [entries, spikes] = await Promise.all([
      ProductionEntryV2.find({ organizationId, isDeleted: false, date: { $gte: from7 } }).populate('machineId', 'name code').lean(),
      getOrgRejectionBaselineAndSpikes(organizationId, todayStr),
    ]);
    const map = new Map();
    for (const e of entries) {
      const mName = `${e.machineId?.name || 'Machine'} (${e.machineId?.code || ''})`;
      const cur = map.get(mName) || { machine: mName, goodQty: 0, rejectQty: 0, scrapQty: 0 };
      cur.goodQty += Number(e.goodQty || 0);
      cur.rejectQty += Number(e.rejectQty || 0);
      cur.scrapQty += Number(e.scrapQty || 0);
      map.set(mName, cur);
    }
    const rows = Array.from(map.values()).sort((a, b) => (b.rejectQty + b.scrapQty) - (a.rejectQty + a.scrapQty));
    return {
      intent,
      answer: spikes.length
        ? `${spikes.length} machine/operation rejection spike alert(s) detected in the last 7 days.`
        : `Showing 7-day machine rejection summary (${rows.length} machine(s)).`,
      rows,
      alerts: spikes,
    };
  }

  if (intent === 'material_shortages') {
    const wos = await ManufacturingWorkOrder.find({ organizationId, status: { $nin: ['completed', 'cancelled'] } }).lean();
    const shortRows = [];
    for (const wo of wos.slice(0, 20)) {
      const p = await recalculateWorkOrderProgress(organizationId, wo._id);
      const mat = await getWorkOrderMaterialAndFlags({ organizationId, workOrder: wo, completedGoodQty: p?.totalGoodQty || 0 });
      for (const l of mat.shortage.lines.filter((x) => x.isShort)) {
        shortRows.push({ workOrder: wo.number, ...l });
      }
    }
    return {
      intent,
      answer: shortRows.length ? `${shortRows.length} material shortage(s) detected across open work orders.` : 'No raw material shortages against open work orders.',
      rows: shortRows,
    };
  }

  if (intent === 'abnormal_consumption') {
    const progress = await WorkOrderProgress.find({ organizationId, abnormalConsumption: true }).lean();
    const alerts = progress.flatMap((p) => (p.flags || []).filter((f) => f.kind === 'abnormal_consumption').map((f) => ({ workOrder: p.orderNumber, ...f })));
    return {
      intent,
      answer: alerts.length ? `${alerts.length} abnormal material consumption alert(s) above BOM threshold.` : 'Material consumption is within configured BOM wastage tolerance.',
      rows: alerts,
    };
  }

  // shift_output_summary
  const entries = await ProductionEntryV2.find({ organizationId, isDeleted: false, date: todayStr }).lean();
  const byShift = new Map();
  for (const e of entries) {
    const cur = byShift.get(e.shift) || { shift: e.shift, goodQty: 0, rejectQty: 0, scrapQty: 0 };
    cur.goodQty += Number(e.goodQty || 0);
    cur.rejectQty += Number(e.rejectQty || 0);
    cur.scrapQty += Number(e.scrapQty || 0);
    byShift.set(e.shift, cur);
  }
  const rows = Array.from(byShift.values());
  return {
    intent,
    answer: rows.length ? `Shift summary for ${todayStr} across ${rows.length} shift(s).` : `No shift output recorded yet for ${todayStr}.`,
    rows,
  };
}
