import { GoogleGenAI } from '@google/genai';

export function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
}

const cleanStr = (v) =>
  String(v || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const toNum = (v, fallback = 0) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  const cleaned = String(v ?? '')
    .replace(/,/g, '')
    .replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
};

export function buildVendorKey(name = '', gstin = '') {
  const g = String(gstin || '').trim().toUpperCase();
  if (g && g.length >= 10) return `gstin:${g}`;
  return `name:${cleanStr(name) || 'unknown'}`;
}

export function normalizeUnit(raw = '') {
  const u = String(raw || '').toLowerCase().trim();
  if (['kg', 'kgs', 'kilogram', 'kilograms'].includes(u)) return 'kg';
  if (['box', 'boxes', 'ctn', 'carton', 'pkt', 'pack'].includes(u)) return 'box';
  if (['m', 'mtr', 'mtrs', 'meter', 'meters', 'metre'].includes(u)) return 'meter';
  return 'pcs';
}

function tokenSimilarity(a, b) {
  const sa = new Set(cleanStr(a).split(' ').filter((w) => w.length > 1));
  const sb = new Set(cleanStr(b).split(' ').filter((w) => w.length > 1));
  if (!sa.size || !sb.size) return 0;
  let overlap = 0;
  for (const t of sa) if (sb.has(t)) overlap += 1;
  return (2 * overlap) / (sa.size + sb.size);
}

const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    isValidDocument: {
      type: 'boolean',
      description:
        'TRUE for ANY commercial bill, tax invoice, purchase bill, sales order, purchase order, quotation, delivery challan, e-way bill, packing slip, receipt, or credit/debit note — EVEN IF photographed on a table/desk or inside Tally/ERP/browser screenshot borders, UI bars, or yellow rulers. FALSE ONLY for clearly unrelated non-document images such as photos of cars, bikes, people, scenery, pets, memes, or blank frames.',
    },
    rejectionReason: {
      type: 'string',
      description: 'If isValidDocument is false, brief explanation of what the image actually shows (e.g. "Photo of a car, not an invoice or bill").',
    },
    documentConfidence: { type: 'number', description: 'Confidence 0-100 that this is a commercial invoice/order/challan/bill' },
    detectedHeader: { type: 'string', description: 'Exact heading printed at top e.g. TAX INVOICE, SALES INVOICE, DELIVERY CHALLAN, PURCHASE ORDER' },
    softwareDetected: { type: 'string', description: 'Accounting/ERP layout e.g. Tally ERP 9, Tally Prime, Zoho Books, Busy, Marg, SAP, Custom PDF' },
    documentNumber: { type: 'string', description: 'Invoice / Order / Challan number' },
    referenceNumber: { type: 'string', description: 'Delivery note / PO / Buyer Order Ref / Challan reference if shown' },
    date: { type: 'string', description: 'Document date formatted strictly as YYYY-MM-DD' },
    dueDate: { type: 'string', description: 'Payment due date as YYYY-MM-DD if present, else empty string' },
    seller: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        gstin: { type: 'string' },
        state: { type: 'string' },
        address: { type: 'string' },
        phone: { type: 'string' },
        email: { type: 'string' },
      },
    },
    buyer: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        gstin: { type: 'string' },
        state: { type: 'string' },
        address: { type: 'string' },
        phone: { type: 'string' },
        email: { type: 'string' },
      },
    },
    gstType: { type: 'string', description: 'Must be one of: intra, inter, exempt' },
    placeOfSupply: { type: 'string' },
    taxableTotal: { type: 'number' },
    cgstTotal: { type: 'number' },
    sgstTotal: { type: 'number' },
    igstTotal: { type: 'number' },
    otherTaxTotal: { type: 'number', description: 'Any VAT, Additional VAT, Cess or other tax if non-GST invoice' },
    grandTotal: { type: 'number' },
    notes: { type: 'string' },
    hsnSummary: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          hsnCode: { type: 'string' },
          taxRate: { type: 'number' },
          taxableValue: { type: 'number' },
          taxAmount: { type: 'number' },
        },
      },
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          description: { type: 'string', description: 'Product/item name excluding serial/batch sub-lines' },
          sku: { type: 'string', description: 'Part code / SKU if explicitly printed, else empty' },
          hsnCode: { type: 'string', description: '4-8 digit HSN/SAC code from item row or HSN summary table' },
          quantity: { type: 'number', description: 'Numeric quantity only (e.g. 100 from "100 PCS", 3 from "3.000 Nos")' },
          unit: { type: 'string', description: 'Unit of measure e.g. PCS, Box, Nos, Kg, Meter' },
          rate: { type: 'number', description: 'Unit rate before tax' },
          discountPercent: { type: 'number' },
          gstRate: { type: 'number', description: 'Combined tax percentage (e.g. CGST 9% + SGST 9% => 18; IGST 18% => 18; VAT 5% => 5)' },
          taxableAmount: { type: 'number' },
          cgst: { type: 'number' },
          sgst: { type: 'number' },
          igst: { type: 'number' },
          lineTotal: { type: 'number' },
          serialOrNotes: { type: 'string', description: 'Any sub-lines under the item like serial numbers or batch codes' },
        },
      },
    },
  },
  required: ['isValidDocument'],
};

