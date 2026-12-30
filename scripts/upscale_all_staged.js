/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const workspaceRoot = 'C:\\Users\\User\\.gemini\\antigravity-ide\\scratch';
const notApprovedDir = path.join(workspaceRoot, 'cardano-merch', 'branding', 'designs', '02_staged');

function getPngDimensions(filePath) {
  const buffer = Buffer.alloc(8);
  const fd = fs.openSync(filePath, 'r');
  fs.readSync(fd, buffer, 0, 8, 16);
  fs.closeSync(fd);
  const width = buffer.readUInt32BE(0);
  const height = buffer.readUInt32BE(4);
  return { width, height, format: 'PNG' };
}

function getJpegDimensions(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buffer = Buffer.alloc(4);
  fs.readSync(fd, buffer, 0, 2, 0);
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    fs.closeSync(fd);
    throw new Error("Not a valid JPEG file");
  }
  let offset = 2;
  const maxScan = 1024 * 1024;
  while (offset < maxScan) {
    fs.readSync(fd, buffer, 0, 4, offset);
    if (buffer[0] !== 0xff) {
      let searchOffset = offset;
      let found = false;
      while (searchOffset < maxScan) {
        fs.readSync(fd, buffer, 0, 1, searchOffset);
        if (buffer[0] === 0xff) {
          fs.readSync(fd, buffer, 0, 4, searchOffset);
          offset = searchOffset;
          found = true;
          break;
        }
        searchOffset++;
      }
      if (!found) break;
    }
    const marker = buffer[1];
    const length = buffer.readUInt16BE(2);
    if (marker === 0xc0 || marker === 0xc2) {
      const dimBuffer = Buffer.alloc(5);
      fs.readSync(fd, dimBuffer, 0, 5, offset + 4);
      fs.closeSync(fd);
      const height = dimBuffer.readUInt16BE(1);
      const width = dimBuffer.readUInt16BE(3);
      return { width, height, format: 'JPEG' };
    }
    offset += 2 + length;
  }
  fs.closeSync(fd);
  throw new Error("Could not find SOF marker in JPEG");
}

function getImageDimensions(filePath) {
  const buffer = Buffer.alloc(4);
  const fd = fs.openSync(filePath, 'r');
  fs.readSync(fd, buffer, 0, 4, 0);
  fs.closeSync(fd);
  if (buffer.toString('hex', 0, 4) === '89504e47') {
    return getPngDimensions(filePath);
  } else if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    return getJpegDimensions(filePath);
  } else {
    throw new Error("Unsupported image format");
  }
}

async function upscaleImage(inputPath, targetWidth, targetHeight) {
  const tempPath = inputPath + '.tmp.png';
  const meta = await sharp(inputPath).metadata();
  const resized = sharp(inputPath).resize(targetWidth, targetHeight, {
    kernel: 'lanczos3',
    fit: 'contain',
    background: { r: 0, g: 0, b: 0, alpha: 0 }
  });

  if (meta.hasAlpha) {
    const { data, info } = await resized.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 3; i < data.length; i += 4) {
      data[i] = data[i] >= 128 ? 255 : 0;
    }
    await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
      .png()
      .toFile(tempPath);
  } else {
    await resized.toFile(tempPath);
  }
  
  if (fs.existsSync(inputPath)) {
    fs.unlinkSync(inputPath);
  }
  // Standardize target format to PNG with correct name
  const finalPngPath = inputPath.replace(/\.jpe?g$/i, '.png');
  fs.renameSync(tempPath, finalPngPath);
  console.log(`  ✓ Upscaled and converted to PNG: ${path.basename(finalPngPath)} (${targetWidth}x${targetHeight})`);
}

async function main() {
  console.log('============================================');
  console.log('🚀 AUTOMATED HIGH-RESOLUTION DESIGN UPSCALER');
  console.log('============================================');

  if (!fs.existsSync(notApprovedDir)) {
    console.log("Staging directory not found. Skipping.");
    return;
  }

  const files = fs.readdirSync(notApprovedDir).filter(f => f.endsWith('.json'));

  for (const file of files) {
    const jsonPath = path.join(notApprovedDir, file);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    } catch (e) {
      console.error(`Error parsing ${file}:`, e.message);
      continue;
    }

    const { canvas_size, target_asset_path } = data.placement;
    if (!canvas_size || !target_asset_path) continue;

    // Resolve target path to local format
    const localImagePath = target_asset_path.replace('c:/Users/User/.gemini/antigravity-ide/scratch', workspaceRoot).replace(/\//g, '\\');
    
    // Check if file exists under png or jpg extension
    let imagePathToUse = localImagePath;
    if (!fs.existsSync(imagePathToUse)) {
      const altJpg = localImagePath.replace(/\.png$/i, '.jpg');
      const altJpeg = localImagePath.replace(/\.png$/i, '.jpeg');
      if (fs.existsSync(altJpg)) {
        imagePathToUse = altJpg;
      } else if (fs.existsSync(altJpeg)) {
        imagePathToUse = altJpeg;
      }
    }

    if (!fs.existsSync(imagePathToUse)) {
      console.log(`- Asset not found for ${data.name} (checked: ${path.basename(localImagePath)})`);
      continue;
    }

    try {
      const { width, height } = getImageDimensions(imagePathToUse);
      const [targetWidth, targetHeight] = canvas_size;

      if (width !== targetWidth || height !== targetHeight) {
        console.log(`- Upscaling ${data.name} from ${width}x${height} to target ${targetWidth}x${targetHeight}...`);
        await upscaleImage(imagePathToUse, targetWidth, targetHeight);
        
        // If image format changed from JPG to PNG, update the target path inside the JSON metadata shell too
        if (imagePathToUse.endsWith('.jpg') || imagePathToUse.endsWith('.jpeg')) {
          data.placement.target_asset_path = target_asset_path.replace(/\.jpe?g$/i, '.png');
          fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
          console.log(`  ✓ Updated JSON metadata target_asset_path to .png`);
        }
      } else {
        console.log(`- ${data.name} is already high-resolution: ${width}x${height} (Matches target).`);
      }
    } catch (err) {
      console.error(`- Error processing image for ${data.name}:`, err.message);
    }
  }
}

main().catch(console.error);
