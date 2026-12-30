import fs from 'node:fs';
import path from 'node:path';

const FEEDS = [
  { name: 'Cardano Forum / News', url: 'https://forum.cardano.org/latest.rss' },
  { name: 'Reddit r/cardano', url: 'https://www.reddit.com/r/cardano/hot/.rss?limit=15' },
  { name: 'IOHK Blog', url: 'https://iohk.io/en/blog/rss.xml' },
];

const HOSK_ARCHIVE_URL = 'https://thehosksaid.com/';

function extractItems(xml, source) {
  const items = [];
  const itemMatches = xml.match(/<(item|entry)>([\s\S]*?)<\/(item|entry)>/gi) || [];
  for (const block of itemMatches.slice(0, 8)) {
    const title = (block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/<!\[CDATA\[|\]\]>|<[^>]+>/g, '').trim();
    const link = (block.match(/<link[^>]*href="([^"]+)"/i)?.[1] || block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
    if (title) items.push({ source, title, link });
  }
  return items;
}

async function main() {
  const trends = [];
  for (const feed of FEEDS) {
    try {
      const res = await fetch(feed.url, { headers: { 'User-Agent': 'CardanoMerchRadar/1.0' } });
      if (!res.ok) continue;
      const xml = await res.text();
      trends.push(...extractItems(xml, feed.name));
    } catch {
      // Skip unreachable feed silently
    }
  }
  const outPath = path.join(process.cwd(), 'cardano-merch', 'marketing', '02_data', 'raw_trends.json');
  fs.writeFileSync(outPath, JSON.stringify({ fetchedAt: new Date().toISOString(), count: trends.length, trends }, null, 2));
  console.log(`Radar complete: ${trends.length} live Cardano signals saved to ${outPath}`);
}

main();
