'use strict';

window.MR4T_ADMIN = (() => {
  const I = window.MR4T_ICONS;
  const L = window.MR4T_I18N;
  const t = (k) => L.t(k);
  const p = (ar, en) => L.pick(ar, en);
  const esc = (s) => window.MR4T_API.esc(s);
  const req = (path, opts) => window.MR4T_API.request(path, opts);

  let activeTab = 'overview';
  let search = '';

  async function render(root) {
    const u = window.MR4T_APP.state.user;
    if (!u || !['owner', 'admin', 'moderator'].includes(u.role)) {
      root.innerHTML = `<section class="section container" style="padding-top:50px"><div class="card panel" style="text-align:center;max-width:500px;margin-inline:auto">
        <h2>${esc(t('forbidden'))}</h2><button class="btn btn-primary" id="a-login">${esc(t('login'))}</button></div></section>`;
      root.querySelector('#a-login').addEventListener('click', () => window.MR4T_APP.openAuth('login'));
      return;
    }
    root.innerHTML = `<section class="section container" style="padding-top:34px">
      <div class="section-head"><div><div class="eyebrow">MR4t Control Center</div>
        <h2 style="margin-top:10px">${I.icon('shield', 24)} <span class="accent">${esc(t('admin'))}</span></h2>
        <p>${esc(p('إدارة المستخدمين، الرتب، الاشتراكات، الأدوات، الإعلانات وسجل التدقيق', 'Manage users, roles, subscriptions, tools, announcements and audit trail'))}</p></div>
        <span class="badge badge-purple">${esc(t('role_' + u.role))}</span></div>
      <div class="tabs" id="admin-tabs">
        ${['overview', 'users', 'announcements', 'tools', 'audit'].filter((x) => x !== 'users' && x !== 'tools' && x !== 'audit' || u.role !== 'moderator')
          .map((x) => `<button class="chip ${activeTab === x ? 'active' : ''}" data-tab="${x}">${esc(t(x))}</button>`).join('')}
      </div>
      <div id="admin-body"></div>
    </section>`;
    root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      activeTab = b.dataset.tab;
      render(root);
    }));
    const body = root.querySelector('#admin-body');
    try {
      if (activeTab === 'overview') await overview(body);
      if (activeTab === 'users') await users(body);
      if (activeTab === 'announcements') await announcements(body);
      if (activeTab === 'tools') await tools(body);
      if (activeTab === 'audit') await audit(body);
    } catch (e) { body.innerHTML = `<div class="card panel">${esc(e.message)}</div>`; }
  }

  async function overview(root) {
    const d = await req('/api/admin/overview');
    const cards = [
      ['totalUsers', d.counts.users], ['toolRuns', d.counts.toolRuns],
      ['aiRequests', d.counts.aiMessages], ['linksCount', d.counts.links],
    ];
    root.innerHTML = `<div class="grid grid-4">${cards.map(([k, v]) => `<div class="card panel"><div class="stat-mini" style="border:0;background:none"><strong style="font-size:30px">${v}</strong><span>${esc(t(k))}</span></div></div>`).join('')}</div>
      <div class="card panel" style="margin-top:18px"><h3>${esc(p('أحدث المستخدمين', 'Recent Users'))}</h3>
        <div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t('username'))}</th><th>${esc(t('role'))}</th><th>${esc(t('plan'))}</th><th>${esc(t('status'))}</th><th>${esc(p('انضم', 'Joined'))}</th></tr></thead><tbody>
        ${d.recentUsers.map((x) => `<tr><td class="mono">${esc(x.publicId)}</td><td>@${esc(x.username)}</td>
          <td><span class="badge badge-purple">${esc(t('role_' + x.role))}</span></td>
          <td>${esc(t('plan_' + x.plan))}</td><td><span class="badge ${x.status === 'active' ? 'badge-green' : 'badge-red'}">${esc(t(x.status))}</span></td>
          <td class="small muted">${esc(x.createdAt.slice(0, 10))}</td></tr>`).join('')}
        </tbody></table></div>
      </div>`;
  }

  async function users(root) {
    const d = await req('/api/admin/users?q=' + encodeURIComponent(search));
    const isOwner = window.MR4T_APP.state.user.role === 'owner';
    root.innerHTML = `<div class="card panel">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:16px">
        <h3 style="margin:0">${esc(t('users'))} (${d.users.length})</h3>
        <input class="input" id="user-search" style="max-width:320px" placeholder="${esc(t('searchUsers'))}" value="${esc(search)}">
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>ID</th><th>${esc(t('username'))}</th><th>${esc(t('email'))}</th>
        <th>${esc(t('role'))}</th><th>${esc(t('plan'))}</th><th>${esc(t('status'))}</th><th>${esc(t('actions'))}</th>
      </tr></thead><tbody>
      ${d.users.map((x) => `<tr data-uid="${x.id}">
        <td class="mono small">${esc(x.publicId)}</td>
        <td><strong>@${esc(x.username)}</strong></td><td class="small muted">${esc(x.email)}</td>
        <td><select data-set="role">${['user', 'moderator', 'admin', 'owner'].map((r) => `<option value="${r}" ${x.role === r ? 'selected' : ''}>${esc(t('role_' + r))}</option>`).join('')}</select></td>
        <td><select data-set="plan">${['free', 'pro', 'ultimate'].map((pl) => `<option value="${pl}" ${x.plan === pl ? 'selected' : ''}>${esc(t('plan_' + pl))}</option>`).join('')}</select></td>
        <td><select data-set="status"><option value="active" ${x.status === 'active' ? 'selected' : ''}>${esc(t('active'))}</option>
          <option value="suspended" ${x.status === 'suspended' ? 'selected' : ''}>${esc(t('suspended'))}</option></select></td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-sm" data-reset>${esc(t('resetQuota'))}</button>
          ${isOwner && x.role !== 'owner' ? `<button class="btn btn-sm btn-danger" data-del>${esc(t('delete'))}</button>` : ''}
        </div></td></tr>`).join('')}
      </tbody></table></div>
    </div>`;
    root.querySelector('#user-search').addEventListener('input', (e) => {
      search = e.target.value;
      clearTimeout(window.__mr4tSearchTimer);
      window.__mr4tSearchTimer = setTimeout(() => users(root), 250);
    });
    root.querySelectorAll('tr[data-uid]').forEach((tr) => {
      const id = tr.dataset.uid;
      tr.querySelectorAll('[data-set]').forEach((sel) => sel.addEventListener('change', async () => {
        try {
          await req('/api/admin/users/' + id, { method: 'PATCH', body: { [sel.dataset.set]: sel.value } });
          window.MR4T_API.toast(p('تم التحديث بنجاح', 'Updated successfully'), 'ok');
          await users(root);
        } catch (e) { window.MR4T_API.toast(e.message, 'err'); users(root); }
      }));
      tr.querySelector('[data-reset]').addEventListener('click', async () => {
        try { await req('/api/admin/users/' + id, { method: 'PATCH', body: { resetQuota: true } }); window.MR4T_API.toast(p('تم تصفير الحصة', 'Quota reset'), 'ok'); }
        catch (e) { window.MR4T_API.toast(e.message, 'err'); }
      });
      const del = tr.querySelector('[data-del]');
      if (del) del.addEventListener('click', async () => {
        if (!confirm(t('confirmDelete'))) return;
        try { await req('/api/admin/users/' + id, { method: 'DELETE' }); window.MR4T_API.toast(p('تم الحذف', 'Deleted'), 'ok'); users(root); }
        catch (e) { window.MR4T_API.toast(e.message, 'err'); }
      });
    });
  }

  async function announcements(root) {
    const d = await req('/api/bootstrap');
    root.innerHTML = `<div class="grid grid-2">
      <div class="card panel"><h3>${esc(t('addAnnouncement'))}</h3>
        <form id="ann-form">
          <div class="field"><label>${esc(t('titleAr'))}</label><input class="input" name="title_ar" required></div>
          <div class="field"><label>${esc(t('titleEn'))}</label><input class="input" name="title_en" required></div>
          <div class="field"><label>${esc(t('bodyAr'))}</label><textarea class="input" name="body_ar"></textarea></div>
          <div class="field"><label>${esc(t('bodyEn'))}</label><textarea class="input" name="body_en"></textarea></div>
          <div class="field"><label>${esc(t('kind'))}</label><select class="input" name="kind">
            <option value="info">Info</option><option value="major">Major</option><option value="security">Security</option></select></div>
          <button class="btn btn-primary" type="submit">${esc(p('نشر', 'Publish'))}</button>
        </form>
      </div>
      <div class="card panel"><h3>${esc(p('المنشورات الحالية', 'Published'))}</h3>
        ${d.announcements.length ? d.announcements.map((a) => `<div class="faq-item open" style="margin-bottom:10px">
          <div style="padding:14px"><strong>${esc(L.field(a, 'title'))}</strong>
          <div class="small muted">${esc((a.created_at || '').slice(0, 10))}</div>
          <p class="small muted" style="margin:8px 0">${esc(a.body_ar || a.body_en)}</p>
          <button class="btn btn-sm btn-danger" data-del-ann="${a.id}">${esc(t('delete'))}</button></div></div>`).join('')
          : `<p class="muted">${esc(t('noData'))}</p>`}
      </div></div>`;
    root.querySelector('#ann-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      try {
        await req('/api/admin/announcements', { method: 'POST', body: f });
        window.MR4T_API.toast(p('تم النشر', 'Published'), 'ok');
        await window.MR4T_APP.refresh();
        announcements(root);
        e.target.reset();
      } catch (err) { window.MR4T_API.toast(err.message, 'err'); }
    });
    root.querySelectorAll('[data-del-ann]').forEach((b) => b.addEventListener('click', async () => {
      try { await req('/api/admin/announcements/' + b.dataset.delAnn, { method: 'DELETE' }); await window.MR4T_APP.refresh(); announcements(root); }
      catch (err) { window.MR4T_API.toast(err.message, 'err'); }
    }));
  }

  async function tools(root) {
    const d = await req('/api/bootstrap');
    root.innerHTML = `<div class="card panel"><h3>${esc(t('toolsMgmt'))}</h3>
      <div class="table-wrap"><table><thead><tr><th>Tool</th><th>${esc(p('الفئة', 'Category'))}</th><th>${esc(p('التشغيل', 'Engine'))}</th><th>${esc(p('الاستخدامات', 'Uses'))}</th><th>${esc(t('status'))}</th></tr></thead><tbody>
      ${d.tools.map((x) => `<tr data-slug="${x.slug}"><td><strong>${esc(L.field(x))}</strong></td>
        <td>${esc(L.field(d.categories.find((c) => c.id === x.category)))}</td>
        <td><span class="badge">${esc(x.engine)}</span></td><td>${x.usageCount}</td>
        <td><button class="btn btn-sm ${x.enabled ? '' : 'btn-danger'}" data-toggle="${x.enabled ? 0 : 1}">${esc(x.enabled ? t('enabled') : t('disabled'))}</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
    root.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', async () => {
      try {
        await req('/api/admin/tools/' + b.closest('tr').dataset.slug, { method: 'PATCH', body: { enabled: b.dataset.toggle === '1' } });
        await window.MR4T_APP.refresh();
        tools(root);
      } catch (e) { window.MR4T_API.toast(e.message, 'err'); }
    }));
  }

  async function audit(root) {
    const d = await req('/api/admin/audit');
    root.innerHTML = `<div class="card panel"><h3>${esc(t('audit'))}</h3>
      <div class="table-wrap"><table><thead><tr><th>#</th><th>${esc(p('المستخدم', 'Actor'))}</th><th>${esc(p('الإجراء', 'Action'))}</th><th>${esc(p('الهدف', 'Target'))}</th><th>IP</th><th>${esc(p('الوقت', 'Time'))}</th></tr></thead><tbody>
      ${d.audit.map((a) => `<tr><td>${a.id}</td><td>${esc(a.username || '—')}</td><td class="mono">${esc(a.action)}</td>
        <td>${esc(a.target_type)}:${esc(a.target_id)}</td><td class="small muted">${esc(a.ip)}</td>
        <td class="small muted">${esc(a.created_at.slice(0, 19).replace('T', ' '))}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }

  return { render };
})();
