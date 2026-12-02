import { defineMiddleware } from 'astro:middleware';
import { text } from 'node:stream/consumers';
import { RewritingStream } from 'parse5-html-rewriting-stream';

export const onRequest = defineMiddleware(async ({ site, url }, next) => {
  const response = await next();
  if (!response.headers.get('content-type')?.startsWith('text/html') || !response.body) {
    return response;
  }

  const origin = (site ?? url).origin;
  const rewriter = new RewritingStream();
  rewriter.on('startTag', (tag, raw) => {
    const href = tag.tagName === 'a' && tag.attrs.find((attr) => attr.name === 'href')?.value;
    const destination = href && URL.parse(href, origin);
    if (!destination || !['http:', 'https:'].includes(destination.protocol)) {
      rewriter.emitRaw(raw);
      return;
    }

    if (destination.origin === origin) {
      if (tag.attrs.some((attr) => attr.name === 'target')) {
        tag.attrs = tag.attrs.filter((attr) => attr.name !== 'target');
        rewriter.emitStartTag(tag);
      } else {
        rewriter.emitRaw(raw);
      }
      return;
    }

    const rel = tag.attrs.find((attr) => attr.name === 'rel')?.value ?? '';
    const tokens = rel.split(/[\t\n\f\r ]+/).filter((token) => token && token.toLowerCase() !== 'opener');
    if (!tokens.some((token) => token.toLowerCase() === 'noopener')) tokens.push('noopener');
    tag.attrs = tag.attrs.filter((attr) => attr.name !== 'target' && attr.name !== 'rel');
    tag.attrs.push({ name: 'target', value: '_blank' }, { name: 'rel', value: tokens.join(' ') });
    rewriter.emitStartTag(tag);
  });

  const html = await response.text();
  const output = text(rewriter);
  rewriter.end(html);
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return new Response(await output, { status: response.status, statusText: response.statusText, headers });
});
