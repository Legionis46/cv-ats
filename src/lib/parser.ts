/**
 * File text extraction — Buffer-based, works locally and on Vercel serverless.
 * Supports PDF (pdf-parse + FlateDecode/raw BT-ET fallback), DOCX (mammoth),
 * legacy DOC (binary fallback), and plain TXT.
 */
import zlib from 'zlib';

export function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.toLowerCase().slice(idx);
}

export function getMimeTypeForExtension(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.pdf':
    case 'pdf':
      return 'application/pdf';
    case '.docx':
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case '.doc':
    case 'doc':
      return 'application/msword';
    case '.txt':
    case 'txt':
      return 'text/plain; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<string> {
  const ext = getFileExtension(fileName);

  if (mimeType === 'application/pdf' || ext === '.pdf') {
    return extractFromPDF(buffer);
  }

  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === '.docx'
  ) {
    return extractFromDOCX(buffer);
  }

  if (mimeType === 'application/msword' || ext === '.doc') {
    return extractFromLegacyDOC(buffer);
  }

  if (mimeType === 'text/plain' || ext === '.txt') {
    const text = buffer.toString('utf-8').trim();
    if (!text) {
      throw new Error('Metin dosyası boş görünüyor.');
    }
    return text;
  }

  throw new Error('Desteklenmeyen dosya formatı. Sadece PDF, DOCX, DOC veya TXT yükleyin.');
}

async function extractFromPDF(buffer: Buffer): Promise<string> {
  // Strategy 1: Try pdf-parse/lib (avoids pdf-parse index.js self-test file read issue)
  try {
    const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
      buf: Buffer
    ) => Promise<{ text?: string }>;
    const data = await pdfParse(buffer);
    if (data?.text && data.text.trim().length > 10) {
      return data.text.trim();
    }
  } catch (err1) {
    console.warn('pdf-parse/lib failed:', err1 instanceof Error ? err1.message : err1);
  }

  // Strategy 2: Try main pdf-parse entry point
  try {
    const pdfParse = require('pdf-parse') as (buf: Buffer) => Promise<{ text?: string }>;
    const data = await pdfParse(buffer);
    if (data?.text && data.text.trim().length > 10) {
      return data.text.trim();
    }
  } catch (err2) {
    console.warn('pdf-parse main failed:', err2 instanceof Error ? err2.message : err2);
  }

  // Strategy 3: Raw & FlateDecode text extraction from PDF binary
  try {
    const rawText = extractRawTextFromPDF(buffer);
    if (rawText && rawText.trim().length > 10) {
      return rawText;
    }
  } catch (err3) {
    console.warn('Raw PDF extraction failed:', err3);
  }

  throw new Error(
    'PDF dosyası okunamadı. Lütfen metin tabanlı bir PDF veya DOCX dosyası yükleyin.'
  );
}

function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function extractTextFromPdfContentStream(content: string): string[] {
  const texts: string[] = [];
  const btEtRegex = /BT[\s\r\n]+([\s\S]*?)[\s\r\n]+ET/g;
  let match: RegExpExecArray | null;

  while ((match = btEtRegex.exec(content)) !== null) {
    const block = match[1];
    const lineParts: string[] = [];

    const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")/g;
    let tjMatch: RegExpExecArray | null;
    while ((tjMatch = tjRegex.exec(block)) !== null) {
      const cleaned = unescapePdfString(tjMatch[1]);
      if (cleaned.trim().length > 0) lineParts.push(cleaned);
    }

    const tjArrayRegex = /\[([^\]]*)\]\s*TJ/g;
    let arrMatch: RegExpExecArray | null;
    while ((arrMatch = tjArrayRegex.exec(block)) !== null) {
      const arrContent = arrMatch[1];
      const strRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let strMatch: RegExpExecArray | null;
      const joined: string[] = [];
      while ((strMatch = strRegex.exec(arrContent)) !== null) {
        const cleaned = unescapePdfString(strMatch[1]);
        if (cleaned.length > 0) joined.push(cleaned);
      }
      if (joined.length > 0) lineParts.push(joined.join(''));
    }

    if (lineParts.length > 0) {
      texts.push(lineParts.join(' '));
    }
  }

  return texts;
}

