import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT_DIR = process.cwd();
const PATCH_ZIP = path.join(ROOT_DIR, 'public', 'chintamani-changes.zip');
const PATCH_MANIFEST = path.join(ROOT_DIR, 'public', 'latest-patch.json');
const FULL_ZIP = path.join(ROOT_DIR, 'public', 'chintamani-full-project.zip');
const FULL_MANIFEST = path.join(ROOT_DIR, 'public', 'full-project-manifest.json');

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.aistudio',
  '.playwright-cli',
  '.next',
  '.turbo',
]);

const EXCLUDED_PATH_PREFIXES = ['public/assets/aistudio/'];

const EXCLUDED_FILES = new Set([
  '.DS_Store',
  'Thumbs.db',
  'bun.lock',
  'bun.lockb',
  'package-lock.json',
  'yarn.lock',
  'public/latest-patch.json',
  'public/full-project-manifest.json',
]);

function shouldExclude(relPath: string, isDir: boolean): boolean {
  const normalized = relPath.split(path.sep).join('/').replace(/^\.\//, '');
  const baseName = path.basename(normalized);

  if (isDir) {
    if (EXCLUDED_DIRS.has(baseName)) return true;
    for (const prefix of EXCLUDED_PATH_PREFIXES) {
      if (`${normalized}/`.startsWith(prefix)) return true;
    }
    return false;
  }

  // Never include real secret env files — only .env.example is allowed
  if (baseName === '.env' || (baseName.startsWith('.env.') && baseName !== '.env.example')) {
    return true;
  }

  // Never pack generated archives, manifests, or non-pnpm lockfiles
  if (normalized.endsWith('.zip') && normalized.startsWith('public/')) return true;
  if (EXCLUDED_FILES.has(baseName) || EXCLUDED_FILES.has(normalized)) return true;

  for (const prefix of EXCLUDED_PATH_PREFIXES) {
    if (normalized.startsWith(prefix)) return true;
  }

  return false;
}

function collectAllFiles(dir: string, baseRel = ''): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const files: string[] = [];

  for (const entry of entries) {
    const rel = baseRel ? path.join(baseRel, entry.name) : entry.name;
    const abs = path.join(dir, entry.name);
    if (shouldExclude(rel, entry.isDirectory())) continue;

    if (entry.isDirectory()) {
      files.push(...collectAllFiles(abs, rel));
    } else if (entry.isFile()) {
      files.push(rel.split(path.sep).join('/'));
    }
  }

  return files;
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const year = Math.max(1980, date.getFullYear()) - 1980;
  const dosDate =
    ((year & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function buildZip(relPaths: string[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const relPath of relPaths) {
    const absPath = path.join(ROOT_DIR, relPath);
    const rawData = fs.readFileSync(absPath);
    const stat = fs.statSync(absPath);
    const compressed = zlib.deflateRawSync(rawData, { level: 9 });
    const useDeflate = compressed.length < rawData.length;
    const payload = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(rawData);
    const nameBuf = Buffer.from(relPath, 'utf8');
    const { dosTime, dosDate } = dosTimeDate(stat.mtime);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(relPaths.length, 8);
  eocd.writeUInt16LE(relPaths.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function parseCliArgs(argv: string[]) {
  let label = 'Changed Files';
  let exportAll = false;
  let fullSnapshot = false;
  const requestedFiles: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--all') {
      exportAll = true;
    } else if (arg === '--full') {
      fullSnapshot = true;
      exportAll = true;
    } else if (arg === '--label' && argv[i + 1]) {
      label = argv[i + 1];
      i += 1;
    } else if (!arg.startsWith('--')) {
      requestedFiles.push(arg);
    }
  }

  return { label, exportAll, fullSnapshot, requestedFiles };
}

const { label, exportAll, fullSnapshot, requestedFiles } = parseCliArgs(process.argv.slice(2));

let files: string[];
if (exportAll) {
  files = collectAllFiles(ROOT_DIR);
} else {
  if (requestedFiles.length === 0) {
    console.error(
      'Usage: tsx scripts/export_project_zip.ts --label "<step>" <file1> <file2> ... (or --all / --full)',
    );
    process.exit(1);
  }

  const unique = new Set<string>();
  for (const inputPath of requestedFiles) {
    const normalized = inputPath.replace(/^\/+/, '').replace(/^\.\//, '');
    const absPath = path.resolve(ROOT_DIR, normalized);
    if (!absPath.startsWith(ROOT_DIR + path.sep) && absPath !== ROOT_DIR) {
      throw new Error(`Refusing to export path outside workspace: ${inputPath}`);
    }
    const rel = path.relative(ROOT_DIR, absPath).split(path.sep).join('/');
    if (shouldExclude(rel, false)) {
      throw new Error(`Refusing to export excluded/secret file: ${rel}`);
    }
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
      throw new Error(`File not found for export: ${rel}`);
    }
    unique.add(rel);
  }
  files = Array.from(unique).sort((a, b) => a.localeCompare(b));
}

const outputZip = fullSnapshot ? FULL_ZIP : PATCH_ZIP;
const manifestPath = fullSnapshot ? FULL_MANIFEST : PATCH_MANIFEST;

const zipBuffer = buildZip(files);
const sha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
fs.mkdirSync(path.dirname(outputZip), { recursive: true });
fs.writeFileSync(outputZip, zipBuffer);

const manifest = {
  label,
  archiveName: path.basename(outputZip),
  fileCount: files.length,
  bytes: zipBuffer.length,
  sha256,
  files,
  updatedAt: new Date().toISOString(),
};
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

console.log(
  `Exported ${files.length} file(s) [${label}] -> ${path.relative(ROOT_DIR, outputZip)} (${zipBuffer.length} bytes, sha256:${sha256.slice(0, 12)})`,
);
