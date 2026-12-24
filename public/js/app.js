'use strict';

window.MR4T_APP = (() => {
  const I = window.MR4T_ICONS;
  const L = window.MR4T_I18N;
  const A = window.MR4T_API;
  const t = (k) => L.t(k);
  const p = (ar, en) => L.pick(ar, en);
  const esc = (s) => A.esc(s);

  const state = { catalog: null, user: null, csrf: '', aiConfigured: false };

  function hasPlan(user, min) {
    const rank = { free: 0, pro: 1, ultimate: 2 };
    return rank[user.plan] >= rank[min];
  }
  function isStaff(user) {
    return user && ['owner', 'admin', 'moderator'].includes(user.role);
  }

  async function refresh() {
    const d = await A.bootstrap();
    state.catalog = d;
    state.user = d.me;
    state.csrf = d.csrfToken;
    state.aiConfigured = d.aiConfigured;
    A.setCsrf(d.csrfToken);
    renderChrome();
  }

  function renderChrome() {
    const nav = document.getElementById('nav-links');
    const actions = document.getElementById('nav-actions');
    const drawer = document.getElementById('mobile-drawer');
    const links = [
      ['#/', 'home'], ['#/tools', 'tools'], ['#/ai', 'ai'], ['#/plans', 'plans'],
      ['#/help', 'help'], ['#/updates', 'updates'],
    ];
    const hash = location.hash || '#/';
    nav.innerHTML = links.map(([h, k]) => `<a class="nav-link ${hash === h || (h !== '#/' && hash.startsWith(h)) ? 'active' : ''}" href="${h}">${esc(t(k))}</a>`).join('') +
      (state.user ? `<a class="nav-link ${hash.startsWith('#/dashboard') ? 'active' : ''}" href="#/dashboard">${esc(t('dashboard'))}</a>` : '') +
      (isStaff(state.user) ? `<a class="nav-link ${hash.startsWith('#/admin') ? 'active' : ''}" href="#/admin">${esc(t('admin'))}</a>` : '');

    const userHtml = state.user
      ? `<span class="badge badge-purple hide-sm">@${esc(state.user.username)}</span>
         <a class="btn btn-sm" href="#/dashboard">${I.icon('user', 15)} <span>${esc(t('account'))}</span></a>
         <button class="btn btn-sm btn-ghost" id="logout-btn" title="${esc(t('logout'))}">${I.icon('logout', 15)}</button>`
      : `<button class="btn btn-sm btn-ghost" id="login-btn">${esc(t('login'))}</button>
         <button class="btn btn-sm btn-primary" id="register-btn">${esc(t('register'))}</button>`;
    actions.innerHTML = `<button class="icon-btn" id="lang-btn" title="العربية / English">${I.icon('globe', 18)}</button>` + userHtml;

    drawer.innerHTML = links.map(([h, k]) => `<a class="nav-link" href="${h}">${esc(t(k))}</a>`).join('') +
      (state.user ? `<a class="nav-link" href="#/dashboard">${esc(t('dashboard'))}</a>` : '') +
      (isStaff(state.user) ? `<a class="nav-link" href="#/admin">${esc(t('admin'))}</a>` : '') +
      `<div class="divider"></div>` + (state.user
        ? `<button class="btn btn-danger" id="m-logout">${esc(t('logout'))}</button>`
        : `<button class="btn btn-primary" id="m-login">${esc(t('login'))}</button>
           <button class="btn" id="m-register">${esc(t('register'))}</button>`);

    document.getElementById('footer-links').innerHTML = links.map(([h, k]) => `<a href="${h}">${esc(t(k))}</a>`).join('');
    document.getElementById('footer-status').textContent = state.aiConfigured ? t('aiConfigured') : t('aiNotConfigured');

    document.getElementById('lang-btn').addEventListener('click', () => {
      L.toggle();
      renderChrome();
      route();
    });
    const lb = document.getElementById('login-btn'); if (lb) lb.addEventListener('click', () => openAuth('login'));
    const rb = document.getElementById('register-btn'); if (rb) rb.addEventListener('click', () => openAuth('register'));
    const lo = document.getElementById('logout-btn'); if (lo) lo.addEventListener('click', logout);
    const ml = document.getElementById('m-login'); if (ml) ml.addEventListener('click', () => { closeDrawer(); openAuth('login'); });
    const mr = document.getElementById('m-register'); if (mr) mr.addEventListener('click', () => { closeDrawer(); openAuth('register'); });
    const mlo = document.getElementById('m-logout'); if (mlo) mlo.addEventListener('click', () => { closeDrawer(); logout(); });
  }

  function closeDrawer() {
    const d = document.getElementById('mobile-drawer');
    d.hidden = true;
    document.getElementById('mobile-menu-btn').setAttribute('aria-expanded', 'false');
  }

  async function logout() {
    try { await A.request('/api/auth/logout', { method: 'POST' }); }
    catch (e) { A.toast(e.message, 'err'); }
    await refresh();
    navigate('#/');
    A.toast(p('تم تسجيل الخروج', 'Signed out'), 'ok');
  }

  function openAuth(mode = 'login') {
    const root = document.getElementById('modal-root');
    const draw = (m, err = '') => {
      root.innerHTML = `<div class="modal-backdrop" id="auth-backdrop"><div class="modal" role="dialog" aria-modal="true">
        <button class="icon-btn close-btn" id="auth-close" aria-label="Close">✕</button>
        <h2>${esc(t(m === 'login' ? 'loginTitle' : 'registerTitle'))}</h2>
        <p class="small muted" style="margin:0 0 18px">MR4t — Everything You Need. In One Place.</p>
        <div class="tabs"><button class="chip ${m === 'login' ? 'active' : ''}" data-mode="login">${esc(t('login'))}</button>
          <button class="chip ${m === 'register' ? 'active' : ''}" data-mode="register">${esc(t('register'))}</button></div>
        <div class="alert err ${err ? 'show' : ''}">${esc(err)}</div>
        <form id="auth-form">
          ${m === 'register' ? `<div class="field"><label>${esc(t('username'))}</label><input class="input" name="username" required minlength="3" maxlength="24" autocomplete="username"></div>` : ''}
          <div class="field"><label>${m === 'login' ? esc(t('identifier')) : esc(t('email'))}</label>
            <input class="input" name="${m === 'login' ? 'identifier' : 'email'}" type="${m === 'login' ? 'text' : 'email'}" required autocomplete="${m === 'login' ? 'username' : 'email'}"></div>
          <div class="field"><label>${esc(t('password'))}</label><input class="input" name="password" type="password" required minlength="${m === 'register' ? 10 : 1}" autocomplete="${m === 'login' ? 'current-password' : 'new-password'}"></div>
          ${m === 'register' ? `<p class="small muted" style="margin:0 0 14px">${esc(t('firstRegisterNote'))}</p>` : ''}
          <button class="btn btn-primary btn-block" type="submit">${esc(t(m === 'login' ? 'loginSubmit' : 'registerSubmit'))}</button>
        </form>
        <p class="small muted" style="margin-top:14px;text-align:center">${esc(t('secureNote'))}</p>
      </div></div>`;
      root.querySelector('#auth-close').addEventListener('click', () => root.innerHTML = '');
      root.querySelector('#auth-backdrop').addEventListener('click', (e) => { if (e.target.id === 'auth-backdrop') root.innerHTML = ''; });
      root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => draw(b.dataset.mode)));
      root.querySelector('#auth-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.target));
        const btn = e.target.querySelector('button[type=submit]');
        btn.disabled = true;
        try {
          const res = await A.request('/api/auth/' + m, { method: 'POST', body });
          root.innerHTML = '';
          await refresh();
          if (res.user.role === 'owner' && m === 'register') A.toast(t('welcomeOwner'), 'ok');
          A.toast(p('أهلاً بك في MR4t', 'Welcome to MR4t'), 'ok');
          route();
        } catch (err) { draw(m, err.message); }
      });
    };
    draw(mode);
  }

  function navigate(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }
  function replaceHash(hash) {
    history.replaceState(null, '', hash);
    route();
  }

  function route() {
    window.dispatchEvent(new Event('mr4t:navigate'));
    const raw = (location.hash || '#/').slice(1);
    const [path, qs] = raw.split('?');
    const query = new URLSearchParams(qs || '');
    const parts = path.split('/').filter(Boolean);
    const main = document.getElementById('main');
    main.innerHTML = '';
    document.getElementById('modal-root').innerHTML = '';
    document.title = 'MR4t — Everything You Need. In One Place.';
    renderChrome();
    closeDrawer();

    if (!parts.length) return window.MR4T_PAGES.home(main);
    if (parts[0] === 'tools' && parts.length === 1) return window.MR4T_PAGES.toolsPage(main, query);
    if (parts[0] === 'tool' && parts[1]) return window.MR4T_PAGES.toolPage(main, parts[1]);
    if (parts[0] === 'ai') return window.MR4T_PAGES.aiPage(main, parts[1]);
    if (parts[0] === 'plans') return window.MR4T_PAGES.plansPage(main);
    if (parts[0] === 'help') return window.MR4T_PAGES.helpPage(main);
    if (parts[0] === 'updates') return window.MR4T_PAGES.updatesPage(main);
    if (parts[0] === 'dashboard') return window.MR4T_PAGES.dashboardPage(main);
    if (parts[0] === 'admin') return window.MR4T_ADMIN.render(main);
    return window.MR4T_PAGES.home(main);
  }

  async function init() {
    try { await refresh(); }
    catch (e) {
      document.getElementById('main').innerHTML = `<div class="container section"><div class="card panel">${esc(e.message)}</div></div>`;
      return;
    }
    window.addEventListener('hashchange', route);
    document.getElementById('mobile-menu-btn').addEventListener('click', () => {
      const d = document.getElementById('mobile-drawer');
      d.hidden = !d.hidden;
      document.getElementById('mobile-menu-btn').setAttribute('aria-expanded', String(!d.hidden));
    });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const input = document.querySelector('#smart-search, #tool-filter');
        if (input) input.focus();
      }
      if (e.key === 'Escape') document.getElementById('modal-root').innerHTML = '';
    });
    route();
  }

  document.addEventListener('DOMContentLoaded', init);
  return { state, hasPlan, isStaff, refresh, navigate, replaceHash, openAuth, route };
})();
