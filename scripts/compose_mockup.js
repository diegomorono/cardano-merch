/* eslint-disable @typescript-eslint/no-require-imports */
const path = require('path');
const sharp = require('c:/Users/User/.gemini/antigravity-ide/scratch/cardano-merch/node_modules/sharp');

/**
 * Auto-detects the horizontal center of the garment in a half-frame (left or right)
 * by scanning dark garment pixels against the concrete studio background.
 */
function detectGarmentCenter(data, W, H, channels, xStart, xEnd) {
  const y = Math.round(H * 0.50);
  let minX = xEnd;
  let maxX = xStart;
  for (let x = xStart; x < xEnd; x++) {
    const idx = (y * W + x) * channels;
    const lum = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
    if (lum < 48) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
  }
  if (maxX <= minX) return Math.round((xStart + xEnd) / 2);
  return Math.round((minX + maxX) / 2);
}

/**
 * Deterministically composites exact Front + Back print PNGs onto a blank 16:9 Front+Back garment template.
 * Usage: node compose_mockup.js <blank_template> <front_png> <back_png> <output_mockup>
 */
async function main() {
  const [blankPath, frontPng, backPng, outPath] = process.argv.slice(2);
  if (!blankPath || !frontPng || !backPng || !outPath) {
    console.error('Usage: node compose_mockup.js <blank_template> <front_png> <back_png> <output_mockup>');
    process.exit(1);
  }

  const { data, info } = await sharp(blankPath).raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;

  const leftCenter = detectGarmentCenter(data, W, H, info.channels, 0, Math.round(W * 0.5));
  const rightCenter = detectGarmentCenter(data, W, H, info.channels, Math.round(W * 0.5), W);

  // Front left-chest hit (placed slightly right of left garment's true centerline = wearer's left chest)
  const frontW = Math.round(W * 0.085);
  const frontBuf = await sharp(frontPng).resize(frontW, null, { fit: 'inside' }).toBuffer();
  const frontMeta = await sharp(frontBuf).metadata();
  const frontLeft = Math.round(leftCenter + W * 0.028);
  const frontTop = Math.round(H * 0.34);

  // Back statement print (dead-centered on right garment's true centerline)
  const backW = Math.round(W * 0.19);
  const backBuf = await sharp(backPng).resize(backW, null, { fit: 'inside' }).toBuffer();
  const backMeta = await sharp(backBuf).metadata();
  const backLeft = Math.round(rightCenter - backMeta.width / 2);
  const backTop = Math.round(H * 0.27);

  await sharp(blankPath)
    .composite([
      { input: frontBuf, left: frontLeft, top: frontTop, blend: 'over' },
      { input: backBuf, left: backLeft, top: backTop, blend: 'over' },
    ])
    .jpeg({ quality: 92 })
    .toFile(outPath);

  // Also export isolated single-view references for Google Flow so back graphics never leak onto sleeves in front shots
  const halfW = Math.round(W * 0.5);
  const frontRefPath = outPath.replace(/(_mockup)?\.jpe?g$/i, '_front_ref.jpg');
  const backRefPath = outPath.replace(/(_mockup)?\.jpe?g$/i, '_back_ref.jpg');

  await sharp(outPath)
    .extract({ left: 0, top: 0, width: halfW, height: H })
    .jpeg({ quality: 92 })
    .toFile(frontRefPath);

  await sharp(outPath)
    .extract({ left: halfW, top: 0, width: W - halfW, height: H })
    .jpeg({ quality: 92 })
    .toFile(backRefPath);

  console.log(`✓ Composited (L_cx=${leftCenter}, R_cx=${rightCenter}) Front (${frontMeta.width}x${frontMeta.height}) + Back (${backMeta.width}x${backMeta.height}) -> ${path.basename(outPath)} (+ _front_ref / _back_ref)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
