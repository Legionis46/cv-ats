import { NextRequest, NextResponse } from 'next/server';
import {
  bulkDeleteCandidates,
  bulkUpdateCandidateStatus,
  createCandidate,
  findCandidateByEmail,
  getSystemInfo,
  queryCandidatesWithStats,
} from '@/lib/db';
import { deleteStoredFile } from '@/lib/storage';
import { isValidStatus, parsePositiveIntId } from '@/lib/utils';
import { parseFilterSearchParams, validateCandidateCreate } from '@/lib/validation';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const filters = parseFilterSearchParams(searchParams);
    const { candidates, stats, totalCount } = await queryCandidatesWithStats(filters);
    return NextResponse.json({
      candidates,
      stats,
      totalCount,
      storage: getSystemInfo().storage,
    });
  } catch (error) {
    console.error('Error in candidates GET:', error);
    return NextResponse.json({ error: 'Adaylar yüklenemedi.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz JSON formatı.' }, { status: 400 });
  }

  const validation = validateCandidateCreate(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  try {
    const duplicate = validation.data.email
      ? await findCandidateByEmail(validation.data.email)
      : null;

    const candidate = await createCandidate(validation.data);
    return NextResponse.json(
      {
        success: true,
        candidate,
        duplicateOf: duplicate ? { id: duplicate.id, name: duplicate.name } : null,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error in candidates POST:', error);
    return NextResponse.json({ error: 'Aday oluşturulamadı.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz JSON formatı.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  const rawIds = Array.isArray(payload.ids) ? payload.ids : [];
  const ids = rawIds
    .map((x) => parsePositiveIntId(x as string | number))
    .filter((x): x is number => x !== null);

  if (ids.length === 0) {
    return NextResponse.json({ error: 'En az bir geçerli aday ID gerekli.' }, { status: 400 });
  }

  try {
    if (payload.action === 'update_status') {
      if (!isValidStatus(payload.status)) {
        return NextResponse.json({ error: 'Geçersiz durum.' }, { status: 400 });
      }
      const updatedCount = await bulkUpdateCandidateStatus(ids, payload.status);
      return NextResponse.json({ success: true, updatedCount });
    }

    if (payload.action === 'delete') {
      const deleted = await bulkDeleteCandidates(ids);
      await Promise.all(deleted.map((c) => deleteStoredFile(c.file_path)));
      return NextResponse.json({ success: true, deletedCount: deleted.length });
    }

    return NextResponse.json({ error: 'Geçersiz toplu işlem.' }, { status: 400 });
  } catch (error) {
    console.error('Error in candidates PATCH:', error);
    return NextResponse.json({ error: 'Toplu işlem başarısız.' }, { status: 500 });
  }
}
