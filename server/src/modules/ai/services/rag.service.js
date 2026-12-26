import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { KnowledgeDocument, KnowledgeChunk, AIActionLog } from '../models/index.js';
import { isCloudinaryConfigured, uploadBufferToCloudinary, deleteFromCloudinary } from '../../../lib/cloudinary.js';
import { embedTextsWithRouting } from './modelRouter.service.js';
import { recordAIUsage } from './usage.service.js';

const CHUNK_CHAR_TARGET = 2800; // ~700-800 tokens
const CHUNK_OVERLAP = 400;

export function cosineSimilarity(a = [], b = []) {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom > 0 ? dot / denom : 0;
}

export function chunkTextByPages(pages = []) {
  const chunks = [];
  let idx = 0;
  for (const p of pages) {
    const pageNumber = Number(p.pageNumber || 1);
    const cleaned = String(p.text || '')
      .replace(/\r/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!cleaned) continue;

    // Detect likely heading on first short line
    const firstLine = cleaned.split('\n')[0]?.trim() || '';
    const section = firstLine.length > 2 && firstLine.length <= 80 ? firstLine : `Page ${pageNumber}`;

    let pos = 0;
    while (pos < cleaned.length) {
      const slice = cleaned.slice(pos, pos + CHUNK_CHAR_TARGET).trim();
      if (slice.length >= 25) {
        chunks.push({ chunkIndex: idx, text: slice, pageNumber, section });
        idx += 1;
      }
      if (pos + CHUNK_CHAR_TARGET >= cleaned.length) break;
      pos += CHUNK_CHAR_TARGET - CHUNK_OVERLAP;
    }
  }
  return chunks;
}

async function extractPagesFromBuffer(buffer, mimeType = '') {
  if (mimeType === 'application/pdf') {
    try {
      const { extractText } = await import('unpdf');
      const result = await extractText(new Uint8Array(buffer), { mergePages: false });
      const texts = Array.isArray(result.text) ? result.text : [String(result.text || '')];
      return texts.map((text, i) => ({ pageNumber: i + 1, text }));
    } catch (e) {
      throw Object.assign(new Error(`PDF text extraction failed: ${e.message}`), { status: 422 });
    }
  }
  // TXT / Markdown / CSV
  if (mimeType.startsWith('text/') || mimeType === 'application/json') {
    return [{ pageNumber: 1, text: buffer.toString('utf8') }];
  }
  // Basic DOCX fallback (extract readable XML text from word/document.xml if present via zlib? Keep clean error if binary unsupported)
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const raw = buffer.toString('utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (raw.length > 40) return [{ pageNumber: 1, text: raw }];
    throw Object.assign(new Error('Could not extract text from DOCX. Please upload as PDF or TXT for best accuracy.'), { status: 422 });
  }
  throw Object.assign(new Error('Supported knowledge document types: PDF, TXT, MD, or DOCX.'), { status: 400 });
}

