export function scoreAudit(audit) {
    const leaks = [];
    let score = 0;

    const payments = audit.paymentGateways || [];
    const pixels = audit.marketingPixels || [];
    const seo = audit.seo || {};
    const hasBnpl = payments.some((p) => ['Tabby', 'Tamara', 'Klarna'].includes(p));
    const hasLocalPay = payments.length > 0;
    const isMenaStore = ['Salla', 'Zid', 'EasyOrders'].includes(audit.platform);

    // Pillar 1: Checkout & BNPL (25 pts)
    if (hasLocalPay) score += 12;
    else {
        leaks.push({
            impact: 'high',
            pillar: 'Checkout',
            title: 'No payment gateway badges detected',
            fix: 'Show trusted checkout icons (Mada, Visa, Apple Pay, Paymob, or Stripe) above the fold to raise checkout trust.',
        });
    }

    if (hasBnpl) score += 13;
    else {
        leaks.push({
            impact: 'high',
            pillar: 'BNPL',
            title: isMenaStore ? 'Missing Tabby / Tamara BNPL widget' : 'Missing BNPL option (Klarna / Tabby / Tamara)',
            fix: 'Adding split-in-4 installments typically lifts average order value on mobile e-commerce checkouts.',
        });
    }

    // Pillar 2: Attribution & Retention Pixels (25 pts)
    const hasPaidPixel = pixels.some((p) => ['Meta Pixel', 'TikTok Pixel', 'Snap Pixel', 'Google Ads'].includes(p));
    const hasAnalytics = pixels.some((p) => ['GA4', 'Google Tag Manager'].includes(p));
    const hasRetention = pixels.includes('Klaviyo');

    if (hasPaidPixel) score += 10;
    else {
        leaks.push({
            impact: 'high',
            pillar: 'Tracking',
            title: 'No paid ad pixel found (Meta / TikTok / Snap)',
            fix: 'Install Meta, TikTok, or Snap Pixel before spending on ads so retargeting audiences actually build.',
        });
    }

    if (hasAnalytics) score += 8;
    else {
        leaks.push({
            impact: 'medium',
            pillar: 'Analytics',
            title: 'Missing GA4 or Google Tag Manager',
            fix: 'Add GTM + GA4 to measure product views, add-to-cart drop-offs, and checkout conversion rates.',
        });
    }

    if (hasRetention) score += 7;
    else {
        leaks.push({
            impact: 'low',
            pillar: 'Retention',
            title: 'No Klaviyo email/SMS automation detected',
            fix: 'Add abandoned-cart and welcome flows to recover lost checkouts automatically.',
        });
    }

    // Pillar 3: Product Schema & SEO (25 pts)
    if (audit.product && audit.product.price) score += 10;
    else {
        leaks.push({
            impact: 'medium',
            pillar: 'Schema',
            title: 'No Product JSON-LD price schema detected',
            fix: 'Add structured Product schema so Google shows live price and stock status in search snippets.',
        });
    }

    if (audit.title && audit.metaDescription) score += 6;
    else {
        leaks.push({
            impact: 'medium',
            pillar: 'SEO',
            title: 'Missing page title or meta description',
            fix: 'Write a clear benefit-driven title and meta description for better organic CTR.',
        });
    }

    if (seo.h1Count === 1) score += 4;
    else {
        leaks.push({
            impact: 'low',
            pillar: 'SEO',
            title: seo.h1Count === 0 ? 'Missing H1 heading' : `Multiple H1 headings (${seo.h1Count})`,
            fix: 'Keep exactly one clear H1 heading per page for clean SEO hierarchy.',
        });
    }

    if (seo.canonical && seo.ogImage) score += 5;
    else {
        leaks.push({
            impact: 'low',
            pillar: 'SEO',
            title: 'Missing canonical URL or OpenGraph share image',
            fix: 'Set both tags so WhatsApp/social link previews render properly and avoid duplicate indexing.',
        });
    }

    // Pillar 4: Speed, Trust & Direct Contact (25 pts)
    if (seo.https) score += 7;
    else {
        leaks.push({
            impact: 'high',
            pillar: 'Security',
            title: 'Page is not served over HTTPS',
            fix: 'Enable SSL immediately to prevent browser security warnings and lost conversions.',
        });
    }

    if (seo.viewport) score += 4;
    else {
        leaks.push({
            impact: 'high',
            pillar: 'Mobile',
            title: 'Missing mobile viewport meta tag',
            fix: 'Add <meta name="viewport"> so mobile shoppers see a responsive layout.',
        });
    }

    if (audit.whatsappLinks?.length > 0 || audit.emails?.length > 0) score += 6;
    else {
        leaks.push({
            impact: 'medium',
            pillar: 'Trust',
            title: 'No visible WhatsApp or email support link',
            fix: 'Display an official support email or WhatsApp button to lower pre-purchase hesitation.',
        });
    }

    if ((seo.imagesMissingAlt || 0) <= 2) score += 4;
    else {
        leaks.push({
            impact: 'low',
            pillar: 'Accessibility',
            title: `${seo.imagesMissingAlt} images missing alt text`,
            fix: 'Add concise alt text on product images for image SEO and accessibility.',
        });
    }

    if ((seo.nonLazyImages || 0) <= 4) score += 4;
    else {
        leaks.push({
            impact: 'low',
            pillar: 'Speed',
            title: `${seo.nonLazyImages} below-the-fold images not lazy-loaded`,
            fix: 'Add loading="lazy" on off-screen images to speed up mobile page load.',
        });
    }

    const finalScore = Math.max(0, Math.min(100, score));
    const grade = finalScore >= 85 ? 'A' : finalScore >= 70 ? 'B' : finalScore >= 50 ? 'C' : 'D';

    return {
        score: finalScore,
        grade,
        leaks,
        highImpactCount: leaks.filter((l) => l.impact === 'high').length,
    };
}

