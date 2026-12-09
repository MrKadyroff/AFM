// 1) Просит background подключить скрипт автозаполнения в страницу.
//    Скрипт берётся с GitHub (как раньше), но подключает его сам Chrome
//    через userScripts API, поэтому CSP websfm.kz загрузку не блокирует.
//    Если GitHub недоступен или userScripts выключен — локальный бандл.
// 2) Мост для запросов к нашему API: страница → content.js → background.js
//    (CSP сайта режет fetch со страницы на api.quiq.kz).
(function () {
    if (window.__AFM_RUNTIME_BOOTSTRAPPED__) return;
    window.__AFM_RUNTIME_BOOTSTRAPPED__ = true;
    console.info("[AFM] eCash KZ loader active");

    window.addEventListener("message", e => {
        if (e.source !== window || !e.data || e.data.__afm !== "req") return;
        const { id, url, method, headers, body } = e.data;
        const reply = res => window.postMessage({ __afm: "res", id, ...res }, window.location.origin);
        try {
            chrome.runtime.sendMessage({ type: "afm-fetch", url, method, headers, body }, res => {
                if (chrome.runtime.lastError) {
                    reply({ ok: false, error: chrome.runtime.lastError.message });
                    return;
                }
                reply(res || { ok: false, error: "Пустой ответ расширения" });
            });
        } catch (err) {
            // Например, расширение обновили, а страницу не перезагрузили.
            reply({ ok: false, error: "Расширение обновлено, перезагрузите страницу (" + (err?.message || err) + ")" });
        }
    });

    chrome.runtime.sendMessage({ type: "afm-load" }, res => {
        if (chrome.runtime.lastError) {
            console.error("[AFM] Не удалось загрузить скрипт:", chrome.runtime.lastError.message);
            return;
        }
        if (!res?.ok) {
            console.error("[AFM] Не удалось загрузить скрипт:", res?.error);
            return;
        }
        if (res.source === "remote") console.info("[AFM] Скрипт загружен с GitHub");
        else if (res.source === "remote-cache") console.warn("[AFM] GitHub недоступен, загружена последняя сохранённая версия с GitHub");
        else console.warn("[AFM] Загружен локальный бандл расширения:", res.reason || "");
    });
})();
