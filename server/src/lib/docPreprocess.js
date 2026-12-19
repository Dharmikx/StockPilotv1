import crypto from 'node:crypto';
import { getDocumentProxy, inspectPages, extractTextItems, extractText } from 'unpdf';

export function computeFileHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function verifyFileSignature(buffer, declaredMime = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return { ok: false, detectedMime: '', reason: 'Uploaded file is empty or corrupted.' };
  }

  const headAscii = buffer.subarray(0, 8).toString('ascii');
  if (headAscii.startsWith('%PDF-')) {
    return { ok: true, detectedMime: 'application/pdf', reason: '' };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ok: true, detectedMime: 'image/jpeg', reason: '' };
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ok: true, detectedMime: 'image/png', reason: '' };
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ok: true, detectedMime: 'image/webp', reason: '' };
  }

  return {
    ok: false,
    detectedMime: declaredMime || '',
    reason: 'Invalid or tampered file signature. Upload a genuine PDF, JPG, PNG, or WEBP file.',
  };
}

export function sanitizeUntrustedText(text = '', maxLen = 28000) {
  return String(text || '')
    .replace(/\u0000/g, '')
    .replace(/[\r\t]+/g, ' ')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
    .slice(0, maxLen);
}

/**
 * Groups positioned PDF text items into reading-order lines while preserving
 * horizontal column breaks (` | `) so Tally/ERP invoice tables stay aligned.
 */
export function reconstructPageLines(items = []) {
  if (!Array.isArray(items) || !items.length) return '';

  const clean = items.filter((it) => String(it?.str || '').trim().length > 0);
  if (!clean.length) return '';

  // Sort top-to-bottom (higher Y first in PDF coordinates), then left-to-right
  clean.sort((a, b) => {
    const dy = (b.y || 0) - (a.y || 0);
    if (Math.abs(dy) > 3.5) return dy;
    return (a.x || 0) - (b.x || 0);
  });

  const rows = [];
  for (const item of clean) {
    const y = Number(item.y || 0);
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow.y - y) <= 3.5) {
      lastRow.items.push(item);
    } else {
      rows.push({ y, items: [item] });
    }
  }

  return rows
    .map((row) => {
      row.items.sort((a, b) => (a.x || 0) - (b.x || 0));
      let out = '';
      let prevEnd = null;
      for (const it of row.items) {
        const s = String(it.str || '').trim();
        if (!s) continue;
        const x = Number(it.x || 0);
        const w = Number(it.width || 0);
        if (prevEnd !== null) {
          const gap = x - prevEnd;
          out += gap > 14 ? ' | ' : gap > 2 ? ' ' : '';
        }
        out += s;
        prevEnd = x + w;
      }
      return out.trim();
    })
    .filter(Boolean)
    .join('\n');
}

export async function preprocessDocument({ buffer, mimeType, maxPages = 25 }) {
  const sig = verifyFileSignature(buffer, mimeType);
  if (!sig.ok) {
    const err = new Error(sig.reason);
    err.status = 400;
    throw err;
  }

  const effectiveMime = sig.detectedMime || mimeType;
  if (effectiveMime !== 'application/pdf') {
    return {
      kind: 'image',
      mimeType: effectiveMime,
      pageCount: 1,
      scannedPages: 1,
      digitalPages: 0,
      nativeText: '',
      nativeTextChars: 0,
      requiresVision: true,
      extractedWith: 'vision_image',
    };
  }

  let pdf = null;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer));
    const totalPages = Number(pdf.numPages || 1);
    if (totalPages > maxPages) {
      const err = new Error(`PDF has ${totalPages} pages, which exceeds the ${maxPages}-page limit.`);
      err.status = 400;
      throw err;
    }

    const [inspection, structured] = await Promise.all([
      inspectPages(pdf).catch(() => ({ totalPages, pages: [] })),
      extractTextItems(pdf).catch(() => null),
    ]);

    let pageTexts = [];
    if (structured?.items?.length) {
      pageTexts = structured.items.map((items, idx) => {
        const body = reconstructPageLines(items);
        return body ? `--- PAGE ${idx + 1} ---\n${body}` : '';
      });
    } else {
      const fallback = await extractText(pdf, { mergePages: false }).catch(() => ({ text: [] }));
      pageTexts = (fallback.text || []).map((t, idx) => (t?.trim() ? `--- PAGE ${idx + 1} ---\n${t.trim()}` : ''));
    }

    const combinedText = sanitizeUntrustedText(pageTexts.filter(Boolean).join('\n\n'));
    const alnumChars = combinedText.replace(/[^a-zA-Z0-9]/g, '').length;
    const pages = inspection?.pages || [];
    const scannedPages = pages.filter((p) => (p.textLength || 0) < 60 && (p.imageCount || 0) > 0).length;
    const digitalPages = Math.max(0, totalPages - scannedPages);

    const isDigitalTextReady = alnumChars >= 100 && scannedPages === 0;

    return {
      kind: isDigitalTextReady ? 'pdf_text' : 'pdf_scanned',
      mimeType: 'application/pdf',
      pageCount: totalPages,
      scannedPages,
      digitalPages,
      nativeText: combinedText,
      nativeTextChars: alnumChars,
      requiresVision: !isDigitalTextReady,
      extractedWith: isDigitalTextReady ? 'unpdf_text_layer' : 'vision_pdf_ocr',
    };
  } catch (err) {
    if (err.status) throw err;
    // If PDF parsing itself fails (e.g. non-standard PDF), fall back cleanly to vision PDF OCR
    return {
      kind: 'pdf_scanned',
      mimeType: 'application/pdf',
      pageCount: 1,
      scannedPages: 1,
      digitalPages: 0,
      nativeText: '',
      nativeTextChars: 0,
      requiresVision: true,
      extractedWith: 'vision_pdf_fallback',
    };
  } finally {
    try {
      await pdf?.destroy?.();
    } catch {
      // ignore
    }
  }
}