export function buildAuditBrief(audit, result, lang = 'en') {
    const topLeaks = result.leaks.slice(0, 4);
    const paymentsText = audit.paymentGateways.length ? audit.paymentGateways.join(', ') : (lang === 'ar' ? 'غير ظاهر' : 'None detected');
    const pixelsText = audit.marketingPixels.length ? audit.marketingPixels.join(', ') : (lang === 'ar' ? 'غير ظاهر' : 'None detected');

    if (lang === 'ar') {
        const leakLines = topLeaks.length
            ? topLeaks.map((l, i) => `${i + 1}. ${l.title}`).join('\n')
            : 'لم تظهر مشاكل حرجة في الفحص السريع.';
        return [
            `فحص سريع لمتجر: ${audit.domain}`,
            `المنصة: ${audit.platform} | درجة الجاهزية للتحويل: ${result.score}/100 (${result.grade})`,
            `بوابات الدفع الظاهرة: ${paymentsText}`,
            `البيكسلات والتتبع: ${pixelsText}`,
            '',
            'أهم فرص التحسين السريعة:',
            leakLines,
            '',
            'لو تحب أجهزلك خطة إصلاح وربط عملي خلال 48 ساعة، ابعتلي رد ونبدأ فوراً.',
        ].join('\n');
    }

    const leakLines = topLeaks.length
        ? topLeaks.map((l, i) => `${i + 1}. ${l.title} — ${l.fix}`).join('\n')
        : 'No critical leaks detected in this quick scan.';

    return [
        `Quick Conversion Audit: ${audit.domain}`,
        `Platform: ${audit.platform} | Readiness Score: ${result.score}/100 (${result.grade})`,
        `Detected Payments/BNPL: ${paymentsText}`,
        `Detected Pixels/Tracking: ${pixelsText}`,
        '',
        'Top Priority Improvements:',
        leakLines,
        '',
        'Happy to send a quick implementation roadmap if you want to fix these this week.',
    ].join('\n');
}
