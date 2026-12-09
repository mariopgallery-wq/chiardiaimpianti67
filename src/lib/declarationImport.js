import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { createWorker } from 'tesseract.js';
import { assertFileSize, FILE_LIMITS } from './security.js';

pdfjsLib.GlobalWorkerOptions.workerPort = new Worker(pdfWorkerUrl, { type: 'module' });
const rules = {
  client: [/(?:committente|cliente|intestatario)\s*[:\-]?\s*([^\n;]{3,100})/i],
  taxId: [/(?:codice\s*fiscale|c\.f\.?)\s*[:\-]?\s*([A-Z0-9]{11,16})/i],
  address: [/(?:ubicazione(?:\s*dell['’]impianto)?|indirizzo(?:\s*impianto)?)\s*[:\-]?\s*([^\n;]{5,140})/i],
  plant: [/(?:impianto|tipologia\s*impianto)\s*[:\-]?\s*([^\n;]{3,120})/i],
  docNo: [/(?:n(?:umero|°|º)?\s*(?:dichiarazione)?|protocollo)\s*[:n°º-]*\s*([A-Z0-9./_-]{2,30})/i],
};
const tidy = value => String(value || '').replace(/\s+/g,' ').trim();
async function readPdfText(file) {
  const pdf=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const pages=[];
  for(let i=1;i<=Math.min(pdf.numPages,8);i++){
    const page=await pdf.getPage(i), content=await page.getTextContent();
    pages.push(content.items.map(item=>item.str).join(' '));
  }
  return {pdf,pages};
}
async function recognizeImage(image) {
  const worker=await createWorker('ita');
  try { const result=await worker.recognize(image); return result.data.text || ''; }
  finally { await worker.terminate(); }
}
export async function recognizeDeclarationFile(file, onProgress=()=>{}) {
  if(!file) throw new Error('Seleziona un documento.');
  assertFileSize(file,FILE_LIMITS.quoteDocumentBytes,'Dichiarazione da importare');
  const ext=(file.name.split('.').pop()||'').toLowerCase();
  let text='';
  if(ext==='pdf'){
    const {pdf,pages}=await readPdfText(file);
    text=pages.join('\n');
    if(text.trim().length<30){
      const worker=await createWorker('ita');
      try{
        const results=[];
        for(let i=1;i<=Math.min(pdf.numPages,6);i++){
          const page=await pdf.getPage(i), viewport=page.getViewport({scale:1.6});
          const canvas=document.createElement('canvas');
          canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
          await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
          results.push((await worker.recognize(canvas)).data.text||'');
          onProgress(`Riconoscimento OCR pagina ${i}/${Math.min(pdf.numPages,6)}`);
        }
        text=results.join('\n');
      } finally { await worker.terminate(); }
    }
  } else if(['png','jpg','jpeg','webp','tif','tiff'].includes(ext)) text=await recognizeImage(file);
  else throw new Error('Formato non supportato: usa PDF, PNG, JPG o WebP.');
  const fields={};
  for(const [key,patterns] of Object.entries(rules)){
    fields[key]='';
    for(const pattern of patterns){const match=text.match(pattern);if(match?.[1]){fields[key]=tidy(match[1]);break;}}
  }
  const family=/(f[\s-]?gas|fluorurati|refrigerante)/i.test(text)?'fgas':
    /(dichiarazione\s+di\s+conformit|d\.m\.\s*37\/2008)/i.test(text)?'dico':'unknown';
  const missing=['client','address','plant'].filter(key=>!fields[key]);
  return {fields,family,missing,text:text.slice(0,20000),fileName:file.name};
}
