import { escapePrintHtml, withPrintContentSecurityPolicy } from './printHtmlSecurity';

/**
 * The printed palette. Screens read colours from `constants/theme.ts`; documents printed to A4
 * cannot, so the same decisions are restated here as CSS custom properties and every print
 * template refers to `var(--token)` instead of a literal. Paper is white, ink is black, and the
 * brand green appears only where the app uses it: licence badges and digital signatures.
 */
const PRINT_INK = {
  paper: '#FFFFFF',
  ink: '#000000',
  inkSoft: '#111111',
  inkMuted: '#333333',
  inkSubtle: '#555555',
  inkFaint: '#666666',
  inkGhost: '#888888',
  rule: '#CCCCCC',
  ruleSoft: '#DDDDDD',
  fill: '#F4F4F4',
  fillSoft: '#F9FAFB',
  fillGhost: '#F0F0F0',
  tableHead: '#EEEEEE',
  chalk: '#F3F4F6',
  brand: '#1B4D3E',
  brandInk: '#1B5E20',
  brandRule: '#2E7D32',
  brandTint: '#E8F5E9',
  brandWash: '#F0F4F1',
  verified: '#15803D',
  verifiedRule: '#16A34A',
  verifiedTint: '#F0FDF4',
  warnTint: '#FFF3CD',
  dangerTint: '#FFEBEE',
  dangerInk: '#B91C1C',
  dangerRule: '#EF5350',
  infoTint: '#E8F4FD',
} as const;

const cssVarName = (key: string) => `--${key.replace(/[A-Z]/g, char => `-${char.toLowerCase()}`)}`;

const cssVars = Object.entries(PRINT_INK)
  .map(([key, value]) => `  ${cssVarName(key)}: ${value};`)
  .join('\n');

/**
 * Reset and typography shared by every printed document. Colours stay out of this block so a
 * template that needs a different ink can override one variable rather than restate the sheet.
 */
const printBaseCss = `
:root {
${cssVars}
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: Arial, Helvetica, sans-serif;
  color: var(--ink);
  background: var(--paper);
  font-variant-numeric: tabular-nums;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
table { border-collapse: collapse; }
img { max-width: 100%; }
`;

export type PrintDocumentOptions = {
  title: string;
  body: string;
  css?: string;
  /** A4 portrait by default; wide ledgers pass 'A4 landscape'. */
  page?: string;
  lang?: string;
};

export function buildPrintDocument({ title, body, css = '', page, lang = 'en' }: PrintDocumentOptions): string {
  const pageRule = page ? `\n@page { size: ${page}; margin: 0; }` : '';
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8" />
<title>${escapePrintHtml(title)}</title>
<style>
${printBaseCss}${pageRule}
${css}
</style>
</head>
<body>
${body}
</body>
</html>`;
}

function printWhenReady(win: Window) {
  const trigger = () => {
    try {
      win.focus();
      win.print();
    } catch {
      // The operator closed the window before the images settled.
    }
  };

  const images = Array.from(win.document.images ?? []);
  if (images.length === 0) {
    setTimeout(trigger, 200);
    return;
  }

  Promise.all(
    images.map(img => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>(resolve => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });
    })
  ).then(() => setTimeout(trigger, 200));
}

/**
 * Writes a document into a window that already exists and drives printing from the opener.
 *
 * The templates used to carry a `<script>window.print()</script>`, but the print CSP sets
 * `default-src 'none'`, so that script was blocked and the dialog only appeared if the operator
 * pressed Ctrl+P. Printing from here also lets us wait for the logo and QR images, which the
 * inline script could not do either.
 */
export function renderPrintDocument(win: Window, html: string): Window {
  win.document.open();
  win.document.write(withPrintContentSecurityPolicy(html));
  win.document.close();
  printWhenReady(win);
  return win;
}

/** Opens a window and prints into it. A caller that opened the window inside the tap gesture (to beat
 * the pop-up blocker) passes it to `renderPrintDocument` instead. */
export function openPrintDocument(html: string): Window | null {
  if (typeof window === 'undefined') return null;

  const win = window.open('', '_blank', 'width=800,height=900');
  if (!win) return null;

  return renderPrintDocument(win, html);
}