/**
 * Raw text extractor for PDFs — handles both uncompressed BT..ET blocks
 * and zlib FlateDecode compressed content streams.
 */
export function extractRawTextFromPDF(buffer: Buffer): string {
  const latin = buffer.toString('latin1');
  const collected: string[] = [];

  // 1. Direct uncompressed text streams
  collected.push(...extractTextFromPdfContentStream(latin));

  // 2. Decompress FlateDecode streams if present
  const streamToken = Buffer.from('stream');
  const endStreamToken = Buffer.from('endstream');
  let offset = 0;

  while (offset < buffer.length) {
    const startIdx = buffer.indexOf(streamToken, offset);
    if (startIdx === -1) break;

    let dataStart = startIdx + streamToken.length;
    if (buffer[dataStart] === 0x0d && buffer[dataStart + 1] === 0x0a) {
      dataStart += 2;
    } else if (buffer[dataStart] === 0x0a || buffer[dataStart] === 0x0d) {
      dataStart += 1;
    } else {
      offset = startIdx + streamToken.length;
      continue;
    }

    const endIdx = buffer.indexOf(endStreamToken, dataStart);
    if (endIdx === -1) break;

    const rawStream = buffer.subarray(dataStart, endIdx);
    // Trim trailing newline before endstream
    let trimmedEnd = rawStream.length;
    while (
      trimmedEnd > 0 &&
      (rawStream[trimmedEnd - 1] === 0x0a || rawStream[trimmedEnd - 1] === 0x0d)
    ) {
      trimmedEnd--;
    }

    const slice = rawStream.subarray(0, trimmedEnd);
    if (slice.length > 2 && slice.length < 5 * 1024 * 1024) {
      try {
        const inflated = zlib.inflateSync(slice).toString('latin1');
        collected.push(...extractTextFromPdfContentStream(inflated));
      } catch {
        // Not a zlib stream (e.g., image stream); ignore
      }
    }

    offset = endIdx + endStreamToken.length;
  }

  return collected
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

async function extractFromDOCX(buffer: Buffer): Promise<string> {
  try {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    if (result.value && result.value.trim().length > 0) {
      return result.value.trim();
    }
    throw new Error('DOCX dosyası boş görünüyor.');
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('boş')) throw error;
    console.error('mammoth error:', msg);
    throw new Error('DOCX dosyası işlenirken hata oluştu: ' + msg);
  }
}

/**
 * Legacy .doc files may either be renamed DOCX (zip) or binary Word 97-2003 OLE2 files.
 */
async function extractFromLegacyDOC(buffer: Buffer): Promise<string> {
  // Check PK zip signature (some .doc files are actually DOCX)
  if (buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
    return extractFromDOCX(buffer);
  }

  // Fallback binary text extraction (printable ASCII / Turkish UTF-16LE runs)
  const utf16 = buffer.toString('utf16le');
  const utf16Runs = utf16.match(/[\wğüşıöçĞÜŞİÖÇ@.+:/\-,()\s]{12,}/g) || [];
  const filteredUtf16 = utf16Runs
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => /[a-zA-ZğüşıöçĞÜŞİÖÇ]{3,}/.test(s) && !/^Microsoft|Word\.Document|Root Entry/i.test(s));

  if (filteredUtf16.join('\n').length > 30) {
    return filteredUtf16.join('\n').slice(0, 15000);
  }

  const ascii = buffer.toString('latin1');
  const asciiRuns = ascii.match(/[A-Za-z0-9@.+:/\-,() ]{12,}/g) || [];
  const filteredAscii = asciiRuns
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => /[A-Za-z]{3,}/.test(s) && !/^Microsoft|Word\.Document|Root Entry/i.test(s));

  if (filteredAscii.join('\n').length > 30) {
    return filteredAscii.join('\n').slice(0, 15000);
  }

  throw new Error('Eski .doc dosyası okunamadı. Lütfen DOCX veya PDF formatında kaydedip tekrar yükleyin.');
}

export function validateFileType(mimeType: string, fileName: string): boolean {
  const allowedMimes = [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'text/plain',
  ];
  const allowedExtensions = ['.pdf', '.docx', '.doc', '.txt'];
  const ext = getFileExtension(fileName);
  return allowedMimes.includes(mimeType) || allowedExtensions.includes(ext);
}
