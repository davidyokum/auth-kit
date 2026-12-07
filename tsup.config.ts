import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { defineConfig } from 'tsup';
import { adminStyles } from './src/admin/ui/styles.js';
import { accountProfileStyles, authKitStyles } from './src/client/styles.js';

// Entries that are React client modules. Rollup's tree-shaking pass drops module-level directives,
// so `'use client'` is put back after the build. `ribbon/index` stays WITHOUT `'use client'` so its
// pure helpers (`environmentRibbonModel`, `environmentMetadata`) remain server-callable in RSC, while
// `ribbon/client` and any shared chunk defining `EnvironmentRibbon` carry `'use client'`.
const CLIENT_ENTRIES = ['client/index', 'dev/menu', 'ribbon/client', 'admin/ui', 'backdrops/react', 'backdrops/picker', 'resources/ui', 'preview/index'];

async function restoreUseClient(): Promise<void> {
  for (const entry of CLIENT_ENTRIES) {
    const file = `dist/${entry}.js`;
    const code = await readFile(file, 'utf8');
    if (code.startsWith("'use client';")) continue;
    await writeFile(file, `'use client';\n${code}`);
  }
  const distEntries = await readdir('dist');
  for (const name of distEntries) {
    if (!/^chunk-.*\.js$/.test(name)) continue;
    const chunkPath = `dist/${name}`;
    const code = await readFile(chunkPath, 'utf8');
    if (
      (code.includes('function EnvironmentRibbon(') || code.includes('function PersonAvatar(')) &&
      !code.startsWith("'use client';")
    ) {
      await writeFile(chunkPath, `'use client';\n${code}`);
    }
  }
  const cssOutputs: readonly [string, string][] = [
    ['dist/admin/styles.css', `${adminStyles}\n`],
    ['dist/client/styles.css', `${authKitStyles}\n\n${accountProfileStyles}\n`],
  ];
  for (const [outPath, css] of cssOutputs) {
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, css);
  }
}

// One entry per public subpath. Dependencies and peer dependencies (including
// subpaths such as `next/server` and `aws-cdk-lib/aws-cognito`) stay external.
export default defineConfig({
  entry: {
    'amplify/index': 'src/amplify/index.ts',
    'amplify/pre-sign-up': 'src/amplify/pre-sign-up.ts',
    'amplify/custom-message': 'src/amplify/custom-message.ts',
    'server/index': 'src/server/index.ts',
    'proxy/index': 'src/proxy/index.ts',
    'testing/index': 'src/testing/index.ts',
    'testing/matrix-server': 'src/testing/matrix-server.ts',
    'client/index': 'src/client/index.ts',
    'admin/index': 'src/admin/index.ts',
    'admin/ui': 'src/admin/ui/index.tsx',
    'admin/cdk': 'src/admin/cdk.ts',
    'accounts/index': 'src/accounts/index.ts',
    'resources/index': 'src/resources/index.ts',
    'resources/ui': 'src/resources/ui.tsx',
    'dev/index': 'src/dev/index.ts',
    'dev/menu': 'src/dev/menu.tsx',
    'ribbon/index': 'src/dev/ribbon.tsx',
    'ribbon/client': 'src/dev/ribbon-client.tsx',
    'backdrops/index': 'src/backdrops/index.ts',
    'backdrops/react': 'src/backdrops/react.tsx',
    // Dev only: carries the backdrop picker marker that check-prod-build looks for.
    'backdrops/picker': 'src/backdrops/picker.tsx',
    'themes/index': 'src/themes/index.ts',
    // Preview mode (ADR 0025): the card with sample data, for design tools and screenshots. Carries the
    // preview marker that check-prod-build looks for. Its standalone file is built by build-preview.mjs.
    'preview/index': 'src/preview/index.ts',
    // The `auth-kit` command (not a subpath).
    'bin/auth-kit': 'src/dev/bin.ts',
  },
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  // tsup's declaration build sets `baseUrl`, which TypeScript 6 deprecates.
  dts: { compilerOptions: { ignoreDeprecations: '6.0' } },
  // No source maps in the package: they'd embed all of src/ (the tarball check refuses .map files).
  // The build is unminified ESM, so stack traces stay readable without them.
  sourcemap: false,
  clean: true,
  splitting: true,
  treeshake: true,
  onSuccess: restoreUseClient,
});
