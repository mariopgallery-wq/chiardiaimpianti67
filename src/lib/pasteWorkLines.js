export function parsePastedWorkLines(input) {
  return String(input || '').split(/\r?\n/).map(raw => raw.trim())
    .filter(Boolean)
    .map(raw => {
      let text = raw.replace(/^(?:[-*•▪◦‣]+\s*|\d+[.)]\s+|[a-zA-Z][.)]\s+)/, '').trim();
      let quantity = '';
      let match = text.match(/^(?:q\.?\s*t[aà]\.?|quantit[aà])\s*[:=]?\s*(\d+(?:[,.]\d+)?)\s*(?:x|×)?\s*[-–:]?\s*(.+)$/i);
      if (match) { quantity = match[1].replace(',', '.'); text = match[2].trim(); }
      else {
        match = text.match(/^(\d+(?:[,.]\d+)?)\s*[x×]\s+(.+)$/i);
        if (match) { quantity = match[1].replace(',', '.'); text = match[2].trim(); }
      }
      return { desc: text, quantity };
    }).filter(item => item.desc);
}
