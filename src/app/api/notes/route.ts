import { NextRequest, NextResponse } from 'next/server';
import { createNote, getCandidateById, getNotesByCandidate } from '@/lib/db';
import { parsePositiveIntId } from '@/lib/utils';

export async function GET(request: NextRequest) {
  try {
    const rawId = request.nextUrl.searchParams.get('candidate_id');
    const candidateId = parsePositiveIntId(rawId);
    if (!candidateId) {
      return NextResponse.json({ error: 'Geçerli bir candidate_id gerekli.' }, { status: 400 });
    }

    const notes = await getNotesByCandidate(candidateId);
    return NextResponse.json({ notes });
  } catch (error) {
    console.error('Error listing notes:', error);
    return NextResponse.json({ error: 'Notlar yüklenemedi.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz JSON formatı.' }, { status: 400 });
  }

  const raw = (body || {}) as Record<string, unknown>;
  const candidateId = parsePositiveIntId(raw.candidate_id as string | number);
  const content = typeof raw.content === 'string' ? raw.content.trim() : '';

  if (!candidateId || !content) {
    return NextResponse.json({ error: 'Geçerli candidate_id ve not içeriği zorunlu.' }, { status: 400 });
  }

  if (content.length > 5000) {
    return NextResponse.json({ error: 'Not içeriği en fazla 5000 karakter olabilir.' }, { status: 400 });
  }

  try {
    const candidate = await getCandidateById(candidateId);
    if (!candidate) {
      return NextResponse.json({ error: 'Aday bulunamadı.' }, { status: 404 });
    }

    const note = await createNote(candidateId, content);
    return NextResponse.json({ success: true, note }, { status: 201 });
  } catch (error) {
    console.error('Error creating note:', error);
    return NextResponse.json({ error: 'Not eklenemedi.' }, { status: 500 });
  }
}
