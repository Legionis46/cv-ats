import zlib from 'zlib';
import { describe, expect, it } from 'vitest';
import {
  extractRawTextFromPDF,
  extractTextFromBuffer,
  getMimeTypeForExtension,
  validateFileType,
} from '@/lib/parser';

describe('parser', () => {
  it('validates supported CV file types and rejects unsupported ones', () => {
    expect(validateFileType('application/pdf', 'cv.pdf')).toBe(true);
    expect(validateFileType('', 'cv.docx')).toBe(true);
    expect(validateFileType('', 'cv.doc')).toBe(true);
    expect(validateFileType('text/plain', 'cv.txt')).toBe(true);
    expect(validateFileType('image/png', 'photo.png')).toBe(false);
    expect(validateFileType('application/zip', 'archive.zip')).toBe(false);
  });

  it('maps extensions to accurate MIME types', () => {
    expect(getMimeTypeForExtension('.pdf')).toBe('application/pdf');
    expect(getMimeTypeForExtension('.doc')).toBe('application/msword');
    expect(getMimeTypeForExtension('.docx')).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    expect(getMimeTypeForExtension('.txt')).toBe('text/plain; charset=utf-8');
  });

  it('extracts text from plain text buffers', async () => {
    const text = await extractTextFromBuffer(
      Buffer.from('Selin Arslan\nselin@example.com\nReact Developer', 'utf-8'),
      'selin.txt',
      'text/plain'
    );
    expect(text).toContain('Selin Arslan');
  });

  it('extracts text from both uncompressed and FlateDecode-compressed PDF streams', () => {
    const uncompressed = Buffer.from(
      '%PDF-1.4\nBT /F1 12 Tf (Can Kaya - Frontend Developer) Tj ET\n%%EOF',
      'latin1'
    );
    expect(extractRawTextFromPDF(uncompressed)).toContain('Can Kaya - Frontend Developer');

    const streamContent = 'BT /F1 12 Tf [(Deniz ) 10 (Aydin - Backend Engineer)] TJ ET';
    const deflated = zlib.deflateSync(Buffer.from(streamContent, 'latin1'));
    const compressedPdf = Buffer.concat([
      Buffer.from('%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode >>\nstream\n', 'latin1'),
      deflated,
      Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
    ]);
    expect(extractRawTextFromPDF(compressedPdf)).toContain('Deniz Aydin - Backend Engineer');
  });
});
