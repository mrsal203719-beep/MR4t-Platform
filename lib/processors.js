'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
const QRCode = require('qrcode');
const JSZip = require('jszip');
let pdfjsPromise = null;
const config = require('./config');

const ARABIC_FONT = path.join(config.ROOT, 'assets', 'fonts', 'NotoSansArabic.ttf');
let cachedFontBytes = null;

function getFontBytes() {
  if (cachedFontBytes) return cachedFontBytes;
  try { cachedFontBytes = fs.readFileSync(ARABIC_FONT); } catch { cachedFontBytes = null; }
  return cachedFontBytes;
}

function xmlEscape(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
}
function xmlDecode(s) {
  return s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (m, e) => {
    if (e === 'amp') return '&';
    if (e === 'lt') return '<';
    if (e === 'gt') return '>';
    if (e === 'quot') return '"';
    if (e === 'apos') return "'";
    if (e.startsWith('#x')) return String.fromCodePoint(parseInt(e.slice(2), 16));
    return String.fromCodePoint(parseInt(e.slice(1), 10));
  }).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function extractDocxParagraphs(buffer) {
  return JSZip.loadAsync(buffer).then(async (zip) => {
    const file = zip.file('word/document.xml');
    if (!file) throw new Error('invalid_docx');
    const xml = await file.async('string');
    const paragraphs = xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
    return paragraphs.map((p) => {
      const texts = p.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [];
      return texts.map((t) => xmlDecode(t.replace(/^<w:t[^>]*>/, '').replace(/<\/w:t>$/, ''))).join('');
    }).filter((line) => line.trim().length > 0);
  });
}

function makeDocx(text) {
  const zip = new JSZip();
  const paragraphs = String(text).replace(/\r\n/g, '\n').split('\n');
  const body = paragraphs.map((line) =>
    `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r></w:p>`).join('');
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>');
  zip.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    body + '<w:sectPr/></w:body></w:document>');
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function getPdfFont(doc) {
  const bytes = getFontBytes();
  if (bytes) {
    doc.registerFontkit(fontkit);
    return doc.embedFont(bytes, { subset: true });
  }
  return doc.embedFont(StandardFonts.Helvetica);
}

function wrapText(text, font, fontSize, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word.length * fontSize > maxWidth ? word.slice(0, 40) : word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

async function extractPdfText(buffer) {
  if (!pdfjsPromise) pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfjs = await pdfjsPromise;
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: false, disableFontFace: true, verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
    }
  } finally {
    await doc.destroy();
  }
  return pages.join('\n\n');
}

async function pdfToWord(buffer) {
  const text = await extractPdfText(buffer);
  const docx = await makeDocx(text || '');
  return { data: docx, mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' };
}

async function wordToPdf(buffer) {
  const paragraphs = await extractDocxParagraphs(buffer);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await getPdfFont(doc);
  const fontSize = 12, margin = 48, lineHeight = 20;
  let page = doc.addPage([595, 842]);
  let y = 842 - margin;
  for (const paragraph of paragraphs) {
    for (const line of wrapText(paragraph, font, fontSize, 595 - margin * 2)) {
      if (y < margin + lineHeight) {
        page = doc.addPage([595, 842]);
        y = 842 - margin;
      }
      page.drawText(line, { x: margin, y, size: fontSize, font });
      y -= lineHeight;
    }
    y -= 6;
  }
  const bytes = await doc.save();
  return { data: Buffer.from(bytes), mime: 'application/pdf', ext: 'pdf' };
}

function parsePageRanges(spec, total) {
  const pages = new Set();
  for (const token of String(spec || '1').split(',')) {
    const part = token.trim();
    if (!part) continue;
    if (/^\d+-\d+$/.test(part)) {
      const [a, b] = part.split('-').map(Number);
      if (a < 1 || b < a || b > total) throw new Error('invalid_page_range');
      for (let i = a; i <= b; i++) pages.add(i - 1);
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n < 1 || n > total) throw new Error('invalid_page_range');
      pages.add(n - 1);
    } else throw new Error('invalid_page_range');
  }
  return [...pages].sort((a, b) => a - b);
}

async function mergePdfs(buffers) {
  if (!Array.isArray(buffers) || buffers.length < 2 || buffers.length > 12) throw new Error('invalid_pdf_count');
  const out = await PDFDocument.create();
  for (const buf of buffers) {
    const src = await PDFDocument.load(buf);
    const copied = await out.copyPages(src, src.getPageIndices());
    copied.forEach((p) => out.addPage(p));
  }
  return { data: Buffer.from(await out.save()), mime: 'application/pdf', ext: 'pdf' };
}

async function splitPdf(buffer, range) {
  const src = await PDFDocument.load(buffer);
  const indices = parsePageRanges(range, src.getPageCount());
  const out = await PDFDocument.create();
  for (const idx of indices) {
    const [page] = await out.copyPages(src, [idx]);
    out.addPage(page);
  }
  return { data: Buffer.from(await out.save()), mime: 'application/pdf', ext: 'pdf' };
}

async function compressFiles(files) {
  if (!Array.isArray(files) || !files.length || files.length > 20) throw new Error('invalid_file_count');
  const zip = new JSZip();
  for (const f of files) {
    const safeName = String(f.name || 'file').replace(/[\\/\x00-\x1f]/g, '_').slice(0, 120);
    zip.file(safeName, f.buffer, { compression: 'DEFLATE', compressionOptions: { level: 9 } });
  }
  return { data: await zip.generateAsync({ type: 'nodebuffer' }), mime: 'application/zip', ext: 'zip' };
}

async function makeQrCode(text, format = 'png') {
  if (format === 'svg') {
    return { data: Buffer.from(await QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 })), mime: 'image/svg+xml', ext: 'svg' };
  }
  return { data: await QRCode.toBuffer(text, { type: 'png', errorCorrectionLevel: 'M', width: 512, margin: 2 }), mime: 'image/png', ext: 'png' };
}

// CODE128-B barcode generator (SVG)
const CODE128_PATTERNS = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212',
  '112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131',
  '311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321',
  '112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121',
  '313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114',
  '122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212',
  '124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113',
  '114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'
];

function makeBarcode(text) {
  const value = String(text || '').slice(0, 40);
  if (!/^[\x20-\x7E]+$/.test(value)) throw new Error('invalid_barcode_text');
  const codes = [104]; // START B
  let checksum = 104;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i) - 32;
    codes.push(code);
    checksum += code * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // STOP
  let x = 10;
  const rects = [];
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let i = 0; i < pattern.length; i += 2) {
      const width = Number(pattern[i]);
      if (i % 4 === 0) rects.push(`<rect x="${x}" y="8" width="${width}" height="64"/>`);
      x += width;
    }
  }
  const width = x + 10;
  const svg = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="96" viewBox="0 0 ${width} 96">` +
    `<rect width="100%" height="100%" fill="#ffffff"/><g fill="#000000">${rects.join('')}</g>` +
    `<text x="${width / 2}" y="90" text-anchor="middle" font-family="monospace" font-size="12" fill="#000000">${xmlEscape(value)}</text></svg>`;
  return { data: Buffer.from(svg), mime: 'image/svg+xml', ext: 'svg' };
}

module.exports = {
  pdfToWord, wordToPdf, mergePdfs, splitPdf, compressFiles, makeQrCode, makeBarcode, parsePageRanges,
};
