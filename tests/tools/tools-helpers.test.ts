import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  decodeXmlEntities,
  extractGoogleNewsArticleId,
  extractGoogleNewsBatchPayload,
  extractMetaImage,
  getCachedToolData,
  isPublicHttpUrl,
  isSafeHttpUrl,
  parseGoogleNewsRss,
  setCachedToolData,
  tryDecodeLegacyGoogleNewsUrl,
} from '../../server/utils/tools-helpers.ts';

describe('Tools RSS parser & URL sanitization', () => {
  it('allows only http and https URLs', () => {
    assert.equal(isSafeHttpUrl('https://news.google.com/rss/articles/abc'), true);
    assert.equal(isSafeHttpUrl('http://example.com/news'), true);
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeHttpUrl(''), false);
  });

  it('blocks private, loopback, link-local, and credentialed URLs against SSRF', () => {
    assert.equal(isPublicHttpUrl('https://economictimes.indiatimes.com/news/story.cms'), true);
    assert.equal(isPublicHttpUrl('http://localhost:3000/api/secret'), false);
    assert.equal(isPublicHttpUrl('http://127.0.0.1/admin'), false);
    assert.equal(isPublicHttpUrl('http://169.254.169.254/latest/meta-data/'), false);
    assert.equal(isPublicHttpUrl('http://10.0.0.5/internal'), false);
    assert.equal(isPublicHttpUrl('http://192.168.1.1/router'), false);
    assert.equal(isPublicHttpUrl('http://172.16.0.1/internal'), false);
    assert.equal(isPublicHttpUrl('http://[::1]/local'), false);
    assert.equal(isPublicHttpUrl('https://user:pass@example.com/'), false);
  });

  it('decodes XML and CDATA entities safely', () => {
    const raw = '<![CDATA[Sensex &amp; Nifty rise &quot;2%&quot; &#8377;100]]>';
    assert.equal(decodeXmlEntities(raw), 'Sensex & Nifty rise "2%" ₹100');
  });

  it('parses Google News RSS items, strips trailing publisher suffix, and filters unsafe links', () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <item>
            <title><![CDATA[রিজার্ভ ব্যাঙ্কের নতুন নীতি ঘোষণা - Anandabazar Patrika]]></title>
            <link>https://news.google.com/rss/articles/CBMi1</link>
            <pubDate>Wed, 02 Dec 2026 10:00:00 GMT</pubDate>
            <source url="https://www.anandabazar.com">Anandabazar Patrika</source>
          </item>
          <item>
            <title>Unsafe Item - Evil</title>
            <link>javascript:alert(1)</link>
            <pubDate>Wed, 02 Dec 2026 09:00:00 GMT</pubDate>
            <source>Evil</source>
          </item>
          <item>
            <title>Market Update &amp; Analysis - Mint</title>
            <link>https://news.google.com/rss/articles/CBMi2</link>
            <pubDate>Wed, 02 Dec 2026 08:00:00 GMT</pubDate>
            <description>&lt;img src="https://example.com/thumb.jpg" /&gt;</description>
          </item>
        </channel>
      </rss>`;

    const items = parseGoogleNewsRss(sampleXml);
    assert.equal(items.length, 2);
    assert.equal(items[0]?.title, 'রিজার্ভ ব্যাঙ্কের নতুন নীতি ঘোষণা');
    assert.equal(items[0]?.source, 'Anandabazar Patrika');
    assert.equal(items[0]?.link, 'https://news.google.com/rss/articles/CBMi1');

    assert.equal(items[1]?.title, 'Market Update & Analysis');
    assert.equal(items[1]?.source, 'Mint');
    assert.equal(items[1]?.imageUrl, 'https://example.com/thumb.jpg');
  });

  it('extracts Google News article IDs, legacy URLs, and batchexecute params', () => {
    const legacyPayload = Buffer.from('\x08\x13\x22\x1bhttps://example.com/story\xd2\x01\x00', 'latin1').toString('base64url');
    const legacyUrl = `https://news.google.com/rss/articles/${legacyPayload}?oc=5`;
    assert.equal(extractGoogleNewsArticleId(legacyUrl), legacyPayload);
    assert.equal(tryDecodeLegacyGoogleNewsUrl(legacyUrl), 'https://example.com/story');

    const modernHtml = `<c-wiz data-p="%.@.[[&quot;en-IN&quot;,&quot;IN&quot;],&quot;en-IN&quot;],&quot;CBMi123&quot;,1,1,null,false,1796229005,&quot;AdwtSYN&quot;]"></c-wiz>`;
    assert.equal(
      extractGoogleNewsBatchPayload(modernHtml),
      '["garturlreq",[["en-IN","IN"],"en-IN"],"CBMi123",1796229005,"AdwtSYN"]'
    );
  });

  it('extracts og:image and twitter:image meta tags and ignores unsafe/icon candidates', () => {
    const htmlWithOg = `
      <html>
        <head>
          <meta content="/assets/hero-banner.jpg?w=800&amp;q=80" property="og:image" />
        </head>
      </html>
    `;
    assert.equal(
      extractMetaImage(htmlWithOg, 'https://www.livemint.com/market/story-123.html'),
      'https://www.livemint.com/assets/hero-banner.jpg?w=800&q=80'
    );

    const htmlWithPrivateAndTwitter = `
      <html>
        <head>
          <meta property="og:image" content="http://127.0.0.1/local.png" />
          <meta name="twitter:image" content="https://cdn.example.com/thumb.webp" />
        </head>
      </html>
    `;
    assert.equal(
      extractMetaImage(htmlWithPrivateAndTwitter, 'https://example.com/news'),
      'https://cdn.example.com/thumb.webp'
    );
  });

  it('caches and expires tool entries by TTL', () => {
    setCachedToolData('test:key', { ok: true }, 5000);
    assert.deepEqual(getCachedToolData('test:key'), { ok: true });

    setCachedToolData('test:expired', { ok: false }, -10);
    assert.equal(getCachedToolData('test:expired'), null);
  });
});
