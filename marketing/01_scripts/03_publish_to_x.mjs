import fs from 'node:fs';
import path from 'node:path';

const API_URL = process.env.CARDANO_MERCH_API_URL || 'http://localhost:3000/api/post-tweet';
const ADMIN_SECRET = process.env.ADMIN_API_SECRET || '';
const DRY_RUN = process.argv.includes('--dry-run');

async function main() {
  const queuePath = path.join(process.cwd(), 'cardano-merch', 'marketing', '02_data', '02_content_queue.json');
  const queue = JSON.parse(fs.readFileSync(queuePath, 'utf8'));

  const nextPost = queue.find((item) => item.status === 'approved' || (DRY_RUN && item.status === 'ready_for_review'));
  if (!nextPost) {
    console.log('No approved posts in queue. Set status="approved" in 02_content_queue.json or pass --dry-run.');
    return;
  }

  let mediaBase64;
  if (nextPost.media_asset && fs.existsSync(nextPost.media_asset)) {
    mediaBase64 = fs.readFileSync(nextPost.media_asset).toString('base64');
  }

  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${ADMIN_SECRET}`,
    },
    body: JSON.stringify({
      customText: nextPost.tweet_text,
      includeUrl: false,
      dryRun: DRY_RUN,
      mediaBase64,
      mediaType: nextPost.media_type || 'image',
    }),
  });

  const result = await res.json();
  console.log('Response:', res.status, result);

  if (res.ok && !DRY_RUN) {
    nextPost.status = 'published';
    nextPost.publishedAt = new Date().toISOString();
    fs.writeFileSync(queuePath, JSON.stringify(queue, null, 2));
  }
}

main().catch(console.error);
