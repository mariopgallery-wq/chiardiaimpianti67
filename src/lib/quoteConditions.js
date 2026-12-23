const CONDITION_FIELDS = [
  ['exclusions', 'Esclusioni'],
  ['executionTime', 'Tempi di esecuzione'],
  ['payment', 'Modalità di pagamento'],
  ['notes', 'Note'],
  ['closing', 'Altre condizioni'],
];

export function normalizeShowEmptyConditions(value = {}) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return Object.fromEntries(CONDITION_FIELDS.map(([key]) => [key, source[key] === true]));
}

export function visibleQuoteConditions(quote = {}) {
  const showEmpty = normalizeShowEmptyConditions(quote.showEmptyConditions);
  return CONDITION_FIELDS.map(([key, label]) => ({
    key,
    label,
    value: String(quote[key] || ''),
    format: quote.formats?.[key],
    showWhenEmpty: showEmpty[key],
    visible: quote.visibility?.[key] !== false,
  })).filter(row => row.visible && (row.value.trim() || row.showWhenEmpty));
}
