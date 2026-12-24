'use strict';

window.MR4T_API = (() => {
  let csrfToken = '';
  let cachedBootstrap = null;

  function setCsrf(token) { csrfToken = token || ''; }
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
  function localizedError(code, message) {
    const map = {
      invalid_credentials: ['اسم المستخدم أو كلمة المرور غير صحيحة', 'Invalid username or password'],
      account_exists: ['الحساب موجود بالفعل', 'Account already exists'],
      weak_password: ['كلمة المرور ضعيفة: 10 أحرف على الأقل مع حرف كبير وصغير ورقم', 'Weak password: 10+ chars with upper, lower and digit'],
      invalid_username: ['اسم المستخدم يجب أن يكون 3–24 حرفاً (حروف، أرقام، _ أو -)', 'Username must be 3–24 chars (letters, digits, _ or -)'],
      invalid_email: ['البريد الإلكتروني غير صالح', 'Invalid email'],
      rate_limited: ['تم تجاوز الحد المؤقت، حاول لاحقاً', 'Rate limit reached, try again later'],
      quota_exceeded: ['تم استنفاد الحصة اليومية لباقتك', 'Daily quota reached for your plan'],
      plan_required: ['تتطلب هذه الأداة باقة أعلى', 'This tool requires a higher plan'],
      authentication_required: ['يرجى تسجيل الدخول أولاً', 'Please sign in first'],
      forbidden: ['ليس لديك صلاحية لهذا الإجراء', 'You do not have permission'],
      csrf_failed: ['فشل التحقق الأمني، حدّث الصفحة', 'Security check failed, refresh the page'],
      invalid_file_type: ['صيغة الملف غير مدعومة أو غير مطابقة', 'Unsupported or invalid file type'],
      invalid_upload_size: ['حجم الملف يتجاوز الحد المسموح', 'File exceeds allowed size'],
      invalid_page_range: ['نطاق الصفحات غير صالح', 'Invalid page range'],
      invalid_url: ['الرابط غير صالح أو غير مسموح', 'Invalid or disallowed URL'],
      invalid_barcode_text: ['الباركود يدعم الأحرف الإنجليزية والأرقام فقط', 'Barcode supports ASCII characters only'],
      tool_disabled: ['هذه الأداة معطّلة حالياً', 'This tool is currently disabled'],
    };
    const lang = window.MR4T_I18N.lang;
    return (map[code] && map[code][lang === 'ar' ? 0 : 1]) || message || code || 'Error';
  }

  async function request(path, options = {}) {
    const method = options.method || 'GET';
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') {
      headers['Content-Type'] = 'application/json';
      headers['X-MR4T-CSRF'] = csrfToken;
    }
    let res;
    try {
      res = await fetch(path, { method, headers, credentials: 'same-origin', body: options.body !== undefined ? JSON.stringify(options.body) : undefined });
    } catch {
      throw new Error(window.MR4T_I18N.pick('تعذّر الاتصال بالخادم', 'Cannot reach the server'));
    }
    let data = {};
    try { data = await res.json(); } catch { /* ignore */ }
    if (!res.ok) throw new Error(localizedError(data.error, data.message));
    return data;
  }

  async function bootstrap() {
    cachedBootstrap = await request('/api/bootstrap');
    setCsrf(cachedBootstrap.csrfToken);
    return cachedBootstrap;
  }

  function toast(message, kind = 'info') {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  function downloadBase64(base64, mime, filename) {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.onerror = () => reject(new Error('File read error'));
      reader.readAsDataURL(file);
    });
  }

  return { request, bootstrap, setCsrf, esc, toast, downloadBase64, downloadBlob, fileToBase64, get cached() { return cachedBootstrap; } };
})();
