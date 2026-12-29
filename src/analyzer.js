export function analyzeDocumentSnapshot(snapshot) {
    const html = String(snapshot?.html || '');
    const url = String(snapshot?.url || '');
    const title = String(snapshot?.title || '').trim();
    const metaDescription = String(snapshot?.metaDescription || '').trim();
    const h1Count = Number(snapshot?.h1Count || 0);
    const canonical = Boolean(snapshot?.canonical);
    const viewport = Boolean(snapshot?.viewport);
    const ogImage = Boolean(snapshot?.ogImage);
    const totalImages = Number(snapshot?.totalImages || 0);
    const imagesMissingAlt = Number(snapshot?.imagesMissingAlt || 0);
    const nonLazyImages = Number(snapshot?.nonLazyImages || 0);
    const https = url.startsWith('https://');
    const domLoadMs = Number(snapshot?.domLoadMs || 0);
    const jsonLdBlocks = Array.isArray(snapshot?.jsonLdBlocks) ? snapshot.jsonLdBlocks : [];
    const mailtoEmails = Array.isArray(snapshot?.mailtoEmails) ? snapshot.mailtoEmails : [];
    const rawWaLinks = Array.isArray(snapshot?.whatsappLinks) ? snapshot.whatsappLinks : [];
    const rawSocials = snapshot?.socials && typeof snapshot.socials === 'object' ? snapshot.socials : {};

    const platformRules = [
        { name: 'Salla', patterns: [/cdn\.salla\.sa/i, /salla\.network/i, /twilight\.js/i, /assets\.salla\.sa/i, /salla-store/i] },
        { name: 'Zid', patterns: [/media\.zid\.store/i, /zid\.store/i, /vitrin/i, /zid-theme/i, /static\.zid\.sa/i] },
        { name: 'EasyOrders', patterns: [/easy-orders\.net/i, /easyorders\.com/i, /easyorders\.io/i, /cdn\.easy-orders/i] },
        { name: 'Shopify', patterns: [/cdn\.shopify\.com/i, /shopify\.theme/i, /myshopify\.com/i, /window\.shopify/i] },
        { name: 'WooCommerce', patterns: [/wp-content\/plugins\/woocommerce/i, /woocommerce-no-js/i, /wc-add-to-cart/i] },
        { name: 'Magento', patterns: [/mage\/cookies/i, /static\/version\d+\/frontend/i, /x-magento-init/i] },
        { name: 'Wix', patterns: [/static\.wixstatic\.com/i, /wix-bolt/i] },
        { name: 'Webflow', patterns: [/assets\.website-files\.com/i, /webflow\.js/i, /data-wf-site/i] },
        { name: 'Squarespace', patterns: [/static1\.squarespace\.com/i, /squarespace-cdn\.com/i] },
        { name: 'Next.js', patterns: [/__NEXT_DATA__/i, /\/_next\/static\//i] },
    ];

    const paymentRules = [
        { name: 'Tabby', patterns: [/checkout\.tabby\.ai/i, /tabby\.ai/i, /tabby-promo/i, /\btabby\b/i] },
        { name: 'Tamara', patterns: [/cdn\.tamara\.co/i, /tamara\.co/i, /tamara-widget/i, /\btamara\b/i] },
        { name: 'Mada', patterns: [/\bmada\b/i, /mada-icon/i, /مدى/] },
        { name: 'STC Pay', patterns: [/stcpay/i, /stc\s*pay/i] },
        { name: 'Paymob', patterns: [/accept\.paymob\.com/i, /paymob/i] },
        { name: 'Fawry', patterns: [/atfawry\.com/i, /fawrypay/i, /\bfawry\b/i] },
        { name: 'Moyasar', patterns: [/api\.moyasar\.com/i, /moyasar/i] },
        { name: 'Tap Payments', patterns: [/checkout\.tap\.company/i, /goSell/i, /tap\.company/i] },
        { name: 'Stripe', patterns: [/js\.stripe\.com/i, /stripe\.com\/v3/i, /stripe-js/i] },
        { name: 'Apple Pay', patterns: [/apple\s*pay/i, /apple-pay/i, /ApplePaySession/i] },
        { name: 'Shop Pay', patterns: [/shop\.app/i, /shop-pay/i, /shopify-pay/i] },
        { name: 'Klarna', patterns: [/x\.klarnacdn\.net/i, /klarna/i] },
    ];

    const pixelRules = [
        { name: 'Meta Pixel', patterns: [/connect\.facebook\.net\/.*fbevents\.js/i, /\bfbq\s*\(/i] },
        { name: 'TikTok Pixel', patterns: [/analytics\.tiktok\.com/i, /\bttq\.load\b/i] },
        { name: 'Snap Pixel', patterns: [/sc-static\.net\/scevent\.min\.js/i, /\bsnaptr\s*\(/i] },
        { name: 'Google Tag Manager', patterns: [/googletagmanager\.com\/gtm\.js/i, /GTM-[A-Z0-9]{4,}/] },
        { name: 'GA4', patterns: [/googletagmanager\.com\/gtag\/js/i, /\bG-[A-Z0-9]{6,}\b/] },
        { name: 'Google Ads', patterns: [/AW-\d{6,}/, /googleadservices\.com\/pagead/i] },
        { name: 'Klaviyo', patterns: [/static\.klaviyo\.com/i, /\b_learnq\b/i] },
        { name: 'Hotjar', patterns: [/static\.hotjar\.com/i, /\bhjSetting\b/i] },
        { name: 'Microsoft Clarity', patterns: [/clarity\.ms\/tag\//i] },
    ];

    const match = (rules) => rules.filter((r) => r.patterns.some((p) => p.test(html))).map((r) => r.name);

    const detectedTechnologies = match(platformRules);
    const platform = detectedTechnologies[0] || 'Unknown';
    const paymentGateways = match(paymentRules);
    const marketingPixels = match(pixelRules);

    let product = null;
    for (const rawBlock of jsonLdBlocks) {
        try {
            const parsed = JSON.parse(rawBlock);
            const items = Array.isArray(parsed)
                ? parsed
                : Array.isArray(parsed?.['@graph'])
                    ? parsed['@graph']
                    : [parsed];
            for (const item of items) {
                if (!item || typeof item !== 'object') continue;
                const typeStr = Array.isArray(item['@type']) ? item['@type'].join(' ') : String(item['@type'] || '');
                if (!/Product/i.test(typeStr)) continue;
                const offer = Array.isArray(item.offers) ? item.offers[0] : item.offers;
                product = {
                    name: String(item.name || '').trim(),
                    price: offer?.price !== undefined ? String(offer.price) : '',
                    currency: String(offer?.priceCurrency || ''),
                    availability: String(offer?.availability || '').replace(/^https?:\/\/schema\.org\//i, ''),
                    sku: String(item.sku || '').trim(),
                };
                break;
            }
            if (product) break;
        } catch {
            // Skip malformed JSON-LD block
        }
    }

    const excludedExt = /\.(png|jpe?g|gif|webp|svg|ico|css|js|woff2?|ttf|mp4|pdf)$/i;
    const excludedDomain = /(sentry\.io|example\.com|wixpress\.com|googleapis\.com|cloudflare\.com|w3\.org|schema\.org)$/i;
    const emailSet = new Set();
    for (const e of mailtoEmails) {
        const clean = String(e || '').toLowerCase().trim();
        if (clean) emailSet.add(clean);
    }
    for (const m of html.matchAll(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g)) {
        const clean = m[1].toLowerCase();
        if (clean.length > 80 || excludedExt.test(clean)) continue;
        const dom = clean.split('@')[1] || '';
        if (excludedDomain.test(dom)) continue;
        emailSet.add(clean);
    }

    const waSet = new Set();
    for (const w of rawWaLinks) {
        const clean = String(w || '').trim();
        if (clean) waSet.add(clean);
    }
    for (const m of html.matchAll(/https?:\/\/(?:wa\.me|api\.whatsapp\.com\/send)[^"'<>\s)]+/gi)) {
        waSet.add(m[0].replace(/[.,;]+$/, ''));
    }

    const socials = {
        instagram: rawSocials.instagram || (html.match(/https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9._-]{2,}\/?/i)?.[0] || ''),
        tiktok: rawSocials.tiktok || (html.match(/https?:\/\/(?:www\.)?tiktok\.com\/@[a-zA-Z0-9._-]{2,}\/?/i)?.[0] || ''),
        linkedin: rawSocials.linkedin || (html.match(/https?:\/\/(?:www\.)?linkedin\.com\/(?:company|in)\/[a-zA-Z0-9._-]{2,}\/?/i)?.[0] || ''),
        youtube: rawSocials.youtube || (html.match(/https?:\/\/(?:www\.)?youtube\.com\/(?:@|channel\/|c\/)[a-zA-Z0-9._-]{2,}\/?/i)?.[0] || ''),
    };

    let domain = '';
    try {
        domain = new URL(url).hostname.replace(/^www\./i, '');
    } catch {
        domain = url;
    }

    return {
        url,
        domain,
        title,
        metaDescription,
        platform,
        detectedTechnologies,
        paymentGateways,
        marketingPixels,
        product,
        seo: {
            https,
            h1Count,
            canonical,
            viewport,
            ogImage,
            totalImages,
            imagesMissingAlt,
            nonLazyImages,
            domLoadMs,
        },
        emails: [...emailSet].slice(0, 10),
        whatsappLinks: [...waSet].slice(0, 10),
        socials,
        scannedAt: new Date().toISOString(),
    };
}

export function collectPageSnapshot() {
    const scripts = Array.from(document.querySelectorAll('script[src]')).map((s) => s.src).join('\n');
    const inlineScripts = Array.from(document.querySelectorAll('script:not([src])'))
        .slice(0, 40)
        .map((s) => (s.textContent || '').slice(0, 2000))
        .join('\n');
    const bodyText = (document.body?.innerText || '').slice(0, 12000);
    const linkHrefs = Array.from(document.querySelectorAll('a[href]')).map((a) => a.href);
    const jsonLdBlocks = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(
        (s) => s.textContent || ''
    );

    const imgs = Array.from(document.querySelectorAll('img'));
    const imagesMissingAlt = imgs.filter((img) => !img.getAttribute('alt')?.trim()).length;
    const nonLazyImages = imgs.slice(4).filter((img) => img.getAttribute('loading') !== 'lazy').length;

    const mailtoEmails = linkHrefs
        .filter((h) => h.toLowerCase().startsWith('mailto:'))
        .map((h) => h.replace(/^mailto:/i, '').split('?')[0]);

    const whatsappLinks = linkHrefs.filter((h) => /wa\.me|api\.whatsapp\.com\/send/i.test(h));

    const socials = {
        instagram: linkHrefs.find((h) => /instagram\.com\//i.test(h)) || '',
        tiktok: linkHrefs.find((h) => /tiktok\.com\/@/i.test(h)) || '',
        linkedin: linkHrefs.find((h) => /linkedin\.com\/(?:company|in)\//i.test(h)) || '',
        youtube: linkHrefs.find((h) => /youtube\.com\/(?:@|channel\/|c\/)/i.test(h)) || '',
    };

    const navEntry = performance.getEntriesByType?.('navigation')?.[0];
    const domLoadMs = navEntry && navEntry.domContentLoadedEventEnd ? Math.round(navEntry.domContentLoadedEventEnd) : 0;

    return {
        url: location.href,
        title: document.title || '',
        metaDescription: document.querySelector('meta[name="description"]')?.getAttribute('content') || '',
        h1Count: document.querySelectorAll('h1').length,
        canonical: Boolean(document.querySelector('link[rel="canonical"]')),
        viewport: Boolean(document.querySelector('meta[name="viewport"]')),
        ogImage: Boolean(document.querySelector('meta[property="og:image"]')),
        totalImages: imgs.length,
        imagesMissingAlt,
        nonLazyImages,
        domLoadMs,
        jsonLdBlocks,
        mailtoEmails,
        whatsappLinks,
        socials,
        html: `${scripts}\n${inlineScripts}\n${linkHrefs.slice(0, 120).join('\n')}\n${bodyText}`,
    };
}
