import { NextRequest, NextResponse } from 'next/server';
import { queryCandidates } from '@/lib/db';
import { candidatesToCSV } from '@/lib/utils';
import { parseFilterSearchParams } from '@/lib/validation';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const filters = parseFilterSearchParams(searchParams);
    const candidates = await queryCandidates(filters);
    const csv = candidatesToCSV(candidates);
    const today = new Date().toISOString().slice(0, 10);

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="talentpool-adaylar-${today}.csv"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Error exporting CSV:', error);
    return NextResponse.json({ error: 'CSV dışa aktarılamadı.' }, { status: 500 });
  }
}
