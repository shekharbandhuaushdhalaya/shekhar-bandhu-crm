#!/usr/bin/env node
/**
 * Turn the CSP report log into a list of what to fix before enforcement.
 *
 * The API logs one line per report (`[warn] [csp] {...}`); nothing stores them, which is
 * deliberate — a report can carry a URL from the page. The cost of not storing them is
 * that nobody can answer "is the policy safe to enforce yet?" without reading the log.
 * This script answers it.
 *
 * Usage:
 *   node scripts/summarise-csp-reports.js <logfile>
 *   kubectl logs deploy/api | node scripts/summarise-csp-reports.js -
 *
 * Exit code is 0 whatever the counts: this is a report, not a gate. Enforcement is
 * decided by a person reading it.
 */
const fs = require('fs');

const CSP_LINE = /\[csp\]\s*(\{.*\})\s*$/;

function parseLines(text) {
  const reports = [];
  for (const line of String(text).split('\n')) {
    const match = line.match(CSP_LINE);
    if (!match) continue;
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed && typeof parsed === 'object') reports.push(parsed);
    } catch {
      // A truncated line is a truncated line. Counting it as a violation would
      // invent a directive nobody reported.
    }
  }
  return reports;
}

function bucketKey(report) {
  return `${report.directive || '(no directive)'} | ${report.blocked || '(no blocked-uri)'}`;
}

function summarise(reports) {
  const buckets = new Map();
  const documents = new Map();
  for (const report of reports) {
    const key = bucketKey(report);
    const bucket = buckets.get(key) || { key, directive: report.directive || '', blocked: report.blocked || '', count: 0, sampleDocument: report.document || '' };
    bucket.count += 1;
    if (!bucket.sampleDocument && report.document) bucket.sampleDocument = report.document;
    buckets.set(key, bucket);
    if (report.document) documents.set(report.document, (documents.get(report.document) || 0) + 1);
  }
  return {
    total: reports.length,
    buckets: [...buckets.values()].sort((a, b) => b.count - a.count),
    documents: [...documents.entries()].sort((a, b) => b[1] - a[1]).map(([document, count]) => ({ document, count }))
  };
}

// The one judgement this script makes: a violation caused by our own code is a thing to
// fix before enforcing; one caused by a browser extension is not, and every firm's staff
// has extensions. The distinction is the blocked-uri, not the directive.
function isExternalExtension(report) {
  return /^(chrome-extension|moz-extension|safari-extension|safari-web-extension|ms-browser-extension):/i.test(report.blocked || '');
}

function format(summary) {
  const lines = [];
  lines.push(`CSP reports: ${summary.total}`);
  if (summary.total === 0) {
    lines.push('No violations in this log. That is evidence for enforcement, not proof:');
    lines.push('the pages people actually use must have been visited while the header was served.');
    return lines.join('\n');
  }

  const ours = summary.buckets.filter((bucket) => !isExternalExtension(bucket));
  const extensions = summary.buckets.filter((bucket) => isExternalExtension(bucket));

  lines.push('');
  lines.push('Caused by our pages (fix these before enforcing):');
  if (ours.length === 0) lines.push('  none');
  for (const bucket of ours) {
    lines.push(`  ${String(bucket.count).padStart(5)}  ${bucket.directive}  blocked ${bucket.blocked}`);
    if (bucket.sampleDocument) lines.push(`         e.g. on ${bucket.sampleDocument}`);
  }

  if (extensions.length > 0) {
    const extensionCount = extensions.reduce((sum, bucket) => sum + bucket.count, 0);
    lines.push('');
    lines.push(`Caused by browser extensions (ignore; ${extensionCount} report(s) across ${extensions.length} bucket(s)):`);
    for (const bucket of extensions) {
      lines.push(`  ${String(bucket.count).padStart(5)}  ${bucket.directive}  blocked ${bucket.blocked}`);
    }
  }

  if (summary.documents.length > 0) {
    lines.push('');
    lines.push('Busiest documents:');
    for (const { document, count } of summary.documents.slice(0, 10)) {
      lines.push(`  ${String(count).padStart(5)}  ${document}`);
    }
  }

  lines.push('');
  lines.push('Reading it:');
  lines.push('  style-src + inline    the framework injects its stylesheet; expected, see the runbook');
  lines.push('  script-src + inline   a script in the page; fix it, do not widen the policy');
  lines.push('  connect-src + https:  an API host missing from connect-src; add the exact host');
  lines.push('  anything else         read the document URI first; it may be an old build');
  return lines.join('\n');
}

function main(argv) {
  const source = argv[2];
  if (!source) {
    process.stderr.write('Usage: node scripts/summarise-csp-reports.js <logfile|->\n');
    process.exit(2);
  }
  let text;
  try {
    text = source === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(source, 'utf8');
  } catch (err) {
    process.stderr.write(`Cannot read ${source}: ${err.message}\n`);
    process.exit(2);
  }
  const summary = summarise(parseLines(text));
  process.stdout.write(`${format(summary)}\n`);
  process.exit(0);
}

module.exports = { parseLines, summarise, format, isExternalExtension, bucketKey };

if (require.main === module) main(process.argv);
