import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { generateProKey } from '../src/license.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const EDGE_DIR = path.join(DIST, 'edge');
const FIREFOX_DIR = path.join(DIST, 'firefox');
const PRO_DIR = path.join(DIST, 'pro_kit');

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(EDGE_DIR, { recursive: true });
fs.mkdirSync(FIREFOX_DIR, { recursive: true });
fs.mkdirSync(PRO_DIR, { recursive: true });

const COPY_ITEMS = ['background.js', 'icons', 'popup', 'src', 'PRIVACY.md', 'README.md'];

function copyRuntimeFiles(targetDir) {
    for (const item of COPY_ITEMS) {
        fs.cpSync(path.join(ROOT, item), path.join(targetDir, item), { recursive: true });
    }
}

const baseManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

// 1. Edge / Chrome Chromium MV3 build (no browser_specific_settings)
copyRuntimeFiles(EDGE_DIR);
const edgeManifest = { ...baseManifest };
delete edgeManifest.browser_specific_settings;
fs.writeFileSync(path.join(EDGE_DIR, 'manifest.json'), JSON.stringify(edgeManifest, null, 2));

// 2. Firefox AMO MV3 build (mandatory gecko.id + data_collection_permissions)
copyRuntimeFiles(FIREFOX_DIR);
const firefoxManifest = {
    ...baseManifest,
    background: {
        scripts: ['background.js'],
        type: 'module',
    },
    browser_specific_settings: {
        gecko: {
            id: 'storepulse-radar@elgeheni.studio',
            strict_min_version: '142.0',
            data_collection_permissions: {
                required: ['none'],
            },
        },
        gecko_android: {
            strict_min_version: '142.0',
        },
    },
};
fs.writeFileSync(path.join(FIREFOX_DIR, 'manifest.json'), JSON.stringify(firefoxManifest, null, 2));

function zipDir(sourceDir, outZip) {
    const safeSrc = sourceDir.replace(/'/g, "''");
    const safeDst = outZip.replace(/'/g, "''");
    const ps = [
        "$ProgressPreference='SilentlyContinue'",
        'Add-Type -AssemblyName System.IO.Compression',
        'Add-Type -AssemblyName System.IO.Compression.FileSystem',
        `$src='${safeSrc}'.TrimEnd('\\')`,
        `$dst='${safeDst}'`,
        'if (Test-Path $dst) { Remove-Item $dst -Force }',
        '$zip=[System.IO.Compression.ZipFile]::Open($dst, [System.IO.Compression.ZipArchiveMode]::Create)',
        'try {',
        '  Get-ChildItem -Path $src -Recurse -File | Sort-Object FullName | ForEach-Object {',
        '    $rel = $_.FullName.Substring($src.Length + 1).Replace("\\", "/")',
        '    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null',
        '  }',
        '} finally { $zip.Dispose() }',
    ].join('; ');
    execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: 'inherit' });
}

const edgeZip = path.join(DIST, 'StorePulse_Radar_v1.0.0_Edge_Chrome_MV3.zip');
const firefoxZip = path.join(DIST, 'StorePulse_Radar_v1.0.0_Firefox_AMO_MV3.zip');
const proZip = path.join(DIST, 'StorePulse_Radar_Pro_Kit_v1.0.0.zip');

zipDir(EDGE_DIR, edgeZip);
zipDir(FIREFOX_DIR, firefoxZip);

// 3. Build Pro Kit ZIP (includes both builds + install guide + offline Pro license keys)
const proKeys = [
    generateProKey('GMRD', '2026'),
    generateProKey('AGNC', '0001'),
    generateProKey('ELGH', 'VIP1'),
];

const guide = `# StorePulse Radar Pro v1.0.0 — Install & License Guide

Thank you for upgrading to **StorePulse Radar Pro**!

## Included Builds
- \`StorePulse_Radar_v1.0.0_Edge_Chrome_MV3.zip\` — For **Microsoft Edge** and **Google Chrome**
- \`StorePulse_Radar_v1.0.0_Firefox_AMO_MV3.zip\` — For **Mozilla Firefox**

## Your Offline Pro License Keys
Use any key below inside **Leads & Pro → Unlock StorePulse Pro** (works 100% offline, zero tracking):
- Primary Key: \`${proKeys[0]}\`
- Backup / Seat 2: \`${proKeys[1]}\`
- Backup / Seat 3: \`${proKeys[2]}\`

## Quick Install (Edge / Chrome)
1. Unzip \`StorePulse_Radar_v1.0.0_Edge_Chrome_MV3.zip\` into a permanent folder.
2. Open \`edge://extensions\` (or \`chrome://extensions\`).
3. Toggle **Developer mode** ON.
4. Click **Load unpacked** and pick the unzipped folder.
5. Pin **StorePulse Radar**, click any e-commerce store, and activate your Pro key!

## Quick Install (Firefox)
1. Open \`about:debugging#/runtime/this-firefox\`.
2. Click **Load Temporary Add-on...** and select \`StorePulse_Radar_v1.0.0_Firefox_AMO_MV3.zip\`.

## Need Bulk Cloud Scanning (500+ URLs)?
Use our companion Apify Store Actors:
- https://apify.com/elgeheni/apify-salla-zid-store-scraper
- https://apify.com/elgeheni/apify-ecommerce-tech-payment-detector
- https://apify.com/elgeheni/apify-b2b-website-contacts-crawler
`;

fs.copyFileSync(edgeZip, path.join(PRO_DIR, path.basename(edgeZip)));
fs.copyFileSync(firefoxZip, path.join(PRO_DIR, path.basename(firefoxZip)));
fs.writeFileSync(path.join(PRO_DIR, 'INSTALL_AND_LICENSE_GUIDE.md'), guide);
zipDir(PRO_DIR, proZip);

console.log('BUILD_OK:');
for (const f of [edgeZip, firefoxZip, proZip]) {
    console.log(` - ${path.basename(f)} (${fs.statSync(f).size} bytes)`);
}
console.log(` - Sample Pro Key: ${proKeys[0]}`);
