import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

/**
 * Generates Chintamani's continuous Aurel-style scroll-scrubbed craft film
 * using Gemini Omni 1.2 Flash (`gemini-omni-1.2-flash`) keyframe interpolation
 * between the 5 matching cream-studio plates in `src/assets/images/`.
 *
 * Usage:
 *   GEMINI_API_KEY=... pnpm run generate:craft-video
 *
 * Output:
 *   - 4 intermediate transition clips in `tmp/craft-video/`
 *   - Final keyframe-dense, faststart MP4 in `public/media/chintamani-craft-scroll.mp4`
 *     (automatically picked up by `CraftScrollStage.tsx` with zero code changes!)
 */

const MODEL = 'gemini-omni-1.2-flash';
const IMAGES_DIR = path.resolve('src/assets/images');
const WORK_DIR = path.resolve('tmp/craft-video');
const OUT_MP4 = path.resolve('public/media/chintamani-craft-scroll.mp4');

interface SegmentSpec {
  id: string;
  startFile: string;
  endFile: string;
  duration: '4s' | '5s';
  prompt: string;
}

const SEGMENTS: SegmentSpec[] = [
  {
    id: '01-metal-to-pour',
    startFile: 'au_plate_01_metal.jpg',
    endFile: 'au_plate_02_pour.jpg',
    duration: '4s',
    prompt:
      'Use the first image as the starting frame and the second image as the final frame. Single unbroken luxury studio shot on the exact same seamless warm cream plaster backdrop, zero scene cuts. The raw solid brass ingots warm and glow amber as they rise gently into a matte black graphite crucible held by dark tongs, which tilts smoothly to pour a continuous glowing ribbon of molten liquid brass straight down into the center sprue of a cylindrical dark split sand-casting mold. Subtle warm light glow on the metal only. Silent, no dialogue, no text, no logos.',
  },
  {
    id: '02-pour-to-cast',
    startFile: 'au_plate_02_pour.jpg',
    endFile: 'au_plate_03_cast.jpg',
    duration: '4s',
    prompt:
      'Use the first image as the starting frame and the second image as the final frame. Single unbroken luxury studio shot on the exact same seamless warm cream plaster backdrop, zero scene cuts. The molten brass stream completes filling the cylindrical dark sand-casting mold; the crucible and tongs withdraw smoothly upward out of frame; the cooled dark sand mold rises gently and cleanly splits apart into two halves sliding horizontally outward to reveal the freshly cast solid unlacquered brass pedestal diya lamp hovering calmly in the center. Silent, no dialogue, no text, no logos.',
  },
  {
    id: '03-cast-to-weigh',
    startFile: 'au_plate_03_cast.jpg',
    endFile: 'au_plate_04_weigh.jpg',
    duration: '4s',
    prompt:
      'Use the first image as the starting frame and the second image as the final frame. Single unbroken luxury studio shot on the exact same seamless warm cream plaster backdrop, zero scene cuts. The two dark sand-casting mold halves recede smoothly out of the frame as the cast solid brass pedestal diya lowers slowly with physical weight and settles gracefully onto the minimalist dark brass apothecary balance pan, rotating slightly to catch soft warm specular light along its scalloped rim. Silent, no dialogue, no text, no logos.',
  },
  {
    id: '04-weigh-to-sanctum',
    startFile: 'au_plate_04_weigh.jpg',
    endFile: 'au_plate_05_sanctum.jpg',
    duration: '4s',
    prompt:
      'Use the first image as the starting frame and the second image as the final frame. Single unbroken luxury studio shot on the exact same seamless warm cream plaster backdrop, zero scene cuts. The balance pan descends quietly and transforms into a smooth cylindrical porous cream travertine stone plinth with two small raw brass pieces and a five-mukhi rudraksha bead resting calmly beside its base. The finished solid brass pedestal diya hovers slightly above the plinth as its cotton wick ignites gently with a single serene warm flame. Silent, no dialogue, no text, no logos.',
  },
];

function readBase64Jpeg(filename: string): string {
  const fullPath = path.join(IMAGES_DIR, filename);
  return fs.readFileSync(fullPath).toString('base64');
}

function hasFfmpeg(): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function generateSegment(ai: GoogleGenAI, spec: SegmentSpec): Promise<string> {
  const outPath = path.join(WORK_DIR, `${spec.id}.mp4`);
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 10_000) {
    console.log(`[skip] ${spec.id} already exists -> ${outPath}`);
    return outPath;
  }

  console.log(`[gen]  ${spec.id} (${spec.startFile} -> ${spec.endFile}, ${spec.duration})...`);
  const interaction = await ai.interactions.create({
    model: MODEL,
    input: [
      { type: 'image', data: readBase64Jpeg(spec.startFile), mime_type: 'image/jpeg' },
      { type: 'image', data: readBase64Jpeg(spec.endFile), mime_type: 'image/jpeg' },
      { type: 'text', text: spec.prompt },
    ],
    response_format: {
      type: 'video',
      aspect_ratio: '16:9',
      resolution: '1080p',
      duration: spec.duration,
    },
  });

  const videoData = interaction.output_video?.data;
  if (!videoData) {
    throw new Error(`No video data returned for segment ${spec.id}`);
  }

  fs.writeFileSync(outPath, Buffer.from(videoData, 'base64'));
  console.log(`[done] ${spec.id} -> ${outPath}`);
  return outPath;
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error(
      'Missing GEMINI_API_KEY. Run:\n  $env:GEMINI_API_KEY="your-key"; pnpm run generate:craft-video',
    );
    process.exit(1);
  }

  fs.mkdirSync(WORK_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });

  const ai = new GoogleGenAI({ apiKey });
  const clipPaths: string[] = [];

  for (const spec of SEGMENTS) {
    const clip = await generateSegment(ai, spec);
    clipPaths.push(clip);
  }

  const concatListPath = path.join(WORK_DIR, 'concat.txt');
  fs.writeFileSync(
    concatListPath,
    clipPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n') + '\n',
    'utf8',
  );

  if (!hasFfmpeg()) {
    console.log('\nAll 4 clips generated, but `ffmpeg` was not found on PATH.');
    console.log('Install ffmpeg and stitch with dense keyframes for silky scroll-scrubbing:');
    console.log(
      `  ffmpeg -f concat -safe 0 -i "${concatListPath}" -an -c:v libx264 -pix_fmt yuv420p -g 4 -keyint_min 2 -sc_threshold 0 -crf 21 -movflags +faststart "${OUT_MP4}"`,
    );
    return;
  }

  console.log('\n[stitch] Encoding keyframe-dense faststart MP4 for smooth browser scrubbing...');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatListPath,
      '-an',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-g',
      '4',
      '-keyint_min',
      '2',
      '-sc_threshold',
      '0',
      '-crf',
      '21',
      '-movflags',
      '+faststart',
      OUT_MP4,
    ],
    { stdio: 'inherit' },
  );

  const sizeMb = (fs.statSync(OUT_MP4).size / (1024 * 1024)).toFixed(2);
  console.log(`\n[ready] ${OUT_MP4} (${sizeMb} MB) — CraftScrollStage will scrub it automatically.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
