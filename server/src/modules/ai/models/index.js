import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };

// Dedicated additive AI collections — zero modifications to existing ERP collections.

export const Conversation = model(
  'Conversation',
  new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      title: { type: String, trim: true, default: 'New Conversation', maxlength: 120 },
      moduleContext: { type: String, trim: true, default: 'Dashboard' },
      machineContextId: { type: Schema.Types.ObjectId, ref: 'Machine', default: null },
      messageCount: { type: Number, default: 0, min: 0 },
      lastMessageAt: { type: Date, default: Date.now },
      archived: { type: Boolean, default: false },
    },
    opts,
  ),
);
Conversation.schema.index({ organizationId: 1, userId: 1, archived: 1, lastMessageAt: -1 });

export const Message = model(
  'Message',
  new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
      conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      role: { type: String, enum: ['user', 'assistant', 'system'], required: true },
      content: { type: String, required: true, maxlength: 40000 },
      routeTier: { type: String, enum: ['fast', 'advanced', 'rag', 'tool', 'none'], default: 'none' },
      provider: { type: String, default: '' },
      model: { type: String, default: '' },
      citations: { type: [Schema.Types.Mixed], default: [] },
      toolCalls: { type: [Schema.Types.Mixed], default: [] },
      confidenceLabel: {
        type: String,
        enum: ['verified_doc', 'live_erp', 'general_knowledge', 'inference', 'unverified'],
        default: 'general_knowledge',
      },
      usage: {
        inputTokens: { type: Number, default: 0 },
        outputTokens: { type: Number, default: 0 },
        estimatedCostUsd: { type: Number, default: 0 },
      },
      latencyMs: { type: Number, default: 0 },
    },
    opts,
  ),
);
Message.schema.index({ organizationId: 1, conversationId: 1, createdAt: 1 });
Message.schema.index({ organizationId: 1, userId: 1, createdAt: -1 });

export const AIUsage = model(
  'AIUsage',
  new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      monthKey: { type: String, required: true },
      dateKey: { type: String, required: true },
      category: {
        type: String,
        enum: ['chat_fast', 'chat_advanced', 'chat_rag', 'chat_tool', 'embedding', 'action'],
        default: 'chat_fast',
      },
      provider: { type: String, default: 'gemini' },
      model: { type: String, default: '' },
      inputTokens: { type: Number, default: 0 },
      outputTokens: { type: Number, default: 0 },
      embeddingTokens: { type: Number, default: 0 },
      estimatedCostUsd: { type: Number, default: 0 },
      durationMs: { type: Number, default: 0 },
      status: { type: String, enum: ['ok', 'error', 'aborted', 'rate_limited'], default: 'ok' },
    },
    opts,
  ),
);
AIUsage.schema.index({ organizationId: 1, monthKey: 1, category: 1 });
AIUsage.schema.index({ organizationId: 1, userId: 1, dateKey: -1 });

export const AIQuotaConfig = model(
  'AIQuotaConfig',
  new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, unique: true },
      enabled: { type: Boolean, default: true },
      monthlyTokenLimit: { type: Number, default: 2_000_000, min: 0 },
      dailyUserRequestLimit: { type: Number, default: 150, min: 1 },
      maxConcurrentRequests: { type: Number, default: 5, min: 1 },
      updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    opts,
  ),
);

export const KnowledgeDocument = model(
  'KnowledgeDocument',
  new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
      scope: { type: String, enum: ['org', 'global'], default: 'org' },
      title: { type: String, trim: true, required: true, maxlength: 180 },
      documentType: {
        type: String,
        enum: ['manual', 'sop', 'drawing_spec', 'quality_std', 'maintenance_guide', 'controller_ref', 'other'],
        default: 'sop',
      },
      machineManufacturer: { type: String, trim: true, default: '' },
      machineModel: { type: String, trim: true, default: '' },
      controllerType: { type: String, trim: true, default: '' },
      controllerVersion: { type: String, trim: true, default: '' },
      department: { type: String, trim: true, default: 'General' },
      accessRoles: { type: [String], default: [] },
      revision: { type: String, trim: true, default: 'Rev A' },
      approvalStatus: { type: String, enum: ['pending', 'approved', 'deprecated'], default: 'approved' },
      ingestionStatus: { type: String, enum: ['queued', 'processing', 'ready', 'failed'], default: 'queued' },
      ingestionError: { type: String, default: '' },
      cloudinaryUrl: { type: String, default: '' },
      cloudinaryPublicId: { type: String, default: '' },
      fileHash: { type: String, trim: true, default: '' },
      mimeType: { type: String, default: '' },
      fileSize: { type: Number, default: 0 },
      pageCount: { type: Number, default: 0 },
      chunkCount: { type: Number, default: 0 },
      uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    opts,
  ),
);
KnowledgeDocument.schema.index({ organizationId: 1, scope: 1, approvalStatus: 1, documentType: 1 });
KnowledgeDocument.schema.index({ organizationId: 1, fileHash: 1 });
KnowledgeDocument.schema.index({ scope: 1, controllerType: 1, machineManufacturer: 1, approvalStatus: 1 });

export const KnowledgeChunk = model(
  'KnowledgeChunk',
  new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
      documentId: { type: Schema.Types.ObjectId, ref: 'KnowledgeDocument', required: true },
      scope: { type: String, enum: ['org', 'global'], default: 'org' },
      chunkIndex: { type: Number, required: true },
      text: { type: String, required: true },
      pageNumber: { type: Number, default: 1 },
      section: { type: String, trim: true, default: '' },
      imageUrls: { type: [String], default: [] },
      embedding: { type: [Number], default: [] },
      embeddingModel: { type: String, default: '' },
      controllerType: { type: String, default: '' },
      machineManufacturer: { type: String, default: '' },
      department: { type: String, default: 'General' },
      accessRoles: { type: [String], default: [] },
      approvalStatus: { type: String, default: 'approved' },
    },
    opts,
  ),
);
KnowledgeChunk.schema.index({ organizationId: 1, documentId: 1, chunkIndex: 1 });
KnowledgeChunk.schema.index({ organizationId: 1, approvalStatus: 1, controllerType: 1 });

export const AIActionLog = model(
  'AIActionLog',
  new Schema(
    {
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      userRole: { type: String, default: '' },
      conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', default: null },
      actionType: {
        type: String,
        enum: ['tool_call', 'tool_denied', 'rag_upload', 'rag_delete', 'action_proposed', 'action_approved', 'action_rejected', 'action_executed'],
        required: true,
      },
      toolName: { type: String, default: '' },
      sanitizedArgs: { type: Schema.Types.Mixed, default: null },
      proposalPayload: { type: Schema.Types.Mixed, default: null },
      status: {
        type: String,
        enum: ['ok', 'denied', 'error', 'pending_approval', 'approved', 'rejected', 'executed'],
        default: 'ok',
      },
      approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      resultSummary: { type: String, default: '' },
      durationMs: { type: Number, default: 0 },
    },
    opts,
  ),
);
AIActionLog.schema.index({ organizationId: 1, createdAt: -1 });
AIActionLog.schema.index({ organizationId: 1, userId: 1, actionType: 1, createdAt: -1 });
AIActionLog.schema.index({ organizationId: 1, status: 1 });
