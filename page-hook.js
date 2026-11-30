// Brainbox Gig AI — page-context network hook (manifest "world": "MAIN").
//
// Lets content.js read the JSON Fiverr's own UI receives (skills/company
// lists, search autocomplete) without guessing private API URLs. Dormant
// by default: responses are only cloned for 30 seconds after content.js
// dispatches "__faiActivate", so normal browsing pays nothing.
(() => {
  if (window.__faiHooked) return;
  window.__faiHooked = true;

  let activeUntil = 0;
  window.addEventListener('__faiActivate', () => { activeUntil = Date.now() + 30_000; });
  const active = () => Date.now() < activeUntil;

  // Only strings cross the MAIN ↔ isolated-world boundary reliably in both
  // Chrome and Firefox, so the raw text is sent and parsed on the other side.
  function emit(url, text) {
    if (!text || text.length > 2_000_000) return;
    const t = text.trimStart();
    if (t[0] !== '{' && t[0] !== '[') return;
    window.dispatchEvent(new CustomEvent('__faiCapture', { detail: JSON.stringify({ url: String(url), text }) }));
  }

  const oFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await oFetch.apply(this, args);
    if (active()) {
      const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
      res.clone().text().then(t => emit(url, t)).catch(() => {});
    }
    return res;
  };

  const oOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__faiUrl = url || '';
    return oOpen.apply(this, arguments);
  };
  const oSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    if (active()) {
      this.addEventListener('load', () => {
        if (this.responseType === '' || this.responseType === 'text') emit(this.__faiUrl, this.responseText);
      });
    }
    return oSend.apply(this, arguments);
  };
})();
