import { describe, expect, it } from 'vitest';
import {
  contentType,
  escapeHtml,
  formatTime,
  keyTimestamp,
  renderPage,
  sanitize,
} from '../src/lib';

describe('sanitize', () => {
  it('keeps plain names', () => {
    expect(sanitize('report.pdf')).toBe('report.pdf');
  });
  it('keeps only the last path segment', () => {
    expect(sanitize('a/b/c.txt')).toBe('c.txt');
    expect(sanitize('dir/')).toBe('dir');
  });
  it('replaces unsafe and control characters', () => {
    expect(sanitize('a"b<c>d|e*f?g:h\\i.txt')).toBe('a_b_c_d_e_f_g_h_i.txt');
    expect(sanitize('x\ny\u007f.txt')).toBe('x_y_.txt');
  });
  it('falls back to "file" for empty or dot names', () => {
    for (const s of ['', '.', '..', '/', '///']) expect(sanitize(s)).toBe('file');
  });
  it('keeps non-ASCII characters', () => {
    expect(sanitize('laporan-ü.txt')).toBe('laporan-ü.txt');
  });
});

describe('escapeHtml', () => {
  it('escapes markup characters', () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe(
      '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;',
    );
  });
});

describe('time formats', () => {
  const d = new Date(Date.UTC(2026, 11, 27, 9, 5, 7));
  it('formats listing times like the Go version', () => {
    expect(formatTime(d)).toBe('2026-12-27 09:05');
  });
  it('formats key prefixes like the Go version', () => {
    expect(keyTimestamp(d)).toBe('20261227-090507');
  });
});

describe('contentType', () => {
  it('maps known extensions and falls back to octet-stream', () => {
    expect(contentType('a.PDF')).toBe('application/pdf');
    expect(contentType('a.csv')).toBe('text/csv; charset=utf-8');
    expect(contentType('a.html')).toBe('application/octet-stream');
    expect(contentType('noext')).toBe('application/octet-stream');
  });
});

describe('renderPage', () => {
  const tpl = '<!--MSG-->|<!--UPLOADS-->|<!--SAMPLES-->';

  it('renders the empty state', () => {
    const html = renderPage(tpl, { msg: null, uploads: [], samples: [] });
    expect(html).toBe('|<tr><td colspan="3" class="empty">Nothing on the bench yet.</td></tr>|');
  });

  it('escapes user-controlled upload names and the message', () => {
    const html = renderPage(tpl, {
      msg: '<script>alert(1)</script>',
      uploads: [{ name: '20261227-090507_<b>x</b>.txt', size: 3, uploaded: new Date(0) }],
      samples: [],
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('href="/uploads/20261227-090507_%3Cb%3Ex%3C%2Fb%3E.txt"');
  });

  it('is not confused by $ patterns in content', () => {
    const html = renderPage(tpl, { msg: "$& $' $`", uploads: [], samples: [] });
    expect(html).toContain("$&amp; $&#39; $`");
  });

  it('renders the four download variants per sample', () => {
    const html = renderPage(tpl, { msg: null, uploads: [], samples: ['customers.csv'] });
    expect(html).toContain('<a href="/download/customers.csv">open</a>');
    expect(html).toContain('<a href="/download/customers.csv" download>save</a>');
    expect(html).toContain('<a href="/download/customers.csv?attach=1">attach</a>');
    expect(html).toContain('data-blob="/download/customers.csv"');
  });
});