export async function ingestKnowledgeDocument({ organizationId, user, file, meta = {} }) {
  if (!file?.buffer?.length) throw Object.assign(new Error('Attach a PDF, TXT, or DOCX file.'), { status: 400 });
  const fileHash = crypto.createHash('sha256').update(file.buffer).digest('hex');

  const isGlobal = meta.scope === 'global' && ['owner', 'admin'].includes(user.role);
  const scope = isGlobal ? 'global' : 'org';
  const targetOrgId = isGlobal ? null : organizationId;

  const existing = await KnowledgeDocument.findOne({ organizationId: targetOrgId, fileHash }).lean();
  if (existing && existing.ingestionStatus === 'ready') {
    return { document: existing, duplicate: true };
  }

  let cloudinaryUrl = '';
  let cloudinaryPublicId = '';
  if (isCloudinaryConfigured()) {
    const up = await uploadBufferToCloudinary({
      buffer: file.buffer,
      filename: file.originalname || 'manual.pdf',
      mimeType: file.mimetype,
      folder: isGlobal ? 'stockpilot/ai-knowledge/global' : `stockpilot/ai-knowledge/${organizationId}`,
    }).catch(() => null);
    if (up) {
      cloudinaryUrl = up.secureUrl;
      cloudinaryPublicId = up.publicId;
    }
  }

  const defaultRoles =
    Array.isArray(meta.accessRoles) && meta.accessRoles.length
      ? meta.accessRoles
      : ['owner', 'admin', 'production_manager', 'production_supervisor', 'production_user', 'quality_manager', 'qc_inspector', 'store_manager', 'store_supervisor', 'store_user', 'worker'];

  const doc = await KnowledgeDocument.create({
    organizationId: targetOrgId,
    scope,
    title: meta.title || file.originalname.replace(/\.[^.]+$/, ''),
    documentType: meta.documentType || 'sop',
    machineManufacturer: meta.machineManufacturer || '',
    machineModel: meta.machineModel || '',
    controllerType: meta.controllerType || '',
    controllerVersion: meta.controllerVersion || '',
    department: meta.department || 'General',
    accessRoles: defaultRoles,
    revision: meta.revision || 'Rev A',
    approvalStatus: meta.approvalStatus || 'approved',
    ingestionStatus: 'processing',
    cloudinaryUrl,
    cloudinaryPublicId,
    fileHash,
    mimeType: file.mimetype,
    fileSize: file.size || file.buffer.length,
    uploadedBy: user.id,
  });

  try {
    const pages = await extractPagesFromBuffer(file.buffer, file.mimetype);
    const chunks = chunkTextByPages(pages);
    if (!chunks.length) throw new Error('No readable text found in document.');

    let vectors = [];
    let embedModel = '';
    let embeddingTokens = 0;
    try {
      const emb = await embedTextsWithRouting(chunks.map((c) => c.text));
      vectors = emb.vectors || [];
      embedModel = emb.model || '';
      embeddingTokens = emb.embeddingTokens || 0;
    } catch {
      // Allow keyword/hybrid retrieval even if embedding API is temporarily unavailable
    }

    const chunkDocs = chunks.map((c, i) => ({
      organizationId: targetOrgId,
      documentId: doc._id,
      scope,
      chunkIndex: c.chunkIndex,
      text: c.text,
      pageNumber: c.pageNumber,
      section: c.section,
      embedding: vectors[i] || [],
      embeddingModel: embedModel,
      controllerType: doc.controllerType,
      machineManufacturer: doc.machineManufacturer,
      department: doc.department,
      accessRoles: doc.accessRoles,
      approvalStatus: doc.approvalStatus,
    }));

    await KnowledgeChunk.insertMany(chunkDocs, { ordered: false });

    doc.pageCount = pages.length;
    doc.chunkCount = chunkDocs.length;
    doc.ingestionStatus = 'ready';
    await doc.save();

    if (embeddingTokens > 0) {
      void recordAIUsage({
        organizationId,
        userId: user.id,
        tier: 'embed',
        category: 'embedding',
        model: embedModel,
        embeddingTokens,
        status: 'ok',
      });
    }

    void AIActionLog.create({
      organizationId,
      userId: user.id,
      userRole: user.role,
      actionType: 'rag_upload',
      resultSummary: `Uploaded "${doc.title}" (${chunkDocs.length} chunks, scope=${scope})`,
      status: 'ok',
    }).catch(() => {});

    return { document: doc.toObject(), duplicate: false };
  } catch (err) {
    doc.ingestionStatus = 'failed';
    doc.ingestionError = String(err.message || 'Ingestion failed').slice(0, 300);
    await doc.save();
    throw err;
  }
}

