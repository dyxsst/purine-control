// Renders the app icons (Ember's face on the emerald scale color) to public/.
// Run: npm run icons
import { mkdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const BODY = '#2aa47a';
const SHADE = '#12865f';
const LINE = '#173226';
const BELLY = '#f6e7b8';
const GOLD = '#e8b330';

function face(scale = 1, dx = 0, dy = 0) {
  return `<g transform="translate(${dx} ${dy}) scale(${scale})">
    <path d="M74 50 C66 38 64 26 70 15 C78 25 84 35 89 44 Z" fill="${GOLD}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M126 50 C134 38 136 26 130 15 C122 25 116 35 111 44 Z" fill="${GOLD}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M91 38 Q100 20 109 38 Z" fill="${SHADE}" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>
    <ellipse cx="100" cy="76" rx="47" ry="41" fill="${BODY}" stroke="${LINE}" stroke-width="4"/>
    <ellipse cx="100" cy="94" rx="27" ry="16" fill="${BELLY}" opacity="0.62"/>
    <ellipse cx="91" cy="88" rx="2.6" ry="2" fill="${LINE}"/>
    <ellipse cx="109" cy="88" rx="2.6" ry="2" fill="${LINE}"/>
    <ellipse cx="63" cy="89" rx="8" ry="5" fill="#ff8fa3" opacity="0.55"/>
    <ellipse cx="137" cy="89" rx="8" ry="5" fill="#ff8fa3" opacity="0.55"/>
    <ellipse cx="80" cy="70" rx="8" ry="10" fill="${LINE}"/>
    <ellipse cx="120" cy="70" rx="8" ry="10" fill="${LINE}"/>
    <circle cx="83" cy="66" r="2.9" fill="#fff"/>
    <circle cx="123" cy="66" r="2.9" fill="#fff"/>
    <path d="M90 100 Q100 108 110 100" fill="none" stroke="${LINE}" stroke-width="3.6" stroke-linecap="round"/>
  </g>`;
}

const icon = (size, { maskable = false, round = true } = {}) => {
  const bg = maskable
    ? `<rect width="200" height="200" fill="#d8efe4"/>`
    : `<rect width="200" height="200" rx="${round ? 44 : 0}" fill="#d8efe4"/>`;
  const f = maskable ? face(0.62, 38, 44) : face(0.92, 8, 22);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200">${bg}${f}</svg>`;
};

mkdirSync(new URL('../public/icons/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/favicon.svg', import.meta.url), icon(64));
const png = (svg, size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
writeFileSync(new URL('../public/icons/icon-192.png', import.meta.url), png(icon(192), 192));
writeFileSync(new URL('../public/icons/icon-512.png', import.meta.url), png(icon(512), 512));
writeFileSync(new URL('../public/icons/icon-maskable-512.png', import.meta.url), png(icon(512, { maskable: true }), 512));
writeFileSync(new URL('../public/apple-touch-icon.png', import.meta.url), png(icon(180, { round: false }), 180));
console.log('icons written');
