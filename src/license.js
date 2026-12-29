const SALT = 'STOREPULSE_RADAR_V1_ELGEHENI';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function computeChecksum(base) {
    let hash = 2166136261;
    const input = `${base}|${SALT}`;
    for (let i = 0; i < input.length; i++) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 16777619) >>> 0;
    }
    let out = '';
    let value = hash;
    for (let i = 0; i < 4; i++) {
        out += ALPHABET[value % ALPHABET.length];
        value = Math.floor(value / ALPHABET.length) || ((hash >>> (i * 5)) & 0xff);
    }
    return out;
}

export function generateProKey(seg1, seg2) {
    const a = String(seg1 || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, 'X');
    const b = String(seg2 || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, '9');
    const base = `SP-PRO-${a}-${b}`;
    return `${base}-${computeChecksum(base)}`;
}

export function validateProKey(rawKey) {
    const key = String(rawKey || '').trim().toUpperCase();
    const match = key.match(/^SP-PRO-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{4})$/);
    if (!match) return false;
    const base = `SP-PRO-${match[1]}-${match[2]}`;
    return computeChecksum(base) === match[3];
}
