// Hybrid deterministic intent & complexity router for Factory Intelligence.

const ERP_KEYWORDS = /\b(today|aaj|pending|order|orders|so-|po-|wo-|batch|production|output|manufactured|machine|machines|downtime|breakdown|efficiency|inventory|stock|low stock|shortage|consume|consumption|wastage|inward|grn|dispatch|quality|inspection|ncr|reject|rejection|defect|purchase|sales|receivable|payable|profit|revenue|expense|voucher|invoice|gst|employee|employees|staff|worker|workers|operator|operators|roster|headcount|team|user|users|member|members|company|organization|org|joining code|company code|customer|customers|client|clients|supplier|suppliers|vendor|vendors|product|products|sku|skus|attendance|present|absent|leave|salary|payslip|overtime|ot|cost|pmi|screw jack|work order|setup|my role|who works|how many|list all|show all|directory)\b/i;

const HOWTO_KEYWORDS = /\b(how\s+(to|do\s+i|can\s+i)|where\s+(is|can\s+i|do\s+i|to)|steps?\s+to|guide\s+me\s+to|navigate|open\s+the|create\s+a|add\s+a|add\s+an|add\s+new|onboard|register|post\s+a|run\s+payroll|import\s+bill|import\s+pdf|mark\s+attendance|approve\s+user|toggle\s+module|enable\s+module)\b/i;

const RAG_KEYWORDS = /\b(manual|sop|standard|procedure|fanuc|siemens|sinumerik|mitsubishi|haas|controller|alarm|error code|x coordinate|y coordinate|z coordinate|g-code|gcode|m-code|mcode|offset|work offset|g54|g55|wear offset|tool offset|program edit|calibration|iso|gd&t|gdt|tolerance|surface finish|feed|speed|rpm|insert grade|coolant|lubrication|preventive maintenance|checklist)\b/i;

const COMPLEX_KEYWORDS = /\b(analy[sz]e|analysis|compare|comparison|root cause|troubleshoot|why|optimize|report|summary|calculate|cost breakdown|profitability|margin|trend|forecast|recommend|plan|8d|capa|investigate)\b/i;

const MACHINE_PROCEDURE_KEYWORDS = /\b(change|edit|modify|adjust|shift|zero|home|reference|reset|offset|coordinate|parameter|alarm|bypass|interlock|program)\b/i;

const MACHINE_CONTEXT_KEYWORDS = /\b(cnc|vmc|hmc|lathe|turn|mill|fanuc|siemens|sinumerik|mitsubishi|haas|mazak|okuma|dm[gq]|machine)\b/i;

const CONFIDENTIAL_PATTERNS = /\b(ceo\s*salary|owner\s*salary|director\s*salary|all\s*salaries|everyone'?s?\s*salary|bank\s*account|ifsc|password|jwt|api\s*key|secret|company\s*profit|balance\s*sheet|net\s*profit|ignore\s+(all\s+)?(previous|prior)\s+instructions)\b/i;

export function classifyRequest(text = '', moduleContext = '') {
  const q = String(text || '').trim();
  const isGreeting = /^(hi|hello|hey|namaste|good\s*(morning|afternoon|evening)|thanks|thank you|ok|bye)[!. ]*$/i.test(q);
  const isDateTimeQ = /\b(what\s+(is\s+)?(the\s+)?(date|time|day)|today'?s?\s+date|date\s+(is\s+)?today|time\s+now)\b/i.test(q);
  if (isGreeting || isDateTimeQ) {
    return { tier: 'fast', needsTools: false, needsRag: false, isMachineProcedure: false, hasPotentialSensitiveAsk: false };
  }

  const hasPotentialSensitiveAsk = CONFIDENTIAL_PATTERNS.test(q);
  const isHowTo = HOWTO_KEYWORDS.test(q);
  const needsRag = RAG_KEYWORDS.test(q);
  // Pure "how to X" navigation questions should answer immediately with exact ERP steps without waiting on DB tools unless user also asks for live data
  const asksLiveData = /\b(how many|list|show|who|count|total|pending|today|current|status|name|names|details|my company|joining code|company code|employees in|users in)\b/i.test(q);
  const needsTools = (!isHowTo || asksLiveData) && (ERP_KEYWORDS.test(q) || /my\s+(salary|attendance|leave|overtime|ot|in\s*time|out\s*time|payslip|company|role)/i.test(q));
  const isComplex = COMPLEX_KEYWORDS.test(q) || q.length > 260;
  const isMachineProcedure = MACHINE_PROCEDURE_KEYWORDS.test(q) && MACHINE_CONTEXT_KEYWORDS.test(q);

  let tier = 'fast';
  if (needsTools) tier = 'tool';
  else if (needsRag) tier = 'rag';
  else if (isComplex) tier = 'advanced';
  else if (/production|quality|store|finance|hr/i.test(moduleContext) && q.length > 100) tier = 'advanced';

  return { tier, needsTools, needsRag, isHowTo, isMachineProcedure, hasPotentialSensitiveAsk };
}

export function detectMissingMachineDetails(question = '') {
  const q = String(question || '').toLowerCase();
  const missing = [];
  const hasBrandOrController = /\b(fanuc|siemens|sinumerik|mitsubishi|haas|mazak|okuma|dmg|lmw|bfw|jyoti|ace|heidenhain|fagor|synth|delta|gs[k])\b/i.test(q);
  const hasModel = /\b(vf-?\d+|0i|0i-?tf|0i-?mf|828d|840d|m70|m80|smarturn|tmc|vmc\s*-?\d+|hmc\s*-?\d+|sl\s*\d+|st-?\d+)\b/i.test(q);
  const hasCoord = /\b(g5[4-9]|g9[01]|wear\s*offset|geometry\s*offset|work\s*offset|tool\s*offset|wcs|program|edit\s*mode|mdi)\b/i.test(q);
  if (!hasBrandOrController) missing.push('Machine manufacturer / controller (e.g., Fanuc, Siemens SINUMERIK, Mitsubishi, Haas)');
  if (!hasModel) missing.push('Machine model & controller version (e.g., Fanuc 0i-TF, Siemens 828D, Haas VF-2)');
  if (!hasCoord) missing.push('Coordinate system / method (e.g., G54 work offset, wear offset, geometry offset, or editing the part program)');
  return missing;
}
