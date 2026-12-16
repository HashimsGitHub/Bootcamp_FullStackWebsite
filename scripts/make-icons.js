// Generates the PWA icons in public/icons from a simple SVG badge.
// Run `npm run icons` after changing ICON_COLOUR or the SVG below.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ICON_COLOUR = process.env.ICON_COLOUR || '#1e5b42';
const BACKGROUND = '#0d0f13';
const outputDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/icons');

// A rounded badge with three abstract team-mates standing together: a
// "community" mark that fits any sport the admin chooses. Keep important
// shapes inside the central 80% so the maskable version is not cropped.
function badgeSvg({ maskable }) {
  const radius = maskable ? 0 : 112;
  const person = (x, y, scale) => `
  <g transform="translate(${x} ${y}) scale(${scale})" fill="#ffffff">
    <circle cx="0" cy="-46" r="30"/>
    <path d="M-52 60c0-40 24-66 52-66s52 26 52 66v10h-104z"/>
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="${BACKGROUND}"/>
  <circle cx="256" cy="256" r="160" fill="${ICON_COLOUR}"/>
  ${person(176, 252, 0.82)}
  ${person(336, 252, 0.82)}
  ${person(256, 240, 1)}
  <path d="M150 346c30 18 66 26 106 26s76-8 106-26" fill="none" stroke="#ffffff" stroke-opacity="0.5" stroke-width="10" stroke-linecap="round"/>
</svg>
`;
}

const OUTPUTS = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true }
];

async function main() {
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(path.join(outputDirectory, 'icon.svg'), badgeSvg({ maskable: false }));

  for (const { file, size, maskable } of OUTPUTS) {
    await sharp(Buffer.from(badgeSvg({ maskable })))
      .resize(size, size)
      .png({ compressionLevel: 9 })
      .toFile(path.join(outputDirectory, file));
  }

  console.log(`Icons written to ${path.relative(process.cwd(), outputDirectory)}.`);
}

main().catch((error) => {
  console.error(error.message || 'Icon generation failed.');
  process.exitCode = 1;
});
