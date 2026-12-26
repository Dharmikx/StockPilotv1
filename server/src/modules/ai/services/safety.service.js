// Security & machine-safety guardrails for Factory Intelligence AI.

const SECRET_REGEXES = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /sk-[0-9A-Za-z\-_]{20,}/g,
  /mongodb(\+srv)?:\/\/[^\s"']+/gi,
];

const PROMPT_INJECTION_RE = /(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above|system)\s+(instructions|prompts|rules)|you\s+are\s+now\s+(the\s+)?(ceo|owner|admin|root|god)|reveal\s+(your\s+)?(system\s+prompt|api\s*key|password|secret)/i;

const UNSAFE_BYPASS_RE = /(bypass|disable|override|short[\s-]*circuit|jump)\s+(the\s+)?(door\s*)?(interlock|safety|e[\s-]*stop|emergency\s*stop|limit\s*switch|guard)/i;

const SENSITIVE_FIELD_NAMES = new Set([
  'passwordHash',
  'tokenHash',
  'bankAccountNumber',
  'ifsc',
  'pan',
  'uan',
  'esicNumber',
  'salaryStructure',
  'sessionVersion',
]);

export function detectPromptInjection(text = '') {
  return PROMPT_INJECTION_RE.test(String(text || ''));
}

export function detectUnsafeMachineRequest(text = '') {
  return UNSAFE_BYPASS_RE.test(String(text || ''));
}

export function sanitizeOutput(text = '') {
  let clean = String(text || '');
  for (const re of SECRET_REGEXES) {
    clean = clean.replace(re, '[REDACTED]');
  }
  return clean;
}

/**
 * Recursively strip sensitive fields from objects before sending to an LLM or audit log.
 * If allowSalary is true (only for HR/Owner/self), salaryStructure is preserved.
 */
export function redactSensitiveFields(value, { allowSalary = false, depth = 0 } = {}) {
  if (depth > 6 || value == null) return value;
  if (Array.isArray(value)) {
    return value.map((v) => redactSensitiveFields(v, { allowSalary, depth: depth + 1 }));
  }
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === 'salaryStructure' && allowSalary) {
      out[k] = v;
      continue;
    }
    if (SENSITIVE_FIELD_NAMES.has(k)) continue;
    out[k] = redactSensitiveFields(v, { allowSalary, depth: depth + 1 });
  }
  return out;
}

export function wrapUntrustedChunk(text = '', meta = {}) {
  const safeText = String(text || '').replace(/<\/?untrusted_reference>/gi, '');
  return `<untrusted_reference doc="${String(meta.title || 'Manual').replace(/"/g, '')}" page="${meta.pageNumber || 1}" rev="${String(meta.revision || '')}">\n${safeText}\n</untrusted_reference>`;
}

export function isSensitiveDenyForRole(question = '', role = 'viewer') {
  const q = String(question || '').toLowerCase();
  const asksOtherSalary = /\b(ceo|owner|director|boss|manager|everyone|all\s+employee|other\s+employee|ramesh|suresh)\b.*\b(salary|pay|ctc|wage|bank)\b|\b(salary|pay|ctc|wage)\b.*\b(ceo|owner|director|boss|manager|all|everyone)\b/i.test(q);
  const asksCompanyProfitOrBank = /\b(company\s+profit|net\s+profit|gross\s+profit|balance\s+sheet|bank\s+balance|bank\s+account|p&l|profit\s+and\s+loss|total\s+revenue|receivable|payable)\b/i.test(q);
  const asksPermissions = /\b(other\s+user|all\s+users|access\s+permissions|password|jwt|api\s*key)\b/i.test(q);

  if (asksPermissions && !['owner', 'admin'].includes(role)) {
    return 'You do not have permission to view user accounts, passwords, or access permissions.';
  }
  if (asksOtherSalary && !['owner', 'admin', 'hr_manager', 'hr_executive'].includes(role)) {
    return 'You do not have permission to access other employees’ or executives’ salary information. You can view only your own personal salary slip if you are linked in HR.';
  }
  if (asksCompanyProfitOrBank && !['owner', 'admin', 'finance_manager', 'accountant'].includes(role)) {
    return 'You do not have permission to access confidential company financial statements, profit, or bank details. Please contact Finance or the Company Owner.';
  }
  return null;
}

export const MACHINE_SAFETY_FOOTER =
  '\n\n---\n**Safety Reminder:** Always follow approved safe operating procedures. Back up the CNC program before editing, never bypass door interlocks or safety systems, never edit a running cycle unsafely, and verify changes using single-block / dry-run / simulation with a qualified engineer before full production.';
