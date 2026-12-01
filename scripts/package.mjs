import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const name = `perplexity-memo-v${version}`;
const release = path.join(root, 'release');
const stage = path.join(release, name);

try {
  await access(path.join(root, 'dist', 'manifest.json'));
} catch {
  throw new Error('dist/manifest.json is missing. Run `npm run build` first.');
}

await rm(release, { recursive: true, force: true });
await mkdir(stage, { recursive: true });

// The unpacked extension itself.
await cp(path.join(root, 'dist'), path.join(stage, 'extension'), { recursive: true });

// Friend-facing guide + screenshots + technical readme.
await cp(path.join(root, 'INSTALL.html'), path.join(stage, 'INSTALL.html'));
await cp(path.join(root, 'INSTALL.md'), path.join(stage, 'INSTALL.md'));
await cp(path.join(root, 'README.md'), path.join(stage, 'README.md'));
await cp(path.join(root, 'README.zh-CN.md'), path.join(stage, 'README.zh-CN.md'));
await cp(path.join(root, 'docs'), path.join(stage, 'docs'), { recursive: true });

const builtAt = new Date().toISOString();
await writeFile(
  path.join(stage, 'VERSION.txt'),
  [
    `Perplexity Memo v${version}`,
    `Built: ${builtAt}`,
    'Minimum Chrome: 111',
    'Unofficial extension. Local-only. No telemetry.',
    ''
  ].join('\n')
);

async function packageZip(zipName, directory, keepParent = false) {
  const zipPath = path.join(release, zipName);
  const cwd = keepParent ? path.dirname(directory) : directory;
  const entry = keepParent ? path.basename(directory) : '.';

  try {
    execFileSync('zip', ['-r', '-q', zipPath, entry], { cwd });
  } catch {
    // macOS fallback when zip is unavailable.
    await rm(zipPath, { force: true });
    const options = keepParent ? ['--keepParent'] : [];
    execFileSync('ditto', ['-c', '-k', ...options, directory, zipPath]);
  }

  const zipBytes = await readFile(zipPath);
  const checksum = createHash('sha256').update(zipBytes).digest('hex');
  await writeFile(`${zipPath}.sha256`, `${checksum}  ${zipName}\n`);

  const size = (await stat(zipPath)).size;
  const mb = (size / (1024 * 1024)).toFixed(2);
  console.log(`Packaged ${zipName} (${mb} MB)`);
  console.log(`  zip:    ${zipPath}`);
  console.log(`  sha256: ${checksum}`);
}

await packageZip(`${name}.zip`, stage, true);
await packageZip(`${name}-unpacked.zip`, path.join(stage, 'extension'));
