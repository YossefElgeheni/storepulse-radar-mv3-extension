import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const ICONS_DIR = path.join(ROOT, 'icons');
const ASSETS_DIR = path.join(ROOT, 'store_assets');

fs.mkdirSync(ICONS_DIR, { recursive: true });
fs.mkdirSync(ASSETS_DIR, { recursive: true });

// Precompute CRC32 table for valid PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcInput = Buffer.concat([typeBuf, data]);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(crcInput), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
    const stride = width * 4;
    const raw = Buffer.alloc((stride + 1) * height);
    for (let y = 0; y < height; y++) {
        raw[y * (stride + 1)] = 0; // Filter type 0
        rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // Bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;
    const idat = zlib.deflateSync(raw, { level: 9 });
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function blendPixel(rgba, w, h, x, y, r, g, b, a = 1) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const idx = (y * w + x) * 4;
    const alpha = Math.max(0, Math.min(1, a));
    const inv = 1 - alpha;
    rgba[idx] = Math.round(r * alpha + rgba[idx] * inv);
    rgba[idx + 1] = Math.round(g * alpha + rgba[idx + 1] * inv);
    rgba[idx + 2] = Math.round(b * alpha + rgba[idx + 2] * inv);
    rgba[idx + 3] = 255;
}

function roundedRectDist(px, py, x, y, rw, rh, rad) {
    const cx = Math.max(x + rad, Math.min(x + rw - rad, px));
    const cy = Math.max(y + rad, Math.min(y + rh - rad, py));
    return Math.hypot(px - cx, py - cy) - rad;
}

function renderRadarIcon(size) {
    const rgba = Buffer.alloc(size * size * 4);
    const cx = size / 2;
    const cy = size / 2;
    const corner = size * 0.22;
    const outerR = size * 0.36;
    const midR = size * 0.23;
    const dotR = Math.max(1.5, size * 0.085);
    const ringThick = Math.max(1.1, size * 0.055);

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const idx = (y * size + x) * 4;
            const dBox = roundedRectDist(x + 0.5, y + 0.5, 0, 0, size, size, corner);
            if (dBox > 0.5) {
                rgba[idx + 3] = 0;
                continue;
            }
            const t = (x + y) / (size * 2);
            let r = Math.round(11 + t * 8);
            let g = Math.round(19 + t * 22);
            let b = Math.round(36 + t * 26);
            rgba[idx] = r;
            rgba[idx + 1] = g;
            rgba[idx + 2] = b;
            rgba[idx + 3] = dBox > -0.5 ? Math.round((0.5 - dBox) * 255) : 255;

            const dx = x + 0.5 - cx;
            const dy = y + 0.5 - cy;
            const dist = Math.hypot(dx, dy);

            // Subtle radar sweep wedge (top-right quadrant)
            const angle = Math.atan2(dy, dx);
            if (dist < outerR && angle > -1.3 && angle < -0.25) {
                const sweep = 1 - Math.abs(angle - (-0.25)) / 1.05;
                blendPixel(rgba, size, size, x, y, 16, 185, 129, 0.34 * sweep);
            }

            // Outer ring
            const dOuter = Math.abs(dist - outerR);
            if (dOuter < ringThick) {
                blendPixel(rgba, size, size, x, y, 16, 185, 129, 1 - dOuter / ringThick);
            }
            // Inner ring
            const dMid = Math.abs(dist - midR);
            if (dMid < ringThick * 0.85) {
                blendPixel(rgba, size, size, x, y, 56, 189, 248, 0.88 * (1 - dMid / (ringThick * 0.85)));
            }
            // Center glowing dot
            if (dist < dotR + 0.7) {
                const a = Math.max(0, Math.min(1, dotR + 0.7 - dist));
                blendPixel(rgba, size, size, x, y, 52, 211, 153, a);
            }
            // Blip dot (upper-right)
            const bx = cx + outerR * 0.52;
            const by = cy - outerR * 0.48;
            const bd = Math.hypot(x + 0.5 - bx, y + 0.5 - by);
            if (bd < Math.max(1.2, size * 0.068)) {
                blendPixel(rgba, size, size, x, y, 248, 250, 252, 0.95);
            }
        }
    }
    return encodePng(size, size, rgba);
}

