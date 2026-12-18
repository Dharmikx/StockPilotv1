import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  Organization,
  Supplier,
  Customer,
  Product,
  Warehouse,
  AccountGroup,
  Ledger,
  CostCategory,
  CostCentre,
  Currency,
  Voucher,
  SalesOrder,
  MaterialLot,
  AuditLog,
  DocumentImport,
  ExtractionLearning,
} from '../models/index.js';
import { permit } from '../middleware/auth.js';
import { asyncRoute, bad } from '../lib/errors.js';
import { owned, moveStock, transaction, validId } from '../lib/operations.js';
import { roundMoney, computeItemInvoice, ensureTallyDefaults, syncSinglePartyLedger } from '../lib/accounting.js';
import { isCloudinaryConfigured, uploadBufferToCloudinary } from '../lib/cloudinary.js';
import {
  isGeminiConfigured,
  extractDocumentWithGemini,
  validateRealDocument,
  matchExtractedDocument,
  buildVendorKey,
  normalizeUnit,
} from '../lib/docExtractor.js';

const router = Router();
const org = (req) => req.user.organizationId;
const allowedRoles = ['owner', 'admin', 'finance_manager', 'accountant', 'store_manager', 'store_supervisor', 'store_user'];
const canImport = permit(...allowedRoles);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const okTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    if (okTypes.includes(file.mimetype)) return cb(null, true);
    return cb(Object.assign(new Error('Only PDF, JPG, PNG, or WEBP files are supported (max 4 MB)'), { status: 400 }));
  },
});

const handleUpload = (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(Object.assign(new Error('File too large. Maximum size is 4 MB.'), { status: 400 }));
    return next(err);
  });
};

router.get(
  '/',
  canImport,
  asyncRoute(async (req, res) => {
    const organizationId = org(req);
    const [items, learnings, suppliers, customers, products, warehouses, ledgers] = await Promise.all([
      DocumentImport.find({ organizationId }).sort({ createdAt: -1 }).limit(30).lean(),
      ExtractionLearning.find({ organizationId }).sort({ lastUsedAt: -1 }).limit(40).lean(),
      Supplier.find({ organizationId }).sort({ name: 1 }).lean(),
      Customer.find({ organizationId }).sort({ name: 1 }).lean(),
      Product.find({ organizationId, active: true }).sort({ name: 1 }).lean(),
      Warehouse.find({ organizationId }).sort({ name: 1 }).lean(),
      Ledger.find({ organizationId }).populate('groupId', 'name nature').sort({ name: 1 }).lean(),
    ]);
    res.json({
      items,
      learnings,
      suppliers,
      customers,
      products,
      warehouses,
      ledgers,
      configured: {
        cloudinary: isCloudinaryConfigured(),
        gemini: isGeminiConfigured(),
      },
    });
  }),
);

router.post(
  '/extract',
  canImport,
  handleUpload,
  asyncRoute(async (req, res) => {
    if (!req.file) bad('Attach a PDF or invoice image file to extract', 400);
    const organizationId = org(req);
    const userPreferredType = ['purchase_bill', 'sales_invoice', 'sales_order', 'material_inward'].includes(
      req.body?.userDocumentType,
    )
      ? req.body.userDocumentType
      : '';

    const [company, suppliers, customers, ledgers, products, learnings] = await Promise.all([
      Organization.findById(organizationId).lean(),
      Supplier.find({ organizationId }).lean(),
      Customer.find({ organizationId }).lean(),
      Ledger.find({ organizationId }).lean(),
      Product.find({ organizationId, active: true }).lean(),
      ExtractionLearning.find({ organizationId }).sort({ correctionCount: -1, lastUsedAt: -1 }).limit(20).lean(),
    ]);

    // Extract and validate FIRST before uploading to Cloudinary or saving anything to MongoDB
    const raw = await extractDocumentWithGemini({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      company,
      learnings,
    });

    const validation = validateRealDocument(raw);
    if (!validation.valid) {
      bad(validation.reason, 422);
    }

    const cloud = await uploadBufferToCloudinary({
      buffer: req.file.buffer,
      filename: req.file.originalname,
      mimeType: req.file.mimetype,
      folder: `stockpilot/${organizationId}/documents`,
    });

    const matched = matchExtractedDocument({
      extracted: raw,
      userPreferredType,
      company,
      suppliers,
      customers,
      ledgers,
      products,
      learnings,
    });

    const doc = await DocumentImport.create({
      organizationId,
      originalFilename: req.file.originalname,
      mimeType: req.file.mimetype,
      fileSize: req.file.size,
      cloudinaryUrl: cloud.secureUrl,
      cloudinaryPublicId: cloud.publicId,
      detectedHeader: matched.detectedHeader,
      userDocumentType: matched.userDocumentType,
      softwareDetected: matched.softwareDetected,
      status: 'pending_review',
      rawExtraction: raw,
      verifiedData: matched,
      createdBy: req.user.id,
    });

    res.status(201).json({ document: doc, extracted: matched });
  }),
);

