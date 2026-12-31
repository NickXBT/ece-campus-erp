/* Shared XSS Sanitization Utilities */
(function (global) {
  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (/^(https?:\/\/|\/|#|data:image\/(png|jpeg|jpg);base64,|data:application\/pdf;base64,)/i.test(trimmed)) {
      return trimmed;
    }
    return '';
  }

  global.escapeHtml = escapeHtml;
  global.safeUrl = safeUrl;
})(typeof window !== 'undefined' ? window : globalThis);
