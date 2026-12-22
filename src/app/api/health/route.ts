import { NextResponse } from 'next/server';
import { getSystemInfo } from '@/lib/db';

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    system: getSystemInfo(),
    timestamp: new Date().toISOString(),
  });
}
