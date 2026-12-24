'use strict';

window.MR4T_TOOLS = (() => {
  const ic = (n, s) => window.MR4T_ICONS.icon(n, s);
  const t = (k) => window.MR4T_I18N.t(k);
  const p = (ar, en) => window.MR4T_I18N.pick(ar, en);
  const api = () => window.MR4T_API;
  const esc = (s) => api().esc(s);

  function head(tool) {
    return `<div class="workspace-head">
      <div class="tool-icon">${ic(tool.icon, 26)}</div>
      <div><h1>${esc(window.MR4T_I18N.field(tool))}</h1><p>${esc(window.MR4T_I18N.desc(tool))}</p></div>
    </div>`;
  }
  function fileZone(id, accept, multiple = false, hint = '') {
    return `<div class="dropzone" id="${id}" tabindex="0" role="button">
      <div style="margin-bottom:8px;color:var(--purple-2)">${ic('file', 30)}</div>
      <strong>${esc(t('upload'))}</strong>
      <span>${esc(hint || (multiple ? p('يمكنك اختيار عدة ملفات', 'You can select multiple files') : accept || ''))}</span>
      <input type="file" id="${id}-input" ${multiple ? 'multiple' : ''} ${accept ? `accept="${esc(accept)}"` : ''} hidden>
    </div>`;
  }
  function bindZone(root, id, cb) {
    const zone = root.querySelector('#' + id);
    const input = root.querySelector('#' + id + '-input');
    if (!zone || !input) return;
    const emit = (files) => { if (files && files.length) cb(input.multiple ? Array.from(files) : files[0]); };
    zone.addEventListener('click', () => input.click());
    zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    input.addEventListener('change', () => emit(input.files));
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
    zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('drag'); emit(e.dataTransfer.files); });
    zone.addEventListener('dragenter', (e) => e.preventDefault());
  }
  function resultBox(root) {
    let box = root.querySelector('.result-box');
    if (!box) {
      box = document.createElement('div');
      box.className = 'result-box';
      box.innerHTML = `<strong>${esc(t('result'))}</strong><div class="result-content"></div>`;
      root.appendChild(box);
    }
    box.classList.add('show');
    return { box, content: box.querySelector('.result-content') };
  }
  function fail(err) {
    api().toast(err && err.message ? err.message : String(err), 'err');
  }
  function busy(btn, state) {
    if (!btn) return;
    btn.disabled = state;
    btn.dataset.original = btn.dataset.original || btn.textContent;
    btn.textContent = state ? t('processing') : btn.dataset.original;
  }
  async function serverRun(slug, body, btn) {
    busy(btn, true);
    try {
      return await api().request('/api/tools/run', { method: 'POST', body: { slug, ...body } });
    } finally { busy(btn, false); }
  }
  function fileResult(res, filename, root) {
    const { box, content } = resultBox(root || document.querySelector('.workspace'));
    content.innerHTML = `<div class="result-actions">
      <button class="btn btn-primary" data-dl>${ic('archive', 16)} ${esc(t('download'))}</button>
      <span class="badge badge-green">${esc((res.ext || '').toUpperCase())}</span>
    </div>`;
    if ((res.mime || '').startsWith('image/') && res.mime !== 'image/svg+xml') {
      const img = document.createElement('img');
      img.className = 'preview-img';
      img.src = 'data:' + res.mime + ';base64,' + res.file;
      content.appendChild(img);
    }
    content.querySelector('[data-dl]').addEventListener('click', () => api().downloadBase64(res.file, res.mime, filename));
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---------- SERVER TOOLS ----------
  function singleFileTool(root, tool, accept) {
    root.innerHTML = head(tool) + `<div class="card workspace-inner" style="padding:22px">
      ${fileZone('fz', accept)}
      <p class="small muted" style="margin:12px 0 0">${esc(t('maxSize'))}</p>
      <div style="margin-top:18px"><button class="btn btn-primary" id="go">${ic('spark', 17)} ${esc(t('run'))}</button></div>
    </div>`;
    let selected = null;
    bindZone(root, 'fz', (f) => {
      selected = f;
      root.querySelector('#fz strong').textContent = f.name + ' (' + Math.round(f.size / 1024) + ' KB)';
    });
    root.querySelector('#go').addEventListener('click', async () => {
      if (!selected) return fail(new Error(p('اختر ملفاً أولاً', 'Choose a file first')));
      try {
        const data = await api().fileToBase64(selected);
        const res = await serverRun(tool.slug, { data }, root.querySelector('#go'));
        const base = selected.name.replace(/\.[^.]+$/, '');
        fileResult(res, `${base}-mr4t.${res.ext}`, root);
      } catch (e) { fail(e); }
    });
  }

  function pdfSplit(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      ${fileZone('fz', '.pdf,application/pdf')}
      <div class="field" style="margin-top:16px"><label>${esc(p('نطاق الصفحات (مثال: 1-3,5)', 'Page range (e.g. 1-3,5)'))}</label>
      <input class="input" id="range" value="1-2" dir="ltr"></div>
      <button class="btn btn-primary" id="go">${ic('scissors', 17)} ${esc(t('run'))}</button>
    </div>`;
    let selected = null;
    bindZone(root, 'fz', (f) => { selected = f; root.querySelector('#fz strong').textContent = f.name; });
    root.querySelector('#go').addEventListener('click', async () => {
      if (!selected) return fail(new Error(p('اختر ملف PDF أولاً', 'Choose a PDF first')));
      try {
        const res = await serverRun('pdf-split', { data: await api().fileToBase64(selected), options: { range: root.querySelector('#range').value } }, root.querySelector('#go'));
        fileResult(res, `split-${selected.name}`, root);
      } catch (e) { fail(e); }
    });
  }

  function multiFileTool(root, tool) {
    const isCompress = tool.slug === 'compress-file';
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      ${fileZone('fz', isCompress ? '' : '.pdf,application/pdf', true)}
      <ul class="small muted" id="flist" style="margin:12px 0;padding-inline-start:20px"></ul>
      <button class="btn btn-primary" id="go">${ic('spark', 17)} ${esc(t('run'))}</button>
    </div>`;
    let selected = [];
    bindZone(root, 'fz', (files) => {
      selected = files;
      root.querySelector('#fz strong').textContent = p(`${files.length} ملفات محددة`, `${files.length} file(s) selected`);
      root.querySelector('#flist').innerHTML = selected.map((f) => `<li>${esc(f.name)} — ${Math.round(f.size / 1024)} KB</li>`).join('');
    });
    root.querySelector('#go').addEventListener('click', async () => {
      if (selected.length < (isCompress ? 1 : 2)) return fail(new Error(p('اختر العدد المطلوب من الملفات', 'Select the required number of files')));
      try {
        const files = [];
        for (const f of selected) files.push({ name: f.name, data: await api().fileToBase64(f) });
        const res = await serverRun(tool.slug, { files }, root.querySelector('#go'));
        fileResult(res, isCompress ? 'mr4t-compressed.zip' : 'mr4t-merged.pdf', root);
      } catch (e) { fail(e); }
    });
  }

  function qrTool(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      <div class="field"><label>${esc(p('النص أو الرابط', 'Text or URL'))}</label>
        <input class="input" id="qrtext" placeholder="https://mr4t.dev" dir="ltr"></div>
      <div class="field"><label>${esc(p('الصيغة', 'Format'))}</label>
        <select class="input" id="qrformat"><option value="png">PNG</option><option value="svg">SVG</option></select></div>
      <button class="btn btn-primary" id="go">${ic('qr', 17)} ${esc(p('إنشاء QR', 'Generate QR'))}</button>
    </div>`;
    root.querySelector('#go').addEventListener('click', async () => {
      const text = root.querySelector('#qrtext').value.trim();
      if (!text) return fail(new Error(p('أدخل نصاً أو رابطاً', 'Enter text or a URL')));
      try {
        const res = await serverRun('qr-code', { options: { text, format: root.querySelector('#qrformat').value } }, root.querySelector('#go'));
        fileResult(res, 'mr4t-qr.' + res.ext, root);
      } catch (e) { fail(e); }
    });
  }

  function barcodeTool(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      <div class="field"><label>${esc(p('القيمة (أحرف إنجليزية وأرقام)', 'Value (ASCII letters & digits)'))}</label>
        <input class="input" id="bctext" value="MR4T-2026" dir="ltr" maxlength="40"></div>
      <button class="btn btn-primary" id="go">${ic('barcode', 17)} ${esc(p('إنشاء باركود', 'Generate Barcode'))}</button>
    </div>`;
    root.querySelector('#go').addEventListener('click', async () => {
      try {
        const res = await serverRun('barcode', { options: { text: root.querySelector('#bctext').value } }, root.querySelector('#go'));
        fileResult(res, 'mr4t-barcode.svg', root);
      } catch (e) { fail(e); }
    });
  }

  function shortenerTool(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      <div class="field"><label>${esc(p('الرابط الطويل', 'Long URL'))}</label>
        <input class="input" id="url" type="url" placeholder="https://example.com/very/long/path" dir="ltr"></div>
      <button class="btn btn-primary" id="go">${ic('link', 17)} ${esc(p('اختصار الرابط', 'Shorten URL'))}</button>
    </div>`;
    root.querySelector('#go').addEventListener('click', async () => {
      try {
        const res = await api().request('/api/tools/run', { method: 'POST', body: { slug: 'shorten-url', options: { url: root.querySelector('#url').value } } });
        const { box, content } = resultBox(root);
        content.innerHTML = `<div class="field" style="margin:0"><label>${esc(p('الرابط المختصر', 'Short link'))}</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" id="shortout" value="${esc(res.shortUrl)}" readonly dir="ltr" style="flex:1;min-width:200px">
          <button class="btn btn-primary" id="copy">${esc(t('copy'))}</button></div></div>`;
        content.querySelector('#copy').addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(res.shortUrl); api().toast(p('تم النسخ', 'Copied'), 'ok'); }
          catch { content.querySelector('#shortout').select(); }
        });
        box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } catch (e) { fail(e); }
    });
  }

  // ---------- CLIENT IMAGE TOOLS ----------
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { resolve({ img, url }); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(p('تعذّر قراءة الصورة', 'Could not read image'))); };
      img.src = url;
    });
  }
  function canvasFrom(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  }
  function showCanvasResult(root, canvas, mime, filename, extraHtml = '') {
    canvas.toBlob((blob) => {
      if (!blob) return fail(new Error(p('فشل التحويل', 'Conversion failed')));
      const { box, content } = resultBox(root);
      content.innerHTML = extraHtml + `<div class="result-actions">
        <button class="btn btn-primary" id="dl">${ic('archive', 16)} ${esc(t('download'))}</button>
        <span class="badge badge-green">${Math.round(blob.size / 1024)} KB</span></div>`;
      const url = URL.createObjectURL(blob);
      const img = document.createElement('img');
      img.className = 'preview-img';
      img.src = url;
      content.appendChild(img);
      content.querySelector('#dl').addEventListener('click', () => api().downloadBlob(blob, filename));
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, mime, 0.9);
  }

  function convertImage(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      ${fileZone('fz', 'image/*')}
      <div class="row" style="margin-top:16px">
        <div class="field"><label>${esc(p('الصيغة الهدف', 'Target format'))}</label>
          <select class="input" id="fmt"><option value="image/png">PNG</option><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option></select></div>
        <div class="field"><label>${esc(p('الجودة', 'Quality'))}</label>
          <input class="input" type="range" id="q" min="40" max="100" value="90"></div>
      </div>
      <button class="btn btn-primary" id="go">${ic('image', 17)} ${esc(t('run'))}</button>
    </div>`;
    let file = null;
    bindZone(root, 'fz', (f) => { file = f; root.querySelector('#fz strong').textContent = f.name; });
    root.querySelector('#go').addEventListener('click', async () => {
      if (!file) return fail(new Error(p('اختر صورة أولاً', 'Choose an image first')));
      try {
        const { img, url } = await loadImage(file);
        const c = canvasFrom(img);
        const mime = root.querySelector('#fmt').value;
        const ext = mime.split('/')[1].replace('jpeg', 'jpg');
        showCanvasResult(root, c, mime, file.name.replace(/\.[^.]+$/, '') + '.' + ext);
        URL.revokeObjectURL(url);
      } catch (e) { fail(e); }
    });
  }

  function compressImage(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      ${fileZone('fz', 'image/*')}
      <div class="row" style="margin-top:16px">
        <div class="field"><label>${esc(p('مستوى الضغط (الأقل = حجم أصغر)', 'Compression level (lower = smaller)'))}</label>
          <input class="input" type="range" id="q" min="15" max="95" value="65"></div>
        <div class="field"><label>${esc(p('صيغة الإخراج', 'Output format'))}</label>
          <select class="input" id="fmt"><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option><option value="image/png">PNG</option></select></div>
      </div>
      <button class="btn btn-primary" id="go">${ic('minimize', 17)} ${esc(t('run'))}</button>
    </div>`;
    let file = null;
    bindZone(root, 'fz', (f) => { file = f; root.querySelector('#fz strong').textContent = f.name; });
    root.querySelector('#go').addEventListener('click', async () => {
      if (!file) return fail(new Error(p('اختر صورة أولاً', 'Choose an image first')));
      try {
        const { img } = await loadImage(file);
        const c = canvasFrom(img);
        const mime = root.querySelector('#fmt').value;
        const q = Number(root.querySelector('#q').value) / 100;
        c.toBlob((blob) => {
          const orig = Math.round(file.size / 1024), now = Math.round(blob.size / 1024);
          const saved = Math.max(0, Math.round((1 - blob.size / file.size) * 100));
          const { box, content } = resultBox(root);
          content.innerHTML = `<div class="stat-cards">
            <div class="stat-mini"><strong>${orig} KB</strong><span>${esc(p('الأصلي', 'Original'))}</span></div>
            <div class="stat-mini"><strong>${now} KB</strong><span>${esc(p('بعد الضغط', 'Compressed'))}</span></div>
            <div class="stat-mini"><strong>${saved}%</strong><span>${esc(p('توفير', 'Saved'))}</span></div></div>
            <div class="result-actions"><button class="btn btn-primary" id="dl">${ic('archive', 16)} ${esc(t('download'))}</button></div>`;
          const url = URL.createObjectURL(blob);
          const el = document.createElement('img'); el.className = 'preview-img'; el.src = url;
          content.appendChild(el);
          content.querySelector('#dl').addEventListener('click', () => api().downloadBlob(blob, 'compressed-' + file.name));
          box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, mime, q);
      } catch (e) { fail(e); }
    });
  }

  function removeBg(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      ${fileZone('fz', 'image/*')}
      <div class="field" style="margin-top:16px"><label>${esc(p('حساسية إزالة الخلفية', 'Background tolerance'))}</label>
        <input class="input" type="range" id="tol" min="8" max="110" value="42"></div>
      <p class="small muted">${esc(p('تعمل الأداة محلياً داخل متصفحك وتُفضل للصور ذات الخلفيات الموحّدة أو المتشابهة.', 'Runs locally in your browser; best for uniform or similar backgrounds.'))}</p>
      <button class="btn btn-primary" id="go">${ic('eraser', 17)} ${esc(t('run'))}</button>
    </div>`;
    let file = null;
    bindZone(root, 'fz', (f) => { file = f; root.querySelector('#fz strong').textContent = f.name; });
    root.querySelector('#go').addEventListener('click', async () => {
      if (!file) return fail(new Error(p('اختر صورة أولاً', 'Choose an image first')));
      try {
        const { img } = await loadImage(file);
        const c = canvasFrom(img);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        const imageData = ctx.getImageData(0, 0, c.width, c.height);
        const d = imageData.data;
        const tol = Number(root.querySelector('#tol').value);
        // sample corner colors as background references
        const corners = [[0, 0], [c.width - 1, 0], [0, c.height - 1], [c.width - 1, c.height - 1]];
        const refs = corners.map(([x, y]) => { const i = (y * c.width + x) * 4; return [d[i], d[i + 1], d[i + 2]]; });
        const visited = new Uint8Array(c.width * c.height);
        const stack = corners.map(([x, y]) => y * c.width + x);
        const dist = (i, r) => Math.abs(d[i] - r[0]) + Math.abs(d[i + 1] - r[1]) + Math.abs(d[i + 2] - r[2]);
        while (stack.length) {
          const pos = stack.pop();
          if (visited[pos]) continue;
          visited[pos] = 1;
          const i = pos * 4;
          if (!refs.some((r) => dist(i, r) <= tol)) continue;
          d[i + 3] = 0;
          const x = pos % c.width, y = (pos / c.width) | 0;
          if (x > 0) stack.push(pos - 1);
          if (x < c.width - 1) stack.push(pos + 1);
          if (y > 0) stack.push(pos - c.width);
          if (y < c.height - 1) stack.push(pos + c.width);
        }
        ctx.putImageData(imageData, 0, 0);
        showCanvasResult(root, c, 'image/png', 'no-bg-' + file.name.replace(/\.[^.]+$/, '') + '.png');
      } catch (e) { fail(e); }
    });
  }

  let tesseractPromise = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractPromise) return tesseractPromise;
    tesseractPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/vendor/tesseract/tesseract.min.js';
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => reject(new Error(p('تعذّر تحميل محرك OCR', 'Could not load OCR engine')));
      document.head.appendChild(s);
    });
    return tesseractPromise;
  }

  function ocrTool(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      ${fileZone('fz', 'image/*')}
      <div class="field" style="margin-top:16px"><label>${esc(p('لغة النص', 'Text language'))}</label>
        <select class="input" id="lang"><option value="ara+eng">${esc(p('العربية + الإنجليزية', 'Arabic + English'))}</option>
        <option value="ara">${esc(p('العربية', 'Arabic'))}</option><option value="eng">${esc(p('الإنجليزية', 'English'))}</option></select></div>
      <button class="btn btn-primary" id="go">${ic('scan', 17)} ${esc(p('استخراج النص', 'Extract Text'))}</button>
    </div>`;
    let file = null;
    bindZone(root, 'fz', (f) => { file = f; root.querySelector('#fz strong').textContent = f.name; });
    root.querySelector('#go').addEventListener('click', async (e) => {
      if (!file) return fail(new Error(p('اختر صورة أولاً', 'Choose an image first')));
      const btn = e.currentTarget; busy(btn, true);
      try {
        const T = await loadTesseract();
        const worker = await T.createWorker('eng', 1, {
          workerPath: '/vendor/tesseract/worker.min.js',
          langPath: '/vendor/tesseract',
          corePath: '/vendor/tesseract',
          gzip: true,
        });
        try {
          await worker.loadLanguage(root.querySelector('#lang').value);
          await worker.initialize(root.querySelector('#lang').value);
          const { data } = await worker.recognize(file);
          const { box, content } = resultBox(root);
          content.innerHTML = `<textarea class="output-text" id="ocr-out" readonly></textarea>
            <div class="result-actions"><button class="btn btn-primary" id="copy">${esc(t('copy'))}</button>
            <span class="badge">${Math.round((data.confidence || 0))}% ${esc(p('ثقة', 'confidence'))}</span></div>`;
          content.querySelector('#ocr-out').value = data.text || '';
          content.querySelector('#copy').addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(data.text || ''); api().toast(p('تم النسخ', 'Copied'), 'ok'); }
            catch { content.querySelector('#ocr-out').select(); }
          });
          box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } finally { await worker.terminate(); }
      } catch (err) { fail(err); } finally { busy(btn, false); }
    });
  }

  // ---------- CLIENT TEXT TOOLS ----------
  function wordCounter(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      <div class="field"><label>${esc(p('النص', 'Text'))}</label>
        <textarea class="input" id="txt" style="min-height:210px" placeholder="..."></textarea></div>
      <div class="stat-cards" id="stats">
        <div class="stat-mini"><strong id="s-words">0</strong><span>${esc(p('الكلمات', 'Words'))}</span></div>
        <div class="stat-mini"><strong id="s-chars">0</strong><span>${esc(p('الحروف', 'Characters'))}</span></div>
        <div class="stat-mini"><strong id="s-nospace">0</strong><span>${esc(p('بدون مسافات', 'No spaces'))}</span></div>
        <div class="stat-mini"><strong id="s-lines">0</strong><span>${esc(p('الأسطر', 'Lines'))}</span></div>
        <div class="stat-mini"><strong id="s-sent">0</strong><span>${esc(p('الجمل', 'Sentences'))}</span></div>
        <div class="stat-mini"><strong id="s-read">0</strong><span>${esc(p('دقائق القراءة', 'Read min'))}</span></div>
      </div>
    </div>`;
    const input = root.querySelector('#txt');
    const calc = () => {
      const v = input.value;
      const words = (v.trim().match(/[\p{L}\p{N}]+/gu) || []).length;
      const lines = v ? v.split(/\r?\n/).length : 0;
      const sentences = (v.match(/[^.!?؟]+[.!?؟]+/g) || []).length || (v.trim() ? 1 : 0);
      root.querySelector('#s-words').textContent = words;
      root.querySelector('#s-chars').textContent = v.length;
      root.querySelector('#s-nospace').textContent = v.replace(/\s/g, '').length;
      root.querySelector('#s-lines').textContent = lines;
      root.querySelector('#s-sent').textContent = sentences;
      root.querySelector('#s-read').textContent = Math.ceil(words / 200);
    };
    input.addEventListener('input', calc);
  }

  function textCompare(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      <div class="row">
        <div class="field"><label>${esc(p('النص الأول', 'First text'))}</label><textarea class="input" id="a"></textarea></div>
        <div class="field"><label>${esc(p('النص الثاني', 'Second text'))}</label><textarea class="input" id="b"></textarea></div>
      </div>
      <button class="btn btn-primary" id="go">${ic('diff', 17)} ${esc(p('مقارنة', 'Compare'))}</button>
      <div class="result-box"><strong>${esc(t('result'))}</strong><div class="result-content"></div></div>
    </div>`;
    root.querySelector('#go').addEventListener('click', () => {
      const a = root.querySelector('#a').value.split(/\r?\n/);
      const b = root.querySelector('#b').value.split(/\r?\n/);
      const n = Math.max(a.length, b.length);
      let diff = 0;
      let html = '<div class="table-wrap"><table><thead><tr><th>#</th><th>' + esc(p('النص الأول', 'Text A')) + '</th><th>' + esc(p('النص الثاني', 'Text B')) + '</th></tr></thead><tbody>';
      for (let i = 0; i < n; i++) {
        const la = a[i] ?? '', lb = b[i] ?? '';
        const same = la === lb;
        if (!same) diff++;
        html += `<tr style="${same ? '' : 'background:rgba(251,113,133,.1)'}"><td>${i + 1}</td><td>${esc(la)}</td><td>${esc(lb)}</td></tr>`;
      }
      html += '</tbody></table></div>';
      const { box, content } = resultBox(root);
      content.innerHTML = `<p class="small muted">${esc(p(`عدد الأسطر المختلفة: ${diff}`, `Different lines: ${diff}`))}</p>` + html;
      box.classList.add('show');
    });
  }

  function converter(root, tool) {
    const units = {
      length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, ft: 0.3048, in: 0.0254 },
      weight: { kg: 1, g: 0.001, lb: 0.453592, oz: 0.0283495, t: 1000 },
      data: { B: 1, KB: 1024, MB: 1048576, GB: 1073741824, TB: 1099511627776 },
      temp: ['C', 'F', 'K'],
    };
    const currencies = { USD: 1, EUR: 1.08, GBP: 1.27, SAR: 0.2667, AED: 0.2723, EGP: 0.0206, JPY: 0.0067 };
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      <div class="row">
        <div class="field"><label>${esc(p('الفئة', 'Category'))}</label><select class="input" id="cat">
          <option value="length">${esc(p('الطول', 'Length'))}</option><option value="weight">${esc(p('الوزن', 'Weight'))}</option>
          <option value="data">${esc(p('البيانات', 'Data'))}</option><option value="temp">${esc(p('الحرارة', 'Temperature'))}</option>
          <option value="currency">${esc(p('العملات (أسعار مرجعية)', 'Currencies (reference rates)'))}</option></select></div>
        <div class="field"><label>${esc(p('القيمة', 'Value'))}</label><input class="input" id="val" type="number" value="1" dir="ltr"></div>
      </div>
      <div class="row">
        <div class="field"><label>${esc(p('من', 'From'))}</label><select class="input" id="from"></select></div>
        <div class="field"><label>${esc(p('إلى', 'To'))}</label><select class="input" id="to"></select></div>
      </div>
      <div class="result-box"><strong>${esc(t('result'))}</strong><div class="result-content" id="out" style="font-size:24px;font-weight:800;color:var(--purple-2);margin-top:8px"></div></div>
      ${p('<p class="small muted">أسعار العملات مرجعية تقريبية وليست أسعار صرف حية.</p>', '<p class="small muted">Currency rates are approximate references, not live exchange rates.</p>')}
    </div>`;
    const cat = root.querySelector('#cat'), from = root.querySelector('#from'), to = root.querySelector('#to');
    const calc = () => {
      const v = Number(root.querySelector('#val').value) || 0;
      const f = from.value, tt = to.value;
      let out;
      if (cat.value === 'temp') {
        const c = f === 'C' ? v : f === 'F' ? (v - 32) * 5 / 9 : v - 273.15;
        out = tt === 'C' ? c : tt === 'F' ? c * 9 / 5 + 32 : c + 273.15;
      } else {
        const table = cat.value === 'currency' ? currencies : units[cat.value];
        out = v * table[f] / table[tt];
      }
      const { box } = resultBox(root);
      root.querySelector('#out').textContent = `${Number(out.toPrecision(8))} ${tt}`;
      box.classList.add('show');
    };
    const fill = () => {
      const keys = cat.value === 'currency' ? Object.keys(currencies) : (units[cat.value].length ? units[cat.value] : Object.keys(units[cat.value]));
      from.innerHTML = keys.map((k) => `<option value="${k}">${k}</option>`).join('');
      to.innerHTML = keys.map((k) => `<option value="${k}">${k}</option>`).join('');
      if (keys.length > 1) to.selectedIndex = 1;
      calc();
    };
    cat.addEventListener('change', fill);
    from.addEventListener('change', calc); to.addEventListener('change', calc);
    root.querySelector('#val').addEventListener('input', calc);
    fill();
  }

  function percentage(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      <div class="row">
        <div class="field"><label>${esc(p('القيمة', 'Value'))}</label><input class="input" id="v1" type="number" value="200" dir="ltr"></div>
        <div class="field"><label>${esc(p('النسبة المئوية أو الإجمالي', 'Percentage or Total'))}</label><input class="input" id="v2" type="number" value="15" dir="ltr"></div>
      </div>
      <div class="stat-cards">
        <div class="stat-mini"><strong id="p1"></strong><span>${esc(p('النسبة من v2', '% of second'))}</span></div>
        <div class="stat-mini"><strong id="p2"></strong><span>${esc(p('زيادة بنسبة', 'Plus percentage'))}</span></div>
        <div class="stat-mini"><strong id="p3"></strong><span>${esc(p('نقص بنسبة', 'Minus percentage'))}</span></div>
        <div class="stat-mini"><strong id="p4"></strong><span>${esc(p('الفرق', 'Difference'))}</span></div>
      </div>
    </div>`;
    const calc = () => {
      const a = Number(root.querySelector('#v1').value) || 0;
      const b = Number(root.querySelector('#v2').value) || 0;
      root.querySelector('#p1').textContent = b ? Number((a / b * 100).toFixed(4)) + '%' : '—';
      root.querySelector('#p2').textContent = Number((a * (1 + b / 100)).toFixed(4));
      root.querySelector('#p3').textContent = Number((a * (1 - b / 100)).toFixed(4));
      root.querySelector('#p4').textContent = Number((a - b).toFixed(4));
    };
    root.querySelector('#v1').addEventListener('input', calc);
    root.querySelector('#v2').addEventListener('input', calc);
    calc();
  }

  function passwordGen(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px;max-width:620px;margin-inline:auto">
      <div class="field"><label>${esc(p('الطول', 'Length'))}: <span id="lenval">20</span></label>
        <input class="input" type="range" id="len" min="8" max="64" value="20"></div>
      <div class="grid-2" style="gap:10px;margin-bottom:16px">
        <label><input type="checkbox" id="up" checked> ${esc(p('أحرف كبيرة', 'Uppercase'))}</label>
        <label><input type="checkbox" id="lo" checked> ${esc(p('أحرف صغيرة', 'Lowercase'))}</label>
        <label><input type="checkbox" id="nu" checked> ${esc(p('أرقام', 'Numbers'))}</label>
        <label><input type="checkbox" id="sy" checked> ${esc(p('رموز', 'Symbols'))}</label>
      </div>
      <div style="display:flex;gap:9px;flex-wrap:wrap">
        <button class="btn btn-primary" id="gen">${ic('shield', 17)} ${esc(p('توليد', 'Generate'))}</button>
        <button class="btn" id="copy">${esc(t('copy'))}</button></div>
      <div class="result-box"><div class="result-content"><input class="input mono" id="out" readonly dir="ltr" style="font-size:17px">
        <p class="small muted" id="strength" style="margin:10px 0 0"></p></div></div>
    </div>`;
    const gen = () => {
      const sets = [];
      if (root.querySelector('#up').checked) sets.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
      if (root.querySelector('#lo').checked) sets.push('abcdefghijkmnopqrstuvwxyz');
      if (root.querySelector('#nu').checked) sets.push('23456789');
      if (root.querySelector('#sy').checked) sets.push('!@#$%^&*()-_=+');
      if (!sets.length) return fail(new Error(p('اختر مجموعة أحرف واحدة على الأقل', 'Select at least one character set')));
      const all = sets.join('');
      const len = Number(root.querySelector('#len').value);
      const out = [sets[0][crypto.getRandomValues(new Uint32Array(1))[0] % sets[0].length]];
      const pool = new Uint32Array(len - 1);
      crypto.getRandomValues(pool);
      for (let i = 0; i < len - 1; i++) out.push(all[pool[i] % all.length]);
      for (let i = out.length - 1; i > 0; i--) {
        const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      const value = out.join('');
      const { box } = resultBox(root);
      root.querySelector('#out').value = value;
      const bits = Math.round(len * Math.log2(all.length));
      root.querySelector('#strength').textContent = p(`قوة التشفير التقريبية: ${bits} بت — ${bits >= 100 ? 'ممتازة' : 'جيدة'}`, `Estimated entropy: ${bits} bits — ${bits >= 100 ? 'Excellent' : 'Good'}`);
      box.classList.add('show');
    };
    root.querySelector('#len').addEventListener('input', () => { root.querySelector('#lenval').textContent = root.querySelector('#len').value; });
    root.querySelector('#gen').addEventListener('click', gen);
    root.querySelector('#copy').addEventListener('click', async () => {
      const v = root.querySelector('#out').value;
      if (!v) return gen();
      try { await navigator.clipboard.writeText(v); api().toast(p('تم النسخ', 'Copied'), 'ok'); }
      catch { root.querySelector('#out').select(); }
    });
    gen();
  }

  function dateTime(root, tool) {
    root.innerHTML = head(tool) + `<div class="card" style="padding:22px">
      <div class="stat-cards">
        <div class="stat-mini"><strong id="clock" class="mono"></strong><span>${esc(p('التوقيت المحلي', 'Local time'))}</span></div>
        <div class="stat-mini"><strong id="utc" class="mono" style="font-size:14px"></strong><span>UTC</span></div>
        <div class="stat-mini"><strong id="ts" class="mono" style="font-size:14px"></strong><span>Unix</span></div>
      </div>
      <div class="divider"></div>
      <h3 style="margin-top:0">${esc(p('الفرق بين تاريخين', 'Date difference'))}</h3>
      <div class="row">
        <div class="field"><label>${esc(p('من', 'From'))}</label><input class="input" id="d1" type="date" dir="ltr"></div>
        <div class="field"><label>${esc(p('إلى', 'To'))}</label><input class="input" id="d2" type="date" dir="ltr"></div>
      </div>
      <div class="result-box"><div class="result-content" id="diffout" style="font-size:18px;font-weight:700"></div></div>
    </div>`;
    const tick = () => {
      const now = new Date();
      root.querySelector('#clock').textContent = now.toLocaleTimeString(window.MR4T_I18N.lang === 'ar' ? 'ar' : 'en-GB');
      root.querySelector('#utc').textContent = now.toISOString().replace('T', ' ').slice(0, 19);
      root.querySelector('#ts').textContent = Math.floor(now.getTime() / 1000);
    };
    tick();
    const timer = setInterval(tick, 1000);
    window.addEventListener('mr4t:navigate', () => clearInterval(timer), { once: true });
    const diff = () => {
      const a = root.querySelector('#d1').value, b = root.querySelector('#d2').value;
      if (!a || !b) return;
      const days = Math.round((new Date(b) - new Date(a)) / 86400000);
      const { box } = resultBox(root);
      root.querySelector('#diffout').textContent = p(`${Math.abs(days)} يوم (${Math.abs(Math.round(days / 7))} أسبوع)`, `${Math.abs(days)} days (${Math.abs(Math.round(days / 7))} weeks)`);
      box.classList.add('show');
    };
    root.querySelector('#d1').addEventListener('change', diff);
    root.querySelector('#d2').addEventListener('change', diff);
  }

  const CLIENT = {
    'convert-image': convertImage, 'compress-image': compressImage, 'remove-bg': removeBg, 'ocr': ocrTool,
    'word-counter': wordCounter, 'text-compare': textCompare, 'converter': converter,
    'percentage': percentage, 'password-gen': passwordGen, 'date-time': dateTime,
  };

  function render(tool, root) {
    root.innerHTML = '<div class="workspace"></div>';
    const ws = root.querySelector('.workspace');
    const me = window.MR4T_APP && window.MR4T_APP.state.user;
    if (tool.min_plan !== 'free' && (!me || !window.MR4T_APP.hasPlan(me, tool.min_plan))) {
      ws.innerHTML = head(tool) + `<div class="card" style="padding:30px;text-align:center">
        <div style="font-size:32px;margin-bottom:10px">${ic('shield', 32)}</div>
        <h3>${esc(t('requiredPlan'))}: ${esc(t(tool.min_plan))}</h3>
        <p class="muted">${esc(p('سجّل الدخول واطلب من مدير المنصة ترقية باقتك لتفعيل هذه الأداة.', 'Sign in and ask the platform admin to upgrade your plan to unlock this tool.'))}</p>
        <button class="btn btn-primary" id="unlock">${esc(t('login'))}</button></div>`;
      ws.querySelector('#unlock').addEventListener('click', () => window.MR4T_APP.openAuth('login'));
      return;
    }
    if (CLIENT[tool.slug]) return CLIENT[tool.slug](ws, tool);
    switch (tool.slug) {
      case 'pdf-to-word': return singleFileTool(ws, tool, '.pdf,application/pdf');
      case 'word-to-pdf': return singleFileTool(ws, tool, '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      case 'pdf-merge': case 'compress-file': return multiFileTool(ws, tool);
      case 'pdf-split': return pdfSplit(ws, tool);
      case 'qr-code': return qrTool(ws, tool);
      case 'barcode': return barcodeTool(ws, tool);
      case 'shorten-url': return shortenerTool(ws, tool);
      default: ws.innerHTML = head(tool) + '<div class="card panel">Coming soon</div>';
    }
  }

  return { render };
})();
