(function () {
  'use strict';

  const cfg = window.APP_CONFIG || {};
  const app = () => document.getElementById('app');

  // Stop early with a clear message if the Supabase settings were not filled in.
  if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes('YOUR-PROJECT-REF')) {
    app().innerHTML = '<div class="card"><h2>Setup needed</h2><p>Add your Supabase URL and anon key in <b>assets/js/config.js</b>, then reload the page.</p></div>';
    return;
  }

  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  const state = { me: null, pollTimer: null };

  // ---------- Helpers ----------
  const val = (id) => document.getElementById(id).value.trim();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const initials = (name) => String(name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const avatar = (name) => `<span class="avatar">${esc(initials(name))}</span>`;
  const skillsList = (s) => (s ? s.split(',').map(x => x.trim()).filter(Boolean) : []);
  const normalizeSkills = (s) => [...new Set(skillsList(s))].slice(0, 30).join(',');
  const lower = (arr) => arr.map(x => x.toLowerCase());
  // Characters that break the Supabase "or" filter syntax are removed from search text.
  const cleanSearch = (s) => s.replace(/[,()*%]/g, ' ').trim();

  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  // Wraps an event handler so errors show as a toast instead of breaking the page.
  const act = (fn) => async () => {
    try { await fn(); } catch (err) { toast(err.message); }
  };

  // Unwraps a Supabase response and throws a readable error.
  // duplicateMsg is shown when the database reports a unique-constraint clash (code 23505).
  function ok(result, duplicateMsg) {
    if (result.error) {
      if (duplicateMsg && result.error.code === '23505') throw new Error(duplicateMsg);
      throw new Error(result.error.message);
    }
    return result.data;
  }

  // ---------- Current user ----------
  async function loadMe() {
    const { data } = await sb.auth.getUser();
    if (!data || !data.user) {
      state.me = null;
      return null;
    }
    const profile = ok(await sb.from('profiles').select('*').eq('id', data.user.id).single());
    state.me = { ...profile, email: data.user.email, skills_list: skillsList(profile.skills) };
    return state.me;
  }

  // ---------- Router ----------
  const routes = {
    jobs: viewJobs,
    network: viewNetwork,
    messages: viewMessages,
    profile: viewProfile
  };

  async function route() {
    clearInterval(state.pollTimer);
    const parts = location.hash.replace(/^#\//, '').split('/');
    const name = parts[0] || 'jobs';
    const arg = parts[1];

    try { await loadMe(); } catch (e) { state.me = null; toast(e.message); }
    document.getElementById('nav').classList.toggle('hidden', !state.me);

    if (!state.me) return viewAuth();

    document.querySelectorAll('[data-route]').forEach(a => a.classList.toggle('active', a.dataset.route === name));
    try {
      await (routes[name] || viewJobs)(arg);
    } catch (e) {
      toast(e.message);
    }
  }

  document.getElementById('logout').addEventListener('click', async (e) => {
    e.preventDefault();
    await sb.auth.signOut();
    location.hash = '';
    route();
  });

  // ---------- Auth ----------
  function viewAuth() {
    let mode = 'login';
    app().innerHTML = `
      <div class="card auth-card">
        <div class="tabs">
          <button class="tab active" data-mode="login">Log in</button>
          <button class="tab" data-mode="signup">Sign up</button>
        </div>
        <form id="authForm">
          <div id="signupFields" class="hidden">
            <input name="name" placeholder="Full name">
            <select name="role">
              <option value="candidate">Job seeker / Fresher</option>
              <option value="freelancer">Freelancer</option>
              <option value="employer">Employer</option>
            </select>
          </div>
          <input name="email" type="email" placeholder="Email" required>
          <input name="password" type="password" placeholder="Password (min 6 characters)" minlength="6" required>
          <button type="submit" class="btn">Log in</button>
        </form>
        <p class="muted small">New here? Sign up with a candidate account and an employer account to test both sides.</p>
      </div>`;

    const form = document.getElementById('authForm');
    document.querySelectorAll('.tab').forEach(tab => tab.onclick = () => {
      mode = tab.dataset.mode;
      document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
      document.getElementById('signupFields').classList.toggle('hidden', mode === 'login');
      form.querySelector('button[type=submit]').textContent = mode === 'login' ? 'Log in' : 'Create account';
    });

    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      try {
        if (mode === 'login') {
          ok(await sb.auth.signInWithPassword({ email: f.email, password: f.password }));
        } else {
          const name = (f.name || '').trim();
          if (!name) throw new Error('Please enter your name');
          const result = await sb.auth.signUp({
            email: f.email,
            password: f.password,
            options: { data: { name, role: f.role } }
          });
          ok(result);
          if (!result.data.session) {
            toast('Account created. Check your email to confirm, then log in.');
            return;
          }
        }
        location.hash = '#/profile';
        route();
      } catch (err) {
        toast(err.message);
      }
    };
  }

  // ---------- Profile ----------
  function editForm(u) {
    return `
      <div class="card">
        <h2>Edit profile</h2>
        <div class="grid2">
          <input id="pName" placeholder="Full name" value="${esc(u.name)}">
          <input id="pHead" placeholder="Headline" value="${esc(u.headline)}">
          <input id="pLoc" placeholder="Location" value="${esc(u.location)}">
          <input id="pSkills" placeholder="Skills (comma separated, e.g. HTML,CSS,React)" value="${esc(u.skills)}">
        </div>
        <textarea id="pBio" placeholder="About you">${esc(u.bio)}</textarea>
        <label class="check">
          <input type="checkbox" id="pOpen" ${u.open_to_work ? 'checked' : ''}>
          Open to work (shows a badge on my profile)
        </label>
        <button class="btn" id="pSave">Save profile</button>
      </div>`;
  }

  const addExpForm = `
    <input id="eTitle" placeholder="Title (e.g. Intern)">
    <input id="eCompany" placeholder="Company">
    <input id="ePeriod" placeholder="Period (e.g. 2024-2025)">
    <textarea id="eDesc" placeholder="Description"></textarea>
    <button class="btn ghost" id="eAdd">Add experience</button>`;

  async function viewProfile(id) {
    const targetId = id || state.me.id;
    const isMe = targetId === state.me.id;

    const profile = ok(await sb.from('profiles').select('*').eq('id', targetId).single());
    const experience = ok(await sb.from('experiences').select('*').eq('user_id', targetId).order('created_at', { ascending: false }));
    const user = { ...profile, skills_list: skillsList(profile.skills) };

    const expHtml = experience.length
      ? experience.map(x => `
          <div class="exp">
            <div>
              <b>${esc(x.title)}</b> at ${esc(x.company)} <span class="muted">${esc(x.period)}</span>
              <div class="muted">${esc(x.description)}</div>
            </div>
            ${isMe ? `<button class="link-btn danger" data-del-exp="${x.id}">Delete</button>` : ''}
          </div>`).join('')
      : '<p class="muted">No experience added yet.</p>';

    app().innerHTML = `
      <div class="card">
        <div class="person">
          ${avatar(user.name)}
          <div>
            <h2 style="margin:0">${esc(user.name)}
              ${user.is_verified ? '<span class="badge">Verified</span>' : ''}
              ${user.open_to_work ? '<span class="open-badge">Open to work</span>' : ''}
            </h2>
            <div>${esc(user.headline || 'No headline yet')}</div>
            <div class="muted">${esc(user.location)} · ${esc(user.role)}</div>
          </div>
        </div>
      </div>
      ${isMe ? editForm(user) : ''}
      <div class="grid2">
        <div class="card">
          <h2>Skills</h2>
          ${user.skills_list.length
            ? user.skills_list.map(s => `<span class="chip">${esc(s)}</span>`).join('')
            : '<p class="muted">No skills yet.</p>'}
        </div>
        <div class="card">
          <h2>Experience</h2>
          ${expHtml}
          ${isMe ? addExpForm : ''}
        </div>
      </div>
      ${!isMe ? `<div class="card"><button class="btn" data-message="${user.id}">Message</button></div>` : ''}`;

    if (isMe) {
      document.getElementById('pSave').onclick = act(async () => {
        ok(await sb.from('profiles').update({
          name: val('pName') || state.me.name,
          headline: val('pHead'),
          location: val('pLoc'),
          skills: normalizeSkills(val('pSkills')),
          bio: val('pBio'),
          open_to_work: document.getElementById('pOpen').checked
        }).eq('id', state.me.id));
        toast('Profile saved');
        await route();
      });

      document.getElementById('eAdd').onclick = act(async () => {
        const title = val('eTitle'), company = val('eCompany');
        if (!title || !company) throw new Error('Title and company are required');
        ok(await sb.from('experiences').insert({
          user_id: state.me.id, title, company, period: val('ePeriod'), description: val('eDesc')
        }));
        toast('Experience added');
        await route();
      });

      document.querySelectorAll('[data-del-exp]').forEach(b => b.onclick = act(async () => {
        ok(await sb.from('experiences').delete().eq('id', b.dataset.delExp));
        await route();
      }));
    }

    document.querySelectorAll('[data-message]').forEach(b => b.onclick = () => {
      location.hash = '#/messages/' + b.dataset.message;
    });
  }

  // ---------- Jobs ----------
  function postJobForm() {
    return `
      <div class="card">
        <h2>Post a job</h2>
        <div class="grid2">
          <input id="jTitle" placeholder="Job title">
          <input id="jCompany" placeholder="Company">
          <input id="jLocation" placeholder="Location">
          <input id="jSalary" placeholder="Salary (e.g. 3-5 LPA)">
        </div>
        <input id="jSkills" placeholder="Required skills (comma separated, e.g. HTML,CSS,JavaScript)">
        <select id="jType">
          <option>Full-time</option>
          <option>Part-time</option>
          <option>Freelance</option>
          <option>Internship</option>
        </select>
        <textarea id="jDesc" placeholder="Job description"></textarea>
        <button class="btn" id="jPost">Post job</button>
      </div>`;
  }

  // Loads jobs and works out, for the current user: match %, applied, applicant count.
  async function fetchJobs(search, type) {
    let query = sb.from('jobs').select('*').order('created_at', { ascending: false });
    if (type) query = query.eq('job_type', type);
    const s = cleanSearch(search);
    if (s) {
      query = query.or(
        `title.ilike.%${s}%,company.ilike.%${s}%,location.ilike.%${s}%,description.ilike.%${s}%,required_skills.ilike.%${s}%`
      );
    }
    const jobs = ok(await query);
    // RLS returns all applications for my jobs (employer) or only my own (candidate)
    const apps = ok(await sb.from('applications').select('job_id,user_id'));
    const mySkills = lower(state.me.skills_list);

    return jobs.map(j => {
      const required = skillsList(j.required_skills);
      const isMine = j.employer_id === state.me.id;
      let match = null;
      if (!isMine && required.length) {
        const matched = lower(required).filter(s => mySkills.includes(s)).length;
        match = Math.round(matched / required.length * 100);
      }
      return {
        ...j,
        required_skills_list: required,
        is_mine: isMine,
        match_percent: match,
        applied: apps.some(a => a.job_id === j.id && a.user_id === state.me.id),
        applicant_count: apps.filter(a => a.job_id === j.id).length
      };
    });
  }

  function jobCard(j) {
    const matchBadge = j.match_percent !== null ? `<span class="match">${j.match_percent}% match</span>` : '';
    const action = j.is_mine
      ? `<span class="tag">${j.applicant_count} applicant(s)</span>
         <button class="link-btn" data-applicants="${j.id}">View</button>`
      : `${matchBadge}
         <button class="btn" ${j.applied ? 'disabled' : ''} data-apply="${j.id}">${j.applied ? 'Applied' : 'Apply'}</button>`;
    return `
      <div class="card">
        <div class="row">
          <div>
            <b>${esc(j.title)}</b>
            <div class="muted">${esc(j.company)} · ${esc(j.location)} · ${esc(j.job_type)} · ${esc(j.salary)}</div>
          </div>
          <div class="row" style="justify-content:flex-end">${action}</div>
        </div>
        <p>${esc(j.description)}</p>
        <div class="skills-row">${j.required_skills_list.map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div>
        <div id="applicants-${j.id}"></div>
      </div>`;
  }

  function bindJobs() {
    document.querySelectorAll('[data-apply]').forEach(b => b.onclick = act(async () => {
      ok(await sb.from('applications').insert({ job_id: b.dataset.apply, user_id: state.me.id }), 'You already applied to this job');
      toast('Applied!');
      await route();
    }));

    document.querySelectorAll('[data-applicants]').forEach(b => b.onclick = act(async () => {
      const box = document.getElementById('applicants-' + b.dataset.applicants);
      const rows = ok(await sb.from('applications')
        .select('user_id, profiles(name, headline, skills, open_to_work)')
        .eq('job_id', b.dataset.applicants));
      box.innerHTML = rows.length
        ? '<h3>Applicants</h3>' + rows.map(r => `
            <div class="person-row"><b>${esc(r.profiles.name)}</b>
              ${r.profiles.open_to_work ? '<span class="open-badge">Open to work</span>' : ''}
              <div class="muted">${esc(r.profiles.headline)} · ${esc(r.profiles.skills)}</div></div>`).join('')
        : '<p class="muted">No applicants yet.</p>';
    }));
  }

  async function viewJobs() {
    const me = state.me;
    app().innerHTML = `
      ${me.role === 'employer' ? postJobForm() : ''}
      <div class="card filters">
        <input id="jobSearch" placeholder="Search by title, company, location or skill">
        <select id="jobType">
          <option value="">All types</option>
          <option>Full-time</option>
          <option>Part-time</option>
          <option>Freelance</option>
          <option>Internship</option>
        </select>
        <select id="jobSort">
          <option value="match">Best match first</option>
          <option value="new">Newest first</option>
        </select>
      </div>
      <div id="jobList"></div>`;

    if (me.role === 'employer') {
      document.getElementById('jPost').onclick = act(async () => {
        const title = val('jTitle'), company = val('jCompany');
        if (!title || !company) throw new Error('Title and company are required');
        ok(await sb.from('jobs').insert({
          employer_id: me.id,
          title,
          company,
          location: val('jLocation'),
          salary: val('jSalary') || 'Not disclosed',
          required_skills: normalizeSkills(val('jSkills')),
          job_type: document.getElementById('jType').value,
          description: val('jDesc')
        }));
        toast('Job posted');
        await route();
      });
    }

    const search = document.getElementById('jobSearch');
    const type = document.getElementById('jobType');
    const sort = document.getElementById('jobSort');

    const load = act(async () => {
      const jobs = await fetchJobs(search.value, type.value);
      if (sort.value === 'match') {
        jobs.sort((a, b) => (b.match_percent ?? -1) - (a.match_percent ?? -1));
      }
      document.getElementById('jobList').innerHTML = jobs.length
        ? jobs.map(jobCard).join('')
        : '<div class="card muted">No jobs found. Try another skill or filter.</div>';
      bindJobs();
    });

    search.oninput = load;
    type.onchange = load;
    sort.onchange = load;
    await load();
  }

  // ---------- Network ----------
  function personRow(p) {
    let btn = '';
    if (p.status === 'none') btn = `<button class="btn" data-connect="${p.id}">Connect</button>`;
    if (p.status === 'sent') btn = `<button class="btn" disabled>Pending</button>`;
    if (p.status === 'incoming') btn = `<button class="btn" data-accept="${p.id}">Accept</button>`;
    if (p.status === 'accepted') btn = `<button class="btn ghost" data-message="${p.id}">Message</button>`;
    return `
      <div class="row person-row">
        <a class="person" href="#/profile/${p.id}">
          ${avatar(p.name)}
          <div>
            <b>${esc(p.name)}</b>
            <div class="muted">${esc(p.headline)}</div>
            <div class="muted">${esc(p.location)}</div>
          </div>
        </a>
        ${btn}
      </div>`;
  }

  async function viewNetwork() {
    const me = state.me;
    const people = ok(await sb.from('profiles').select('id,name,headline,location,role').neq('id', me.id).order('name'));
    const conns = ok(await sb.from('connections').select('requester_id,addressee_id,status'));

    const statusOf = (pid) => {
      const c = conns.find(c =>
        (c.requester_id === me.id && c.addressee_id === pid) || (c.requester_id === pid && c.addressee_id === me.id));
      if (!c) return 'none';
      if (c.status === 'accepted') return 'accepted';
      return c.requester_id === me.id ? 'sent' : 'incoming';
    };
    const list = people.map(p => ({ ...p, status: statusOf(p.id) }));
    const connected = list.filter(p => p.status === 'accepted').length;

    app().innerHTML = `
      <div class="card">
        <h2>My Network</h2>
        <p class="muted">${connected} connection(s)</p>
        ${list.length ? list.map(personRow).join('') : '<p class="muted">No other users yet. Sign up another account to test.</p>'}
      </div>`;

    document.querySelectorAll('[data-connect]').forEach(b => b.onclick = act(async () => {
      ok(await sb.from('connections').insert({ requester_id: me.id, addressee_id: b.dataset.connect }),
        'Already connected or requested');
      toast('Request sent');
      await route();
    }));

    document.querySelectorAll('[data-accept]').forEach(b => b.onclick = act(async () => {
      ok(await sb.from('connections').update({ status: 'accepted' })
        .eq('requester_id', b.dataset.accept).eq('addressee_id', me.id));
      toast('Connected!');
      await route();
    }));

    document.querySelectorAll('[data-message]').forEach(b => b.onclick = () => {
      location.hash = '#/messages/' + b.dataset.message;
    });
  }

  // ---------- Messages ----------
  function threadQuery(otherId, after) {
    const me = state.me.id;
    return sb.from('messages')
      .select('id,sender_id,body')
      .or(`and(sender_id.eq.${me},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${me})`)
      .gt('id', after)
      .order('id', { ascending: true })
      .limit(200);
  }

  async function viewMessages(withId) {
    const me = state.me;

    if (!withId) {
      const conns = ok(await sb.from('connections').select('requester_id,addressee_id').eq('status', 'accepted'));
      const otherIds = conns.map(c => c.requester_id === me.id ? c.addressee_id : c.requester_id);
      const people = otherIds.length ? ok(await sb.from('profiles').select('id,name').in('id', otherIds)) : [];
      const recent = ok(await sb.from('messages').select('sender_id,receiver_id,body,id')
        .or(`sender_id.eq.${me.id},receiver_id.eq.${me.id}`)
        .order('id', { ascending: false })
        .limit(500));

      const lastBody = (pid) => {
        const m = recent.find(m =>
          (m.sender_id === pid && m.receiver_id === me.id) || (m.sender_id === me.id && m.receiver_id === pid));
        return m ? m.body : '';
      };

      app().innerHTML = `
        <div class="card">
          <h2>Messages</h2>
          ${people.length
            ? people.map(p => `
                <a class="thread" href="#/messages/${p.id}">
                  ${avatar(p.name)}
                  <div><b>${esc(p.name)}</b><div class="muted">${esc(lastBody(p.id) || 'No messages yet')}</div></div>
                </a>`).join('')
            : '<p class="muted">Connect with someone first to start a chat.</p>'}
        </div>`;
      return;
    }

    const other = ok(await sb.from('profiles').select('id,name').eq('id', withId).single());
    const msgs = ok(await threadQuery(withId, 0));

    app().innerHTML = `
      <div class="card">
        <a href="#/messages">← Back</a>
        <h2>${esc(other.name)}</h2>
        <div class="chat" id="chat"></div>
        <form id="sendForm" class="send-row">
          <input id="msgInput" placeholder="Write a message..." autocomplete="off">
          <button class="btn" type="submit">Send</button>
        </form>
      </div>`;

    const chat = document.getElementById('chat');
    let lastId = 0;
    const add = (m) => {
      chat.insertAdjacentHTML('beforeend',
        `<div class="bubble ${m.sender_id === me.id ? 'me' : 'them'}">${esc(m.body)}</div>`);
      chat.scrollTop = chat.scrollHeight;
      lastId = Math.max(lastId, m.id);
    };
    msgs.forEach(add);

    // Check for new messages every 3 seconds while this chat is open.
    // Supabase Realtime can replace this later.
    state.pollTimer = setInterval(async () => {
      try {
        const fresh = ok(await threadQuery(withId, lastId));
        fresh.forEach(add);
      } catch (e) { /* ignore transient errors */ }
    }, 3000);

    document.getElementById('sendForm').onsubmit = async (e) => {
      e.preventDefault();
      const input = document.getElementById('msgInput');
      const body = input.value.trim();
      if (!body) return;
      try {
        const row = ok(await sb.from('messages')
          .insert({ sender_id: me.id, receiver_id: withId, body })
          .select('id,sender_id,body')
          .single());
        input.value = '';
        add(row);
      } catch (err) {
        toast(err.message);
      }
    };
  }

  // ---------- Start ----------
  window.addEventListener('hashchange', route);
  route();
})();
