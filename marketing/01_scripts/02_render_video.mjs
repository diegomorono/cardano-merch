import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Multi-Scene Story Video Assembler (FFmpeg)
 * Assembles real human lifestyle video clips (from Google Flow/Veo/Kling or camera footage)
 * with optional voiceover/audio and clean captions into a final 1080x1080 or 1080x1920 MP4.
 *
 * Usage:
 *   node 02_render_video.mjs <output_name> <clip1.mp4> <clip2.mp4> [clip3.mp4] [--audio track.mp3|wav]
 */
const args = process.argv.slice(2);
const audioIdx = args.indexOf('--audio');
let audioPath = null;
if (audioIdx !== -1 && args[audioIdx + 1]) {
  audioPath = args[audioIdx + 1];
  args.splice(audioIdx, 2);
}

const [outName, ...clips] = args;
if (!outName || clips.length < 2) {
  console.error('Usage: node 02_render_video.mjs <output_name> <clip1.mp4> <clip2.mp4> [clip3.mp4] [--audio track.mp3]');
  console.error('Note: Clips must be real human/lifestyle motion scenes, NEVER static flat-lay zooms.');
  process.exit(1);
}

for (const c of clips) {
  if (!fs.existsSync(c)) {
    console.error(`Missing clip: ${c}`);
    process.exit(1);
  }
}

const outDir = path.join(process.cwd(), 'cardano-merch', 'marketing', '05_rendered_videos');
fs.mkdirSync(outDir, { recursive: true });
const outMp4 = path.join(outDir, `${outName}.mp4`);

const inputs = clips.flatMap((c) => ['-i', c]);
if (audioPath && fs.existsSync(audioPath)) {
  inputs.push('-i', audioPath);
}

const scaleFilters = clips.map((_, idx) => `[${idx}:v]scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080,setsar=1,fps=30[v${idx}]`).join(';');
const concatInputs = clips.map((_, idx) => `[v${idx}]`).join('');
const filterComplex = `${scaleFilters};${concatInputs}concat=n=${clips.length}:v=1:a=0,format=yuv420p[vout]`;

const ffmpegArgs = ['-y', ...inputs, '-filter_complex', filterComplex, '-map', '[vout]'];
if (audioPath && fs.existsSync(audioPath)) {
  ffmpegArgs.push('-map', `${clips.length}:a`, '-shortest', '-c:a', 'aac');
}
ffmpegArgs.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outMp4);

execFileSync('ffmpeg', ffmpegArgs, { stdio: 'inherit' });
console.log(`✓ Assembled multi-scene story MP4: ${outMp4}`);
