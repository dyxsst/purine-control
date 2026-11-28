// GitHub Pages serves 404.html for unknown paths. A copy of index.html lets
// deep links like /purine-control/pergamino load the app directly.
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
if (existsSync(new URL('index.html', dist))) {
  copyFileSync(new URL('index.html', dist), new URL('404.html', dist));
  writeFileSync(new URL('.nojekyll', dist), '');
  console.log('postbuild: 404.html and .nojekyll written');
}
