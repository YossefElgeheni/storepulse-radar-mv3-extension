import { analyzeDocumentSnapshot, collectPageSnapshot } from '../src/analyzer.js';
import { buildAuditBrief, scoreAudit } from '../src/scoring.js';
import { validateProKey } from '../src/license.js';

const api = typeof globalThis.browser !== 'undefined' ? globalThis.browser : globalThis.chrome;
const FREE_LEAD_LIMIT = 5;

let currentAudit = null;
let currentScore = null;
let currentLang = 'en';
let isPro = false;
let savedLeads = [];

const el = (id) => document.getElementById(id);

function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
}

function showToast(msg) {
    const t = el('toast');
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2200);
}

function renderChips(container, items, variantClass = '') {
    clearNode(container);
    if (!items || items.length === 0) {
        const chip = document.createElement('span');
        chip.className = 'chip muted';
        chip.textContent = 'None detected';
        container.appendChild(chip);
        return;
    }
    for (const item of items) {
        const chip = document.createElement('span');
        chip.className = variantClass ? `chip ${variantClass}` : 'chip';
        chip.textContent = item;
        container.appendChild(chip);
    }
}

function addKvRow(container, key, value, tone = '') {
    const row = document.createElement('div');
    row.className = 'kv-row';
    const k = document.createElement('span');
    k.className = 'kv-key';
    k.textContent = key;
    const v = document.createElement('span');
    v.className = tone ? `kv-val ${tone}` : 'kv-val';
    v.textContent = value;
    row.appendChild(k);
    row.appendChild(v);
    container.appendChild(row);
}

function updatePlanUI() {
    const badge = el('planBadge');
    badge.textContent = isPro ? 'PRO' : 'FREE';
    badge.classList.toggle('pro', isPro);
    el('exportCsvBtn').textContent = isPro ? 'Export CSV' : 'Export CSV (Pro)';
    el('exportJsonBtn').textContent = isPro ? 'Export JSON' : 'Export JSON (Pro)';
}

function renderAudit() {
    if (!currentAudit || !currentScore) return;

    el('domainLabel').textContent = currentAudit.domain;
    el('platformValue').textContent = currentAudit.platform;
    el('paymentCount').textContent = String(currentAudit.paymentGateways.length);
    el('pixelCount').textContent = String(currentAudit.marketingPixels.length);
    el('leakCount').textContent = String(currentScore.leaks.length);

    el('scoreValue').textContent = String(currentScore.score);
    el('scoreGrade').textContent = `GRADE ${currentScore.grade}`;
    const ring = el('scoreRing');
    ring.classList.remove('high', 'mid', 'low');
    ring.classList.add(currentScore.score >= 80 ? 'high' : currentScore.score >= 55 ? 'mid' : 'low');

    renderChips(el('paymentsList'), currentAudit.paymentGateways, 'green');
    renderChips(el('pixelsList'), currentAudit.marketingPixels);

    const productBox = el('productDetails');
    clearNode(productBox);
    if (currentAudit.product) {
        addKvRow(productBox, 'Product', currentAudit.product.name || '—');
        addKvRow(productBox, 'Price', currentAudit.product.price ? `${currentAudit.product.price} ${currentAudit.product.currency}` : '—', 'ok');
        addKvRow(productBox, 'Availability', currentAudit.product.availability || '—');
        if (currentAudit.product.sku) addKvRow(productBox, 'SKU', currentAudit.product.sku);
    } else {
        addKvRow(productBox, 'Status', 'No Product schema on this page', 'warn');
    }

    const seoBox = el('seoDetails');
    clearNode(seoBox);
    addKvRow(seoBox, 'HTTPS', currentAudit.seo.https ? 'Yes' : 'No', currentAudit.seo.https ? 'ok' : 'bad');
    addKvRow(seoBox, 'Viewport', currentAudit.seo.viewport ? 'Ready' : 'Missing', currentAudit.seo.viewport ? 'ok' : 'bad');
    addKvRow(seoBox, 'Canonical / OG', `${currentAudit.seo.canonical ? 'Yes' : 'No'} / ${currentAudit.seo.ogImage ? 'Yes' : 'No'}`);
    addKvRow(seoBox, 'H1 Count', String(currentAudit.seo.h1Count), currentAudit.seo.h1Count === 1 ? 'ok' : 'warn');
    addKvRow(seoBox, 'Images Missing Alt', String(currentAudit.seo.imagesMissingAlt), currentAudit.seo.imagesMissingAlt <= 2 ? 'ok' : 'warn');
    addKvRow(seoBox, 'DOM Load', currentAudit.seo.domLoadMs ? `${currentAudit.seo.domLoadMs} ms` : '—');

    const contactsBox = el('contactsDetails');
    clearNode(contactsBox);
    addKvRow(contactsBox, 'Emails', currentAudit.emails.length ? currentAudit.emails.slice(0, 2).join(', ') : 'None found');
    addKvRow(contactsBox, 'WhatsApp', currentAudit.whatsappLinks.length ? `${currentAudit.whatsappLinks.length} link(s)` : 'None found', currentAudit.whatsappLinks.length ? 'ok' : '');
    const socialKeys = Object.entries(currentAudit.socials).filter(([, v]) => Boolean(v)).map(([k]) => k);
    addKvRow(contactsBox, 'Socials', socialKeys.length ? socialKeys.join(', ') : 'None found');

    const leaksList = el('leaksList');
    clearNode(leaksList);
    if (currentScore.leaks.length === 0) {
        const ok = document.createElement('p');
        ok.className = 'muted';
        ok.textContent = 'No major conversion leaks detected on this page.';
        leaksList.appendChild(ok);
    } else {
        for (const leak of currentScore.leaks) {
            const item = document.createElement('div');
            item.className = `leak-item ${leak.impact}`;
            const title = document.createElement('div');
            title.className = 'leak-title';
            title.textContent = `[${leak.impact.toUpperCase()}] ${leak.title}`;
            const fix = document.createElement('div');
            fix.className = 'leak-fix';
            fix.textContent = leak.fix;
            item.appendChild(title);
            item.appendChild(fix);
            leaksList.appendChild(item);
        }
    }

    el('briefOutput').value = buildAuditBrief(currentAudit, currentScore, currentLang);
    el('briefOutput').dir = currentLang === 'ar' ? 'rtl' : 'ltr';
}