// Simple crisp 5x7 bitmap font for promo banners (uppercase + digits + basic punctuation)
const FONT_5X7 = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
    H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
    J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
    K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
    '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
    '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
    '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
    '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
    '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
    ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
    '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
    '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
    '%': ['11001', '11010', '00100', '00100', '01011', '10011', '00000'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function drawText(rgba, w, h, text, x, y, scale, color) {
    const str = text.toUpperCase();
    let cx = x;
    for (const ch of str) {
        const glyph = FONT_5X7[ch] || FONT_5X7[' '];
        for (let gy = 0; gy < 7; gy++) {
            for (let gx = 0; gx < 5; gx++) {
                if (glyph[gy][gx] !== '1') continue;
                for (let sy = 0; sy < scale; sy++) {
                    for (let sx = 0; sx < scale; sx++) {
                        blendPixel(rgba, w, h, cx + gx * scale + sx, y + gy * scale + sy, color[0], color[1], color[2], 1);
                    }
                }
            }
        }
        cx += 6 * scale;
    }
}

function drawFilledRoundedRect(rgba, w, h, x, y, rw, rh, rad, color, alpha = 1) {
    for (let py = y; py < y + rh; py++) {
        for (let px = x; px < x + rw; px++) {
            const d = roundedRectDist(px + 0.5, py + 0.5, x, y, rw, rh, rad);
            if (d <= 0) blendPixel(rgba, w, h, px, py, color[0], color[1], color[2], alpha);
        }
    }
}

function drawBanner(width, height, isCover) {
    const rgba = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = (y * width + x) * 4;
            const gx = x / width;
            const gy = y / height;
            rgba[idx] = Math.round(9 + gx * 8 + gy * 4);
            rgba[idx + 1] = Math.round(15 + gx * 18 + gy * 8);
            rgba[idx + 2] = Math.round(30 + gx * 26 + gy * 12);
            rgba[idx + 3] = 255;

            // Subtle grid
            const grid = isCover ? 48 : 32;
            if (x % grid === 0 || y % grid === 0) {
                blendPixel(rgba, width, height, x, y, 56, 189, 248, 0.06);
            }
        }
    }

    // Right-side glowing radar emblem
    const rx = isCover ? 980 : 345;
    const ry = Math.round(height / 2);
    const maxR = isCover ? 195 : 74;
    for (let y = Math.max(0, ry - maxR - 20); y < Math.min(height, ry + maxR + 20); y++) {
        for (let x = Math.max(0, rx - maxR - 20); x < Math.min(width, rx + maxR + 20); x++) {
            const dx = x - rx;
            const dy = y - ry;
            const d = Math.hypot(dx, dy);
            if (d < maxR) {
                const ang = Math.atan2(dy, dx);
                if (ang > -1.35 && ang < -0.15) {
                    const s = 1 - Math.abs(ang - (-0.15)) / 1.2;
                    blendPixel(rgba, width, height, x, y, 16, 185, 129, 0.25 * s);
                }
            }
            const rings = [maxR, maxR * 0.68, maxR * 0.36];
            for (let i = 0; i < rings.length; i++) {
                const dr = Math.abs(d - rings[i]);
                if (dr < (isCover ? 4 : 2.2)) {
                    const col = i === 1 ? [56, 189, 248] : [16, 185, 129];
                    blendPixel(rgba, width, height, x, y, col[0], col[1], col[2], 0.9 - i * 0.15);
                }
            }
            if (d < (isCover ? 18 : 8)) blendPixel(rgba, width, height, x, y, 52, 211, 153, 1);
        }
    }

    if (isCover) {
        // Score badge above radar (no ring overlap)
        drawFilledRoundedRect(rgba, width, height, 855, 118, 252, 58, 16, [15, 23, 42], 0.96);
        drawText(rgba, width, height, 'SCORE 86/100', 874, 136, 3, [52, 211, 153]);

        // Left-side typography
        drawFilledRoundedRect(rgba, width, height, 72, 118, 300, 44, 14, [16, 185, 129], 0.2);
        drawText(rgba, width, height, 'MANIFEST V3 EXTENSION', 94, 132, 2, [52, 211, 153]);

        drawText(rgba, width, height, 'STOREPULSE', 72, 198, 10, [248, 250, 252]);
        drawText(rgba, width, height, 'RADAR', 72, 286, 10, [52, 211, 153]);

        drawText(rgba, width, height, 'E-COMMERCE TECH, BNPL &', 74, 396, 4, [203, 213, 225]);
        drawText(rgba, width, height, 'CONVERSION AUDITOR', 74, 438, 4, [203, 213, 225]);

        // Feature pills
        const pills = ['SALLA + ZID', 'SHOPIFY', 'PIXELS', 'EN/AR BRIEF'];
        let px = 74;
        for (const label of pills) {
            const pw = label.length * 12 + 34;
            drawFilledRoundedRect(rgba, width, height, px, 514, pw, 48, 12, [30, 41, 59], 0.95);
            drawText(rgba, width, height, label, px + 18, 530, 2, [125, 211, 252]);
            px += pw + 14;
        }

        drawText(rgba, width, height, 'EDGE / CHROME / FIREFOX  -  100% LOCAL PRIVACY', 74, 608, 2, [148, 163, 184]);
    } else {
        drawFilledRoundedRect(rgba, width, height, 24, 36, 140, 28, 8, [16, 185, 129], 0.22);
        drawText(rgba, width, height, 'MV3 EXTENSION', 36, 45, 1.5 | 0 || 1, [52, 211, 153]);
        drawText(rgba, width, height, 'STOREPULSE', 24, 86, 4, [248, 250, 252]);
        drawText(rgba, width, height, 'RADAR', 24, 126, 4, [52, 211, 153]);
        drawText(rgba, width, height, 'TECH, BNPL & PIXELS', 24, 184, 2, [203, 213, 225]);
        drawText(rgba, width, height, '100% LOCAL AUDIT', 24, 214, 2, [125, 211, 252]);
    }

    return encodePng(width, height, rgba);
}

for (const sz of [16, 32, 48, 128]) {
    fs.writeFileSync(path.join(ICONS_DIR, `icon${sz}.png`), renderRadarIcon(sz));
}
fs.writeFileSync(path.join(ASSETS_DIR, 'logo_300x300.png'), renderRadarIcon(300));
fs.writeFileSync(path.join(ASSETS_DIR, 'promo_tile_440x280.png'), drawBanner(440, 280, false));
fs.writeFileSync(path.join(ASSETS_DIR, 'cover_1280x720.png'), drawBanner(1280, 720, true));

console.log('ASSETS_OK: Generated icon16/32/48/128 + logo_300x300 + promo_tile_440x280 + cover_1280x720');
