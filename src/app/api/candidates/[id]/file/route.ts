import { NextRequest, NextResponse } from 'next/server';
import { getCandidateById } from '@/lib/db';
import { getFileExtension, getMimeTypeForExtension } from '@/lib/parser';
import { readStoredLocalFile } from '@/lib/storage';
import { buildContentDisposition, parsePositiveIntId } from '@/lib/utils';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const candidateId = parsePositiveIntId(id);
    if (!candidateId) {
      return NextResponse.json({ error: 'Geçersiz aday ID.' }, { status: 400 });
    }

    const candidate = await getCandidateById(candidateId);
    if (!candidate?.file_path) {
      return NextResponse.json({ error: 'Dosya bulunamadı.' }, { status: 404 });
    }

    const inline = request.nextUrl.searchParams.get('inline') === '1';

    if (candidate.file_path.startsWith('http://') || candidate.file_path.startsWith('https://')) {
      return NextResponse.redirect(candidate.file_path);
    }

    const buffer = readStoredLocalFile(candidate.file_path);
    if (!buffer) {
      return NextResponse.json(
        { error: 'CV dosyası sunucuda bulunamadı (geçici depolama temizlenmiş olabilir).' },
        { status: 404 }
      );
    }

    const ext = getFileExtension(candidate.file_path) || '.pdf';
    const contentType = getMimeTypeForExtension(ext);
    const downloadName = candidate.file_name || `cv${ext}`;

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': buildContentDisposition(downloadName, inline),
        'Content-Length': buffer.length.toString(),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (error) {
    console.error('Error serving file:', error);
    return NextResponse.json({ error: 'Dosya indirilemedi.' }, { status: 500 });
  }
}
