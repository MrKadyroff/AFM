// Выполняется в мире страницы (world: MAIN) перед autofill_runtime.js.
// Окружение API: бой — api.quiq.kz, dev — api-dev.quiq.kz.
document.documentElement.dataset.afmApiBase = "https://api-dev.quiq.kz";
// Запросы к API идут через мост content.js → background.js (CSP сайта режет fetch со страницы).
document.documentElement.dataset.afmBridge = "1";
