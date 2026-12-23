import { safeImageDataUrl, FILE_LIMITS } from './security.js';
import { normalizeQuoteSections, quoteSectionsFromLegacy, flattenQuoteSections } from './quoteSections.js';
import { normalizeShowEmptyConditions } from './quoteConditions.js';

export const CATEGORIES = [
  'Generale',
  'Impianto elettrico',
  'Climatizzazione',
  'Impianto idraulico',
  'Antifurto',
  'Videosorveglianza',
  'Fotovoltaico',
];

export const DEFAULT_SETTINGS = {
  name: 'CHIARADIA IMPIANTI',
  contact: 'Di Filippo Chiaradia',
  address: 'C.da graviglione 9',
  city: '70024 – Gravina in Puglia (BA)',
  vat: '08623720722',
  pec: 'chiaradiafilippo@pec.it',
  phone: '3395046509',
  email: 'filippochiaradia@hotmail.it',
  defaultVat: 10,
  payment: '',
  logoData: '',
  companyStampOriginal: '',
  companyStampData: '',
  companyStampWidthMm: 45,
  companyStampHeightMm: 22,
};

export const PAYMENT_TERM_OPTIONS = [
  { value: '50% a conferma lavoro\n50% a fine lavori', label: '50% a conferma lavoro e 50% a fine lavori' },
  { value: '40% a conferma lavoro\n40% a fine lavori\n20% per il collaudo', label: '40% a conferma lavoro, 40% a fine lavori e 20% per il collaudo' },
  { value: '70% a conferma lavoro\n30% a fine lavori', label: '70% a conferma lavoro e 30% a fine lavori' },
];

export function defaultDb() {
  return { quotes: [], items: [], clients: [], trash: [], quoteFolders: [], declarations: [], fgasDeclarations: [], settings: { ...DEFAULT_SETTINGS, categoryTemplates: {} } };
}

