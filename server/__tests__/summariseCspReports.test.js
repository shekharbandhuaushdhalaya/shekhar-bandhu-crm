const { parseLines, summarise, format, isExternalExtension } = require('../scripts/summarise-csp-reports');

const line = (payload) => `[warn] [csp] ${JSON.stringify(payload)}`;

describe('CSP report summariser', () => {
  it('reads the lines the logger actually writes and ignores everything else', () => {
    const text = [
      '{"level":"info","event":"http_request","path":"/api/health"}',
      line({ directive: 'style-src', blocked: 'inline', document: 'https://app.example.com/' }),
      '[warn] [csp] {"directive":"style-src","blocked":"inline","docu',
      line({ directive: 'connect-src', blocked: 'https://api.partner.example' })
    ].join('\n');

    const reports = parseLines(text);

    expect(reports).toHaveLength(2);
  });

  it('groups by directive and blocked URI, busiest first', () => {
    const reports = parseLines([
      line({ directive: 'style-src', blocked: 'inline', document: 'https://app.example.com/' }),
      line({ directive: 'style-src', blocked: 'inline', document: 'https://app.example.com/' }),
      line({ directive: 'connect-src', blocked: 'https://api.partner.example' })
    ].join('\n'));

    const summary = summarise(reports);

    expect(summary.total).toBe(3);
    expect(summary.buckets[0]).toMatchObject({ directive: 'style-src', blocked: 'inline', count: 2 });
    expect(summary.buckets[1]).toMatchObject({ directive: 'connect-src', count: 1 });
    expect(summary.documents[0]).toEqual({ document: 'https://app.example.com/', count: 2 });
  });

  it('separates extension noise from violations our own pages caused', () => {
    const summary = summarise(parseLines([
      line({ directive: 'script-src', blocked: 'chrome-extension://abcdefg/inject.js' }),
      line({ directive: 'script-src', blocked: 'moz-extension://xyz/content.js' }),
      line({ directive: 'script-src', blocked: 'inline' })
    ].join('\n')));

    const text = format(summary);

    expect(summary.buckets.filter(isExternalExtension)).toHaveLength(2);
    expect(text).toMatch(/Caused by our pages[\s\S]*script-src {2}blocked inline/);
    expect(text).toMatch(/browser extensions \(ignore; 2 report/);
  });

  it('says plainly that an empty log is evidence, not proof', () => {
    const text = format(summarise([]));

    expect(text).toMatch(/CSP reports: 0/);
    expect(text).toMatch(/not proof/);
  });
});
