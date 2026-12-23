export const DEFAULT_ITEM_CATEGORIES = {
  unclassified: 'Unclassified / legacy',
  customer_owned: 'Customer-supplied material / component',
  manufactured: 'In-house manufactured product',
  raw_material: 'Raw material',
  toolroom: 'Toolroom Tool (Insert / Endmill / Drill / Special)',
  stationery: 'Office stationery',
  machine_spare: 'Machine spare / equipment part',
  consumable: 'Consumable',
  miscellaneous: 'Miscellaneous',
};

export const DEFAULT_STOCK_UNITS = ['pcs', 'nos', 'kg', 'gram', 'meter', 'box', 'liter', 'set'];

export function getCategoryMap(company) {
  const map = { ...DEFAULT_ITEM_CATEGORIES };
  for (const c of company?.customCategories || []) {
    if (c?.key && c?.label) map[c.key] = c.label;
  }
  return map;
}

export function getCategoryLabel(key, company) {
  if (!key) return 'Unclassified';
  const map = getCategoryMap(company);
  return map[key] || key.replaceAll('_', ' ');
}

export function getStockUnits(company, extraUnits = []) {
  const set = new Set([...DEFAULT_STOCK_UNITS, ...(company?.customUnits || []), ...(extraUnits || [])]);
  return Array.from(set).filter(Boolean);
}
