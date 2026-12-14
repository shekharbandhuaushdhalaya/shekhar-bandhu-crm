export function escapePrintHtml(value: unknown): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return String(value ?? '').replace(/[&<>"']/g, (char) => entities[char]);
}

const RAW_HTML = Symbol('rawPrintHtml');

export type RawPrintHtml = { [RAW_HTML]: string };

/**
 * Marks an already-built fragment (for example table rows whose every value was
 * escaped individually) as trusted, so `printHtml` interpolates it as markup.
 */
export function rawHtml(value: unknown): RawPrintHtml {
  return { [RAW_HTML]: String(value ?? '') };
}

function isRawHtml(value: unknown): value is RawPrintHtml {
  return typeof value === 'object' && value !== null && RAW_HTML in value;
}

/**
 * Tagged template for printed documents. Every interpolated value is escaped
 * unless it is wrapped in `rawHtml`, so the safe path is the default one.
 */
export function printHtml(strings: TemplateStringsArray, ...values: unknown[]): string {
  let out = strings[0] ?? '';
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    out += (isRawHtml(value) ? value[RAW_HTML] : escapePrintHtml(value)) + (strings[index + 1] ?? '');
  }
  return out;
}

/**
 * Injected into every printed document. Inline event handlers and <script> are
 * blocked even when a template forgets to escape a value.
 */
export const PRINT_CSP_META =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https: data: blob:; style-src \'unsafe-inline\'; font-src data:;">';

export function withPrintContentSecurityPolicy(html: string): string {
  if (/content-security-policy/i.test(html)) return html;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, match => `${match}${PRINT_CSP_META}`);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, match => `${match}<head>${PRINT_CSP_META}</head>`);
  }
  return `${PRINT_CSP_META}${html}`;
}

export function getSafePrintImageUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const candidate = value.trim();
  if (/^https:\/\//i.test(candidate) || /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/]+=*$/i.test(candidate)) {
    return candidate;
  }
  return '';
}