const PLACEHOLDER_RE = /^(generic(\s+(limited|ltd|corp|company|inc|pvt))?|unknown(\s+party)?|sample(\s+company)?|placeholder|test\s+company|n\/a|none)$/i;

export function validateRealDocument(extracted) {
  if (!extracted || extracted.isValidDocument === false) {
    return {
      valid: false,
      reason:
        extracted?.rejectionReason ||
        'This file does not appear to be an invoice, bill, order, or challan.',
    };
  }

  const sellerName = String(extracted.seller?.name || '').trim();
  const buyerName = String(extracted.buyer?.name || '').trim();
  const sellerPlaceholder = Boolean(sellerName) && PLACEHOLDER_RE.test(sellerName);
  const buyerPlaceholder = Boolean(buyerName) && PLACEHOLDER_RE.test(buyerName);

  const items = Array.isArray(extracted.items)
    ? extracted.items.filter((x) => String(x?.description || '').trim().length > 0)
    : [];
  const docNum = String(extracted.documentNumber || '').trim();
  const grandTotal = toNum(extracted.grandTotal, 0);
  const taxableTotal = toNum(extracted.taxableTotal, 0);
  const hasRealAmount = grandTotal > 0 || taxableTotal > 0;

  if (sellerPlaceholder && (!buyerName || buyerPlaceholder)) {
    return {
      valid: false,
      reason: 'Could not detect a genuine supplier or buyer name from this file.',
    };
  }

  const hasValidParty =
    (sellerName && !sellerPlaceholder) ||
    (buyerName && !buyerPlaceholder);

  if (!items.length && !hasRealAmount && !docNum) {
    return {
      valid: false,
      reason: 'No readable invoice items, party details, or amounts were found in this file.',
    };
  }

  if (!hasValidParty && !items.length && !hasRealAmount) {
    return {
      valid: false,
      reason: 'No supplier, buyer, or billing items were found on this document.',
    };
  }

  const hasAnyItemOrAmount =
    hasRealAmount ||
    Boolean(docNum && items.length) ||
    items.some((it) => toNum(it.quantity, 0) > 0 || toNum(it.rate, 0) > 0 || toNum(it.lineTotal, 0) > 0);

  if (!hasAnyItemOrAmount) {
    return {
      valid: false,
      reason: 'No readable quantities, rates, or totals were found.',
    };
  }

  return { valid: true, reason: '' };
}

