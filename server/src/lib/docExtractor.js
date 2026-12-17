import { GoogleGenAI, Type } from '@google/genai';

export function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
}

const cleanStr = (v) =>
  String(v || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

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
  type: Type.OBJECT,
  properties: {
    detectedHeader: { type: Type.STRING, description: 'Exact heading printed at top e.g. TAX INVOICE, SALES INVOICE, DELIVERY CHALLAN, PURCHASE ORDER' },
    softwareDetected: { type: Type.STRING, description: 'Accounting/ERP layout e.g. Tally ERP 9, Tally Prime, Zoho Books, Busy, Marg, SAP, Custom PDF' },
    documentNumber: { type: Type.STRING, description: 'Invoice / Order / Challan number' },
    referenceNumber: { type: Type.STRING, description: 'Delivery note / PO / Buyer Order Ref / Challan reference if shown' },
    date: { type: Type.STRING, description: 'Document date formatted strictly as YYYY-MM-DD' },
    dueDate: { type: Type.STRING, description: 'Payment due date as YYYY-MM-DD if present, else empty string' },
    seller: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        gstin: { type: Type.STRING },
        state: { type: Type.STRING },
        address: { type: Type.STRING },
        phone: { type: Type.STRING },
        email: { type: Type.STRING },
      },
      required: ['name'],
    },
    buyer: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        gstin: { type: Type.STRING },
        state: { type: Type.STRING },
        address: { type: Type.STRING },
        phone: { type: Type.STRING },
        email: { type: Type.STRING },
      },
      required: ['name'],
    },
    gstType: { type: Type.STRING, description: 'Must be one of: intra, inter, exempt' },
    placeOfSupply: { type: Type.STRING },
    taxableTotal: { type: Type.NUMBER },
    cgstTotal: { type: Type.NUMBER },
    sgstTotal: { type: Type.NUMBER },
    igstTotal: { type: Type.NUMBER },
    otherTaxTotal: { type: Type.NUMBER, description: 'Any VAT, Additional VAT, Cess or other tax if non-GST invoice' },
    grandTotal: { type: Type.NUMBER },
    notes: { type: Type.STRING },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING, description: 'Product/item name excluding serial/batch sub-lines' },
          sku: { type: Type.STRING, description: 'Part code / SKU if explicitly printed, else empty' },
          hsnCode: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          unit: { type: Type.STRING },
          rate: { type: Type.NUMBER },
          discountPercent: { type: Type.NUMBER },
          gstRate: { type: Type.NUMBER, description: 'Total tax percentage on this item (e.g. CGST 9% + SGST 9% = 18; or IGST 18 = 18; or VAT %)' },
          taxableAmount: { type: Type.NUMBER },
          cgst: { type: Type.NUMBER },
          sgst: { type: Type.NUMBER },
          igst: { type: Type.NUMBER },
          lineTotal: { type: Type.NUMBER },
          serialOrNotes: { type: Type.STRING, description: 'Any sub-lines under the item like serial numbers or batch codes' },
        },
        required: ['description', 'quantity', 'rate'],
      },
    },
  },
  required: ['detectedHeader', 'documentNumber', 'date', 'seller', 'buyer', 'gstType', 'grandTotal', 'items'],
};

export async function extractDocumentWithGemini({ buffer, mimeType, company, learnings = [] }) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    const err = new Error('Gemini API key missing. Add GEMINI_API_KEY to server/.env');
    err.status = 503;
    throw err;
  }

  const ai = new GoogleGenAI({ apiKey });

  const learnedSummary = learnings.slice(0, 12).map((l) => ({
    vendor: l.vendorName,
    gstin: l.vendorGstin || undefined,
    preferredDocType: l.preferredDocType,
    itemAliases: (l.itemAliases || []).slice(0, 12).map((a) => `${a.rawDescription} -> ${a.sku || a.productName} (HSN ${a.hsnCode || 'NA'}, GST ${a.gstRate}%)`),
  }));

  const prompt = [
    'You are an expert Indian manufacturing & Tally/ERP financial document extractor.',
    `Our company (receiving/uploading this document) is: "${company?.name || 'Our Company'}" (GSTIN: ${company?.gstNumber || 'N/A'}, Address: ${company?.address || 'N/A'}).`,
    'Rules:',
    '1. Extract EVERY field accurately regardless of format (Tally ERP 9, Tally Prime 3.0, Zoho, Busy, Marg, SAP, or custom scanned PDFs/images).',
    '2. Keep seller (issuer printed at top/header) strictly separate from buyer (Bill To / Consignee). Do NOT confuse buyer GSTIN with seller GSTIN.',
    '3. In Tally/ERP tables, serial numbers or batch codes printed directly below an item name (e.g. "12433, 12242..." or "A-123456") belong in `serialOrNotes` of that item — NEVER treat serial lines as separate line items.',
    '4. Convert all dates (e.g. "5-May-2014", "31-Jul-23", "19/07/2026") to ISO format YYYY-MM-DD.',
    '5. Strip commas from Indian numbers (e.g. "3,60,000.00" -> 360000).',
    '6. For gstType: use "inter" if IGST > 0 or seller & buyer states differ; "intra" if CGST/SGST or VAT present; "exempt" if tax is zero.',
    '7. If tax is legacy VAT/CST instead of CGST/SGST/IGST, compute the combined tax % into gstRate and put VAT amount in otherTaxTotal so lineTotals sum cleanly.',
    learnedSummary.length ? `Previously verified vendor mappings from this company:\n${JSON.stringify(learnedSummary)}` : '',
  ].filter(Boolean).join('\n');

  const primaryModel = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
  const modelsToTry = [primaryModel, 'gemini-3.5-flash-lite'].filter((v, i, a) => v && a.indexOf(v) === i);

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

  const matchedItems = (extracted.items || []).map((item, idx) => {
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

    const qty = Number(item.quantity || 1);
    const rate = Number(item.rate || 0);
    const disc = Number(item.discountPercent || 0);
    const computedTaxable = Math.round(qty * rate * (1 - disc / 100) * 100) / 100;
    const taxableAmount = Number(item.taxableAmount || computedTaxable);
    let gstRate = Number(item.gstRate ?? 0);
    if (!gstRate && taxableAmount > 0) {
      const taxSum = Number(item.cgst || 0) + Number(item.sgst || 0) + Number(item.igst || 0);
      if (taxSum > 0) gstRate = Math.round((taxSum / taxableAmount) * 100);
    }

    return {
      index: idx,
      rawDescription: rawDesc,
      description: product ? product.name : rawDesc,
      suggestedSku: rawSku || (rawDesc.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'ITEM') + '-' + String(100 + idx),
      hsnCode: String(aliasHit?.hsnCode || item.hsnCode || ''),
      quantity: qty,
      unit: normalizeUnit(aliasHit?.unit || item.unit || product?.unit || 'pcs'),
      rate,
      discountPercent: disc,
      gstRate: aliasHit?.gstRate ?? gstRate,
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
