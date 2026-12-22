import { NextRequest, NextResponse } from 'next/server';
import { deleteNote, updateNote } from '@/lib/db';
import { parsePositiveIntId } from '@/lib/utils';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const noteId = parsePositiveIntId(id);
  if (!noteId) {
    return NextResponse.json({ error: 'Geçersiz not ID.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz JSON formatı.' }, { status: 400 });
  }

  const content = typeof (body as Record<string, unknown>)?.content === 'string'
    ? ((body as Record<string, unknown>).content as string).trim()
    : '';

  if (!content) {
    return NextResponse.json({ error: 'İçerik boş olamaz.' }, { status: 400 });
  }

  if (content.length > 5000) {
    return NextResponse.json({ error: 'Not içeriği en fazla 5000 karakter olabilir.' }, { status: 400 });
  }

  try {
    const note = await updateNote(noteId, content);
    if (!note) return NextResponse.json({ error: 'Not bulunamadı.' }, { status: 404 });
    return NextResponse.json({ success: true, note });
  } catch (error) {
    console.error('Error updating note:', error);
    return NextResponse.json({ error: 'Not güncellenemedi.' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const noteId = parsePositiveIntId(id);
  if (!noteId) {
    return NextResponse.json({ error: 'Geçersiz not ID.' }, { status: 400 });
  }

  try {
    const ok = await deleteNote(noteId);
    if (!ok) return NextResponse.json({ error: 'Not bulunamadı.' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting note:', error);
    return NextResponse.json({ error: 'Not silinemedi.' }, { status: 500 });
  }
}