export function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function normalizeDb(value) {
  const d = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const settings = { ...DEFAULT_SETTINGS, categoryTemplates: {}, ...(d.settings && typeof d.settings === 'object' && !Array.isArray(d.settings) ? d.settings : {}) };
  // Only embedded raster images are accepted from imported backups. This prevents
  // a backup from making the browser request arbitrary remote image URLs.
  settings.logoData = safeImageDataUrl(settings.logoData, FILE_LIMITS.logoBytes);
  settings.companyStampOriginal = safeImageDataUrl(settings.companyStampOriginal, FILE_LIMITS.storedImageBytes);
  settings.companyStampData = safeImageDataUrl(settings.companyStampData, FILE_LIMITS.storedImageBytes);
  settings.companyStampWidthMm = Math.max(10, Math.min(100, Number(settings.companyStampWidthMm) || 45));
  settings.companyStampHeightMm = Math.max(5, Math.min(60, Number(settings.companyStampHeightMm) || 22));
  if (String(settings.payment || '').trim() === '70% a conferma lavoro\n30% a completamento') settings.payment = '';
  if (!settings.categoryTemplates || typeof settings.categoryTemplates !== 'object' || Array.isArray(settings.categoryTemplates)) settings.categoryTemplates = {};
  const quoteFolders = Array.isArray(d.quoteFolders) ? d.quoteFolders.filter(folder => folder && typeof folder === 'object' && !Array.isArray(folder)).map((folder, index) => ({
    ...folder, id: String(folder.id || `folder-${index}`), name: String(folder.name || '').trim(), createdAt: String(folder.createdAt || ''),
  })).filter(folder => folder.name) : [];
  const quotes = Array.isArray(d.quotes) ? d.quotes.filter(q => q && typeof q === 'object' && !Array.isArray(q)).map((q, index) => {
    const net = Math.max(0, Number(q.net) || 0);
    const vatRate = Math.min(100, Math.max(0, Number(q.vatRate ?? settings.defaultVat) || 0));
    const vat = Math.round((net * vatRate / 100 + Number.EPSILON) * 100) / 100;
    return {
      ...q,
      id: q.id || `legacy-quote-${index}-${String(q.number || q.date || 'document')}`,
      number: String(q.number || ''), date: String(q.date || todayISO()),
      category: CATEGORIES.includes(q.category) ? q.category : CATEGORIES[0],
      status: String(q.status || 'Bozza'), client: String(q.client || ''),
      address: String(q.address || ''), tax: String(q.tax || ''), place: String(q.place || ''),
      phone: String(q.phone || ''), email: String(q.email || ''), pec: String(q.pec || ''),
      title: ['Preventivo per fornitura e posa in opera di', 'Preventivo per fornitura e posa in opera'].includes(String(q.title || '').trim()) ? '' : String(q.title || ''),
      subtitle: String(q.subtitle || ''), intro: String(q.intro || '').trim() === 'Si precisa quanto segue:' ? '' : String(q.intro || ''),
      showScopeTitle: q.showScopeTitle !== false, showScopeSubtitle: q.showScopeSubtitle !== false,
      visibility: q.visibility && typeof q.visibility === 'object' && !Array.isArray(q.visibility) ? Object.fromEntries(Object.entries(q.visibility).map(([key, visible]) => [String(key), visible !== false])) : {},
      extraIntro: String(q.extraIntro || ''), exclusions: String(q.exclusions || ''),
      executionTime: String(q.executionTime || ''), notes: String(q.notes || ''), closing: String(q.closing || ''),
      payment: String(q.payment ?? settings.payment ?? DEFAULT_SETTINGS.payment),
      showEmptyConditions: normalizeShowEmptyConditions(q.showEmptyConditions),
      folderId: String(q.folderId || ''),
      lines: Array.isArray(q.lines) ? q.lines.filter(line => line && typeof line === 'object' && !Array.isArray(line)).map((line, lineIndex) => ({
        ...line, id: line.id || `legacy-line-${index}-${lineIndex}`, desc: String(line.desc || ''), quantity: String(line.quantity ?? ''), showPrice: line.showPrice === true,
      })) : [],
      extraLines: Array.isArray(q.extraLines) ? q.extraLines.filter(line => line && typeof line === 'object' && !Array.isArray(line)).map((line, lineIndex) => ({
        ...line, id: line.id || `legacy-extra-line-${index}-${lineIndex}`, desc: String(line.desc || ''), quantity: String(line.quantity ?? ''), showPrice: line.showPrice === true,
      })) : [],
      sections: Array.isArray(q.sections)
        ? normalizeQuoteSections(q.sections)
        : quoteSectionsFromLegacy(q.lines, q.extraLines),
      formats: q.formats && typeof q.formats === 'object' && !Array.isArray(q.formats) ? q.formats : {},
      validityDays: Math.max(0, Math.min(365, Number(q.validityDays ?? 30) || 0)),
      net, vatRate,
      vat: Number.isFinite(Number(q.vat)) && q.vat !== undefined ? Number(q.vat) : vat,
      total: Number.isFinite(Number(q.total)) && q.total !== undefined ? Number(q.total) : Math.round((net + vat + Number.EPSILON) * 100) / 100,
      updated: String(q.updated || q.date || ''),
    };
  }) : [];
  const items = Array.isArray(d.items) ? d.items.filter(item => item && typeof item === 'object' && !Array.isArray(item)).map((item, index) => ({
    ...item, id: item.id || `legacy-item-${index}`, cat: CATEGORIES.includes(item.cat) ? item.cat : CATEGORIES[0], desc: String(item.desc || ''), createdAt: String(item.createdAt || ''),
  })) : [];
  const clients = Array.isArray(d.clients) ? d.clients.filter(client => client && typeof client === 'object' && !Array.isArray(client)).map(client => ({
    ...client, name: String(client.name || ''), address: String(client.address || ''), tax: String(client.tax || ''), place: String(client.place || ''),
    phone: String(client.phone || ''), email: String(client.email || ''), pec: String(client.pec || ''),
  })).filter(client => client.name.trim()) : [];
  const defaultVat = Math.min(100, Math.max(0, Number(settings.defaultVat) || 0));
  const trash = Array.isArray(d.trash) ? d.trash.filter(entry => entry && typeof entry === 'object' && !Array.isArray(entry) && ['quote', 'client', 'catalog'].includes(entry.type) && entry.data && typeof entry.data === 'object').map((entry, index) => ({ ...entry, id: String(entry.id || `trash-${index}`), type: entry.type, label: String(entry.label || entry.data.number || entry.data.name || entry.data.desc || 'Elemento eliminato'), deletedAt: String(entry.deletedAt || '') })) : [];
  const declarations = Array.isArray(d.declarations) ? d.declarations.filter(item => item && typeof item === 'object' && !Array.isArray(item) && item.data && typeof item.data === 'object').map((item, index) => ({
    ...item, id: String(item.id || `declaration-${index}`), client: String(item.client || item.data.client || ''),
    docNo: String(item.docNo || item.data.docNo || ''), issueDate: String(item.issueDate || item.data.issueDate || ''),
    createdAt: String(item.createdAt || ''), updatedAt: String(item.updatedAt || ''),
  })) : [];
  const fgasDeclarations = Array.isArray(d.fgasDeclarations) ? d.fgasDeclarations
    .filter(item => item && typeof item === 'object' && !Array.isArray(item) && item.data && typeof item.data === 'object')
    .map((item, index) => {
      const source = item.data;
      const signatures = source.signatures && typeof source.signatures === 'object' && !Array.isArray(source.signatures) ? source.signatures : {};
      const strokes = Array.isArray(source.strokes) ? source.strokes.slice(-100).map(stroke => ({
        id: String(stroke?.id || ''),
        dashed: stroke?.dashed === true,
        points: Array.isArray(stroke?.points) ? stroke.points.slice(0, 1600).map(point => ({
          x: Math.max(0, Math.min(1, Number(point?.x) || 0)),
          y: Math.max(0, Math.min(1, Number(point?.y) || 0)),
        })) : [],
      })).filter(stroke => stroke.points.length > 1) : [];
      const markers = Array.isArray(source.markers) ? source.markers.slice(-100).map(marker => ({
        id: String(marker?.id || ''),
        kind: marker?.kind === 'outdoor' ? 'outdoor' : 'indoor',
        x: Math.max(0, Math.min(1, Number(marker?.x) || 0)),
        y: Math.max(0, Math.min(1, Number(marker?.y) || 0)),
      })) : [];
      return {
        ...item,
        id: String(item.id || ('fgas-declaration-' + index)),
        client: String(item.client || source.client || ''),
        docNo: String(item.docNo || source.docNo || ''),
        issueDate: String(item.issueDate || source.issueDate || ''),
        createdAt: String(item.createdAt || ''),
        updatedAt: String(item.updatedAt || ''),
        data: {
          ...source,
          planImage: safeImageDataUrl(source.planImage, FILE_LIMITS.storedImageBytes),
          signatures: Object.fromEntries(['technical', 'declarant', 'customer'].map(key => [
            key, safeImageDataUrl(signatures[key], FILE_LIMITS.storedImageBytes),
          ])),
          planWidth: Math.max(0, Math.min(5000, Number(source.planWidth) || 0)),
          planHeight: Math.max(0, Math.min(5000, Number(source.planHeight) || 0)),
          strokes,
          markers,
        },
      };
    }) : [];
  return { quotes, items, clients, trash, quoteFolders, declarations, fgasDeclarations, settings: { ...settings, defaultVat } };
}

