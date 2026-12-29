const api = typeof globalThis.browser !== 'undefined' ? globalThis.browser : globalThis.chrome;

api.runtime.onInstalled.addListener(async () => {
    try {
        const current = await api.storage.local.get(['leads', 'proKey', 'proActive']);
        const updates = {};
        if (!Array.isArray(current.leads)) updates.leads = [];
        if (typeof current.proKey !== 'string') updates.proKey = '';
        if (typeof current.proActive !== 'boolean') updates.proActive = false;
        if (Object.keys(updates).length > 0) {
            await api.storage.local.set(updates);
        }
    } catch {
        // Ignore storage init errors in restricted profiles
    }
});

api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === 'SET_BADGE' && typeof message.tabId === 'number') {
        const score = Number(message.score);
        const text = Number.isFinite(score) ? String(Math.max(0, Math.min(100, Math.round(score)))) : '';
        let color = '#64748b';
        if (score >= 80) color = '#10b981';
        else if (score >= 55) color = '#f59e0b';
        else if (Number.isFinite(score)) color = '#ef4444';

        try {
            api.action.setBadgeText({ tabId: message.tabId, text });
            api.action.setBadgeBackgroundColor({ tabId: message.tabId, color });
            sendResponse({ ok: true });
        } catch {
            sendResponse({ ok: false });
        }
        return false;
    }
    return false;
});
