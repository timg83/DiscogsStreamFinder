/**
 * Generates extension icons in three sizes.
 * Design: Spotify-green rounded square + white play triangle.
 * Run: node scripts/generate-icons.js
 */
import sharp from 'sharp';
import { mkdirSync } from 'fs';

mkdirSync('icons', { recursive: true });

// SVG designed on a 128×128 canvas — sharp scales it cleanly to smaller sizes.
const svgTemplate = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
  <!-- Background: Spotify-green rounded square -->
  <rect width="128" height="128" rx="24" fill="#1DB954"/>

  <!-- Vinyl record ring (subtle, only noticeable at 48+ px) -->
  <circle cx="64" cy="64" r="44" fill="none" stroke="white" stroke-width="5" opacity="0.25"/>
  <circle cx="64" cy="64" r="28" fill="none" stroke="white" stroke-width="3" opacity="0.18"/>
  <circle cx="64" cy="64" r="8" fill="white" opacity="0.22"/>

  <!-- Play triangle -->
  <polygon points="50,36 50,92 96,64" fill="white"/>
</svg>
`;

const sizes = [16, 48, 128];

for (const size of sizes) {
  const svg = Buffer.from(svgTemplate(size));
  await sharp(svg)
    .resize(size, size)
    .png()
    .toFile(`icons/icon-${size}.png`);
  console.log(`✓ icons/icon-${size}.png`);
}

console.log('\nIcoons gegenereerd. Vervang deze met professioneel artwork vóór store-publicatie.');
