// Pure helpers (no Workers types) so they can be unit-tested with plain vitest.

export const MAX_UPLOAD = 20 * 1024 * 1024; // 20 MB, same as the Go version
export const RETENTION_MS = 24 * 60 * 60 * 1000; // R2 lifecycle also expires after 1 day

export interface UploadEntry {
  name: string;
  size: number;
  uploaded: Date;
}

// Port of the Go sanitize(): keep the last path segment, replace control chars and
// characters that are unsafe in filenames or Content-Disposition with '_'.
export function sanitize(input: string): string {
  const trimmed = input.replace(/\/+$/, '');
  const base = trimmed.slice(trimmed.lastIndexOf('/') + 1);
  if (base === '' || base === '.' || base === '..') return 'file';
  let out = '';
  for (const ch of base) {
    const code = ch.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 || '/\\:*?"<>|'.includes(ch) ? '_' : ch;
  }
  return out;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// "2006-01-02 15:04" in UTC, like the Go version.
export function formatTime(d: Date): string {
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

// "20060102-150405" in UTC, the upload key prefix.
export function keyTimestamp(d: Date): string {
  return d
    .toISOString()
    .slice(0, 19)
    .replace(/[-:]/g, '')
    .replace('T', '-');
}

const TYPES: Record<string, string> = {
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  pdf: 'application/pdf',
  zip: 'application/zip',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

export function contentType(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  return TYPES[ext] ?? 'application/octet-stream';
}

export function renderPage(
  template: string,
  opts: { msg: string | null; uploads: UploadEntry[]; samples: string[] },
): string {
  const msg = opts.msg ? `<p class="msg">▸ ${escapeHtml(opts.msg)}</p>` : '';

  const uploads =
    opts.uploads.length === 0
      ? '<tr><td colspan="3" class="empty">Nothing on the bench yet.</td></tr>'
      : opts.uploads
          .map((u) => {
            const name = escapeHtml(u.name);
            const href = `/uploads/${encodeURIComponent(u.name)}`;
            return `<tr><td class="name"><a href="${href}">${name}</a></td><td>${String(u.size)} B</td><td>${formatTime(u.uploaded)}</td></tr>`;
          })
          .join('\n        ');

  const samples = opts.samples
    .map((s) => {
      const name = escapeHtml(s);
      const href = `/download/${encodeURIComponent(s)}`;
      return `<tr>
          <td class="name">${name}</td>
          <td><a href="${href}">open</a></td>
          <td><a href="${href}" download>save</a></td>
          <td><a href="${href}?attach=1">attach</a></td>
          <td><a href="#" data-blob="${href}">blob</a></td>
        </tr>`;
    })
    .join('\n        ');

  return template
    .replace('<!--MSG-->', () => msg)
    .replace('<!--UPLOADS-->', () => uploads)
    .replace('<!--SAMPLES-->', () => samples);
}
