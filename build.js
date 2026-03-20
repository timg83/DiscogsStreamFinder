import * as esbuild from 'esbuild';

const common = { bundle: true, platform: 'browser', target: 'chrome112' };

await Promise.all([
  esbuild.build({
    ...common,
    entryPoints: ['background.js'],
    outfile: 'dist/background.js',
    format: 'esm',
  }),
  esbuild.build({
    ...common,
    entryPoints: ['content/discogs-injector.js'],
    outfile: 'dist/content.js',
    format: 'iife',
  }),
  esbuild.build({
    ...common,
    entryPoints: ['popup/popup.js'],
    outfile: 'dist/popup.js',
    format: 'iife',
  }),
]);

console.log('Build complete -> dist/');
