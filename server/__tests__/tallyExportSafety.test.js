const { csvText, csvNumber, parseDateBoundary } = require('../routes/finance/tally');

describe('Tally accounting CSV safety', () => {
  it('quotes text and neutralises spreadsheet formula prefixes', () => {
    expect(csvText('Normal, text')).toBe('"Normal, text"');
    expect(csvText('A "quoted" name')).toBe('"A ""quoted"" name"');
    expect(csvText('=HYPERLINK("https://example.invalid")')).toBe("\"'=HYPERLINK(\"\"https://example.invalid\"\")\"");
    expect(csvText('  +SUM(A1:A2)')).toBe("\"'  +SUM(A1:A2)\"");
  });

  it('serializes only finite monetary values', () => {
    expect(csvNumber(12.5)).toBe('12.50');
    expect(csvNumber('bad')).toBe('0.00');
    expect(csvNumber(null)).toBe('0.00');
  });

  it('requires ISO-like date strings and applies an inclusive UTC end date', () => {
    expect(parseDateBoundary('2026-12-05').toISOString()).toBe('2026-12-05T00:00:00.000Z');
    expect(parseDateBoundary('2026-12-05', true).toISOString()).toBe('2026-12-05T23:59:59.999Z');
    expect(parseDateBoundary('not-a-date')).toBeNull();
    expect(parseDateBoundary({ $gt: '2026-01-01' })).toBeNull();
  });
});