export function quoteNumber(quotes = [], date = todayISO()) {
  const dateText = String(date || todayISO());
  const yearMatch = dateText.match(/^(\d{4})/);
  const year = (yearMatch ? yearMatch[1] : String(new Date().getFullYear())).slice(-2);
  let highest = 0;
  for (const quote of Array.isArray(quotes) ? quotes : []) {
    // Accetta sia il formato precedente P 01.26 sia il formato progressivo P 1.26.
    const match = String(quote?.number || '').trim().match(/^P\s*(\d+)\.(\d{2})$/i);
    if (match && match[2] === year) highest = Math.max(highest, Number(match[1]) || 0);
  }
  return `P ${highest + 1}.${year}`;
}

const GENERIC_QUOTE_TITLES = new Set([
  'preventivo', 'lavorazioni previste', 'lavori da eseguire',
  'preventivo per fornitura e posa in opera', 'preventivo per fornitura e posa in opera di',
]);

function quoteSummarySources(quote = {}) {
  const rows = value => Array.isArray(value) ? value.map(row => row?.desc) : [];
  const sectionRows = flattenQuoteSections(Array.isArray(quote.sections) ? quote.sections : quoteSectionsFromLegacy(quote.lines, quote.extraLines)).map(row => row.desc);
  return [quote.subtitle, quote.title, ...sectionRows, ...rows(quote.lines), ...rows(quote.extraLines)]
    .map(value => String(value || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(value => value && !GENERIC_QUOTE_TITLES.has(value.toLowerCase()));
}

function normalizedCapacity(raw) {
  const numeric = Number(String(raw).replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(numeric) ? new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 }).format(numeric) : String(raw);
}

function hvacQuoteSummary(sources, category) {
  const fullText = sources.join(' ');
  const isHvac = /climatizz|condizion|monosplit|multi\s?split|canalizzat|dual|trial|quadrisplit|\bsplit\b|\bbtu\b|pompa di calore/i.test(fullText) || category === 'Climatizzazione';
  if (!isHvac) return '';

  const typedSource = sources.find(value => /monosplit|multi\s?split|canalizz|dual|trial|quadrisplit|\bsplit\b/i.test(value)) || fullText;
  const lower = typedSource.toLowerCase();
  let system = '';
  if (/canalizzat/.test(lower)) system = 'Canalizzato';
  else if (/mono\s?split/.test(lower)) system = 'Monosplit';
  else if (/quadri\s?split/.test(lower)) system = 'Quadrisplit';
  else if (/multi\s?split/.test(lower)) system = 'Multisplit';
  else if (/trial(?:\s?split)?/.test(lower)) system = 'Trial split';
  else if (/dual(?:\s?split)?/.test(lower)) system = 'Dual';
  else if (/\bsplit\b/.test(lower)) system = 'Split';
  else if (/pompa di calore/i.test(lower)) system = 'Pompa di calore';
  else system = 'Climatizzazione';

  const dualVariant = /\bdual\b/i.test(lower) && system !== 'Dual';
  const capacityMatch = fullText.match(/\b(\d{1,2}(?:[.,]\d{3})|\d{4,5})\s*(BTU(?:\s*\/?\s*H)?)\b/i);
  const kwMatch = fullText.match(/\b(\d{1,2}(?:[.,]\d+)?)\s*kW\b/i);
  const implicitBtuMatch = !capacityMatch && /(?:monosplit|multi\s?split|canalizzat|dual|trial|quadrisplit|\bsplit\b)/i.test(fullText)
    ? [...fullText.matchAll(/\b(\d{4,5})\b/g)].find(match => Number(match[1]) >= 7000 && Number(match[1]) <= 60000)
    : null;
  const capacity = capacityMatch
    ? `${normalizedCapacity(capacityMatch[1])} BTU`
    : kwMatch
      ? `${normalizedCapacity(kwMatch[1])} kW`
      : implicitBtuMatch
        ? `${normalizedCapacity(implicitBtuMatch[1])} BTU`
        : '';

  return [system, dualVariant ? 'Dual' : '', capacity].filter(Boolean).join(' · ');
}

export function quoteWorkSummary(quote = {}) {
  const sources = quoteSummarySources(quote);
  const hvac = hvacQuoteSummary(sources, quote.category);
  if (hvac) return hvac;

  const description = sources[0]
    ?.replace(/^(?:[-•▪▫◦‣∙·*■□✓✔☑]+\s*)+/, '')
    .replace(/^(?:fornitura(?:\s+e\s+(?:posa|installazione))?(?:\s+in\s+opera)?|posa(?:\s+in\s+opera)?|installazione|realizzazione|esecuzione|intervento|lavori)(?:\s+(?:in\s+opera|di|del|della|dell['’]impianto|dell’impianto))?\s+/i, '')
    .trim();
  const summary = description || sources[0] || 'Lavorazione non specificata';
  const limit = 104;
  if (summary.length <= limit) return summary;
  const shortened = summary.slice(0, limit - 1).replace(/\s+\S*$/, '').trim();
  return `${shortened || summary.slice(0, limit - 1)}…`;
}

export function newDraft(db = defaultDb()) {
  const settings = db?.settings || DEFAULT_SETTINGS;
  const date = todayISO();
  return {
    id: null, number: quoteNumber(db?.quotes, date), date, category: CATEGORIES[0], folderId: '',
    status: 'Bozza', payment: settings.payment || '',
    client: '', address: '', tax: '', place: '', phone: '', email: '', pec: '',
    title: '',
    subtitle: '', intro: '', showScopeTitle: true, showScopeSubtitle: true,
    visibility: { documentTitle: true, number: true, date: true, validity: true, intro: true, extraIntro: true, sections: true, economics: true, exclusions: true, executionTime: true, payment: true, notes: true, closing: true, placeDate: true, supplierSignature: true, clientSignature: true },
    extraIntro: '', exclusions: '', executionTime: '', notes: '', showEmptyConditions: normalizeShowEmptyConditions(),
    formats: {}, validityDays: 30,
    sections: [],
    // Legacy aliases stay available for old archive integrations and backups.
    lines: [{ id: `l${Date.now()}`, desc: '', quantity: '', internalPrice: null, showPrice: false }],
    extraLines: [],
    closing: '', net: 0, vatRate: Number(settings.defaultVat ?? DEFAULT_SETTINGS.defaultVat),
  };
}

export function calcTotal(draft = {}) {
  const net = Math.round((Math.max(0, Number(draft?.net) || 0) + Number.EPSILON) * 100) / 100;
  const rate = Math.min(100, Math.max(0, Number(draft?.vatRate) || 0));
  const vat = Math.round((net * rate / 100 + Number.EPSILON) * 100) / 100;
  return { net, vat, rate, total: Math.round((net + vat + Number.EPSILON) * 100) / 100 };
}

export function money(value) {
  const amount = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true }).format(Number(value) || 0);
  return `€ ${amount}`;
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('it-IT').format(date);
}

export function escapeName(value) {
  return String(value || '').trim().toLowerCase();
}
