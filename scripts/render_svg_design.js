/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
const sharp = require('c:/Users/User/.gemini/antigravity-ide/scratch/cardano-merch/node_modules/sharp');

async function main() {
  const [svgPath, outPngPath, wStr, hStr] = process.argv.slice(2);
  if (!svgPath || !outPngPath) {
    console.error('Usage: node render_svg_design.js <input.svg> <output.png> [width] [height]');
    process.exit(1);
  }
  const width = parseInt(wStr || '3600', 10);
  const height = parseInt(hStr || '4800', 10);

  const svgBuf = fs.readFileSync(svgPath);
  const { data, info } = await sharp(svgBuf, { limitInputPixels: false })
    .resize(width, height, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Enforce strict binary alpha (0 or 255) for DTG zero-halo compliance
  for (let i = 3; i < data.length; i += 4) {
    data[i] = data[i] >= 128 ? 255 : 0;
  }

  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toFile(outPngPath);

  console.log(`✓ Rendered binary-alpha 300 DPI PNG: ${path.basename(outPngPath)} (${info.width}x${info.height})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
