import { NextRequest, NextResponse } from 'next/server';
import {
  deleteCandidate,
  getCandidateById,
  getNotesByCandidate,
  updateCandidate,
} from '@/lib/db';
import { deleteStoredFile } from '@/lib/storage';
import { parsePositiveIntId } from '@/lib/utils';
import { validateCandidateUpdate } from '@/lib/validation';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const candidateId = parsePositiveIntId(id);
    if (!candidateId) {
      return NextResponse.json({ error: 'Geçersiz aday ID.' }, { status: 400 });
    }

    const candidate = await getCandidateById(candidateId);
    if (!candidate) {
      return NextResponse.json({ error: 'Aday bulunamadı.' }, { status: 404 });
    }

    const notes = await getNotesByCandidate(candidateId);
    return NextResponse.json({ candidate, notes });
  } catch (error) {
    console.error('Error in candidate GET:', error);
    return NextResponse.json({ error: 'Aday yüklenemedi.' }, { status: 500 });
  }
}

async function handleUpdate(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const candidateId = parsePositiveIntId(id);
  if (!candidateId) {
    return NextResponse.json({ error: 'Geçersiz aday ID.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz JSON formatı.' }, { status: 400 });
  }

  const validation = validateCandidateUpdate(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  try {
    const candidate = await updateCandidate(candidateId, validation.data);
    if (!candidate) {
      return NextResponse.json({ error: 'Aday bulunamadı.' }, { status: 404 });
    }
    return NextResponse.json({ candidate });
  } catch (error) {
    console.error('Error in candidate update:', error);
    return NextResponse.json({ error: 'Aday güncellenemedi.' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  return handleUpdate(request, ctx);
}

export async function PATCH(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  return handleUpdate(request, ctx);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const candidateId = parsePositiveIntId(id);
    if (!candidateId) {
      return NextResponse.json({ error: 'Geçersiz aday ID.' }, { status: 400 });
    }

    const candidate = await getCandidateById(candidateId);
    if (!candidate) {
      return NextResponse.json({ error: 'Aday bulunamadı.' }, { status: 404 });
    }

    await deleteStoredFile(candidate.file_path);
    await deleteCandidate(candidateId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in candidate DELETE:', error);
    return NextResponse.json({ error: 'Aday silinemedi.' }, { status: 500 });
  }
}
