import { NextRequest, NextResponse } from 'next/server';
import { createCandidate, findCandidateByEmail } from '@/lib/db';
import { extractTextFromBuffer, validateFileType } from '@/lib/parser';
import { parseCV } from '@/lib/llm';
import { saveUploadedFile } from '@/lib/storage';
import { ParsedCV } from '@/types';

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let step = 'init';
  try {
    step = 'formData';
    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json(
        { error: 'Dosya bulunamadı. Lütfen bir CV dosyası yükleyin.' },
        { status: 400 }
      );
    }

    if (!validateFileType(file.type, file.name)) {
      return NextResponse.json(
        { error: 'Geçersiz dosya formatı. Sadece PDF, DOCX, DOC veya TXT kabul edilir.' },
        { status: 400 }
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'Dosya çok büyük. Maksimum 10MB.' },
        { status: 400 }
      );
    }

    step = 'readBuffer';
    const fileBytes = await file.arrayBuffer();
    const buffer = Buffer.from(fileBytes);

    if (buffer.length === 0) {
      return NextResponse.json(
        { error: 'Dosya boş. Lütfen geçerli bir dosya seçin.' },
        { status: 400 }
      );
    }

    step = 'extractText';
    let text = '';
    let extractionFailed = false;
    try {
      text = await extractTextFromBuffer(buffer, file.name, file.type);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Bilinmeyen hata';
      console.warn(`Text extraction warning (continuing anyway): ${msg}`);
      extractionFailed = true;
    }

    step = 'parseCV';
    let parsed: ParsedCV | null = null;
    if (text && text.trim().length > 10) {
      try {
        parsed = await parseCV(text);
      } catch (e) {
        console.error('parseCV error:', e);
        parsed = null;
      }
    }

    const baseFileName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
    const candidateName =
      parsed?.name && parsed.name !== 'İsim Bulunamadı'
        ? parsed.name
        : baseFileName || 'İsimsiz Aday';

    // Check for potential duplicate by email before saving
    const duplicate = parsed?.email ? await findCandidateByEmail(parsed.email) : null;

    step = 'storeFile';
    const storedFilePath = await saveUploadedFile(buffer, file.name, file.type);

    step = 'saveDB';
    const candidate = await createCandidate({
      name: candidateName,
      email: parsed?.email || null,
      phone: parsed?.phone || null,
      location: parsed?.location || null,
      university: parsed?.university || null,
      department: parsed?.department || null,
      graduation_year: parsed?.graduation_year || null,
      skills: parsed?.skills || [],
      experience_years: parsed?.experience_years || 0,
      last_position: parsed?.last_position || null,
      last_company: parsed?.last_company || null,
      languages: parsed?.languages || [],
      summary: extractionFailed
        ? 'Dosya içeriği otomatik okunamadı. Detayları profil düzenleme alanından manuel olarak güncelleyebilirsiniz.'
        : parsed?.summary || null,
      status: 'Yeni',
      rating: null,
      linkedin_url: parsed?.linkedin_url || null,
      portfolio_url: parsed?.portfolio_url || null,
      raw_text: text ? text.slice(0, 25000) : null,
      file_path: storedFilePath,
      file_name: file.name,
    });

    const message = extractionFailed
      ? 'CV dosyası kaydedildi (içerik otomatik okunamadı, profili düzenleyebilirsiniz).'
      : duplicate
        ? `CV yüklendi (Not: ${duplicate.email} e-postasıyla kayıtlı "${duplicate.name}" adayı zaten mevcut).`
        : 'CV başarıyla yüklendi ve analiz edildi.';

    return NextResponse.json({
      success: true,
      message,
      candidate,
      extractionFailed,
      duplicateOf: duplicate ? { id: duplicate.id, name: duplicate.name } : null,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`Upload error at [${step}]:`, msg);
    return NextResponse.json(
      { error: `Yükleme hatası (${step}): ${msg}` },
      { status: 500 }
    );
  }
}
