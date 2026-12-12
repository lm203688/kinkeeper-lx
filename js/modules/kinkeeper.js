/* KinKeeper business module: local-first family care coordination.
   Flow: add a family member -> log care events (medication, appointment, care task, other)
   -> medication reminders with a today list -> AI weekly summary from your own records.
   AI weekly summaries use a BYOK model (Gemini), no proxy. Soft limits: Free = 1 family
   member, 20 care events/week, 3 AI summaries/month. CSV export and unlimited members
   are Pro. KinKeeper is a coordination and planning aid, not medical advice and not a
   clinical system. v1 does not include multi-user collaboration, shared cloud sync,
   EHR/insurance integration, clinical monitoring, automated refill, a mobile native app,
   or paid AI resale.
   Factory module contract: MODULE = { id, title, order, init(ctx), render(el) }. */
import { makeLimit } from './limit.js';

export const MODULE = {
  id: 'kinkeeper',
  title: 'Care',
  order: 70,
  async init(ctx) {
    const api = makeKinkeeper(ctx.config, ctx);
    ctx.kinkeeper = api;
    return api;
  },
  render(el) { el.__api.render(el); }
};

/* Soft weekly counter (ISO week key, Monday start), localStorage only. */
function makeWeekLimit(prefix, max) {
  function weekKey() {
    const d = new Date();
    const start = new Date(d);
    start.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    start.setHours(0, 0, 0, 0);
    return start.toISOString().slice(0, 10);
  }
  function getUsage() {
    try { return parseInt(window.localStorage.getItem(prefix + weekKey()) || '0', 10) || 0; }
    catch (e) { return 0; }
  }
  function remaining() { return Math.max(0, max - getUsage()); }
  function recordUsage(n) { try { window.localStorage.setItem(prefix + weekKey(), String(getUsage() + (n || 1))); } catch (e) {} }
  return { max, weekKey, getUsage, remaining, recordUsage };
}