export async function extractDocumentWithGemini({ buffer, mimeType, company, learnings = [] }) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    const err = new Error('Gemini API key missing. Add GEMINI_API_KEY to server/.env');
    err.status = 503;
    throw err;
  }

  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 15000 } });

  const learnedSummary = learnings.slice(0, 12).map((l) => ({
    vendor: l.vendorName,
    gstin: l.vendorGstin || undefined,
    preferredDocType: l.preferredDocType,
    itemAliases: (l.itemAliases || []).slice(0, 12).map((a) => `${a.rawDescription} -> ${a.sku || a.productName} (HSN ${a.hsnCode || 'NA'}, GST ${a.gstRate}%)`),
  }));

  const prompt = [
    'You are an expert Indian manufacturing & Tally/ERP commercial document OCR extractor.',
    `Our company (uploading this file) is: "${company?.name || 'Our Company'}" (GSTIN: ${company?.gstNumber || 'N/A'}).`,
    'DOCUMENT DETECTION vs HARDCORE NON-DOCUMENT REJECTION:',
    '- Look INSIDE any UI chrome, software window borders, Tally/Busy yellow rulers, toolbars, browser tabs, textbook captions, table edges, desk/floor background, scan shadows, or surrounding margins!',
    '- ALWAYS set `isValidDocument: true` if there is ANY real commercial bill, tax invoice, proforma invoice, quotation, purchase/sales order, delivery challan, e-way bill, cash memo, or receipt visible anywhere inside the image or PDF — even with borders, screenshots around it, stamps, or slightly noisy photo quality.',
    '- Set `isValidDocument: false` ONLY for hardcore non-document images such as photos of cars/vehicles, people, selfies, nature/scenery, animals, memes, or blank frames with NO billing/order/party/item document content.',
    '- Never invent fake company names like "Generic Limited" or "Unknown Party". Leave a field empty string "" if genuinely not visible.',
    'EXTRACTION RULES (when isValidDocument is true):',
    '1. Extract EVERY line item accurately regardless of software format (Tally ERP 9, Tally Prime, Zoho, Busy, Marg, SAP, handwritten, scanned or custom PDF).',
    '2. Keep seller (issuer at top/header) separate from buyer (Bill To / Consignee). Do NOT confuse buyer GSTIN with seller GSTIN.',
    '3. In Tally/ERP tables, serial/batch numbers printed below an item name belong in `serialOrNotes` of that item — never create fake items for serial numbers.',
    '4. ALWAYS extract `hsnCode` (from item HSN/SAC column or bottom HSN Summary table), `quantity` (numeric only, e.g. 100), `unit` (e.g. PCS, Box, Nos, Kg), `rate` (per-unit price before tax), and `gstRate` (total combined % like CGST 9% + SGST 9% => 18, or VAT 4% => 4).',
    '5. Convert all dates (e.g. "5-May-2014", "31-Jul-23") to YYYY-MM-DD and strip commas from numbers ("3,60,000.00" => 360000).',
    '6. Set gstType: "inter" if IGST > 0 or states differ; "intra" if CGST/SGST or local VAT present; "exempt" if tax is 0.',
    '7. If tax (e.g. CGST 900 + SGST 900 or Output VAT 12.5%) is only shown at the bottom total section, put totals in cgstTotal/sgstTotal/igstTotal/otherTaxTotal AND set each item gstRate accordingly.',
    learnedSummary.length ? `Previously verified vendor mappings:\n${JSON.stringify(learnedSummary)}` : '',
  ].filter(Boolean).join('\n');

  const rawEnvModel = String(process.env.GEMINI_MODEL || '').trim();
  const customOverride =
    rawEnvModel && !['gemini-4-hydrogen', 'gemini-3.5-flash-lite'].includes(rawEnvModel)
      ? rawEnvModel
      : '';
  // Prefer ultra-fast, high-accuracy multimodal vision models first (avoiding slow/503-congested queues on serverless timeouts)
  const modelsToTry = [
    customOverride,
    'gemini-3.1-flash-lite',
    'gemini-3.8-flash',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
  ].filter((v, i, a) => v && a.indexOf(v) === i);

  let lastErr = null;
  for (const model of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: mimeType || 'application/pdf',
                  data: buffer.toString('base64'),
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseJsonSchema: EXTRACTION_SCHEMA,
          temperature: 0.1,
          abortSignal: AbortSignal.timeout(18000),
        },
      });
      const parsed = JSON.parse(response.text || '{}');
      return { ...parsed, modelUsed: model };
    } catch (e) {
      lastErr = e;
    }
  }
  const err = new Error(`AI extraction failed: ${lastErr?.message || 'Unknown error'}`);
  err.status = 502;
  throw err;
}

