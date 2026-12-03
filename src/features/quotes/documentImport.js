import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth/mammoth.browser';
import { createWorker } from 'tesseract.js';
import { assertFileSize, FILE_LIMITS } from '../../lib/security.js';

// Keep the same PDF.js module worker used by the original importer.
pdfjsLib.GlobalWorkerOptions.workerPort = new Worker(pdfWorkerUrl, { type: 'module' });

function wordHtmlToLayout(html) {
  // Mammoth preserva la gerarchia di paragrafi e tabelle DOCX, ma non le coordinate
  // della pagina. Ricostruiamo le colonne delle celle e l'ordine verticale per riusare
  // lo stesso parser di testata/corpo/footer usato per i PDF.
  const parsed = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const blocks = [];
  const textOf = (node) => String(node?.textContent || '').replace(/[\t\r\n\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim();
  for (const child of Array.from(parsed.body.children)) {
    if (child.tagName === 'TABLE') {
      for (const row of Array.from(child.querySelectorAll('tr'))) {
        const cells = Array.from(row.children).filter(cell => cell.tagName === 'TD' || cell.tagName === 'TH');
        const values = cells.map(textOf);
        if (!values.some(Boolean)) continue;
        const segments = values.map((text, index) => {
          const x = values.length <= 1 ? 0.08 : 0.08 + (0.84 * index) / (values.length - 1);
          return { text, x, xEnd: Math.min(0.98, x + (values.length <= 1 ? 0.84 : 0.34)), fontSize: 10 };
        }).filter(segment => segment.text);
        blocks.push({ text: values.filter(Boolean).join(' '), segments, x: Math.min(...segments.map(segment => segment.x)), fontSize: 10, preserveBoundary: true });
      }
      continue;
    }
    const contentNodes = child.matches('p,h1,h2,h3,h4,h5,h6,li')
      ? [child]
      : Array.from(child.querySelectorAll(':scope > p, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6, :scope > ul > li, :scope > ol > li'));
    for (const node of contentNodes) {
      const text = textOf(node);
      if (text) blocks.push({ text, segments: [{ text, x: 0.08, xEnd: 0.92, fontSize: 10 }], x: 0.08, fontSize: 10, preserveBoundary: true });
    }
  }
  const lastIndex = Math.max(1, blocks.length - 1);
  return blocks.map((block, index) => ({
    ...block, page: 1, yNorm: 0.08 + (0.84 * index) / lastIndex, top: 80 + index * 12,
  }));
}

async function extractDocumentText(file, onProgress = () => {}) {
  assertFileSize(file, FILE_LIMITS.quoteDocumentBytes, 'Documento da importare');
  const ext = String(file.name || '').toLowerCase().split('.').pop();
  if (!['pdf', 'doc', 'docx', 'txt'].includes(ext)) {
    throw new Error('Formato non supportato. Usa PDF, DOC, DOCX oppure TXT.');
  }
  if (ext === 'pdf') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
    if (pdf.numPages > 100) {
      await pdf.destroy();
      throw new Error('Il PDF supera il limite di 100 pagine per l’importazione. Dividilo in documenti più piccoli.');
    }
    const pageResults = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent({ includeMarkedContent: false });
      const items = content.items.filter(item => typeof item.str === 'string' && item.str.trim()).map(item => {
        const transform = item.transform || [1, 0, 0, 10, 0, 0];
        const fontSize = Math.max(1, Math.hypot(Number(transform[0]) || 0, Number(transform[1]) || Number(transform[3]) || 10));
        const xPoints = Number(transform[4]) || 0;
        const baselineY = viewport.height - (Number(transform[5]) || 0);
        const widthPoints = Math.max(0, Number(item.width) || 0);
        return {
          text: item.str.replace(/\u00a0/g, ' ').trim(),
          xPoints,
          x: Math.max(0, xPoints / Math.max(1, viewport.width)),
          xEnd: Math.max(0, (xPoints + widthPoints) / Math.max(1, viewport.width)),
          top: baselineY,
          yNorm: Math.max(0, Math.min(1, baselineY / Math.max(1, viewport.height))),
          fontSize,
          page: pageNumber,
        };
      }).sort((a, b) => a.top - b.top || a.xPoints - b.xPoints);

      // Raggruppa gli elementi sulla stessa riga fisica senza perdere le coordinate
      // orizzontali: il parser può così distinguere cliente a sinistra e riferimenti a destra.
      const grouped = [];
      for (const item of items) {
        let row = grouped.find(candidate => Math.abs(candidate.top - item.top) <= Math.max(2.4, Math.min(candidate.fontSize, item.fontSize) * 0.32));
        if (!row) {
          row = { page: pageNumber, top: item.top, yNorm: item.yNorm, fontSize: item.fontSize, segments: [] };
          grouped.push(row);
        }
        row.segments.push(item);
        row.top = row.segments.reduce((sum, segment) => sum + segment.top, 0) / row.segments.length;
        row.yNorm = row.top / Math.max(1, viewport.height);
        row.fontSize = Math.max(row.fontSize, item.fontSize);
      }
      const pageLines = grouped.map(row => {
        const segments = row.segments.sort((a, b) => a.xPoints - b.xPoints).map(segment => ({
          text: segment.text,
          x: segment.x,
          xEnd: segment.xEnd,
          fontSize: segment.fontSize,
        }));
        let text = '';
        let previous = null;
        for (const segment of segments) {
          if (text && previous) {
            const gapPoints = (segment.x * viewport.width) - (previous.xEnd * viewport.width);
            const alreadySpace = /\s$/.test(text) || /^\s/.test(segment.text);
            if (!alreadySpace && gapPoints > Math.max(1.4, Math.min(previous.fontSize, segment.fontSize) * 0.18)) text += ' ';
          }
          text += segment.text;
          previous = segment;
        }
        return {
          text: text.replace(/\s+/g, ' ').trim(),
          x: segments.length ? Math.min(...segments.map(segment => segment.x)) : 0,
          xEnd: segments.length ? Math.max(...segments.map(segment => segment.xEnd)) : 0,
          top: row.top,
          yNorm: row.yNorm,
          fontSize: row.fontSize,
          page: pageNumber,
          segments,
        };
      }).filter(row => row.text).sort((a, b) => a.top - b.top);
      const pageText = pageLines.map(line => line.text).join('\n');
      pageResults.push({ pageNumber, lines: pageLines, text: pageText,
        needsOcr: !pageText.trim() || pageText.trim().length < 150 || pageLines.length < 4 });
    }
    let ocrUsed = false;
    let ocrWarning = '';
    const pagesNeedingOcr = pageResults.filter(page => page.needsOcr);
    if (pagesNeedingOcr.length > 25) {
      await pdf.destroy();
      throw new Error('Il PDF contiene più di 25 pagine da riconoscere con OCR. Dividilo in file più piccoli.');
    }
    if (pagesNeedingOcr.length) {
      // PDF da scanner/fotocamera: OCR locale nel browser, con coordinate delle parole
      // per conservare la separazione sinistra/destra della testata del preventivo.
      let worker;
      try {
        worker = await createWorker('ita+eng', undefined, { logger: message => {
          if (message?.status === 'recognizing text') {
            onProgress(`Riconoscimento OCR pagina ${message.progress != null ? Math.round(message.progress * 100) + '%' : 'in corso'}…`);
          }
        } });
        await worker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '3' });
        for (const pageResult of pagesNeedingOcr) {
          const pageNumber = pageResult.pageNumber;
          onProgress(`Analisi OCR pagina ${pageNumber} di ${pdf.numPages}…`);
          const page = await pdf.getPage(pageNumber);
          const scale = 1.65;
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context) throw new Error('Il browser non permette di creare il canvas necessario al riconoscimento OCR.');
          await page.render({ canvasContext: context, viewport }).promise;
          const result = await worker.recognize(canvas);
          const lines = (result?.data?.lines || []).filter(line => line.text?.trim()).map(line => {
            const box = line.bbox || { x0: 0, y0: 0, x1: 0, y1: 0 };
            const segments = (line.words || []).filter(word => word.text?.trim()).map(word => {
              const wordBox = word.bbox || box;
              return {
                text: word.text.trim(),
                x: Math.max(0, Math.min(1, wordBox.x0 / Math.max(1, canvas.width))),
                xEnd: Math.max(0, Math.min(1, wordBox.x1 / Math.max(1, canvas.width))),
                fontSize: Math.max(1, (wordBox.y1 - wordBox.y0) / scale),
              };
            });
            return {
              text: line.text.trim(),
              x: Math.max(0, Math.min(1, box.x0 / Math.max(1, canvas.width))),
              xEnd: Math.max(0, Math.min(1, box.x1 / Math.max(1, canvas.width))),
              top: box.y0 / scale,
              yNorm: Math.max(0, Math.min(1, box.y0 / Math.max(1, canvas.height))),
              fontSize: Math.max(1, (box.y1 - box.y0) / scale),
              page: pageNumber,
              segments,
            };
          });
          const ocrText = lines.map(line => line.text).join('\n');
          const originalText = pageResult.text.trim();
          const useOcr = Boolean(ocrText.trim()) && (!originalText || originalText.length < 70 || ocrText.trim().length > originalText.length * 1.25);
          if (useOcr) {
            pageResult.text = ocrText;
            pageResult.lines = lines;
            ocrUsed = true;
          }
          canvas.width = 1; canvas.height = 1;
          context.clearRect(0, 0, 1, 1);
        }
      } catch (ocrError) {
        ocrWarning = `OCR non completato su una o più pagine: ${ocrError?.message || 'controlla la connessione e riprova.'}`;
        if (!pageResults.some(page => page.text.trim())) {
          throw new Error(`Il PDF sembra una scansione e il riconoscimento OCR non è riuscito. ${ocrWarning}`);
        }
      } finally {
        try { await worker?.terminate(); } catch {}
      }
    }
    const text = pageResults.map(page => page.text).join('\n');
    const layoutLines = pageResults.flatMap(page => page.lines);
    if (!text.trim()) throw new Error('Non è stato riconosciuto testo nel PDF. Prova un PDF con testo selezionabile o un DOCX.');
    return { text, layoutLines, format: 'pdf', ocrUsed, ocrWarning };
  }
  if (ext === 'docx') {
    const arrayBuffer = await file.arrayBuffer();
    const [result, htmlResult] = await Promise.all([
      mammoth.extractRawText({ arrayBuffer }),
      mammoth.convertToHtml({ arrayBuffer }),
    ]);
    if (!result.value.trim()) throw new Error('Il documento Word non contiene testo leggibile.');
    const layoutLines = wordHtmlToLayout(htmlResult.value);
    return { text: result.value, layoutLines, format: 'docx' };
  }
  if (ext === 'doc') {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const binary = new TextDecoder('windows-1252').decode(bytes);
    const utf16 = new TextDecoder('utf-16le').decode(bytes);
    const printable = (value) => value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '\n').replace(/[ ]{2,}/g, ' ').split('\n').map(line => line.trim()).filter(line => line.length > 3 && /[a-zà-ÿ]{3}/i.test(line)).join('\n');
    const extracted = [printable(utf16), printable(binary)].sort((a, b) => b.length - a.length)[0];
    if (extracted.length < 30) throw new Error('Questo DOC binario non è stato letto in modo affidabile. Aprilo in Word e salvalo come DOCX, quindi importalo di nuovo.');
    return { text: extracted, layoutLines: [], format: 'doc' };
  }
  if (ext === 'txt') return { text: await file.text(), layoutLines: [], format: 'txt' };
  throw new Error('Formato non supportato. Usa PDF, DOC, DOCX oppure TXT.');
}

export { extractDocumentText };
