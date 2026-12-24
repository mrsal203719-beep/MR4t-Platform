'use strict';

window.MR4T_PAGES = (() => {
  const I = window.MR4T_ICONS;
  const L = window.MR4T_I18N;
  const t = (k) => L.t(k);
  const p = (ar, en) => L.pick(ar, en);
  const esc = (s) => window.MR4T_API.esc(s);
  const state = () => window.MR4T_APP.state;
  const cat = () => state().catalog;

  function toolCard(tool) {
    return `<article class="card tool-card" data-tool="${tool.slug}" tabindex="0" role="link">
      <div class="tool-top"><div class="tool-icon">${I.icon(tool.icon, 22)}</div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
          ${tool.min_plan !== 'free' ? `<span class="badge badge-purple">${esc(t(tool.min_plan))}</span>` : ''}
          ${tool.engine === 'client' ? `<span class="badge">${esc(p('محلي', 'Local'))}</span>` : ''}
        </div></div>
      <h3>${esc(L.field(tool))}</h3>
      <p>${esc(L.desc(tool))}</p>
      <div class="tool-foot"><span>${I.icon('check', 13)} ${tool.usageCount} ${esc(t('uses'))}</span>
        <span class="go">${esc(t('openTool'))} ${I.icon('arrow', 14)}</span></div>
    </article>`;
  }

  function bindToolCards(root) {
    root.querySelectorAll('[data-tool]').forEach((el) => {
      const go = () => window.MR4T_APP.navigate('#/tool/' + el.dataset.tool);
      el.addEventListener('click', go);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
  }

  function home(root) {
    const c = cat();
    const popular = c.tools.filter((x) => x.popular && x.enabled).slice(0, 8);
    const latest = c.tools.filter((x) => x.enabled).slice(-8).reverse();
    const totalUses = c.tools.reduce((s, x) => s + x.usageCount, 0);
    root.innerHTML = `
      <section class="hero container">
        <img class="hero-logo" src="/assets/mr4t-logo.svg" alt="MR4t">
        <div class="eyebrow">${I.icon('spark', 14)} MR4t — Everything You Need. In One Place.</div>
        <h1>MR4<span class="brand-accent">t</span></h1>
        <p class="tagline">${esc(t('tagline'))}</p>
        <p class="subtitle">${esc(t('heroSub'))}</p>
        <div class="hero-cta">
          <button class="btn btn-primary" id="hero-start">${I.icon('spark', 17)} ${esc(t('startNow'))}</button>
          <a class="btn" href="#/tools">${I.icon('grid', 17)} ${esc(t('exploreTools'))}</a>
        </div>
        <div class="search-wrap">
          <div class="search-box">${I.icon('search', 21)}
            <input id="smart-search" autocomplete="off" aria-label="Search" placeholder="${esc(t('searchPlaceholder'))}">
            <span class="badge badge-purple">AI</span>
          </div>
          <div class="search-results" id="search-results"></div>
        </div>
        <div class="stats-strip">
          <div class="card stat"><strong>${c.tools.length}</strong><span>${esc(p('أداة رقمية', 'Digital Tools'))}</span></div>
          <div class="card stat"><strong>${c.assistants.length}</strong><span>${esc(p('مساعد ذكاء اصطناعي', 'AI Assistants'))}</span></div>
          <div class="card stat"><strong>${totalUses}</strong><span>${esc(p('عملية منجزة', 'Tasks Completed'))}</span></div>
          <div class="card stat"><strong>24/7</strong><span>${esc(p('متاح في أي وقت', 'Always Available'))}</span></div>
        </div>
      </section>

      <section class="section container"><div class="section-head"><div>
        <h2>${I.icon('spark', 24)} <span class="accent">${esc(t('mostUsed'))}</span></h2>
        <p>${esc(t('mostUsedSub'))}</p></div>
        <a class="btn btn-sm" href="#/tools">${esc(t('viewAll'))} ${I.icon('arrow', 14)}</a></div>
        <div class="grid grid-4" id="popular-grid">${popular.map(toolCard).join('')}</div>
      </section>

      <section class="section container"><div class="section-head"><div>
        <h2>${I.icon('grid', 24)} <span class="accent">${esc(t('mainSections'))}</span></h2>
        <p>${esc(t('mainSectionsSub'))}</p></div></div>
        <div class="grid grid-3">
          ${c.categories.map((cat) => {
            const isAi = cat.id === 'ai';
            const count = isAi ? c.assistants.length : c.tools.filter((x) => x.category === cat.id).length;
            return `<a href="${isAi ? '#/ai' : '#/tools?cat=' + cat.id}" class="card" style="padding:22px;display:flex;align-items:center;gap:14px">
              <div class="tool-icon">${I.icon(cat.icon, 22)}</div>
              <div><h3 style="margin:0;font-size:16px">${esc(L.field(cat))}</h3>
              <span class="small muted">${count} ${esc(isAi ? (L.lang === 'ar' ? 'مساعدات' : 'assistants') : (L.lang === 'ar' ? 'أدوات' : 'tools'))}</span></div>
            </a>`;
          }).join('')}
        </div>
      </section>

      <section class="section container"><div class="section-head"><div>
        <h2>${I.icon('spark', 24)} <span class="accent">${esc(t('aiSection'))}</span></h2>
        <p>${esc(t('aiSectionSub'))}</p></div>
        <a class="btn btn-sm" href="#/ai">${esc(t('viewAll'))} ${I.icon('arrow', 14)}</a></div>
        <div class="ai-grid">${c.assistants.map((a) => `<a href="#/ai/${a.slug}" class="card ai-card">
          <div class="tool-icon">${I.icon(a.icon, 23)}</div>
          <h3>${esc(L.field(a))}</h3><p>${esc(L.desc(a))}</p></a>`).join('')}</div>
      </section>

      <section class="section container"><div class="section-head"><div>
        <h2>${I.icon('clock', 24)} <span class="accent">${esc(t('latestTools'))}</span></h2>
        <p>${esc(t('latestToolsSub'))}</p></div></div>
        <div class="grid grid-4" id="latest-grid">${latest.map(toolCard).join('')}</div>
      </section>

      <section class="section container"><div class="section-head"><div>
        <h2>${I.icon('briefcase', 24)} <span class="accent">${esc(t('plansSection'))}</span></h2>
        <p>${esc(t('plansSectionSub'))}</p></div>
        <a class="btn btn-sm" href="#/plans">${esc(t('viewAll'))} ${I.icon('arrow', 14)}</a></div>
        ${planCards()}
      </section>

      <section class="section container"><div class="section-head"><div>
        <h2>${I.icon('book', 24)} <span class="accent">${esc(t('helpSection'))}</span></h2>
        <p>${esc(t('helpSectionSub'))}</p></div>
        <a class="btn btn-sm" href="#/help">${esc(t('viewAll'))} ${I.icon('arrow', 14)}</a></div>
        ${faqList(c.help.slice(0, 3))}
      </section>

      <section class="section container"><div class="section-head"><div>
        <h2>${I.icon('clock', 24)} <span class="accent">${esc(t('updatesSection'))}</span></h2>
        <p>${esc(t('updatesSectionSub'))}</p></div></div>
        ${timeline()}
      </section>`;

    bindToolCards(root);
    bindSearch(root.querySelector('#smart-search'), root.querySelector('#search-results'));
    root.querySelector('#hero-start').addEventListener('click', () => {
      if (state().user) window.MR4T_APP.navigate('#/dashboard');
      else window.MR4T_APP.openAuth('register');
    });
    bindFaq(root);
  }

  function bindSearch(input, results) {
    if (!input || !results) return;
    const items = () => [
      ...cat().tools.filter((x) => x.enabled).map((x) => ({ type: 'tool', slug: x.slug, icon: x.icon, title: L.field(x), sub: L.desc(x), terms: `${x.slug} ${x.name_ar} ${x.name_en} ${x.desc_ar} ${x.desc_en}` })),
      ...cat().assistants.map((x) => ({ type: 'ai', slug: x.slug, icon: x.icon, title: L.field(x), sub: L.desc(x), terms: `${x.slug} ${x.name_ar} ${x.name_en} ${x.desc_ar} ${x.desc_en}` })),
    ];
    const render = () => {
      const q = input.value.trim().toLowerCase();
      if (!q) { results.classList.remove('open'); results.innerHTML = ''; return; }
      const matched = items().filter((it) => it.terms.toLowerCase().includes(q)).slice(0, 8);
      results.innerHTML = matched.length
        ? `<div class="small muted" style="padding:6px 12px">${esc(t('searchResults'))}</div>` +
          matched.map((it, i) => `<div class="search-item" data-i="${i}"><div class="si-icon">${I.icon(it.icon, 18)}</div>
            <div><strong>${esc(it.title)}</strong><span>${esc(it.sub)}</span></div></div>`).join('')
        : `<div class="search-empty">${esc(t('noResults'))}</div>`;
      results.classList.add('open');
      results.querySelectorAll('.search-item').forEach((el) => el.addEventListener('click', () => {
        const it = matched[Number(el.dataset.i)];
        results.classList.remove('open');
        window.MR4T_APP.navigate(it.type === 'ai' ? '#/ai/' + it.slug : '#/tool/' + it.slug);
      }));
    };
    input.addEventListener('input', render);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = results.querySelector('.search-item');
        if (first) first.click();
      }
      if (e.key === 'Escape') results.classList.remove('open');
    });
    document.addEventListener('click', (e) => {
      if (!results.contains(e.target) && e.target !== input) results.classList.remove('open');
    });
  }

  function toolsPage(root, query) {
    const activeCat = query.get('cat') || 'all';
    const q = (query.get('q') || '').toLowerCase();
    const list = cat().tools.filter((x) => x.enabled &&
      (activeCat === 'all' || x.category === activeCat) &&
      (!q || `${x.slug} ${x.name_ar} ${x.name_en} ${x.desc_ar} ${x.desc_en}`.toLowerCase().includes(q)));
    root.innerHTML = `<section class="section container" style="padding-top:36px">
      <div class="section-head"><div><div class="eyebrow">MR4t Tools</div>
        <h2 style="margin-top:10px">${I.icon('grid', 24)} <span class="accent">${esc(t('tools'))}</span></h2>
        <p>${esc(p('كل الأدوات الرقمية في مكان واحد — تعمل بسرعة وأمان', 'Every digital tool in one place — fast and secure'))}</p></div></div>
      <div class="search-wrap" style="margin:0 0 22px;max-width:100%"><div class="search-box">${I.icon('search', 20)}
        <input id="tool-filter" placeholder="${esc(t('searchPlaceholder'))}" value="${esc(query.get('q') || '')}"></div></div>
      <div class="chips">
        <button class="chip ${activeCat === 'all' ? 'active' : ''}" data-cat="all">${esc(t('all'))} (${cat().tools.length})</button>
        ${cat().categories.map((c) => `<button class="chip ${activeCat === c.id ? 'active' : ''}" data-cat="${c.id}">${I.icon(c.icon, 15)} ${esc(L.field(c))}</button>`).join('')}
      </div>
      <div class="grid grid-4" id="tools-grid">${list.length ? list.map(toolCard).join('') : `<div class="card panel" style="grid-column:1/-1;text-align:center">${esc(t('noResults'))}</div>`}</div>
    </section>`;
    bindToolCards(root);
    root.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => window.MR4T_APP.navigate('#/tools?cat=' + b.dataset.cat)));
    root.querySelector('#tool-filter').addEventListener('input', (e) => {
      const v = e.target.value;
      window.MR4T_APP.replaceHash('#/tools?cat=' + activeCat + (v ? '&q=' + encodeURIComponent(v) : ''));
    });
  }

  function toolPage(root, slug) {
    const tool = cat().tools.find((x) => x.slug === slug);
    if (!tool) return root.innerHTML = '<section class="container section"><div class="card panel">' + esc(t('noResults')) + '</div></section>';
    root.innerHTML = `<section class="section container" style="padding-top:30px">
      <a href="#/tools" class="small muted" style="display:inline-flex;align-items:center;gap:6px;margin-bottom:14px">${I.icon('arrow', 14)} ${esc(t('tools'))}</a>
      <div id="tool-workspace"></div>
    </section>`;
    window.MR4T_TOOLS.render(tool, root.querySelector('#tool-workspace'));
  }

  // ---------- AI ----------
  const chats = {};
  function aiPage(root, assistantSlug) {
    const active = cat().assistants.find((a) => a.slug === assistantSlug) || cat().assistants[0];
    if (!state().user) {
      root.innerHTML = `<section class="section container" style="padding-top:50px"><div class="card workspace" style="text-align:center;max-width:560px">
        <div class="tool-icon" style="margin:0 auto 16px">${I.icon(active.icon, 28)}</div>
        <h1>${esc(L.field(active))}</h1><p class="muted">${esc(L.desc(active))}</p>
        <p class="small muted">${esc(p('سجّل الدخول لبدء المحادثة مع مساعدات MR4t الذكية.', 'Sign in to start chatting with MR4t AI assistants.'))}</p>
        <button class="btn btn-primary" id="ai-login">${esc(t('login'))}</button></div></section>`;
      root.querySelector('#ai-login').addEventListener('click', () => window.MR4T_APP.openAuth('login'));
      return;
    }
    if (!chats[active.slug]) chats[active.slug] = [];
    root.innerHTML = `<section class="section container" style="padding-top:32px">
      <div class="section-head"><div><div class="eyebrow">MR4t AI</div>
        <h2 style="margin-top:10px">${I.icon('spark', 24)} <span class="accent">${esc(t('aiSection'))}</span></h2></div>
        <span class="badge ${cat().aiConfigured ? 'badge-green' : 'badge-gold'}">${esc(cat().aiConfigured ? t('aiConfigured') : t('aiNotConfigured'))}</span></div>
      <div class="chat-layout">
        <aside class="card chat-side">
          ${cat().assistants.map((a) => `<button class="chip ${a.slug === active.slug ? 'active' : ''}" data-ass="${a.slug}">${I.icon(a.icon, 17)} ${esc(L.field(a))}</button>`).join('')}
          <div class="divider"></div>
          <div class="small muted" style="padding:4px">${esc(t('quotaTitle'))}: <strong id="quota-lbl">${state().user.aiDailyUsed}</strong></div>
        </aside>
        <div class="card chat-panel">
          <div class="chat-header"><div style="display:flex;align-items:center;gap:10px">
            <div class="tool-icon" style="width:36px;height:36px">${I.icon(active.icon, 18)}</div>
            <strong>${esc(L.field(active))}</strong></div>
            <button class="btn btn-sm btn-ghost" id="clear-chat">${esc(t('clear'))}</button></div>
          <div class="chat-messages" id="chat-msgs"></div>
          <div class="prompt-suggestions" id="suggestions">
            ${(L.lang === 'ar' ? active.prompts_ar : active.prompts_en).map((s) => `<button data-prompt="${esc(s)}">${esc(s)}</button>`).join('')}
          </div>
          <form class="chat-form" id="chat-form">
            <textarea id="chat-input" rows="1" placeholder="${esc(t('promptPlaceholder'))}"></textarea>
            <button class="btn btn-primary" type="submit">${I.icon('arrow', 17)} ${esc(t('send'))}</button>
          </form>
        </div>
      </div>
    </section>`;
    root.querySelectorAll('[data-ass]').forEach((b) => b.addEventListener('click', () => window.MR4T_APP.navigate('#/ai/' + b.dataset.ass)));
    const msgBox = root.querySelector('#chat-msgs');
    const draw = () => {
      msgBox.innerHTML = chats[active.slug].map((m) => `<div class="msg ${m.role === 'user' ? 'user' : 'assistant'}">${formatMsg(m.content)}</div>`).join('');
      msgBox.scrollTop = msgBox.scrollHeight;
    };
    draw();
    root.querySelector('#clear-chat').addEventListener('click', () => { chats[active.slug] = []; draw(); });
    const send = async (text) => {
      text = String(text || '').trim();
      if (!text) return;
      chats[active.slug].push({ role: 'user', content: text });
      draw();
      const input = root.querySelector('#chat-input');
      input.value = '';
      const btn = root.querySelector('#chat-form button');
      btn.disabled = true;
      try {
        const res = await window.MR4T_API.request('/api/ai/chat', {
          method: 'POST',
          body: { assistant: active.slug, lang: L.lang, messages: chats[active.slug].slice(-12) },
        });
        chats[active.slug].push({ role: 'assistant', content: res.reply });
        if (window.MR4T_APP.state.user) window.MR4T_APP.state.user.aiDailyUsed += 1;
        const q = root.querySelector('#quota-lbl');
        if (q) q.textContent = window.MR4T_APP.state.user.aiDailyUsed;
      } catch (e) {
        chats[active.slug].push({ role: 'assistant', content: '⚠ ' + e.message });
      } finally {
        btn.disabled = false;
        draw();
      }
    };
    root.querySelector('#chat-form').addEventListener('submit', (e) => { e.preventDefault(); send(root.querySelector('#chat-input').value); });
    root.querySelector('#chat-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e.target.value); }
    });
    root.querySelectorAll('[data-prompt]').forEach((b) => b.addEventListener('click', () => send(b.dataset.prompt)));
  }

  function formatMsg(text) {
    let s = esc(text);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return s;
  }

  // ---------- PLANS / HELP / UPDATES ----------
  function planCards() {
    return `<div class="grid grid-3">${cat().plans.map((pl, i) => `<div class="card plan-card ${i === 1 ? 'featured' : ''}">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <h3 style="margin:0;font-size:19px">${esc(L.field(pl))}</h3>
        ${i === 1 ? `<span class="badge badge-purple">${esc(p('الأكثر اختياراً', 'Popular'))}</span>` : ''}</div>
      <div class="plan-price">${esc(L.lang === 'ar' ? pl.price_ar : pl.price_en)}</div>
      <ul>${(L.lang === 'ar' ? pl.features_ar : pl.features_en).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      <button class="btn ${i === 1 ? 'btn-primary' : ''}" data-plan="${pl.key}">${esc(t('register'))}</button>
    </div>`).join('')}</div>`;
  }
  function bindPlanButtons(root) {
    root.querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', () => {
      if (state().user) window.MR4T_APP.navigate('#/dashboard');
      else window.MR4T_APP.openAuth('register');
    }));
  }
  function plansPage(root) {
    root.innerHTML = `<section class="section container" style="padding-top:42px">
      <div class="section-head"><div><div class="eyebrow">MR4t Plans</div>
        <h2 style="margin-top:10px">${I.icon('briefcase', 24)} <span class="accent">${esc(t('plansSection'))}</span></h2>
        <p>${esc(t('plansSectionSub'))}</p></div></div>
      ${planCards()}
      <p class="small muted" style="margin-top:18px">${esc(p('تُدار الاشتراكات والرتب يدوياً من قِبل مالك المنصة عبر لوحة الإدارة؛ لا توجد بوابة دفع آلية في هذه النسخة.', 'Subscriptions and roles are assigned manually by the platform owner via the Admin Panel; no automated payment gateway is bundled.'))}</p>
    </section>`;
    bindPlanButtons(root);
  }

  function faqList(items) {
    return items.map((f, i) => `<div class="faq-item ${i === 0 ? 'open' : ''}">
      <button class="faq-q">${esc(L.q(f))} <span>${I.icon('arrow', 16)}</span></button>
      <div class="faq-a">${esc(L.a(f))}</div></div>`).join('');
  }
  function bindFaq(root) {
    root.querySelectorAll('.faq-q').forEach((b) => b.addEventListener('click', () => b.parentElement.classList.toggle('open')));
  }
  function helpPage(root) {
    root.innerHTML = `<section class="section container" style="padding-top:40px;max-width:900px">
      <div class="section-head"><div><div class="eyebrow">MR4t Help</div>
        <h2 style="margin-top:10px">${I.icon('book', 24)} <span class="accent">${esc(t('helpSection'))}</span></h2>
        <p>${esc(t('helpSectionSub'))}</p></div></div>
      ${faqList(cat().help)}
      <div class="card panel" style="margin-top:22px"><h3>${I.icon('shield', 19)} ${esc(t('secureNote'))}</h3>
      <p class="muted small" style="margin:0">${esc(p('تُحدَّث هذه المنصة باستمرار لإغلاق الثغرات، مع جلسات HttpOnly و CSRF وتحديد معدل الطلبات وسجل تدقيق للعمليات الإدارية.', 'Security is continuously hardened with HttpOnly sessions, CSRF protection, rate limiting and an admin audit trail.'))}</p></div>
    </section>`;
    bindFaq(root);
  }
  function timeline() {
    const updates = [...cat().updates, ...(cat().announcements || [])];
    return `<div class="timeline">${updates.map((u) => `<div class="timeline-item">
      <small>${esc((u.created_at || u.date || '').slice(0, 10))} · v${esc(u.version || '1.0')}</small>
      <h4>${esc(L.field(u, 'title'))}</h4><p>${esc(u.body_ar || u.body_en || '')}</p></div>`).join('')}</div>`;
  }
  function updatesPage(root) {
    root.innerHTML = `<section class="section container" style="padding-top:40px;max-width:860px">
      <div class="section-head"><div><div class="eyebrow">Changelog</div>
        <h2 style="margin-top:10px">${I.icon('clock', 24)} <span class="accent">${esc(t('updatesSection'))}</span></h2></div></div>
      ${timeline()}</section>`;
  }

  // ---------- DASHBOARD ----------
  async function dashboardPage(root) {
    const u = state().user;
    if (!u) {
      root.innerHTML = `<section class="section container" style="padding-top:50px"><div class="card panel" style="text-align:center;max-width:500px;margin-inline:auto">
        <h2>${esc(t('requiredLogin'))}</h2><button class="btn btn-primary" id="dash-login">${esc(t('login'))}</button></div></section>`;
      root.querySelector('#dash-login').addEventListener('click', () => window.MR4T_APP.openAuth('login'));
      return;
    }
    root.innerHTML = '<section class="section container" style="padding-top:36px"><div class="card panel">...</div></section>';
    let data;
    try { data = await window.MR4T_API.request('/api/dashboard'); }
    catch (e) { root.innerHTML = `<div class="card panel">${esc(e.message)}</div>`; return; }
    const me = data.user, plan = data.plan, stats = data.stats;
    const pct = Math.min(100, Math.round(me.aiDailyUsed / Math.max(1, plan.daily_ai) * 100));
    root.innerHTML = `<section class="section container" style="padding-top:34px">
      <div class="section-head"><div><div class="eyebrow">${esc(t('account'))}</div>
        <h2 style="margin-top:10px">${I.icon('user', 24)} <span class="accent">${esc(t('dashboard'))}</span></h2></div>
        <span class="badge badge-purple">${esc(t('role_' + me.role))} · ${esc(t('plan_' + me.plan))}</span></div>
      <div class="grid grid-2">
        <div class="id-card"><div class="id-label">${esc(t('yourId'))}</div>
          <div class="id-value">${esc(me.publicId)}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><span class="badge">@${esc(me.username)}</span>
          <span class="badge">${esc(me.email)}</span>
          <span class="badge badge-green">${esc(t('active'))}</span></div>
          <div style="margin-top:18px"><div class="small muted">${esc(t('quotaTitle'))}: ${me.aiDailyUsed} / ${plan.daily_ai} ${esc(t('today'))}</div>
            <div class="quota-bar"><span style="width:${pct}%"></span></div></div>
        </div>
        <div class="card panel"><h3>${esc(p('نظرة سريعة', 'Quick Overview'))}</h3>
          <div class="stat-cards">
            <div class="stat-mini"><strong>${stats.totalRuns}</strong><span>${esc(t('totalRuns'))}</span></div>
            <div class="stat-mini"><strong>${stats.links.length}</strong><span>${esc(t('shortLinks'))}</span></div>
            <div class="stat-mini"><strong>${me.aiTotalUsed}</strong><span>${esc(t('aiRequests'))}</span></div>
          </div>
          <div class="divider"></div>
          <h3>${esc(t('changePassword'))}</h3>
          <form id="pw-form">
            <div class="field"><label>${esc(t('currentPassword'))}</label><input class="input" type="password" name="current" required></div>
            <div class="field"><label>${esc(t('newPassword'))}</label><input class="input" type="password" name="next" required minlength="10"></div>
            <button class="btn btn-sm btn-primary" type="submit">${esc(t('save'))}</button>
          </form>
        </div>
      </div>
      <div class="grid grid-2" style="margin-top:18px">
        <div class="card panel"><h3>${esc(t('usageHistory'))}</h3>
          ${stats.history.length ? `<div class="table-wrap"><table><thead><tr><th>Tool</th><th>Time</th></tr></thead><tbody>
            ${stats.history.map((h) => `<tr><td>${esc(h.tool_slug)}</td><td class="small muted">${esc(h.created_at.slice(0, 16).replace('T', ' '))}</td></tr>`).join('')}
          </tbody></table></div>` : `<p class="muted">${esc(t('noData'))}</p>`}
        </div>
        <div class="card panel"><h3>${esc(t('shortLinks'))}</h3>
          ${stats.links.length ? `<div class="table-wrap"><table><thead><tr><th>Code</th><th>Clicks</th><th>URL</th></tr></thead><tbody>
            ${stats.links.map((l) => `<tr><td class="mono">/s/${esc(l.code)}</td><td>${l.clicks}</td><td class="small muted" style="max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.target_url)}</td></tr>`).join('')}
          </tbody></table></div>` : `<p class="muted">${esc(t('noData'))}</p>`}
        </div>
      </div>
    </section>`;
    root.querySelector('#pw-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await window.MR4T_API.request('/api/auth/password', { method: 'POST', body: { current: f.get('current'), next: f.get('next') } });
        window.MR4T_API.toast(p('تم تحديث كلمة المرور', 'Password updated'), 'ok');
        e.target.reset();
      } catch (err) { window.MR4T_API.toast(err.message, 'err'); }
    });
  }

  return { home, toolsPage, toolPage, aiPage, plansPage, helpPage, updatesPage, dashboardPage };
})();
