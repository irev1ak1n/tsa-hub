// Writes public/third-party-notices.txt: the licence text of every library and
// font that ships inside the website and the app. MIT and the SIL Open Font
// License both require their notice to travel with each copy.
//
//   npm run licenses

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUTPUT = 'public/third-party-notices.txt';

export function shippedPackages() {
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
    const root = JSON.parse(readFileSync('package.json', 'utf8'));
    const paths = Object.entries(lock.packages)
        .filter(([path, info]) => path && !info.dev)
        .map(([path]) => path);
    // The native runtime is a build dependency on npm but is compiled into the app.
    if (root.devDependencies['@capacitor/ios']) paths.push('node_modules/@capacitor/ios');
    return [...new Set(paths)].sort().map((path) => {
        const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
        return { path, name: pkg.name, version: pkg.version, license: pkg.license || 'see licence text' };
    });
}

export function buildNotices(packages = shippedPackages()) {
    const sections = packages.map(({ path, name, version, license }) => {
        const file = existsSync(path) && readdirSync(path).find((f) => /^(licen[cs]e|copying|ofl)(\.|$)/i.test(f));
        const text = file
            ? readFileSync(join(path, file), 'utf8').replace(/\r\n/g, '\n').trim()
            : `No licence file is included in this package. Its package.json declares: ${license}.`;
        return `${'='.repeat(70)}\n${name} ${version} (${license})\n${'='.repeat(70)}\n\n${text}`;
    });
    return `TSA Hub uses the open source software and fonts listed below.\n\n${sections.join('\n\n')}\n`;
}

if (process.argv[1]?.endsWith('thirdPartyNotices.mjs')) {
    mkdirSync('public', { recursive: true });
    writeFileSync(OUTPUT, buildNotices());
    console.log(`Wrote ${OUTPUT}`);
}