export function makeKinkeeper(config, ctx) {
  const cfg = config || {};
  const week = makeWeekLimit(cfg.weekLimitPrefix || 'kinkeeper_events_', cfg.weeklyEvents || 20);
  const FREE_MEMBERS = cfg.freeMembers || 1;
  const MAX_MEMBERS = cfg.maxMembers || 20;
  const aiLimit = (ctx && ctx.limit) || makeLimit({ prefix: 'kinkeeper_ai_', max: 3 });
  const isPro = () => Boolean(ctx && ctx.pro && ctx.pro.isPro && ctx.pro.isPro());
  const RELATIONS = ['parent', 'spouse', 'child', 'grandparent', 'sibling', 'other'];
  const ROLES = ['senior', 'caregiver', 'patient', 'other'];
  const TYPES = ['medication', 'appointment', 'task', 'other'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function nowIso() { return new Date().toISOString(); }
  function isoDay(d) { const x = d ? new Date(d) : new Date(); return x.toISOString().slice(0, 10); }

  /* ---------- members ---------- */

  async function listMembers() {
    return (await ctx.db.getAll('members')).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  async function addMember(rec) {
    const name = String(rec.name || '').trim();
    const relation = RELATIONS.includes(rec.relation) ? rec.relation : 'other';
    const role = ROLES.includes(rec.role) ? rec.role : 'other';
    if (!name) return { ok: false, error: 'Enter a name.' };
    const existing = await listMembers();
    if (!isPro() && existing.length >= FREE_MEMBERS) {
      return { ok: false, error: 'Family member limit reached (up to ' + FREE_MEMBERS + ' in Free). Pro removes the limit \u2014 coming soon.' };
    }
    if (existing.length >= MAX_MEMBERS) return { ok: false, error: 'Family member limit reached (' + MAX_MEMBERS + ').' };
    const id = await ctx.db.add('members', {
      name, relation, role, birthYear: String(rec.birthYear || '').trim(),
      createdAt: nowIso(), updatedAt: nowIso()
    });
    return { ok: true, id };
  }

  async function removeMember(id) { await ctx.db.remove('members', id); }

  async function memberName(id) {
    const m = await ctx.db.get('members', id);
    return m ? m.name : '';
  }

  /* ---------- care events ---------- */

  async function listEvents() {
    const rows = await ctx.db.getAll('events');
    return rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.id || 0) - (a.id || 0));
  }

  async function addEvent(rec) {
    const title = String(rec.title || '').trim();
    const type = TYPES.includes(rec.type) ? rec.type : 'other';
    const date = String(rec.date || isoDay());
    const members = await listMembers();
    if (!title) return { ok: false, error: 'Enter a title.' };
    if (!date) return { ok: false, error: 'Enter a date.' };
    if (!members.length) return { ok: false, error: 'Add a family member first.' };
    let memberId = Number(rec.memberId);
    const m = members.find((x) => x.id === memberId);
    if (!m) memberId = members[0].id;
    if (!isPro() && week.remaining() <= 0) {
      return { ok: false, error: 'Weekly event limit reached (up to ' + week.max + ' per week). Pro removes the limit \u2014 coming soon.' };
    }
    const row = {
      date,
      memberId,
      type,
      title,
      time: String(rec.time || '').trim(),
      assignee: String(rec.assignee || '').trim(),
      minutes: Math.max(0, Number(rec.minutes) || 0),
      note: String(rec.note || '').trim(),
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    const id = await ctx.db.add('events', row);
    if (!isPro()) week.recordUsage(1);
    return { ok: true, id, remaining: isPro() ? -1 : week.remaining() };
  }

  async function removeEvent(id) { await ctx.db.remove('events', id); }

  /* ---------- medications ---------- */

  async function listMeds() {
    return (await ctx.db.getAll('medications')).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  async function addMedication(rec) {
    const name = String(rec.name || '').trim();
    const members = await listMembers();
    if (!name) return { ok: false, error: 'Enter a medication name.' };
    if (!members.length) return { ok: false, error: 'Add a family member first.' };
    let memberId = Number(rec.memberId);
    if (!members.find((x) => x.id === memberId)) memberId = members[0].id;
    const id = await ctx.db.add('medications', {
      name,
      memberId,
      dose: String(rec.dose || '').trim(),
      scheduleTime: String(rec.scheduleTime || '').trim(),
      createdAt: nowIso(),
      updatedAt: nowIso()
    });
    return { ok: true, id };
  }

  async function removeMedication(id) { await ctx.db.remove('medications', id); }

  /* Today's medication list: every tracked medication is due daily unless the user
     marks it taken today (stored as a takenOn ISO day on the row). */
  async function todayMeds() {
    const meds = await listMeds();
    const today = isoDay();
    return meds
      .map((m) => Object.assign({}, m, { dueToday: m.takenOn !== today, nameOf: ctx.db.get('members', m.memberId).then((x) => x ? x.name : '') }))
      .sort((a, b) => String(a.scheduleTime || '99:99').localeCompare(String(b.scheduleTime || '99:99')));
  }

  async function markTaken(id, taken) {
    await ctx.db.update('medications', id, { takenOn: taken ? isoDay() : '' });
  }

  /* ---------- AI weekly summary (BYOK) ---------- */

  async function recentText(days) {
    const since = isoDay(new Date(Date.now() - (days || 14) * 864e5));
    const events = (await listEvents()).filter((e) => String(e.date || '') >= since);
    if (!events.length) return 'No care records in the last ' + (days || 14) + ' days.';
    return events.map((e) => {
      const who = memberNameCache.get(e.memberId) || '';
      return e.date + ' ' + e.type + (e.time ? ' ' + e.time : '') + ' | ' + (who ? who + ': ' : '') + e.title + (e.assignee ? ' (assigned to ' + e.assignee + ')' : '');
    }).join('\n');
  }

  const memberNameCache = new Map();

  async function cacheMemberNames() {
    memberNameCache.clear();
    for (const m of await listMembers()) memberNameCache.set(m.id, m.name);
  }

  async function generateSummary(opts) {
    if (!isPro() && aiLimit.remaining() <= 0) {
      return { ok: false, error: 'AI summary limit reached for this month (up to ' + aiLimit.max + '). Pro removes the limit \u2014 coming soon.' };
    }
    await cacheMemberNames();
    const input = await recentText(14);
    const apiKey = (ctx && ctx.settings && ctx.settings.getKey && ctx.settings.getKey()) || '';
    const r = await ctx.gemini.extract(input, { mock: !!(opts && opts.mock), apiKey, provider: 'gemini' });
    if (!r.ok) return r;
    if (!isPro()) aiLimit.recordUsage();
    return { ok: true, data: r.data };
  }

  /* ---------- CSV export (Pro) ---------- */

  function csvExport() {
    if (!isPro()) return { ok: false, error: 'CSV export is a Pro feature \u2014 coming soon.' };
    return Promise.resolve((async () => {
      const events = await listEvents();
      if (!events.length) return { ok: false, error: 'No care events to export yet.' };
      const head = 'date,type,member,title,time,assignee,minutes,note';
      const rows = events.map((e) => [
        e.date, e.type, memberNameCache.has(e.memberId) ? memberNameCache.get(e.memberId) : '', e.title,
        e.time || '', e.assignee || '', e.minutes || 0, e.note || ''
      ].map((v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(','));
      const csv = [head].concat(rows).join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'kinkeeper-' + isoDay() + '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      return { ok: true, file: 'kinkeeper-' + isoDay() + '.csv', count: events.length };
    })());
  }

  /* ---------- render ---------- */

  async function render(el) {
    const api = el.__api;
    const cfg = (el.__cfg && el.__cfg) || {};
    const pro = isPro();
    el.innerHTML =
      '<div class="panel">' +
        '<h2>Family member</h2>' +
        '<p class="muted small">Add the people you look after. KinKeeper is a coordination aid, not medical advice.</p>' +
        '<div class="row">' +
          '<label><span>Name</span><input data-x="mname" placeholder="Grandma Rose" /></label>' +
          '<label><span>Relation</span><select data-x="mrel">' + RELATIONS.map((r) => '<option value="' + r + '">' + r + '</option>').join('') + '</select></label>' +
          '<label><span>Care role</span><select data-x="mrole">' + ROLES.map((r) => '<option value="' + r + '">' + r + '</option>').join('') + '</select></label>' +
          '<label><span>Birth year</span><input data-x="myear" type="number" placeholder="1948" /></label>' +
          '<button class="primary" data-x="addm">Add member</button>' +
        '</div>' +
        '<p class="muted small" data-x="mstatus"></p>' +
        '<div data-x="mlist"></div>' +
      '</div>' +
      '<div class="panel">' +
        '<h2>Log care event</h2>' +
        '<div class="row">' +
          '<label><span>Member</span><select data-x="member"></select></label>' +
          '<label><span>Type</span><select data-x="type">' + TYPES.map((t) => '<option value="' + t + '">' + t + '</option>').join('') + '</select></label>' +
          '<label><span>Title</span><input data-x="title" placeholder="Physiotherapy" /></label>' +
          '<label><span>Date</span><input data-x="date" type="date" /></label>' +
          '<label><span>Time</span><input data-x="time" type="time" /></label>' +
          '<label><span>Minutes</span><input data-x="minutes" type="number" min="0" value="0" /></label>' +
          '<label><span>Assigned to</span><input data-x="assignee" placeholder="Daughter" /></label>' +
          '<label><span>Note</span><input data-x="note" placeholder="Notes" /></label>' +
          '<button class="primary" data-x="adde">Log event</button>' +
        '</div>' +
        '<p class="muted small" data-x="status"></p>' +
      '</div>' +
      '<div class="panel">' +
        '<h2>Medications</h2>' +
        '<p class="muted small">A tracked medication appears in today\'s list until you mark it taken. Informational only.</p>' +
        '<div class="row">' +
          '<label><span>Medication</span><input data-x="med" placeholder="Blood pressure tablet" /></label>' +
          '<label><span>Member</span><select data-x="medmember"></select></label>' +
          '<label><span>Dose</span><input data-x="dose" placeholder="1 tablet" /></label>' +
          '<label><span>Time</span><input data-x="medtime" type="time" /></label>' +
          '<button class="primary" data-x="addmed">Add medication</button>' +
        '</div>' +
        '<p class="muted small" data-x="medstatus"></p>' +
        '<div data-x="today"></div>' +
      '</div>' +
      '<div class="panel">' +
        '<h2>AI weekly summary</h2>' +
        '<p class="muted small">Generated from your own care records with your own Gemini key. Informational, not medical advice.</p>' +
        '<div class="row"><button class="ghost" data-x="sum">Generate summary</button><button class="ghost" data-x="summock">Demo summary</button></div>' +
        '<div data-x="sumout"></div>' +
      '</div>' +
      '<div class="panel">' +
        '<h2>Recent events</h2>' +
        '<div data-x="events"></div>' +
      '</div>' +
      '<div class="panel">' +
        '<h2>Data</h2>' +
        '<div class="row"><button class="ghost" data-x="exp">Export CSV (Pro)</button></div>' +
        '<p class="muted small" data-x="dataStatus"></p>' +
      '</div>';

    const q = (x) => el.querySelector('[data-x="' + x + '"]');
    const show = (t) => { q('status').textContent = t || ''; };
    const showM = (t) => { q('mstatus').textContent = t || ''; };
    const showMed = (t) => { q('medstatus').textContent = t || ''; };
    const showData = (t) => { q('dataStatus').textContent = t || ''; };
    if (!pro) show('Free: up to ' + week.max + ' events/week \u00b7 up to ' + aiLimit.max + ' AI summaries/month. ' + (!cfg.buyoutLink ? 'Pro is coming soon.' : 'Upgrade to Pro for no limits.'));

    async function fillMemberSelects() {
      const members = await api.listMembers();
      const html = '<option value="">-- none --</option>' + members.map((m) => '<option value="' + m.id + '">' + esc(m.name) + '</option>').join('');
      q('member').innerHTML = html;
      q('medmember').innerHTML = html;
      await api.cacheMemberNames();
    }

    async function renderMembers() {
      const members = await api.listMembers();
      q('mlist').innerHTML = members.length ? members.map((m) =>
        '<div class="row"><span><strong>' + esc(m.name) + '</strong> <span class="muted small">[' + esc(m.relation) + ' / ' + esc(m.role) + (m.birthYear ? ' / ' + esc(m.birthYear) : '') + ']</span></span>' +
          '<button class="ghost small" data-mdel="' + m.id + '">x</button></div>'
      ).join('') : '<p class="muted small">No family members yet.</p>';
      el.querySelectorAll('[data-mdel]').forEach((b) => b.addEventListener('click', async () => {
        await api.removeMember(Number(b.getAttribute('data-mdel')));
        await renderMembers(); await fillMemberSelects(); await renderEvents();
      }));
    }

    async function renderToday() {
      const meds = await api.todayMeds();
      const due = meds.filter((m) => m.dueToday);
      q('today').innerHTML = (meds.length ? '' : '<p class="muted small">No medications tracked yet.</p>') + (due.length
        ? '<div class="row">' + due.map((m) =>
            '<label class="inline"><input type="checkbox" data-taken="' + m.id + '" /> ' + esc(m.name) + (m.dose ? ' \u00b7 ' + esc(m.dose) : '') + (m.scheduleTime ? ' \u00b7 ' + esc(m.scheduleTime) : '') + '</label>'
          ).join('') + '</div>' : '<p class="muted small">Everything tracked is marked taken today.</p>');
      el.querySelectorAll('[data-taken]').forEach((c) => c.addEventListener('change', async () => {
        await api.markTaken(Number(c.getAttribute('data-taken')), c.checked);
        await renderToday();
      }));
    }

    async function renderEvents() {
      const events = (await api.listEvents()).slice(0, 20);
      q('events').innerHTML = events.length ? events.map((e) =>
        '<div class="row"><span><strong>' + esc(e.date) + '</strong> ' + esc(e.title) + ' <span class="muted small">[' + esc(e.type) + (e.time ? ' ' + esc(e.time) : '') + (e.assignee ? ' \u00b7 ' + esc(e.assignee) : '') + ']</span></span>' +
          '<button class="ghost small" data-edel="' + e.id + '">x</button></div>'
      ).join('') : '<p class="muted small">No care events logged yet.</p>';
      el.querySelectorAll('[data-edel]').forEach((b) => b.addEventListener('click', async () => {
        await api.removeEvent(Number(b.getAttribute('data-edel')));
        await renderEvents();
      }));
    }

    function renderSummary(data) {
      if (!data || !data.summary) { q('sumout').innerHTML = '<p class="muted small">No summary returned.</p>'; return; }
      q('sumout').innerHTML = '<div class="panel compact"><p>' + esc(data.summary) + '</p>' +
        (data.highlights || []).map((h) => '<p class="muted small">\u2022 ' + esc(h) + '</p>').join('') +
        '<p class="muted small"><strong>Follow-up</strong></p>' +
        (data.followUp || []).map((f) => '<p class="muted small">\u2022 ' + esc(f) + '</p>').join('') + '</div>';
    }

    q('addm').addEventListener('click', async () => {
      showM('Saving\u2026');
      const r = await api.addMember({ name: q('mname').value, relation: q('mrel').value, role: q('mrole').value, birthYear: q('myear').value });
      showM(r.ok ? 'Added.' : r.error);
      if (r.ok) { q('mname').value = ''; await renderMembers(); await fillMemberSelects(); }
    });

    q('adde').addEventListener('click', async () => {
      show('Saving\u2026');
      const r = await api.addEvent({
        memberId: q('member').value, type: q('type').value, title: q('title').value, date: q('date').value,
        time: q('time').value, minutes: q('minutes').value, assignee: q('assignee').value, note: q('note').value
      });
      show(r.ok ? 'Logged. ' + (r.remaining >= 0 ? r.remaining + ' events left this week.' : '') : r.error);
      if (r.ok) { q('title').value = ''; q('note').value = ''; await renderEvents(); }
    });

    q('addmed').addEventListener('click', async () => {
      showMed('Saving\u2026');
      const r = await api.addMedication({ name: q('med').value, memberId: q('medmember').value, dose: q('dose').value, scheduleTime: q('medtime').value });
      showMed(r.ok ? 'Added to today\'s list.' : r.error);
      if (r.ok) { q('med').value = ''; await renderToday(); }
    });

    q('sum').addEventListener('click', async () => {
      q('sumout').innerHTML = '<p class="muted small">Generating\u2026</p>';
      const r = await api.generateSummary({});
      if (r.ok) renderSummary(r.data);
      else q('sumout').innerHTML = '<p class="muted small">' + esc(r.error || 'Summary failed.') + '</p>';
    });
    q('summock').addEventListener('click', async () => {
      const r = await api.generateSummary({ mock: true });
      if (r.ok) renderSummary(r.data);
      else q('sumout').innerHTML = '<p class="muted small">' + esc(r.error || 'Summary failed.') + '</p>';
    });

    q('exp').addEventListener('click', async () => {
      const r = await api.csvExport();
      showData(r.ok ? 'Exported ' + r.count + ' events to ' + r.file + '.' : r.error);
    });

    await renderMembers();
    await fillMemberSelects();
    await renderToday();
    await renderEvents();
  }

  return {
    week, listMembers, addMember, removeMember, memberName,
    listEvents, addEvent, removeEvent,
    listMeds, addMedication, removeMedication, todayMeds, markTaken,
    recentText, generateSummary, cacheMemberNames, csvExport, render
  };
}