function renderLeads() {
    el('leadsCount').textContent = String(savedLeads.length);
    const list = el('leadsList');
    clearNode(list);
    if (savedLeads.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'muted';
        empty.textContent = 'No saved stores yet. Click "+ Save Store Lead" above.';
        list.appendChild(empty);
        return;
    }
    for (const lead of savedLeads) {
        const row = document.createElement('div');
        row.className = 'lead-item';
        const left = document.createElement('div');
        const dom = document.createElement('div');
        dom.className = 'lead-domain';
        dom.textContent = lead.domain;
        const meta = document.createElement('div');
        meta.className = 'lead-meta';
        meta.textContent = `${lead.platform} • ${lead.paymentGateways.length} pay • ${lead.marketingPixels.length} px`;
        left.appendChild(dom);
        left.appendChild(meta);
        const sc = document.createElement('span');
        sc.className = 'chip green';
        sc.textContent = `${lead.score}/100`;
        row.appendChild(left);
        row.appendChild(sc);
        list.appendChild(row);
    }
}

async function loadState() {
    const data = await api.storage.local.get(['leads', 'proKey', 'proActive']);
    savedLeads = Array.isArray(data.leads) ? data.leads : [];
    isPro = Boolean(data.proActive && validateProKey(data.proKey));
    if (data.proKey) el('proKeyInput').value = data.proKey;
    updatePlanUI();
    renderLeads();
}

async function runScan() {
    el('domainLabel').textContent = 'Scanning active store...';
    try {
        const [tab] = await api.tabs.query({ active: true, currentWindow: true });
        if (!tab || !tab.id || !tab.url || /^chrome:\/\/|^edge:\/\/|^about:/i.test(tab.url)) {
            el('domainLabel').textContent = 'Open a website tab to scan';
            return;
        }
        const results = await api.scripting.executeScript({
            target: { tabId: tab.id },
            func: collectPageSnapshot,
        });
        const snapshot = results?.[0]?.result;
        if (!snapshot) {
            el('domainLabel').textContent = 'Unable to inspect this page';
            return;
        }
        currentAudit = analyzeDocumentSnapshot(snapshot);
        currentScore = scoreAudit(currentAudit);
        renderAudit();
        api.runtime.sendMessage({ type: 'SET_BADGE', tabId: tab.id, score: currentScore.score });
    } catch {
        el('domainLabel').textContent = 'Restricted page — try a store URL';
    }
}

