import { describe, expect, it } from 'vitest';
import {
  buildSkippedErrorsCsv,
  guardFormulaInjection,
  guessCsvColumnMapping,
  validateAndNormalizeCsvRow,
} from './import';

describe('guardFormulaInjection', () => {
  it('prefixes spreadsheet formula characters with a single quote', () => {
    expect(guardFormulaInjection('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(guardFormulaInjection('+CMD|calc')).toBe("'+CMD|calc");
    expect(guardFormulaInjection('-1+1')).toBe("'-1+1");
    expect(guardFormulaInjection('@SUM(1,2)')).toBe("'@SUM(1,2)");
    expect(guardFormulaInjection('\t=CMD')).toBe("'\t=CMD");
    expect(guardFormulaInjection('  =1+1')).toBe("'  =1+1");
    expect(guardFormulaInjection('Ali Raza')).toBe('Ali Raza');
  });
});

describe('guessCsvColumnMapping', () => {
  it('auto-maps common header names', () => {
    const mapping = guessCsvColumnMapping([
      'Full Name',
      'Email Address',
      'WhatsApp Number',
      'Message',
      'Campaign',
    ]);
    expect(mapping).toEqual({
      name: 'Full Name',
      email: 'Email Address',
      phone: 'WhatsApp Number',
      inquiry: 'Message',
      source_detail: 'Campaign',
    });
  });
});

describe('validateAndNormalizeCsvRow', () => {
  const mapping = {
    name: 'name',
    email: 'email',
    phone: 'phone',
    inquiry: 'inquiry',
    source_detail: 'source_detail',
  };

  it('normalizes PK phone numbers without applying formula quote prefix to E.164 +92', () => {
    const result = validateAndNormalizeCsvRow(
      {
        name: '=EvilName',
        email: '',
        phone: '0300 1234567',
        inquiry: '+FormulaInquiry',
        source_detail: '@Campaign',
      },
      1,
      mapping
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.lead.name).toBe("'=EvilName");
      expect(result.lead.phone).toBe('+923001234567');
      expect(result.lead.inquiry).toBe("'+FormulaInquiry");
      expect(result.lead.source_detail).toBe("'@Campaign");
    }

    const padded = validateAndNormalizeCsvRow(
      {
        name: '  =HYPERLINK("http://evil")',
        email: 'padded@example.com',
        phone: '',
        inquiry: '  -1+1',
        source_detail: '',
      },
      2,
      mapping
    );
    expect(padded.ok).toBe(true);
    if (padded.ok) {
      expect(padded.lead.name).toBe("'=HYPERLINK(\"http://evil\")");
      expect(padded.lead.inquiry).toBe("'-1+1");
    }
  });

  it('accepts 45 valid rows and identifies 5 bad rows in a 50-row batch', () => {
    const rows: Record<string, string>[] = [];
    for (let i = 1; i <= 45; i += 1) {
      rows.push({
        name: `Client ${i}`,
        email: `client${i}@example.com`,
        phone: '0300 1234567',
        inquiry: 'Interested in 5 marla plot',
        source_detail: 'facebook_sheet',
      });
    }

    // 5 bad rows at positions 46..50
    rows.push({ name: '', email: 'a@b.com', phone: '', inquiry: '', source_detail: '' });
    rows.push({ name: 'No Contact', email: '', phone: '', inquiry: '', source_detail: '' });
    rows.push({ name: 'Bad Email', email: 'not-an-email', phone: '', inquiry: '', source_detail: '' });
    rows.push({ name: 'Bad Phone', email: '', phone: '1234', inquiry: '', source_detail: '' });
    rows.push({ name: 'Too Long Inquiry', email: 'ok@example.com', phone: '', inquiry: 'x'.repeat(5001), source_detail: '' });

    let validCount = 0;
    const errors = [];
    for (let i = 0; i < rows.length; i += 1) {
      const res = validateAndNormalizeCsvRow(rows[i], i + 1, mapping);
      if (res.ok) validCount += 1;
      else errors.push(res.error);
    }

    expect(validCount).toBe(45);
    expect(errors.map((e) => e.row)).toEqual([46, 47, 48, 49, 50]);
  });

  it('builds a downloadable error CSV with formula protection', () => {
    const csv = buildSkippedErrorsCsv([
      {
        row: 46,
        name: '=HYPERLINK("http://evil")',
        email: '',
        phone: '',
        reason: 'Email or phone is required.',
      },
    ]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('Email or phone is required.');
  });
});
