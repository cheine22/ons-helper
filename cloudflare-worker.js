// Runs on Cloudflare in front of the GitHub Pages copy of this site, so it can
// have its own address and stay out of search engines. Deployed by hand: a push
// to main updates the site, not this file. The address is set in Cloudflare.
const PAGES = 'https://cheine22.github.io/ons-helper';
const NOINDEX = 'noindex, nofollow, noarchive, nosnippet, noimageindex';

// Search engines may fetch the page: they have to, to see that it says noindex.
// AI crawlers are asked to stay away altogether.
const ROBOTS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot',
  'Google-Extended', 'Applebot-Extended', 'CCBot', 'Bytespider', 'meta-externalagent', 'Amazonbot',
].map(bot => `User-agent: ${bot}`).join('\n') + '\nDisallow: /\n\nUser-agent: *\nAllow: /\n';

const reply = (body, status, type = 'text/plain; charset=utf-8') =>
  new Response(body, { status, headers: { 'Content-Type': type, 'X-Robots-Tag': NOINDEX } });

export default {
  async fetch(request) {
    const { pathname, search } = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return reply('Method not allowed', 405);
    if (pathname === '/robots.txt') return reply(ROBOTS, 200);
    if (/\.(md|py|txt)$|worker\.js$/i.test(pathname)) return reply('Not found', 404);

    const ask = new Headers();
    for (const name of ['Accept', 'Range', 'If-None-Match', 'If-Modified-Since', 'If-Range']) {
      const value = request.headers.get(name);
      if (value) ask.set(name, value);
    }
    let page;
    try {
      page = await fetch(PAGES + pathname + search, { method: request.method, headers: ask });
    } catch {
      return reply('Onze is taking a break. Try again in a minute.', 502);
    }
    if (page.status === 404) return reply('Not found', 404);

    const out = new Response(page.body, page);
    out.headers.set('X-Robots-Tag', NOINDEX);
    out.headers.set('Referrer-Policy', 'same-origin');
    out.headers.set('X-Content-Type-Options', 'nosniff');
    // Always check for a new page; everything it loads carries a version number.
    if ((page.headers.get('Content-Type') || '').startsWith('text/html')) out.headers.set('Cache-Control', 'no-cache');
    return out;
  },
};