export function matchExtractedDocument({
  extracted,
  userPreferredType = '',
  company = null,
  suppliers = [],
  customers = [],
  ledgers = [],
  products = [],
  learnings = [],
}) {
  const seller = extracted.seller || {};
  const buyer = extracted.buyer || {};
  const sellerKey = buildVendorKey(seller.name, seller.gstin);
  const buyerKey = buildVendorKey(buyer.name, buyer.gstin);

  const learnedProfile =
    learnings.find((l) => l.vendorKey === sellerKey) ||
    learnings.find((l) => l.vendorKey === buyerKey) ||
    learnings.find((l) => seller.gstin && l.vendorGstin && l.vendorGstin === seller.gstin.toUpperCase()) ||
    learnings.find((l) => seller.name && cleanStr(l.vendorName) === cleanStr(seller.name)) ||
    null;

  // User preference comes FIRST; fallback to learned preference; fallback to smart heuristic vs company name
  let resolvedDocType = userPreferredType || learnedProfile?.preferredDocType || '';
  if (!resolvedDocType) {
    const hdr = cleanStr(extracted.detectedHeader);
    const compNorm = cleanStr(company?.name);
    const isSellerUs = compNorm && cleanStr(seller.name).includes(compNorm);
    if (hdr.includes('challan') || hdr.includes('delivery note')) resolvedDocType = 'material_inward';
    else if (hdr.includes('purchase order') || (hdr.includes('order') && !isSellerUs)) resolvedDocType = 'sales_order';
    else if (isSellerUs) resolvedDocType = 'sales_invoice';
    else resolvedDocType = 'purchase_bill';
  }

  const isInboundParty = ['purchase_bill', 'material_inward'].includes(resolvedDocType);
  const targetPartyRaw = isInboundParty ? seller : (cleanStr(buyer.name) ? buyer : seller);
  const partyKind = isInboundParty ? 'supplier' : 'customer';

  const partyPool = isInboundParty ? suppliers : customers;
  const targetGstin = String(targetPartyRaw.gstin || '').trim().toUpperCase();
  const targetClean = cleanStr(targetPartyRaw.name);

  let matchedParty =
    (targetGstin && partyPool.find((p) => String(p.gstin || '').trim().toUpperCase() === targetGstin)) ||
    partyPool.find((p) => cleanStr(p.name) === targetClean) ||
    partyPool.find((p) => tokenSimilarity(p.name, targetPartyRaw.name) >= 0.72) ||
    null;

  if (!matchedParty && learnedProfile) {
    const learnedId = isInboundParty ? learnedProfile.supplierId : learnedProfile.customerId;
    if (learnedId) matchedParty = partyPool.find((p) => String(p._id) === String(learnedId)) || null;
  }

  const matchedLedger =
    (matchedParty &&
      ledgers.find((l) =>
        isInboundParty
          ? String(l.supplierId || '') === String(matchedParty._id)
          : String(l.customerId || '') === String(matchedParty._id),
      )) ||
    (targetGstin && ledgers.find((l) => String(l.gstin || '').trim().toUpperCase() === targetGstin)) ||
    ledgers.find((l) => cleanStr(l.name) === targetClean) ||
    null;

  const aliases = learnedProfile?.itemAliases || [];
  const hsnList = Array.isArray(extracted.hsnSummary) ? extracted.hsnSummary : [];
  const defaultHsn = hsnList[0]?.hsnCode ? String(hsnList[0].hsnCode).trim() : '';

  const rawItems =
    extracted.items?.length
      ? extracted.items
      : toNum(extracted.taxableTotal, 0) > 0 || toNum(extracted.grandTotal, 0) > 0
      ? [{ description: extracted.notes || extracted.detectedHeader || 'Billed Goods / Services', quantity: 1, rate: toNum(extracted.taxableTotal || extracted.grandTotal, 0), gstRate: 0 }]
      : [];
  const sumRawTaxable = rawItems.reduce((s, it) => s + toNum(it.taxableAmount, toNum(it.quantity, 0) * toNum(it.rate, 0)), 0);
  const invTaxable = toNum(extracted.taxableTotal, 0) || sumRawTaxable;
  const invTaxSum = toNum(extracted.cgstTotal, 0) + toNum(extracted.sgstTotal, 0) + toNum(extracted.igstTotal, 0) + toNum(extracted.otherTaxTotal, 0);
  let fallbackGstRate = 0;
  if (invTaxable > 0 && invTaxSum > 0) {
    const rawPct = Math.round((invTaxSum / invTaxable) * 10000) / 100;
    const snap = [0, 3, 5, 12, 18, 28].find((g) => Math.abs(g - rawPct) <= 0.25);
    fallbackGstRate = snap != null ? snap : rawPct;
  } else if (hsnList[0]?.taxRate > 0) {
    fallbackGstRate = Number(hsnList[0].taxRate);
  }

  const matchedItems = rawItems.map((item, idx) => {
    const rawDesc = String(item.description || '').trim();
    const rawSku = String(item.sku || '').trim().toUpperCase();
    const aliasHit = aliases.find((a) => cleanStr(a.rawDescription) === cleanStr(rawDesc));

    let product = null;
    let learnedAlias = false;
    if (aliasHit) {
      product = products.find((p) => String(p._id) === String(aliasHit.productId)) || null;
      if (product) learnedAlias = true;
    }
    if (!product && rawSku) {
      product = products.find((p) => String(p.sku || '').toUpperCase() === rawSku) || null;
    }
    if (!product) {
      product =
        products.find((p) => cleanStr(p.name) === cleanStr(rawDesc)) ||
        products.find((p) => tokenSimilarity(p.name, rawDesc) >= 0.68) ||
        null;
    }

    const qty = Number(String(item.quantity ?? '1').replace(/[^0-9.]/g, '')) || 1;
    let rate = Number(String(item.rate ?? '0').replace(/[^0-9.]/g, '')) || 0;
    const disc = Number(item.discountPercent || 0);
    let taxableAmount = Number(String(item.taxableAmount ?? '0').replace(/[^0-9.]/g, '')) || 0;
    if (!rate && taxableAmount > 0 && qty > 0) {
      rate = Math.round((taxableAmount / (qty * (1 - disc / 100))) * 100) / 100;
    }
    if (!taxableAmount) {
      taxableAmount = Math.round(qty * rate * (1 - disc / 100) * 100) / 100;
    }

    const hsnCode = String(item.hsnCode || aliasHit?.hsnCode || defaultHsn || '').trim();
    const hsnMatch = hsnCode ? hsnList.find((h) => String(h.hsnCode || '').trim() === hsnCode) : null;

    let gstRate = Number(item.gstRate || 0);
    if (!gstRate && taxableAmount > 0) {
      const taxSum = Number(item.cgst || 0) + Number(item.sgst || 0) + Number(item.igst || 0);
      if (taxSum > 0) {
        const pct = Math.round((taxSum / taxableAmount) * 10000) / 100;
        const snap = [0, 3, 5, 12, 18, 28].find((g) => Math.abs(g - pct) <= 0.25);
        gstRate = snap != null ? snap : pct;
      }
    }
    if (!gstRate && hsnMatch?.taxRate > 0) gstRate = Number(hsnMatch.taxRate);
    if (!gstRate && aliasHit?.gstRate > 0) gstRate = Number(aliasHit.gstRate);
    if (!gstRate && extracted.gstType !== 'exempt' && fallbackGstRate > 0) gstRate = fallbackGstRate;

    return {
      index: idx,
      rawDescription: rawDesc,
      description: product ? product.name : rawDesc,
      suggestedSku: rawSku || (rawDesc.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'ITEM') + '-' + String(100 + idx),
      hsnCode,
      quantity: qty,
      unit: normalizeUnit(item.unit || aliasHit?.unit || product?.unit || 'pcs'),
      rate,
      discountPercent: disc,
      gstRate,
      taxableAmount,
      cgst: Number(item.cgst || 0),
      sgst: Number(item.sgst || 0),
      igst: Number(item.igst || 0),
      lineTotal: Number(item.lineTotal || Math.round(taxableAmount * (1 + gstRate / 100) * 100) / 100),
      serialOrNotes: String(item.serialOrNotes || ''),
      matched: Boolean(product),
      learnedAlias,
      productId: product ? String(product._id) : '',
      createProduct: !product,
      newProductCategory: isInboundParty ? 'raw_material' : 'manufactured',
    };
  });

  const dateIso = /^\d{4}-\d{2}-\d{2}$/.test(String(extracted.date || ''))
    ? extracted.date
    : new Date().toISOString().slice(0, 10);

  return {
    detectedHeader: extracted.detectedHeader || 'DOCUMENT',
    softwareDetected: extracted.softwareDetected || 'Generic / PDF',
    userDocumentType: resolvedDocType,
    partyKind,
    party: {
      name: targetPartyRaw.name || '',
      gstin: targetGstin,
      state: targetPartyRaw.state || extracted.placeOfSupply || '',
      address: targetPartyRaw.address || '',
      phone: targetPartyRaw.phone || '',
      email: targetPartyRaw.email || '',
      matched: Boolean(matchedParty || matchedLedger),
      supplierId: isInboundParty && matchedParty ? String(matchedParty._id) : '',
      customerId: !isInboundParty && matchedParty ? String(matchedParty._id) : '',
      ledgerId: matchedLedger ? String(matchedLedger._id) : '',
      createParty: !(matchedParty || matchedLedger) && Boolean(targetPartyRaw.name),
    },
    learnedApplied: Boolean(learnedProfile),
    learnedProfileId: learnedProfile ? String(learnedProfile._id) : null,
    documentNumber: extracted.documentNumber || '',
    referenceNumber: extracted.referenceNumber || extracted.documentNumber || '',
    date: dateIso,
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(extracted.dueDate || '')) ? extracted.dueDate : '',
    gstType: ['intra', 'inter', 'exempt'].includes(extracted.gstType) ? extracted.gstType : 'intra',
    placeOfSupply: extracted.placeOfSupply || targetPartyRaw.state || '',
    notes: extracted.notes || '',
    taxableTotal: Number(extracted.taxableTotal || matchedItems.reduce((s, i) => s + i.taxableAmount, 0)),
    grandTotal: Number(extracted.grandTotal || matchedItems.reduce((s, i) => s + i.lineTotal, 0)),
    items: matchedItems,
  };
}