const confirmSchema = z.object({
  userDocumentType: z.enum(['purchase_bill', 'sales_invoice', 'sales_order', 'material_inward']),
  documentNumber: z.string().trim().min(1).max(80),
  referenceNumber: z.string().trim().max(80).default(''),
  date: z.string().min(8),
  dueDate: z.string().optional().default(''),
  gstType: z.enum(['intra', 'inter', 'exempt']).default('intra'),
  placeOfSupply: z.string().max(80).default(''),
  notes: z.string().max(1000).default(''),
  receiveStock: z.boolean().default(false),
  warehouseId: z.string().optional().default(''),
  party: z.object({
    name: z.string().trim().min(1).max(160),
    gstin: z.string().max(20).default(''),
    state: z.string().max(80).default(''),
    address: z.string().max(300).default(''),
    phone: z.string().max(30).default(''),
    email: z.string().max(120).default(''),
    createParty: z.boolean().default(false),
    supplierId: z.string().optional().default(''),
    customerId: z.string().optional().default(''),
    ledgerId: z.string().optional().default(''),
  }),
  items: z
    .array(
      z.object({
        rawDescription: z.string().default(''),
        description: z.string().trim().min(1).max(200),
        productId: z.string().optional().default(''),
        createProduct: z.boolean().default(false),
        suggestedSku: z.string().max(60).default(''),
        newProductCategory: z
          .enum(['unclassified', 'customer_owned', 'manufactured', 'raw_material', 'stationery', 'machine_spare', 'consumable', 'miscellaneous'])
          .default('raw_material'),
        hsnCode: z.string().max(20).default(''),
        quantity: z.number().positive(),
        unit: z.string().max(20).default('pcs'),
        rate: z.number().min(0),
        discountPercent: z.number().min(0).max(100).default(0),
        gstRate: z.number().min(0).max(100).default(18),
      }),
    )
    .min(1),
});