export async function searchKnowledge({ organizationId, role, query, controllerType = '', machineManufacturer = '', topK = 5 }) {
  const cleanQ = String(query || '').trim();
  if (!cleanQ) return [];

  const orgObjectId = mongoose.isValidObjectId(organizationId) ? new mongoose.Types.ObjectId(organizationId) : organizationId;
  const scopeFilter = {
    $or: [{ organizationId: orgObjectId }, { scope: 'global' }],
    approvalStatus: 'approved',
  };
  if (role !== 'owner' && role !== 'admin') {
    scopeFilter.accessRoles = role;
  }
  if (controllerType) scopeFilter.controllerType = new RegExp(controllerType.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  if (machineManufacturer) scopeFilter.machineManufacturer = new RegExp(machineManufacturer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

  // 1. Try embedding the query
  let queryVec = [];
  try {
    const emb = await embedTextsWithRouting([cleanQ]);
    queryVec = emb.vectors?.[0] || [];
  } catch {
    queryVec = [];
  }

  // 2. Try MongoDB Atlas Vector Search when configured (opt-in via env AI_USE_ATLAS_VECTOR=true)
  let scored = [];
  if (process.env.AI_USE_ATLAS_VECTOR === 'true' && queryVec.length > 0) {
    try {
      const vecRows = await KnowledgeChunk.aggregate([
        {
          $vectorSearch: {
            index: process.env.AI_VECTOR_INDEX || 'knowledge_vector_idx',
            path: 'embedding',
            queryVector: queryVec,
            numCandidates: 80,
            limit: topK * 2,
            filter: { approvalStatus: 'approved' },
          },
        },
        { $match: scopeFilter },
        { $limit: topK },
        { $project: { documentId: 1, text: 1, pageNumber: 1, section: 1, imageUrls: 1, score: { $meta: 'vectorSearchScore' } } },
      ]);
      scored = vecRows;
    } catch {
      scored = [];
    }
  }

  // 3. Safe tenant-isolated JS cosine + keyword hybrid fallback (works on local MongoDB & non-Atlas)
  if (!scored.length) {
    const candidates = await KnowledgeChunk.find(scopeFilter)
      .select('documentId text pageNumber section imageUrls embedding')
      .limit(400)
      .lean();
    const tokens = cleanQ.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length > 2);
    scored = candidates
      .map((c) => {
        const vecScore = queryVec.length && c.embedding?.length === queryVec.length ? cosineSimilarity(queryVec, c.embedding) : 0;
        const low = c.text.toLowerCase();
        const kwHits = tokens.length ? tokens.filter((t) => low.includes(t)).length / tokens.length : 0;
        return { ...c, score: vecScore * 0.72 + kwHits * 0.28 };
      })
      .filter((c) => c.score > 0.14)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  if (!scored.length) return [];

  const docIds = [...new Set(scored.map((s) => String(s.documentId)))];
  const docs = await KnowledgeDocument.find({ _id: { $in: docIds } })
    .select('_id title revision documentType scope machineManufacturer machineModel controllerType cloudinaryUrl')
    .lean();
  const docMap = new Map(docs.map((d) => [String(d._id), d]));

  return scored.map((s) => {
    const d = docMap.get(String(s.documentId)) || {};
    return {
      documentId: String(s.documentId),
      title: d.title || 'Technical Document',
      revision: d.revision || '',
      scope: d.scope || 'org',
      pageNumber: s.pageNumber || 1,
      section: s.section || '',
      excerpt: s.text.slice(0, 260),
      text: s.text,
      imageUrls: s.imageUrls || [],
      score: Math.round((s.score || 0) * 1000) / 1000,
    };
  });
}

export async function deleteKnowledgeDocument({ organizationId, user, documentId }) {
  const filter = ['owner', 'admin'].includes(user.role)
    ? { _id: documentId, $or: [{ organizationId }, { scope: 'global' }] }
    : { _id: documentId, organizationId };
  const doc = await KnowledgeDocument.findOne(filter);
  if (!doc) throw Object.assign(new Error('Knowledge document not found or unauthorized.'), { status: 404 });

  await Promise.all([
    KnowledgeChunk.deleteMany({ documentId: doc._id }),
    KnowledgeDocument.deleteOne({ _id: doc._id }),
    doc.cloudinaryPublicId ? deleteFromCloudinary({ publicId: doc.cloudinaryPublicId, resourceType: 'raw' }) : Promise.resolve(),
  ]);

  void AIActionLog.create({
    organizationId,
    userId: user.id,
    userRole: user.role,
    actionType: 'rag_delete',
    resultSummary: `Deleted "${doc.title}"`,
    status: 'ok',
  }).catch(() => {});

  return { deletedId: String(doc._id) };
}
