import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { analyzeDocumentSnapshot } from '../src/analyzer.js';
import { buildAuditBrief, scoreAudit } from '../src/scoring.js';
import { generateProKey, validateProKey } from '../src/license.js';

const ROOT = path.resolve(import.meta.dirname, '..');

// 1. Analyzer + Scoring + Bilingual Brief Tests
const sallaSample = {
    url: 'https://elite-perfume.sa/products/oud-royal',
    title: 'Oud Royal | Elite Perfume',
    metaDescription: 'Luxury Arabian oud shipped across KSA.',
    h1Count: 1,
    canonical: true,
    viewport: true,
    ogImage: true,
    totalImages: 6,
    imagesMissingAlt: 1,
    nonLazyImages: 2,
    domLoadMs: 640,
    jsonLdBlocks: [
        JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: 'Oud Royal 100ml',
            sku: 'OR-100',
            offers: {
                price: 299,
                priceCurrency: 'SAR',
                availability: 'https://schema.org/InStock',
            },
        }),
    ],
    mailtoEmails: ['care@elite-perfume.sa'],
    whatsappLinks: ['https://wa.me/966501112223'],
    socials: { instagram: 'https://www.instagram.com/eliteperfume/' },
    html: `
      https://cdn.salla.sa/assets/twilight.js
      https://checkout.tabby.ai/tabby-promo.js
      https://connect.facebook.net/en_US/fbevents.js
      https://www.googletagmanager.com/gtm.js?id=GTM-XYZ123
      mada apple pay
    `,
};

const audit = analyzeDocumentSnapshot(sallaSample);
assert.equal(audit.platform, 'Salla');
assert.ok(audit.paymentGateways.includes('Tabby'));
assert.ok(audit.paymentGateways.includes('Mada'));
assert.ok(audit.paymentGateways.includes('Apple Pay'));
assert.ok(audit.marketingPixels.includes('Meta Pixel'));
assert.ok(audit.marketingPixels.includes('Google Tag Manager'));
assert.equal(audit.product.price, '299');
assert.equal(audit.product.currency, 'SAR');
assert.deepEqual(audit.emails, ['care@elite-perfume.sa']);

const result = scoreAudit(audit);
assert.ok(result.score >= 85 && result.score <= 100, `Expected high score, got ${result.score}`);
assert.equal(result.grade, 'A');

const briefEn = buildAuditBrief(audit, result, 'en');
const briefAr = buildAuditBrief(audit, result, 'ar');
assert.ok(briefEn.includes('elite-perfume.sa'));
assert.ok(briefAr.includes('فحص سريع لمتجر'));

// 2. Weak store leak detection
const weakAudit = analyzeDocumentSnapshot({
    url: 'http://old-shop.com',
    title: '',
    metaDescription: '',
    h1Count: 0,
    html: 'https://cdn.shopify.com/s/files/theme.js',
});
const weakRes = scoreAudit(weakAudit);
assert.ok(weakRes.score < 40);
assert.ok(weakRes.highImpactCount >= 3);

// 3. Offline Pro License Key generator & validator
const k1 = generateProKey('GMRD', '2026');
assert.equal(validateProKey(k1), true);
assert.equal(validateProKey('SP-PRO-GMRD-2026-AAAA'), false);
assert.equal(validateProKey('INVALID'), false);

// 4. Static Security Scan (ZERO unsafe DOM / eval sinks)
const forbidden = /\b(innerHTML|outerHTML|document\.write|insertAdjacentHTML|eval\s*\(|new\s+Function)\b/;
const runtimeFiles = [
    'background.js',
    'src/analyzer.js',
    'src/scoring.js',
    'src/license.js',
    'popup/popup.js',
    'popup/popup.html',
];
for (const rel of runtimeFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!forbidden.test(content), `Security violation in ${rel}`);
}

// 5. Dual Manifest Validation
const edgeManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/edge/manifest.json'), 'utf8'));
assert.equal(edgeManifest.manifest_version, 3);
assert.equal(edgeManifest.browser_specific_settings, undefined);
assert.ok(edgeManifest.background.service_worker);

const fxManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/firefox/manifest.json'), 'utf8'));
assert.equal(fxManifest.manifest_version, 3);
assert.equal(fxManifest.browser_specific_settings.gecko.id, 'storepulse-radar@elgeheni.studio');
assert.deepEqual(fxManifest.browser_specific_settings.gecko.data_collection_permissions.required, ['none']);

// 6. ZIP Output Verification
for (const zipName of [
    'StorePulse_Radar_v1.0.0_Edge_Chrome_MV3.zip',
    'StorePulse_Radar_v1.0.0_Firefox_AMO_MV3.zip',
    'StorePulse_Radar_Pro_Kit_v1.0.0.zip',
]) {
    const stat = fs.statSync(path.join(ROOT, 'dist', zipName));
    assert.ok(stat.size > 5000, `ZIP too small: ${zipName}`);
}

console.log(`PASS: StorePulse Radar v1.0.0 — score=${result.score}(${result.grade}), weak=${weakRes.score}, license=OK, security=0 sinks, manifests=2/2 OK, zips=3/3 OK`);
