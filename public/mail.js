const dataImage = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i;

// Only resource references change. MSO conditionals, VML and authored CSS stay
// in the message so Outlook can process the original document itself.
export function prepareMailHtml(source, resolveAsset = () => null) {
  const images = []; const embedded = new Map(); const missing = new Set();
  function resource(url) {
    if (/^(?:https?:|\/\/|cid:|#)/i.test(url)) return url;
    const data = url.startsWith('data:') ? url : resolveAsset(url);
    const match = data?.match(dataImage);
    if (!match) { if (url && !url.startsWith('data:')) missing.add(url); return url; }
    if (!embedded.has(data)) {
      const cid = `image-${images.length + 1}@visor.invalid`;
      images.push({ cid, contentType:match[1].toLowerCase(), base64:match[2].replace(/\s/g, '') });
      embedded.set(data, cid);
    }
    return 'cid:' + embedded.get(data);
  }
  let html = source.replace(/(\b(?:src|background)\s*=\s*)(["'])(.*?)\2/gis, (match, prefix, quote, url) => `${prefix}${quote}${resource(url)}${quote}`);
  html = html.replace(/url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^)]*))\s*\)/gi, (match, double, single, bare) => {
    const url = (double ?? single ?? bare ?? '').trim(); const resolved = resource(url);
    return resolved === url ? match : `url("${resolved}")`;
  });
  // A text/html MIME part is UTF-8; keep any HTML charset declaration aligned.
  html = html.replace(/<meta\b[^>]*>/gi, tag => tag.replace(/(charset\s*=\s*["']?)[\w-]+/i, '$1utf-8'));
  return { html, images, missing:Array.from(missing) };
}

export function utf8Base64(text) {
  const bytes = new TextEncoder().encode(text); let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary);
}
const foldBase64 = text => text.match(/.{1,76}/g)?.join('\r\n') || '';
function encodedSubject(subject) {
  const chunks = []; let chunk = ''; let size = 0;
  for (const char of subject.replace(/[\r\n]/g, ' ')) {
    const bytes = new TextEncoder().encode(char).length;
    if (size + bytes > 42 && chunk) { chunks.push(chunk); chunk = ''; size = 0; }
    chunk += char; size += bytes;
  }
  chunks.push(chunk);
  return chunks.map(value => `=?UTF-8?B?${utf8Base64(value)}?=`).join('\r\n ');
}

export function buildEml({ html, subject = 'Vista previa HTML', images = [], date = new Date(), boundary = 'visor-' + crypto.randomUUID() }) {
  if (!/^[a-zA-Z0-9-]{1,70}$/.test(boundary)) throw Error('Separador MIME inválido.');
  const headers = [
    'From: Visor HTML <preview@visor.invalid>',
    `Subject: ${encodedSubject(subject)}`,
    `Date: ${date.toUTCString()}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/related; boundary="${boundary}"; type="text/html"`,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64', '', foldBase64(utf8Base64(html)), ''
  ];
  for (const image of images) {
    if (!/^image\/[a-z0-9.+-]+$/i.test(image.contentType) || !/^[a-z0-9@._-]+$/i.test(image.cid) || !/^[a-z0-9+/=]*$/i.test(image.base64)) throw Error('Adjunto de imagen inválido.');
    headers.push(`--${boundary}`, `Content-Type: ${image.contentType}`, 'Content-Transfer-Encoding: base64', `Content-ID: <${image.cid}>`, 'Content-Disposition: inline', '', foldBase64(image.base64), '');
  }
  headers.push(`--${boundary}--`, '');
  // No recipient, no X-Unsent:1, no SMTP: opening this file never sends mail.
  return headers.join('\r\n');
}