function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(val) {
    return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        el(`panel-${btn.dataset.tab}`).classList.add('active');
    });
});

el('rescanBtn').addEventListener('click', runScan);

el('langEnBtn').addEventListener('click', () => {
    currentLang = 'en';
    el('langEnBtn').classList.add('active');
    el('langArBtn').classList.remove('active');
    renderAudit();
});

el('langArBtn').addEventListener('click', () => {
    currentLang = 'ar';
    el('langArBtn').classList.add('active');
    el('langEnBtn').classList.remove('active');
    renderAudit();
});

el('copyBriefBtn').addEventListener('click', async () => {
    if (!currentAudit) return;
    try {
        await navigator.clipboard.writeText(el('briefOutput').value);
        showToast('Brief copied!');
    } catch {
        showToast('Copy failed — select text');
    }
});

el('saveLeadBtn').addEventListener('click', async () => {
    if (!currentAudit || !currentScore) return;
    if (!isPro && savedLeads.length >= FREE_LEAD_LIMIT && !savedLeads.some((l) => l.domain === currentAudit.domain)) {
        showToast(`Free plan limit (${FREE_LEAD_LIMIT}). Activate Pro!`);
        return;
    }
    const lead = {
        domain: currentAudit.domain,
        url: currentAudit.url,
        platform: currentAudit.platform,
        score: currentScore.score,
        grade: currentScore.grade,
        paymentGateways: currentAudit.paymentGateways,
        marketingPixels: currentAudit.marketingPixels,
        emails: currentAudit.emails,
        whatsappLinks: currentAudit.whatsappLinks,
        scannedAt: currentAudit.scannedAt,
    };
    savedLeads = [lead, ...savedLeads.filter((l) => l.domain !== lead.domain)];
    await api.storage.local.set({ leads: savedLeads });
    renderLeads();
    showToast(`Saved ${lead.domain}!`);
});

el('clearLeadsBtn').addEventListener('click', async () => {
    savedLeads = [];
    await api.storage.local.set({ leads: [] });
    renderLeads();
    showToast('Leads cleared');
});

el('exportCsvBtn').addEventListener('click', () => {
    if (!isPro) {
        showToast('Pro license required for CSV export');
        return;
    }
    const header = ['Domain', 'Platform', 'Score', 'Grade', 'Payments', 'Pixels', 'Emails', 'WhatsApp', 'URL'];
    const rows = savedLeads.map((l) => [
        csvCell(l.domain),
        csvCell(l.platform),
        csvCell(l.score),
        csvCell(l.grade),
        csvCell(l.paymentGateways.join('; ')),
        csvCell(l.marketingPixels.join('; ')),
        csvCell(l.emails.join('; ')),
        csvCell(l.whatsappLinks.join('; ')),
        csvCell(l.url),
    ].join(','));
    downloadFile('storepulse_leads.csv', [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
    showToast('CSV exported!');
});

el('exportJsonBtn').addEventListener('click', () => {
    if (!isPro) {
        showToast('Pro license required for JSON export');
        return;
    }
    downloadFile('storepulse_leads.json', JSON.stringify(savedLeads, null, 2), 'application/json');
    showToast('JSON exported!');
});

el('activateProBtn').addEventListener('click', async () => {
    const key = el('proKeyInput').value.trim().toUpperCase();
    const status = el('proStatus');
    if (validateProKey(key)) {
        isPro = true;
        await api.storage.local.set({ proKey: key, proActive: true });
        updatePlanUI();
        status.classList.remove('err');
        status.textContent = 'Pro activated offline! Unlimited leads & exports unlocked.';
        showToast('StorePulse Pro unlocked!');
    } else {
        status.classList.add('err');
        status.textContent = 'Invalid license key format. Check your purchase email.';
    }
});

loadState().then(runScan);
