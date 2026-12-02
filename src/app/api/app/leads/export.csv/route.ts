import { type NextRequest } from 'next/server';
import { handleGetLeadsExportCsv } from '@/lib/csv/export-route-deps';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return handleGetLeadsExportCsv(request, '/api/app/leads/export.csv');
}