router.post(
  '/:id/confirm',
  canImport,
  asyncRoute(async (req, res) => {
    const organizationId = org(req);
    const importDoc = await owned(DocumentImport, req.params.id, organizationId);
    if (importDoc.status === 'posted') bad('This document has already been verified and posted to ERP', 409);

    const parsed = confirmSchema.safeParse(req.body);
    if (!parsed.success) {
      bad(parsed.error.issues.map((x) => x.path.join('.') + ': ' + x.message).join('; '));
    }
    const d = parsed.data;

    await ensureTallyDefaults(organizationId, { AccountGroup, Ledger, Currency, CostCategory, CostCentre });

    // 1. Resolve or create Supplier / Customer + Tally Ledger per explicit user confirmation
    const isInbound = ['purchase_bill', 'material_inward'].includes(d.userDocumentType);
    let supplierDoc = null;
    let customerDoc = null;
    let partyLedgerDoc = null;

    if (d.party.ledgerId && validId(d.party.ledgerId)) {
      partyLedgerDoc = await owned(Ledger, d.party.ledgerId, organizationId);
    }

    if (isInbound) {
      if (d.party.supplierId && validId(d.party.supplierId)) {
        supplierDoc = await owned(Supplier, d.party.supplierId, organizationId);
        if (!partyLedgerDoc) {
          partyLedgerDoc = await syncSinglePartyLedger(organizationId, supplierDoc, 'supplier', {
            AccountGroup,
            Ledger,
            Currency,
            CostCategory,
            CostCentre,
          });
        }
      } else if (d.party.createParty) {
        supplierDoc = await Supplier.create({
          organizationId,
          name: d.party.name,
          email: d.party.email || '',
          phone: d.party.phone || '',
          gstin: (d.party.gstin || '').toUpperCase(),
          state: d.party.state || '',
          address: d.party.address || '',
        });
        partyLedgerDoc = await syncSinglePartyLedger(organizationId, supplierDoc, 'supplier', {
          AccountGroup,
          Ledger,
          Currency,
          CostCategory,
          CostCentre,
        });
      } else if (!partyLedgerDoc) {
        bad('Choose an existing Supplier/Ledger or select Yes to create the missing Supplier.', 422);
      }
    } else {
      if (d.party.customerId && validId(d.party.customerId)) {
        customerDoc = await owned(Customer, d.party.customerId, organizationId);
        if (!partyLedgerDoc) {
          partyLedgerDoc = await syncSinglePartyLedger(organizationId, customerDoc, 'customer', {
            AccountGroup,
            Ledger,
            Currency,
            CostCategory,
            CostCentre,
          });
        }
      } else if (d.party.createParty) {
        const autoCode =
          (d.party.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'CUST') +
          '-' +
          String(Math.floor(100 + Math.random() * 900));
        customerDoc = await Customer.create({
          organizationId,
          name: d.party.name,
          customerCode: autoCode,
          email: d.party.email || '',
          phone: d.party.phone || '',
          gstin: (d.party.gstin || '').toUpperCase(),
          state: d.party.state || '',
          address: d.party.address || '',
        });
        partyLedgerDoc = await syncSinglePartyLedger(organizationId, customerDoc, 'customer', {
          AccountGroup,
          Ledger,
          Currency,
          CostCategory,
          CostCentre,
        });
      } else if (!partyLedgerDoc && d.userDocumentType === 'sales_order') {
        bad('Choose an existing Customer or select Yes to create the missing Customer.', 422);
      }
    }

    // 2. Resolve or create missing Products per explicit user confirmation
    const resolvedItems = [];
    const createdProducts = [];
    for (let i = 0; i < d.items.length; i += 1) {
      const item = d.items[i];
      let prod = null;
      if (item.productId && validId(item.productId)) {
        prod = await owned(Product, item.productId, organizationId);
      } else if (item.createProduct) {
        const baseSku = (
          item.suggestedSku ||
          item.description.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8) ||
          'ITEM'
        ).toUpperCase();
        let sku = baseSku;
        const exists = await Product.exists({ organizationId, sku });
        if (exists) sku = `${baseSku.slice(0, 6)}-${Math.floor(100 + Math.random() * 900)}`;

        prod = await Product.create({
          organizationId,
          name: item.description,
          sku,
          unit: normalizeUnit(item.unit),
          category: item.newProductCategory || (isInbound ? 'raw_material' : 'manufactured'),
          description: `Auto-created from PDF import (${d.documentNumber})`,
          reorderPoint: 10,
        });
        createdProducts.push(prod);
      } else if (['sales_order'].includes(d.userDocumentType) || (d.receiveStock && d.warehouseId)) {
        bad(`Item "${item.description}" is not linked to a Product. Choose Yes to create it or map an existing Product.`, 422);
      }

      resolvedItems.push({
        ...item,
        product: prod,
        productId: prod ? String(prod._id) : undefined,
      });
    }

    // 3. Post to ERP target module based on USER'S PREFERENCE FIRST
    let linkedRecordType = '';
    let linkedRecordId = null;
    let linkedRecordLabel = '';
    let createdRecord = null;

    if (d.userDocumentType === 'purchase_bill' || d.userDocumentType === 'sales_invoice') {
      const isSales = d.userDocumentType === 'sales_invoice';
      const vType = isSales ? 'Sales' : 'Purchase';
      if (!partyLedgerDoc) bad('Party Tally ledger could not be resolved.', 422);

      const calc = computeItemInvoice(
        resolvedItems.map((x) => ({
          productId: x.productId,
          description: x.description,
          hsnCode: x.hsnCode,
          quantity: x.quantity,
          unit: x.unit,
          rate: x.rate,
          discountPercent: x.discountPercent,
          gstRate: x.gstRate,
        })),
        d.gstType,
      );
      if (calc.grandTotal <= 0) bad('Invoice grand total must be greater than zero', 422);

      const [acctL, cgstL, sgstL, igstL] = await Promise.all([
        Ledger.findOne({ organizationId, name: isSales ? 'Sales A/c' : 'Purchase A/c' }).lean(),
        Ledger.findOne({ organizationId, name: isSales ? 'Output CGST' : 'Input CGST' }).lean(),
        Ledger.findOne({ organizationId, name: isSales ? 'Output SGST' : 'Input SGST' }).lean(),
        Ledger.findOne({ organizationId, name: isSales ? 'Output IGST' : 'Input IGST' }).lean(),
      ]);
      if (!acctL) bad(`Missing default ${isSales ? 'Sales A/c' : 'Purchase A/c'} ledger`, 422);

      const partyEntryType = isSales ? 'Dr' : 'Cr';
      const acctEntryType = isSales ? 'Cr' : 'Dr';
      const entries = [
        {
          ledgerId: partyLedgerDoc._id,
          type: partyEntryType,
          amount: calc.grandTotal,
          billType: 'New Ref',
          billRef: d.documentNumber,
          dueDate: d.dueDate || undefined,
        },
        {
          ledgerId: acctL._id,
          type: acctEntryType,
          amount: calc.taxableTotal,
        },
      ];
      if (calc.cgstTotal > 0 && cgstL) entries.push({ ledgerId: cgstL._id, type: acctEntryType, amount: calc.cgstTotal });
      if (calc.sgstTotal > 0 && sgstL) entries.push({ ledgerId: sgstL._id, type: acctEntryType, amount: calc.sgstTotal });
      if (calc.igstTotal > 0 && igstL) entries.push({ ledgerId: igstL._id, type: acctEntryType, amount: calc.igstTotal });

      let voucherNumber = d.documentNumber;
      const existingVoucher = await Voucher.exists({ organizationId, voucherType: vType, voucherNumber });
      if (existingVoucher) {
        const count = await Voucher.countDocuments({ organizationId, voucherType: vType });
        voucherNumber = `${d.documentNumber}-${count + 1}`;
      }

      const voucher = await Voucher.create({
        organizationId,
        voucherNumber,
        voucherType: vType,
        date: new Date(d.date),
        partyLedgerId: partyLedgerDoc._id,
        referenceNumber: d.referenceNumber || d.documentNumber,
        placeOfSupply: d.placeOfSupply,
        gstType: d.gstType,
        narration: `${d.notes ? d.notes + ' · ' : ''}Imported from PDF (${importDoc.originalFilename})`,
        entries,
        inventoryLines: calc.lines,
        createdBy: req.user.id,
      });

      if (!isSales && d.receiveStock && d.warehouseId && validId(d.warehouseId)) {
        await owned(Warehouse, d.warehouseId, organizationId);
        await transaction(async (session) => {
          for (const it of resolvedItems) {
            const intQty = Math.round(Number(it.quantity));
            if (it.productId && intQty > 0) {
              await moveStock({
                org: organizationId,
                productId: it.productId,
                warehouseId: d.warehouseId,
                delta: intQty,
                type: 'receipt',
                reference: `PDF:${voucher.voucherNumber}`,
                actorId: req.user.id,
                session,
              });
            }
          }
        });
      }

      linkedRecordType = 'Voucher';
      linkedRecordId = voucher._id;
      linkedRecordLabel = `${vType} Voucher ${voucher.voucherNumber}`;
      createdRecord = voucher;
    } else if (d.userDocumentType === 'sales_order') {
      if (!customerDoc) bad('Customer is required to save a Sales Order', 422);
      const createdOrders = [];
      for (let idx = 0; idx < resolvedItems.length; idx += 1) {
        const it = resolvedItems[idx];
        const ordNo = resolvedItems.length === 1 ? d.documentNumber : `${d.documentNumber}-${idx + 1}`;
        const qty = Math.max(1, Math.round(Number(it.quantity)));
        const so = await SalesOrder.create({
          organizationId,
          orderType: 'sales',
          orderNumber: ordNo,
          customerId: customerDoc._id,
          productId: it.product._id,
          quantity: qty,
          unitPrice: roundMoney(it.rate),
          totalAmount: roundMoney(qty * it.rate),
          status: 'confirmed',
        });
        createdOrders.push(so);
      }
      linkedRecordType = 'SalesOrder';
      linkedRecordId = createdOrders[0]._id;
      linkedRecordLabel = `Sales Order ${createdOrders.map((x) => x.orderNumber).join(', ')}`;
      createdRecord = createdOrders[0];
    } else if (d.userDocumentType === 'material_inward') {
      const lots = [];
      for (let idx = 0; idx < resolvedItems.length; idx += 1) {
        const it = resolvedItems[idx];
        const lotNumber = resolvedItems.length === 1 ? d.documentNumber : `${d.documentNumber}-${idx + 1}`;
        const existingLot = await MaterialLot.exists({ organizationId, lotNumber });
        const finalLotNo = existingLot ? `${lotNumber}-${Date.now().toString().slice(-4)}` : lotNumber;
        const lot = await MaterialLot.create({
          organizationId,
          lotNumber: finalLotNo,
          materialName: it.description,
          supplierId: supplierDoc?._id || undefined,
          orderType: 'na',
          quantity: Number(it.quantity),
          qcStatus: 'pending',
          qcNotes: `Imported from PDF (${importDoc.originalFilename})`,
        });
        lots.push(lot);
      }
      linkedRecordType = 'MaterialLot';
      linkedRecordId = lots[0]._id;
      linkedRecordLabel = `Material Lot ${lots.map((l) => l.lotNumber).join(', ')}`;
      createdRecord = lots[0];
    }

    // 4. Self-Learning Model Update: persist vendor preferences + item aliases in MongoDB
    const vendorKey = buildVendorKey(d.party.name, d.party.gstin);
    const existingLearning = await ExtractionLearning.findOne({ organizationId, vendorKey });
    const aliasMap = new Map(
      (existingLearning?.itemAliases || []).map((a) => [a.rawDescription.toLowerCase().trim(), a.toObject ? a.toObject() : a]),
    );
    for (const it of resolvedItems) {
      if (it.rawDescription && it.product) {
        aliasMap.set(it.rawDescription.toLowerCase().trim(), {
          rawDescription: it.rawDescription,
          productId: it.product._id,
          productName: it.product.name,
          sku: it.product.sku,
          hsnCode: it.hsnCode || '',
          unit: it.unit || it.product.unit || 'pcs',
          gstRate: Number(it.gstRate || 0),
        });
      }
    }

    await ExtractionLearning.findOneAndUpdate(
      { organizationId, vendorKey },
      {
        $set: {
          vendorName: d.party.name,
          vendorGstin: (d.party.gstin || '').toUpperCase(),
          softwareHint: importDoc.softwareDetected || '',
          preferredDocType: d.userDocumentType,
          preferredGstType: d.gstType,
          ...(supplierDoc ? { supplierId: supplierDoc._id } : {}),
          ...(customerDoc ? { customerId: customerDoc._id } : {}),
          ...(partyLedgerDoc ? { ledgerId: partyLedgerDoc._id } : {}),
          itemAliases: Array.from(aliasMap.values()),
          lastUsedAt: new Date(),
        },
        $inc: { correctionCount: 1 },
      },
      { upsert: true, new: true },
    );

    importDoc.userDocumentType = d.userDocumentType;
    importDoc.status = 'posted';
    importDoc.verifiedData = d;
    importDoc.linkedRecordType = linkedRecordType;
    importDoc.linkedRecordId = linkedRecordId;
    importDoc.linkedRecordLabel = linkedRecordLabel;
    await importDoc.save();

    AuditLog.create({
      organizationId,
      actorId: req.user.id,
      action: 'confirm_pdf_import',
      entityType: linkedRecordType,
      entityId: linkedRecordId,
      after: { importId: importDoc._id, linkedRecordLabel, cloudinaryUrl: importDoc.cloudinaryUrl },
    }).catch(() => {});

    res.json({
      document: importDoc,
      linkedRecordType,
      linkedRecordId,
      linkedRecordLabel,
      createdSupplier: supplierDoc && d.party.createParty ? supplierDoc : null,
      createdCustomer: customerDoc && d.party.createParty ? customerDoc : null,
      createdProducts,
      createdRecord,
    });
  }),
);

router.delete(
  '/learning/:id',
  canImport,
  asyncRoute(async (req, res) => {
    const doc = await owned(ExtractionLearning, req.params.id, org(req));
    await doc.deleteOne();
    res.json({ ok: true });
  }),
);

router.delete(
  '/:id',
  canImport,
  asyncRoute(async (req, res) => {
    const doc = await owned(DocumentImport, req.params.id, org(req));
    if (doc.status === 'posted') bad('Posted import records cannot be deleted', 409);
    doc.status = 'discarded';
    await doc.save();
    res.json({ ok: true });
  }),
);

export default router;
