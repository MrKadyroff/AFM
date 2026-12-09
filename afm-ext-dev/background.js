// Service worker расширения.
// - afm-load: берёт свежий скрипт с GitHub и подключает его в страницу (world MAIN)
//   через chrome.userScripts. Так подключение не зависит от CSP websfm.kz.
//   Нужна галочка «Allow User Scripts» в деталях расширения (Chrome 138+)
//   или режим разработчика (Chrome 135–137). Без неё — локальный бандл.
// - afm-fetch: запросы к нашему API вместо страницы (CSP сайта режет fetch).
const API_BASE = "https://api-dev.quiq.kz";
const REMOTE_URL = "https://raw.githubusercontent.com/MrKadyroff/AFM/refs/heads/main/autofill_bot.js";
const CACHE_KEY = "afmRemoteCode";
const ENV_CODE =
    `document.documentElement.dataset.afmApiBase = ${JSON.stringify(API_BASE)};\n` +
    `document.documentElement.dataset.afmBridge = "1";\n`;

// Мост пропускает только наш API и только нужные пути.
const ALLOWED_PATHS = ["/Application/afmStatus"];
const ALLOWED_METHODS = ["GET", "POST"];

function isAfmSender(sender) {
    return !!sender.url && sender.url.startsWith("https://websfm.kz/");
}

function userScriptsAvailable() {
    try {
        return !!(chrome.userScripts && typeof chrome.userScripts.execute === "function");
    } catch {
        return false;
    }
}

async function loadRemoteCode() {
    try {
        const resp = await fetch(REMOTE_URL + "?cache=" + Date.now(), { cache: "no-store" });
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        const code = await resp.text();
        if (!code.trim()) throw new Error("пустой файл");
        await chrome.storage.local.set({ [CACHE_KEY]: code });
        return { code, source: "remote" };
    } catch (err) {
        console.warn("[AFM] GitHub недоступен:", err?.message || err);
        const saved = (await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY];
        return saved ? { code: saved, source: "remote-cache" } : null;
    }
}

async function injectLocal(target, reason) {
    await chrome.scripting.executeScript({
        target,
        world: "MAIN",
        files: ["env.js", "payload/autofill_runtime.js"]
    });
    return { ok: true, source: "local", reason };
}

async function injectRuntime(sender) {
    const target = { tabId: sender.tab.id, frameIds: [sender.frameId ?? 0] };
    if (!userScriptsAvailable()) {
        return injectLocal(target, "userScripts выключен (включите «Allow User Scripts» в chrome://extensions → Подробнее)");
    }
    const remote = await loadRemoteCode();
    if (!remote) return injectLocal(target, "GitHub недоступен и сохранённой версии нет");
    try {
        await chrome.userScripts.execute({
            target,
            world: "MAIN",
            injectImmediately: true,
            js: [{ code: ENV_CODE + remote.code }]
        });
        return { ok: true, source: remote.source };
    } catch (err) {
        return injectLocal(target, "userScripts.execute: " + (err?.message || err));
    }
}

async function proxyFetch(msg) {
    let url;
    try { url = new URL(msg.url); } catch {
        return { ok: false, error: "Неверный URL" };
    }
    const method = String(msg.method || "GET").toUpperCase();
    if (url.origin !== API_BASE || !ALLOWED_PATHS.includes(url.pathname) || !ALLOWED_METHODS.includes(method)) {
        return { ok: false, error: "Адрес не разрешён расширением: " + url.origin + url.pathname };
    }
    try {
        const resp = await fetch(url.toString(), {
            method,
            headers: msg.headers || {},
            body: method === "GET" ? undefined : (msg.body ?? undefined),
            credentials: "omit"
        });
        return {
            ok: true,
            status: resp.status,
            contentType: resp.headers.get("content-type") || "",
            body: await resp.text()
        };
    } catch (err) {
        return { ok: false, error: err?.message || String(err) };
    }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || (msg.type !== "afm-load" && msg.type !== "afm-fetch")) return;
    if (!isAfmSender(sender) || !sender.tab) {
        sendResponse({ ok: false, error: "Запрос не со страницы websfm.kz" });
        return;
    }
    const work = msg.type === "afm-load" ? injectRuntime(sender) : proxyFetch(msg);
    work.then(sendResponse, err => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true; // ответ асинхронный
});
