/**
 * BJJ Flow logo, "Face-off": two sharp chevrons pointing at each other, bone
 * on the left and red on the right, on the app's near-black background. Every
 * martial art starts with two people facing each other.
 *
 * The mark is two polygons on a 100-unit grid, rendered with 4×4 supersampling:
 * no image libraries needed (only Node's zlib).
 *
 *     node mobile/assets/brand/make_logo.mjs     # writes every asset + logo.svg + mark.svg
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = dirname(HERE);
const DESKTOP_PUBLIC = join(ASSETS, '..', '..', 'desktop', 'public');

const BG = [13, 13, 16]; // palette.background (dark), #0D0D10
const BONE = [244, 244, 245]; // palette.textPrimary, #F4F4F5
const RED = [230, 57, 70]; // palette.primary, #E63946

// The mark on a 100-unit grid, centred on (50, 50).
const LEFT = [[12, 22], [28, 22], [46, 50], [28, 78], [12, 78], [30, 50]];
const RIGHT = [[88, 22], [72, 22], [54, 50], [72, 78], [88, 78], [70, 50]];
const BOX = { x0: 12, x1: 88, y0: 22, y1: 78 };
/** How much of the icon the 100-unit grid fills (the mark is 76% of that). */
const ICON_GRID = 0.62;

const SS = 4; // samples per pixel side

function inside(x, y, pts) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/**
 * Renders the mark into an RGBA buffer of `size` px. `place` maps the 100-unit
 * grid onto the output: scale `s` and offset (ox, oy) in output px.
 */
function render(size, { s, ox, oy }, { background = null, left = BONE, right = RED } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const shapes = [
    { pts: LEFT, color: left },
    { pts: RIGHT, color: right },
  ];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      const over = (c, ca) => {
        const na = ca + a * (1 - ca);
        if (na > 0) {
          r = (c[0] * ca + r * a * (1 - ca)) / na;
          g = (c[1] * ca + g * a * (1 - ca)) / na;
          b = (c[2] * ca + b * a * (1 - ca)) / na;
        }
        a = na;
      };
      if (background) over(background, 1);
      // Pixel bounds in grid units, to skip pixels far from the mark.
      const gx0 = (x - ox) / s;
      const gy0 = (y - oy) / s;
      const gx1 = (x + 1 - ox) / s;
      const gy1 = (y + 1 - oy) / s;
      if (gx1 >= BOX.x0 && gx0 <= BOX.x1 && gy1 >= BOX.y0 && gy0 <= BOX.y1) {
        for (const { pts, color } of shapes) {
          let n = 0;
          for (let sy = 0; sy < SS; sy++) {
            for (let sx = 0; sx < SS; sx++) {
              const gx = (x + (sx + 0.5) / SS - ox) / s;
              const gy = (y + (sy + 0.5) / SS - oy) / s;
              if (inside(gx, gy, pts)) n++;
            }
          }
          if (n) over(color, n / (SS * SS));
        }
      }
      const i = (y * size + x) * 4;
      px[i] = Math.round(r);
      px[i + 1] = Math.round(g);
      px[i + 2] = Math.round(b);
      px[i + 3] = Math.round(a * 255);
    }
  }
  return px;
}

/** The icon composition: the grid centred at ICON_GRID of `size`. */
const iconPlace = (size) => {
  const s = (size * ICON_GRID) / 100;
  return { s, ox: size / 2 - 50 * s, oy: size / 2 - 50 * s };
};

/** The mark alone, centred, its longer side at `fraction` of `size`. */
function markPlace(size, fraction) {
  const w = BOX.x1 - BOX.x0;
  const h = BOX.y1 - BOX.y0;
  const s = (size * fraction) / Math.max(w, h);
  return { s, ox: size / 2 - ((BOX.x0 + BOX.x1) / 2) * s, oy: size / 2 - ((BOX.y0 + BOX.y1) / 2) * s };
}

// --- PNG encoding -----------------------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
/** RGBA buffer → PNG. `alpha: false` writes RGB (the iOS icon must not have alpha). */
function png(size, rgba, { alpha = true } = {}) {
  const channels = alpha ? 4 : 3;
  const raw = Buffer.alloc(size * (size * channels + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * channels + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const src = (y * size + x) * 4;
      const dst = y * (size * channels + 1) + 1 + x * channels;
      for (let c = 0; c < channels; c++) raw[dst + c] = rgba[src + c];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function save(path, size, place, opts = {}, { alpha = true } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, png(size, render(size, place, opts), { alpha }));
}

// --- SVG sources (same geometry) -------------------------------------------

const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const poly = (pts, color) => `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="${hex(color)}"/>`;

/** The app icon: full-bleed background, the grid scaled into a 1024 square. */
function iconSvg() {
  const { s, ox, oy } = iconPlace(1024);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <rect width="1024" height="1024" fill="${hex(BG)}"/>
  <g transform="translate(${ox} ${oy}) scale(${s})">${poly(LEFT, BONE)}${poly(RIGHT, RED)}</g>
</svg>
`;
}

/** The mark alone on transparent, cropped to its box. */
function markSvg() {
  const w = BOX.x1 - BOX.x0;
  const h = BOX.y1 - BOX.y0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${BOX.x0} ${BOX.y0} ${w} ${h}" width="${w * 4}" height="${h * 4}">
  ${poly(LEFT, BONE)}${poly(RIGHT, RED)}
</svg>
`;
}

// --- Outputs ----------------------------------------------------------------

const icon = { background: BG };
save(join(ASSETS, 'icon.png'), 1024, iconPlace(1024), icon, { alpha: false });
save(join(ASSETS, 'favicon.png'), 48, iconPlace(48), icon, { alpha: false });

// Splash: the mark alone on transparent; the splash background is #0D0D10.
save(join(ASSETS, 'splash-icon.png'), 1024, markPlace(1024, 0.9));

// Android adaptive icon: the mark inside the 66% safe circle, solid background.
save(join(ASSETS, 'android-icon-foreground.png'), 1024, markPlace(1024, 0.5));
save(join(ASSETS, 'android-icon-background.png'), 1024, iconPlace(1024), { background: BG, left: BG, right: BG }, { alpha: false });
save(join(ASSETS, 'android-icon-monochrome.png'), 1024, markPlace(1024, 0.5), { left: [255, 255, 255], right: [255, 255, 255] });

// Brand files: the icon, the mark alone, and the vector sources.
save(join(HERE, 'bjjflow-icon-512.png'), 512, iconPlace(512), icon, { alpha: false });
save(join(HERE, 'bjjflow-mark-512.png'), 512, markPlace(512, 0.92));
writeFileSync(join(HERE, 'logo.svg'), iconSvg());
writeFileSync(join(HERE, 'mark.svg'), markSvg());

// CRM (desktop): favicon and a small logo for the sidebar/login.
if (existsSync(dirname(DESKTOP_PUBLIC))) {
  save(join(DESKTOP_PUBLIC, 'favicon.png'), 64, iconPlace(64), icon, { alpha: false });
  save(join(DESKTOP_PUBLIC, 'logo.png'), 256, iconPlace(256), icon, { alpha: false });
  save(join(DESKTOP_PUBLIC, 'apple-touch-icon.png'), 180, iconPlace(180), icon, { alpha: false });
}
console.log('ok');
