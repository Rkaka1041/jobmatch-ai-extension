// ── JobMatch AI — Lightweight PDF Text Extractor ──────────────────────────
// No external dependencies. Handles text-layer PDFs.

function extractTextFromPDF(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  let raw = '';
  for (let i = 0; i < bytes.length; i++) raw += String.fromCharCode(bytes[i]);

  let text = extractBTET(raw);
  if (countWords(text) < 30) text = extractFromStreams(raw);
  if (countWords(text) < 30) text = extractHexStrings(raw);
  if (countWords(text) < 30) text = extractASCII(raw);

  return cleanText(text);
}

function extractBTET(raw) {
  let out = '';
  const btEt = /BT([\s\S]{1,2000}?)ET/g;
  let m;
  while ((m = btEt.exec(raw)) !== null) {
    out += parseTextBlock(m[1]) + '\n';
  }
  return out;
}

function parseTextBlock(block) {
  let line = '';
  const tj = /\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*Tj/g;
  let m;
  while ((m = tj.exec(block)) !== null) line += decodePDFStr(m[1]) + ' ';
  const tjArr = /\[([^\]]{1,500})\]\s*TJ/g;
  while ((m = tjArr.exec(block)) !== null) {
    const parts = /\(([^)\\]*(?:\\.[^)\\]*)*)\)/g;
    let p;
    while ((p = parts.exec(m[1])) !== null) line += decodePDFStr(p[1]);
    line += ' ';
  }
  return line.trim();
}

function extractFromStreams(raw) {
  let out = '';
  const streamRe = /stream\r?\n([\s\S]{10,5000}?)\r?\nendstream/g;
  let m;
  while ((m = streamRe.exec(raw)) !== null) {
    const s = m[1];
    if (/BT|Tj|TJ/.test(s)) out += extractBTET(s) + '\n';
  }
  return out;
}

function extractHexStrings(raw) {
  let out = '';
  const hexRe = /<([0-9a-fA-F]{4,})>/g;
  let m;
  while ((m = hexRe.exec(raw)) !== null) {
    const hex = m[1];
    if (hex.length % 2 !== 0) continue;
    let s = '';
    for (let i = 0; i < hex.length; i += 2) {
      const code = parseInt(hex.substr(i, 2), 16);
      if (code >= 32 && code <= 126) s += String.fromCharCode(code);
    }
    if (s.trim().length > 2) out += s + ' ';
  }
  return out;
}

function extractASCII(raw) {
  let out = '', run = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c >= 32 && c <= 126) { run += raw[i]; }
    else {
      if (run.trim().length > 4) out += run.trim() + (c === 10 ? '\n' : ' ');
      run = '';
    }
  }
  if (run.trim().length > 4) out += run.trim();
  return out;
}

function decodePDFStr(s) {
  return s
    .replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/\\\\/g, '\\')
    .replace(/\\(\d{3})/g, (_, oct) => { const c = parseInt(oct,8); return c>=32?String.fromCharCode(c):' '; });
}

function countWords(text) { return (text.match(/[a-zA-Z]{3,}/g)||[]).length; }

function cleanText(text) {
  return text
    .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
    .replace(/[ \t]{3,}/g, '  ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
}

if (typeof window !== 'undefined') window.extractTextFromPDF = extractTextFromPDF;
