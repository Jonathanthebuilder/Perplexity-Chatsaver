import { build, context } from 'esbuild';
import { cp, copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
const watch = process.argv.includes('--watch');

const shared = {
  bundle: true,
  target: ['chrome111'],
  logLevel: 'info',
  loader: { '.css': 'text' },
  legalComments: 'none'
};

async function bundle(entry, outfile, format = 'iife') {
  return build({
    ...shared,
    entryPoints: [path.join(root, entry)],
    outfile: path.join(dist, outfile),
    format
  });
}

async function copyStatic() {
  await copyFile(path.join(root, 'src/manifest.json'), path.join(dist, 'manifest.json'));
  await copyFile(path.join(root, 'src/popup/popup.html'), path.join(dist, 'popup.html'));
  await copyFile(path.join(root, 'src/popup/popup.css'), path.join(dist, 'popup.css'));
  await copyFile(path.join(root, 'src/library/library.html'), path.join(dist, 'library.html'));
  await copyFile(path.join(root, 'src/library/library.css'), path.join(dist, 'library.css'));
  await cp(path.join(root, 'src/assets/icons'), path.join(dist, 'assets/icons'), { recursive: true });
}

async function main() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  if (!watch) {
    await Promise.all([
      bundle('src/content/content.js', 'content.js'),
      bundle('src/content/page-bridge.js', 'page-bridge.js'),
      bundle('src/background/service-worker.js', 'background.js', 'esm'),
      bundle('src/popup/popup.js', 'popup.js'),
      bundle('src/library/library.js', 'library.js')
    ]);
    await copyStatic();
    console.log('Built dist/');
    return;
  }

  const contexts = await Promise.all([
    context({ ...shared, entryPoints: [path.join(root, 'src/content/content.js')], outfile: path.join(dist, 'content.js'), format: 'iife' }),
    context({ ...shared, entryPoints: [path.join(root, 'src/content/page-bridge.js')], outfile: path.join(dist, 'page-bridge.js'), format: 'iife' }),
    context({ ...shared, entryPoints: [path.join(root, 'src/background/service-worker.js')], outfile: path.join(dist, 'background.js'), format: 'esm' }),
    context({ ...shared, entryPoints: [path.join(root, 'src/popup/popup.js')], outfile: path.join(dist, 'popup.js'), format: 'iife' }),
    context({ ...shared, entryPoints: [path.join(root, 'src/library/library.js')], outfile: path.join(dist, 'library.js'), format: 'iife' })
  ]);
  await Promise.all(contexts.map((ctx) => ctx.watch()));
  await copyStatic();
  console.log('Watching src/ → dist/ (Ctrl+C to stop)');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
