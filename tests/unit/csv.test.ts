import { describe, expect, it } from 'vitest';
import {
  neutralizeCsvExportCell,
  neutralizeFormulaText,
  sanitizeCsvFileName,
  serializeErrorReportCsv,
} from '@/lib/csv/formula';
import {
  buildLeadExportFilename,
  getLeadExportHeaderLine,
  LEAD_EXPORT_HEADERS,
  serializeLeadExportRow,
} from '@/lib/csv/export';

describe('CSV export serialization & formula injection neutralization', () => {
  it('prefixes =, +, -, @, tab, and CR payloads with a single quote', () => {
    expect(neutralizeFormulaText("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
    expect(neutralizeFormulaText('+SUM(A1:A2) DHA plot')).toBe("'+SUM(A1:A2) DHA plot");
    expect(neutralizeFormulaText('\t@evil')).toBe("'@evil");
    expect(neutralizeFormulaText('   -1+1')).toBe("'-1+1");
    expect(neutralizeFormulaText('Normal inquiry text')).toBe('Normal inquiry text');

    expect(sanitizeCsvFileName('../dir/=cmd.csv')).toBe("'=cmd.csv");
    expect(neutralizeCsvExportCell('=1+1')).toBe("'=1+1");
    expect(neutralizeCsvExportCell('+923001234567')).toBe("'+923001234567");
    expect(neutralizeCsvExportCell(null)).toBe('');
  });

  it('serializes live LeadExportRow columns, quotes special characters, and builds tenant filenames', () => {
    const header = getLeadExportHeaderLine();
    expect(header.endsWith('\r\n')).toBe(true);
    expect(LEAD_EXPORT_HEADERS).toEqual([
      'id',
      'created_at',
      'name',
      'email',
      'phone',
      'status',
      'source',
      'priority',
      'possible_duplicate',
      'over_quota',
      'consent_at',
      'replied_at',
      'last_contacted_at',
      'closed_at',
      'archived_at',
      'followup_count',
      'inquiry',
    ]);

    const line = serializeLeadExportRow({
      id: 'lead-1',
      created_at: '2026-11-21T10:00:00.000Z',
      name: '=cmd|"/c calc"!A0',
      email: 'ali@example.pk',
      phone: '+923001234567',
      status: 'new',
      source: 'web_form',
      priority: 'high',
      consent_at: '2026-11-21T10:00:00.000Z',
      replied_at: null,
      last_contacted_at: null,
      closed_at: null,
      archived_at: null,
      followup_count: 1,
      metadata: { possible_duplicate: true, over_quota: false },
      inquiry: '-2+3, interested in "DHA Phase 6"',
    });

    expect(line).toContain('"\'=cmd|""/c calc""!A0"');
    expect(line).toContain("'+923001234567");
    expect(line).toContain(',true,false,');
    expect(line).toContain('"\'-2+3, interested in ""DHA Phase 6"""');

    expect(buildLeadExportFilename('Lahore Estates!', new Date('2026-11-26T00:00:00.000Z'))).toBe(
      'smartlead-leads-lahore-estates--2026-11-26.csv'
    );

    const errorCsv = serializeErrorReportCsv([
      { rowNumber: 4, errorCode: 'INVALID_EMAIL' },
      { rowNumber: 5, errorCode: '=INJECTED' },
    ]);
    expect(errorCsv).toBe("row_number,error_code\r\n4,INVALID_EMAIL\r\n5,'=INJECTED\r\n");
  });
});
