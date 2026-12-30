import * as esbuild from 'esbuild';

const isTest = process.argv.includes('--test');

async function main() {
  if (isTest) {
    await esbuild.build({
      entryPoints: ['test/diffEngine.test.ts'],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node18',
      mainFields: ['module', 'main'],
      outfile: 'dist-test/diffEngine.test.js',
      sourcemap: true,
    });
    console.log('Built dist-test/diffEngine.test.js');
    return;
  }

  await esbuild.build({
    entryPoints: ['src/extension.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    mainFields: ['module', 'main'],
    outfile: 'dist/extension.js',
    external: ['vscode'],
    minify: true,
    sourcemap: false,
  });
  console.log('Built dist/extension.js');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
