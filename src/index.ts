// dlptest: minimal upload/download site for Chrome Enterprise DLP testing, as a Cloudflare
// Worker. Uploads go to R2 (bucket lifecycle deletes them after 1 day; the listing also hides
// anything older than RETENTION_MS); sample files are bundled into the Worker.

import page from './page.html';
import blobBin from '../files/blob.bin';
import confidentialPdf from '../files/confidential.pdf';
import confidentialTxt from '../files/confidential.txt';
import customersCsv from '../files/customers.csv';
import sampleZip from '../files/sample.zip';
import {
  MAX_UPLOAD,
  RETENTION_MS,
  contentType,
  keyTimestamp,
  renderPage,
  sanitize,
  type UploadEntry,
} from './lib';

interface Env {
  UPLOADS: R2Bucket;
}

const SAMPLES: Record<string, ArrayBuffer> = {
  'blob.bin': blobBin,
  'confidential.pdf': confidentialPdf,
  'confidential.txt': confidentialTxt,
  'customers.csv': customersCsv,
  'sample.zip': sampleZip,
};
const SAMPLE_NAMES = Object.keys(SAMPLES).sort();

// Multipart framing around a 20 MB file is a few hundred bytes; allow some slack before the
// form is parsed, then enforce the exact limit on the file itself.
const MAX_BODY = MAX_UPLOAD + 64 * 1024;

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/') return index(url, env);
    if (path === '/upload') return upload(request, env);
    if (path === '/healthz') return new Response('ok');
    if (path.startsWith('/download/')) return download(url, path.slice('/download/'.length));
    if (path.startsWith('/uploads/')) return serveUpload(env, path.slice('/uploads/'.length));
    return notFound();
  },
} satisfies ExportedHandler<Env>;

function notFound(): Response {
  return new Response('404 page not found\n', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

function text(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
  });
}

function decodeName(raw: string): string | null {
  try {
    return sanitize(decodeURIComponent(raw));
  } catch {
    return null;
  }
}

// Header values must be Latin-1: send an ASCII fallback plus the RFC 5987 UTF-8 form.
function attachment(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

async function index(url: URL, env: Env): Promise<Response> {
  const cutoff = Date.now() - RETENTION_MS;
  const uploads: UploadEntry[] = [];
  let cursor: string | undefined;
  do {
    const listed = await env.UPLOADS.list(cursor === undefined ? {} : { cursor });
    for (const o of listed.objects) {
      if (o.uploaded.getTime() > cutoff) {
        uploads.push({ name: o.key, size: o.size, uploaded: o.uploaded });
      }
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor !== undefined);
  uploads.sort((a, b) => b.uploaded.getTime() - a.uploaded.getTime());

  const html = renderPage(page, {
    msg: url.searchParams.get('msg'),
    uploads,
    samples: SAMPLE_NAMES,
  });
  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function upload(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return text(405, 'POST only\n');

  const length = Number(request.headers.get('Content-Length') ?? '0');
  if (length > MAX_BODY) return text(413, 'upload failed: http: request body too large\n');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return text(400, 'upload failed: bad multipart form\n');
  }
  const file = form.get('file');
  if (file === null || typeof file === 'string') {
    return text(400, 'upload failed: http: no such file\n');
  }
  if (file.size > MAX_UPLOAD) return text(413, 'upload failed: http: request body too large\n');

  const name = `${keyTimestamp(new Date())}_${sanitize(file.name)}`;
  await env.UPLOADS.put(name, file, { httpMetadata: { contentType: contentType(name) } });
  console.log(`upload ${name} (${String(file.size)} bytes)`);

  if (request.headers.get('X-Requested-With') === 'fetch') {
    return text(200, `ok ${name} ${String(file.size)} bytes`);
  }
  const location = `/?${new URLSearchParams({ msg: `uploaded ${name}` }).toString()}`;
  return new Response(null, { status: 303, headers: { Location: location } });
}

// Embedded samples; ?attach=1 forces Content-Disposition: attachment.
function download(url: URL, raw: string): Response {
  const name = decodeName(raw);
  const data = name === null ? undefined : SAMPLES[name];
  if (name === null || data === undefined) return notFound();
  const headers = new Headers({ 'Content-Type': contentType(name) });
  if (url.searchParams.get('attach') === '1') headers.set('Content-Disposition', attachment(name));
  return new Response(data, { headers });
}

async function serveUpload(env: Env, raw: string): Promise<Response> {
  const name = decodeName(raw);
  if (name === null) return notFound();
  const object = await env.UPLOADS.get(name);
  if (object === null || object.uploaded.getTime() <= Date.now() - RETENTION_MS) {
    return notFound();
  }
  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'Content-Length': String(object.size),
      'Content-Disposition': attachment(name),
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
