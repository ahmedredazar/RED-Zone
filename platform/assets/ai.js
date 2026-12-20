/* DEZN AI on Red Zone.
   One composer, one conversation. The model key lives in the Supabase
   function, never here: this page only posts to it and reads the stream. */
(function () {
  var form = document.getElementById('ai-form');
  if (!form) return;

  var FN = 'https://bbvfqbecfpmhcjbazjar.supabase.co/functions/v1/dezn-ai';
  var FN_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJidmZxYmVjZnBtaGNqYmF6amFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2MTExNTgsImV4cCI6MjExMzE4NzE1OH0.ZegzETyOzx6CRB48KWmnFplQpY2GD83RW_4uDufUaHg';

  var stage = document.querySelector('.stage');
  var log = document.getElementById('ai-log');
  var prompts = document.getElementById('ai-prompts');
  var themeBtn = document.getElementById('ai-theme');
  var resetBtn = document.getElementById('ai-reset');
  var input = document.getElementById('ai-input');
  var send = document.getElementById('ai-send');
  var modeBtn = document.getElementById('ai-mode');
  var note = document.getElementById('ai-note');

  var imageMode = false;
  var currentStop = null;

  var pending = [];
  var attachBtn = document.getElementById('ai-attach');
  var fileInput = document.getElementById('ai-file');
  var attached = document.getElementById('ai-attached');

  function shrink(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var max = 1280;
        var scale = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve({ data: c.toDataURL('image/jpeg', 0.72), name: file.name });
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  }

  /* a PDF or DOCX is read as base64 and sent as a document, not shrunk */
  function readDoc(file) {
    return new Promise(function (resolve) {
      if (file.size > 6 * 1024 * 1024) { resolve({ error: 'big', name: file.name }); return; }
      var fr = new FileReader();
      fr.onload = function () {
        resolve({ data: String(fr.result), name: file.name, mime: file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), doc: true });
      };
      fr.onerror = function () { resolve(null); };
      fr.readAsDataURL(file);
    });
  }

  function renderAttached() {
    attached.innerHTML = '';
    if (!pending.length) { attached.hidden = true; return; }
    attached.hidden = false;
    pending.forEach(function (item, idx) {
      var wrap = el('div', 'thumb' + (item.doc ? ' thumb--doc' : ''));
      var img = item.doc ? el('span', 'thumb__name', item.name || 'ملف') : new Image();
      if (!item.doc) { img.src = item.data; img.alt = item.name || ''; }
      var x = el('button', 'thumb__x', '×');
      x.type = 'button';
      x.setAttribute('aria-label', 'شيل الصورة');
      x.addEventListener('click', function () {
        pending.splice(idx, 1);
        renderAttached();
      });
      wrap.appendChild(img);
      wrap.appendChild(x);
      attached.appendChild(wrap);
    });
  }


  /* ---- conversations, projects, search -------------------------------- */

  var DB_KEY = 'rz-eng-db';

  function dbLoad() {
    try {
      var raw = JSON.parse(localStorage.getItem(DB_KEY) || '{}');
      return { projects: raw.projects || [], convs: raw.convs || [], current: raw.current || null };
    } catch (e) { return { projects: [], convs: [], current: null }; }
  }
  function dbSave(db) {
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) {}
  }
  function uid() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  var db = dbLoad();
  if (!db.current && db.convs.length) db.current = db.convs[0].id;

  function currentConv() {
    for (var i = 0; i < db.convs.length; i++) if (db.convs[i].id === db.current) return db.convs[i];
    return null;
  }

  function ensureConv() {
    var c = currentConv();
    if (c) return c;
    var aid = authLoad();
    c = { id: (aid && aid.token && window.crypto && crypto.randomUUID) ? crypto.randomUUID() : uid(), projectId: null, title: '', updatedAt: Date.now(), messages: [] };
    db.convs.unshift(c);
    db.current = c.id;
    dbSave(db);
    renderList();
    return c;
  }

  function remember(role, content, images) {
    var c = ensureConv();
    c.messages.push({ role: role, content: content, images: images || [] });
    c.updatedAt = Date.now();
    if (!c.title && role === 'user') c.title = content.slice(0, 60);
    dbSave(db);
    renderList();
    if (authLoad() && authLoad().token) syncRemote(c);
  }

  function projectName(id) {
    for (var i = 0; i < db.projects.length; i++) if (db.projects[i].id === id) return db.projects[i].name;
    return 'بدون مشروع';
  }

  function renderList() {
    var list = document.getElementById('ai-list');
    if (!list) return;
    var q = (document.getElementById('ai-search') || {}).value || '';
    q = q.trim().toLowerCase();
    list.innerHTML = '';
    /* history is grouped by date: today, yesterday, this week, then older */
    function bucket(ts) {
      var d = new Date(ts || 0);
      var now = new Date();
      var day = 864e5;
      var startOf = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
      var diff = (startOf(now) - startOf(d)) / day;
      if (diff <= 0) return 'النهارده';
      if (diff === 1) return 'إمبارح';
      if (diff < 7) return 'آخر ٧ أيام';
      if (diff < 30) return 'آخر ٣٠ يوم';
      return 'أقدم';
    }
    var order = ['النهارده', 'إمبارح', 'آخر ٧ أيام', 'آخر ٣٠ يوم', 'أقدم'];
    var groups = [{ id: null, name: 'بدون مشروع' }].concat(db.projects);
    if (!db.projects.length) {
      /* no projects yet: the list is a date-grouped history, the way a tool sorts it */
      var mine = db.convs.filter(function (c) {
        if (q) {
          if ((c.title || '').toLowerCase().indexOf(q) >= 0) return true;
          return c.messages.some(function (m) { return (m.content || '').toLowerCase().indexOf(q) >= 0; });
        }
        return true;
      }).sort(function (a, b) { return b.updatedAt - a.updatedAt; });
      if (!mine.length) { list.appendChild(el('p', 'hist__empty', q ? 'مفيش نتايج' : 'لسه مفيش محادثات')); return; }
      order.forEach(function (name) {
        var items = mine.filter(function (c) { return bucket(c.updatedAt) === name; });
        if (!items.length) return;
        list.appendChild(el('div', 'hist__group', name));
        items.forEach(function (c) {
          var row = el('button', 'hist__item' + (c.id === db.current ? ' is-on' : ''), c.title || 'محادثة جديدة');
          row.type = 'button';
          row.title = c.title || '';
          row.addEventListener('click', function () { openConv(c.id); });
          list.appendChild(row);
        });
      });
      return;
    }
    groups.forEach(function (g) {
      var items = db.convs.filter(function (c) {
        if ((c.projectId || null) !== g.id) return false;
        if (!q) return true;
        if ((c.title || '').toLowerCase().indexOf(q) >= 0) return true;
        return c.messages.some(function (m) { return (m.content || '').toLowerCase().indexOf(q) >= 0; });
      });
      if (!items.length) return;
      var head = el('div', 'drawer__group', g.name);
      list.appendChild(head);
      items.sort(function (a, b) { return b.updatedAt - a.updatedAt; }).forEach(function (c) {
        var row = el('button', 'drawer__item' + (c.id === db.current ? ' is-on' : ''), c.title || 'محادثة جديدة');
        row.type = 'button';
        row.addEventListener('click', function () { openConv(c.id); });
        var move = el('span', 'drawer__move', '↗');
        move.title = 'انقل لمشروع';
        move.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var name = prompt('اسم المشروع (فاضي = بدون مشروع)');
          if (name === null) return;
          name = name.trim();
          if (!name) { c.projectId = null; }
          else {
            var pj = db.projects.filter(function (x) { return x.name === name; })[0];
            if (!pj) { pj = { id: uid(), name: name }; db.projects.push(pj); }
            c.projectId = pj.id;
          }
          dbSave(db); renderList();
        });
        row.appendChild(move);
        list.appendChild(row);
      });
    });
    if (!list.children.length) list.appendChild(el('p', 'drawer__empty', q ? 'مفيش نتايج' : 'لسه مفيش محادثات'));
  }

  function replay(conv) {
    log.innerHTML = '';
    if (!conv || !conv.messages.length) {
      stage.classList.remove('is-chat');
      return;
    }
    stage.classList.add('is-chat');
    conv.messages.forEach(function (m) {
      if (m.role === 'user') askTurn(m.content, m.images);
      else {
        var t = turn('answer', T.bot);
        var text = t.querySelector('.turn__text');
        text.appendChild(markdown(m.content));
        answerActs(t, m.content);
      }
    });
    scrollDown();
  }

  function openConv(id) {
    db.current = id;
    dbSave(db);
    replay(currentConv());
    renderList();
    closeDrawer();
  }

  function openDrawer() { var d = document.getElementById('ai-drawer'); if (d) { d.hidden = false; renderList(); tgRefresh(); } }
  function closeDrawer() { var d = document.getElementById('ai-drawer'); if (d) d.hidden = true; }


  /* ---- account: the site's own Supabase auth, quietly ------------------- */

  var AUTH = {
    url: 'https://bbvfqbecfpmhcjbazjar.supabase.co',
    key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJidmZxYmVjZnBtaGNqYmF6amFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2MTExNTgsImV4cCI6MjExMzE4NzE1OH0.ZegzETyOzx6CRB48KWmnFplQpY2GD83RW_4uDufUaHg'
  };

  function authLoad() {
    try { return JSON.parse(localStorage.getItem('rz-eng-auth') || 'null'); } catch (e) { return null; }
  }
  function authSave(v) {
    try { v ? localStorage.setItem('rz-eng-auth', JSON.stringify(v)) : localStorage.removeItem('rz-eng-auth'); } catch (e) {}
    paintAccount();
  }
  function paintAccount() {
    var b = document.getElementById('ai-account');
    if (!b) return;
    var a = authLoad();
    b.textContent = a && a.email ? 'خروج من الحساب' : 'دخول';
    var who = document.getElementById('ai-who');
    if (who) who.textContent = a && a.email ? a.email : (a && a.token ? 'حساب مسجل' : 'زائر');
    b.classList.toggle('is-in', !!(a && a.token));
    b.title = a && a.email ? a.email + ' — اضغط للخروج' : 'دخول بإيميلك';
  }

  /* the magic link comes back as #access_token=…; pick it up and tidy the URL */
  (function catchSession() {
    var h = location.hash || '';
    if (h.indexOf('access_token=') < 0) return;
    var q = {};
    h.replace(/^#/, '').split('&').forEach(function (pair) {
      var kv = pair.split('=');
      q[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
    });
    if (q.access_token) {
      authSave({ token: q.access_token, refresh: q.refresh_token || '', email: '' });
      fetch(AUTH.url + '/auth/v1/user', { headers: { apikey: AUTH.key, Authorization: 'Bearer ' + q.access_token } })
        .then(function (r) { return r.json(); })
        .then(function (u) { if (u && u.email) authSave({ token: q.access_token, refresh: q.refresh_token || '', email: u.email }); })
        .catch(function () {});
      history.replaceState(null, '', location.pathname);
    }
  })();


  /* ---- real accounts: Supabase auth, server-side conversations -------- */

  function sbHeaders(extra) {
    var a = authLoad();
    return Object.assign({
      apikey: AUTH.key,
      Authorization: 'Bearer ' + ((a && a.token) || AUTH.key),
      'Content-Type': 'application/json'
    }, extra || {});
  }

  function authStore(session, email, userId) {
    var rec = session ? {
      token: session.access_token,
      refresh: session.refresh_token,
      email: email || '',
      userId: userId || (session.user && session.user.id) || '',
      exp: Date.now() + (session.expires_in ? session.expires_in * 1000 : 3600000)
    } : null;
    authSave(rec);
  }

  function refreshSession() {
    var a = authLoad();
    if (!a || !a.refresh || !a.exp) return Promise.resolve(a);
    if (Date.now() < a.exp - 60000) return Promise.resolve(a);
    return fetch(AUTH.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: AUTH.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: a.refresh })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.access_token) { authSave(null); return null; }
      authStore(j, a.email, a.userId);
      return authLoad();
    }).catch(function () { return a; });
  }

  function authPanel(open) {
    var box = document.getElementById('ai-auth');
    if (!box) return;
    box.hidden = !open;
    if (open) document.getElementById('auth-email').focus();
  }

  function authMode(mode) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-auth]'), function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-auth') === mode);
    });
    document.getElementById('auth-pass-row').style.display = mode === 'reset' ? 'none' : '';
    document.getElementById('auth-go').textContent = mode === 'signup' ? 'أنشئ الحساب' : mode === 'reset' ? 'ابعت لينك' : 'دخول';
    document.getElementById('ai-auth').setAttribute('data-mode', mode);
    document.getElementById('auth-note').textContent = '';
  }

  function authSubmit() {
    var mode = document.getElementById('ai-auth').getAttribute('data-mode') || 'login';
    var email = (document.getElementById('auth-email').value || '').trim();
    var pass = document.getElementById('auth-pass').value || '';
    var note = document.getElementById('auth-note');
    if (!email || email.indexOf('@') < 0) { note.textContent = 'اكتب إيميل صح'; return; }
    if (mode !== 'reset' && pass.length < 8) { note.textContent = 'الباسورد لازم 8 حروف على الأقل'; return; }
    note.textContent = '…';
    var url = AUTH.url + (mode === 'signup' ? '/auth/v1/signup'
      : mode === 'reset' ? '/auth/v1/recover'
      : '/auth/v1/token?grant_type=password');
    fetch(url, {
      method: 'POST', headers: { apikey: AUTH.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(mode === 'reset' ? { email: email } : { email: email, password: pass })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) {
          note.textContent = (res.j && (res.j.msg || res.j.error_description || res.j.message)) || 'حصلت مشكلة، جرب تاني';
          return;
        }
        if (mode === 'reset') { note.textContent = 'بعتنالك لينك تغيير الباسورد على إيميلك'; return; }
        if (res.j && res.j.access_token) {
          authStore(res.j, email, res.j.user && res.j.user.id);
          authPanel(false);
          loadServerConversations();
        } else {
          note.textContent = 'تمام، افتح إيميلك وأكد الحساب بعدين ادخل.';
        }
      }).catch(function () { note.textContent = 'النت قطع، جرب تاني'; });
  }

  /* conversations that live on the server, for a signed-in visitor */
  function loadServerConversations() {
    var a = authLoad();
    if (!a || !a.token) return;
    fetch(AUTH.url + '/rest/v1/dezn_conversations?select=id,title,project_id,updated_at&order=updated_at.desc&limit=50', { headers: sbHeaders() })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        if (!Array.isArray(rows) || !rows.length) return;
        db.convs = rows.map(function (r) {
          return { id: r.id, projectId: r.project_id, title: r.title, updatedAt: new Date(r.updated_at).getTime(), messages: [], remote: true };
        });
        db.current = db.convs[0].id;
        dbSave(db);
        renderList();
        loadServerMessages(db.current);
      }).catch(function () {});
  }

  function loadServerMessages(id) {
    fetch(AUTH.url + '/rest/v1/dezn_messages?conversation_id=eq.' + id + '&select=role,content,created_at&order=id.asc&limit=200', { headers: sbHeaders() })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        var c = currentConv();
        if (!c || !Array.isArray(rows)) return;
        c.messages = rows.map(function (m) { return { role: m.role, content: m.content }; });
        c.synced = c.messages.length;
        replay(c);
      }).catch(function () {});
  }

  /* only what the server has not seen yet: a turn calls this twice (question,
     then answer) and a repeat would duplicate the pair in the shared thread */
  function syncRemote(conv) {
    var a = authLoad();
    if (!a || !a.token || !conv) return;
    if (conv.syncing) { conv.dirty = true; return; }
    var start = conv.synced || 0;
    var pending = conv.messages.slice(start);
    if (!pending.length) return;
    conv.syncing = true;
    fetch(AUTH.url + '/rest/v1/dezn_conversations', {
      method: 'POST',
      headers: sbHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
      body: JSON.stringify([{ id: conv.id, owner: a.userId, title: conv.title || 'محادثة جديدة', project_id: conv.projectId || null, updated_at: new Date().toISOString() }])
    }).then(function () {
      return fetch(AUTH.url + '/rest/v1/dezn_messages', {
        method: 'POST',
        headers: sbHeaders({ Prefer: 'return=minimal' }),
        body: JSON.stringify(pending.map(function (m) {
          return { conversation_id: conv.id, role: m.role, content: m.content };
        }))
      });
    }).then(function () {
      conv.synced = start + pending.length;
      conv.syncing = false;
      dbSave(db);
      if (conv.dirty) { conv.dirty = false; syncRemote(conv); }
    }).catch(function () { conv.syncing = false; });
  }

  function setImageMode(v) {
    imageMode = !!v;
    if (modeBtn) modeBtn.setAttribute('aria-pressed', imageMode ? 'true' : 'false');
    if (input) input.placeholder = imageMode ? T.placeholderImage : T.placeholder;
  }
  var busy = false;
  var history = [];
  try { history = JSON.parse(sessionStorage.getItem('rz-ai-history') || '[]'); } catch (e) { history = []; }

  function saveHistory() {
    try { sessionStorage.setItem('rz-ai-history', JSON.stringify(history.slice(-12))); } catch (e) {}
  }

  var T = {
    sourcesHead: 'المصادر اللي اتقرت',
    picsHead: 'صور من ويكيميديا كومنز',
    picsNote: 'صور بحقوق حرة من ويكيميديا كومنز، مش من عملي.',
    picFallback: 'صورة',
    fileCta: 'نزّل الملف',
    fileNote: 'لينك صالح ٧ أيام.',
    you: 'سؤالك',
    bot: 'DEZN',
    placeholder: 'اكتب أي حاجة…',
    placeholderImage: 'اوصف الصورة اللي عايزها…',
    left: function (n, cap) { return 'فاضل لك ' + n + ' من ' + cap + ' النهارده'; },
    usedUp: 'وصلت لحد الاستخدام بتاعك النهارده. بكره يرجع تاني.',
    siteUp: 'خلص رصيد النهارده على الموقع كله، بيتجدد بكره.',
    net: 'النت قطع. جرب تاني.',
    finishing: 'بكمّل الرد…',
    partial: 'الرد وصل ناقص — ابعت «كمّل» وأنا أكمل من مكانه.',
    drawing: 'بجهز الصورة…',
    imageCap: 'صورة مولّدة',
    askPicture: 'أعملك صورة لده؟',
    yes: 'أيوه، اعملها',
    no: 'لأ، خليها كلام',
    copy: 'انسخ الرد',
    copied: 'اتنسخ',
    again: 'أعد الصياغة',
    edit: 'تعديل',
    export: 'نزّل الرد',
    good: 'رد مفيد',
    bad: 'رد مش مفيد',
    morePrompt: 'كمّل على اللي قلته',
    step2: 'برسم الفكرة',
    step3: 'بظبط التفاصيل والنور',
    imageAlt: 'صورة مولّدة على DEZN',
    reading: 'ببص على الصورة…',
    stop: 'إيقاف',
    attach: 'ارفاق',
    deadLink: 'اللينك ده مش راجع',
    linkNote: 'اللينكات المشطوبة مش متأكد منها — اتأكد قبل ما تعتمد عليها.',
    imageFail: 'الصورة ماجاتش. جرب تاني.',
    download: 'افتح بالحجم الكامل',
    prompt: 'صورة',
    keyless: 'الصورة دي من خدمة مجانية بدون مفتاح، عشان كده عليها علامة صغيرة.'
  };

  /* ---- small helpers ------------------------------------------------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function visitor() {
    var k = 'rz-ai-id', v = null;
    try { v = localStorage.getItem(k); } catch (e) {}
    if (!v) {
      v = 'v-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : String(Date.now()) + Math.random().toString(16).slice(2));
      try { localStorage.setItem(k, v); } catch (e) {}
    }
    return v.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  }

  function scrollDown() {
    var last = log.lastElementChild;
    if (last && last.scrollIntoView) last.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }

  /* ---- markdown -------------------------------------------------------
     Escaped first, so nothing the model writes can become markup, then the
     few forms it actually uses are turned into elements. Code always runs
     left to right, even inside an RTL page. */

  /* a token the model wrapped in backticks is only kept as code when it
     really is code; a file name, a path or a link inside Arabic prose is
     unwrapped and reads as ordinary words */
  function mathHtml(tex, display) {
    tex = tex.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    if (window.katex) {
      try { return window.katex.renderToString(tex, { displayMode: !!display, throwOnError: false, output: 'html' }); } catch (e) {}
    }
    return '<span class="eq-inline" dir="ltr">' + tex + '</span>';
  }

  function inline(text) {
    /* anything the block parser could not turn into an element must not print as
       markup: hashes, pipe edges and stray table rules are stripped here */
    text = text
      .replace(/^[ \t]*#{1,6}[ \t]*/gm, '')
      .replace(/^[ \t]*\|[ \t]*/gm, '')
      .replace(/[ \t]*\|[ \t]*$/gm, '')
      .replace(/^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*\|?[ \t]*$/gm, '');
    return text
      .replace(/`([^`]+)`/g, function (m, body) {
        var t = body.trim();
        if (/^https?:\/\//i.test(t) || /\.[a-z]{2,5}(\?|#|$)/i.test(t) || /^[\w-]+\.[a-z]{2,5}$/i.test(t)) {
          return t.replace(/^https?:\/\//i, '');
        }
        if (/^[\w\s.,:;!?()\-]+$/.test(t) && !/[=<>{};]/.test(t)) return t;
        return '<code dir="ltr">' + t + '</code>';
      })
      .replace(/\\\(([\s\S]+?)\\\)/g, function (m, body) { return mathHtml(body, false); })
      /* display maths that landed inside a sentence still renders, inline */
      .replace(/\$\$([\s\S]{1,300}?)\$\$/g, function (m, body) { return mathHtml(body.trim(), false); })
      /* a bare dollar in Arabic prose is a dollar: only pairs with no space inside and
         something maths-looking between them become formulas */
      .replace(/\$(?!\s)([^$\n]{1,120}?)(?<!\s)\$/g, function (m, body) {
        if (!/[\\^_=+\/0-9a-zA-Z]/.test(body)) return m;
        return mathHtml(body, false);
      })
      /* LaTeX the model forgot to wrap in dollars: keep it readable instead of
         showing \cdot and \frac to a visitor */
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
      .replace(/\\text\{([^{}]+)\}/g, '$1')
      .replace(/\\cdot/g, '·').replace(/\\times/g, '×').replace(/\\approx/g, '≈')
      .replace(/\\lambda/g, 'λ').replace(/\\mu/g, 'μ').replace(/\\rho/g, 'ρ')
      .replace(/\^\{?2\}?/g, '²').replace(/\^\{?3\}?/g, '³')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/[{}]/g, '')
      .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/([^\s<)]+))/g, function (m, pre, url, host) {
        var label = host.replace(/^www\./, '').split('/')[0];
        return pre + '<a href="' + url + '" target="_blank" rel="noopener">' + label + '</a>';
      });
  }

  function markdown(src) {
    var esc = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    /* a heading or a rule glued to the end of a table is still a heading or a rule:
       give each one its own block, and drop bare --- separators */
    esc = esc.replace(/(^|\n)[ \t\u200e\u200f]*(#{1,6}\s)/g, '\n\n$2');
    /* a table glued to a list or a paragraph is still a table: put a blank line
       before the first row and after the last one */
    esc = esc.replace(/\n(?=[ \t]*\|[^\n]*\|[ \t]*(?:\n|$))/g, '\n\n');
    esc = esc.replace(/([ \t]*\|[^\n]*\|[ \t]*)\n(?![ \t]*\|)/g, '$1\n\n');
    esc = esc.replace(/\n{3,}/g, '\n\n');
    esc = esc.replace(/\n[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*(?=\n|$)/g, '\n\n');

    /* tables are lifted out line by line before anything is split into blocks, so
       a table with blank lines around it, a missing edge pipe, or a row glued to a
       sentence still becomes a real table */
    var tables = [];
    (function () {
      var src = esc.split('\n');
      var kept = [];
      for (var i = 0; i < src.length; i++) {
        var l = src[i];
        if ((l.match(/\|/g) || []).length >= 2) {
          var run = [];
          while (i < src.length) {
            if ((src[i].match(/\|/g) || []).length >= 2) { run.push(src[i]); i++; continue; }
            /* a blank line between rows is still the same table */
            if (!src[i].trim() && run.length && i + 1 < src.length && (src[i + 1].match(/\|/g) || []).length >= 2) { i++; continue; }
            break;
          }
          i--;
          var rows = run
            .filter(function (x) { return !/^\s*[\s|:\-]+$/.test(x); })
            .map(function (x) {
              return x.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map(function (c) { return c.trim(); });
            });
          if (rows.length > 1) { tables.push(rows); kept.push('\u0001T' + (tables.length - 1) + '\u0001'); continue; }
          kept = kept.concat(run);
          continue;
        }
        kept.push(l);
      }
      esc = kept.join('\n');
    })();

    function buildTable(rows) {
      var table = el('table', 'md-table');
      rows.forEach(function (row, ri) {
        var tr = el('tr');
        row.forEach(function (cell) {
          var c = el(ri === 0 ? 'th' : 'td');
          c.innerHTML = inline(String(cell || ''));
          tr.appendChild(c);
        });
        table.appendChild(tr);
      });
      var wrap = el('div', 'md-table-wrap');
      wrap.appendChild(table);
      return wrap;
    }

    var frag = document.createDocumentFragment();
    esc.split(/\n{2,}/).forEach(function (block) {
      var tok = block.trim().match(/^\u0001T(\d+)\u0001$/);
      if (tok && tables[Number(tok[1])]) { frag.appendChild(buildTable(tables[Number(tok[1])])); return; }
      var fence = block.match(/^```([a-z]*)\n([\s\S]*?)\n?```$/);
      if (fence) {
        var pre = el('pre');
        var code = el('code');
        if (fence[1]) code.className = 'lang-' + fence[1];
        code.setAttribute('dir', 'ltr');
        code.textContent = fence[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
        pre.appendChild(code);
        frag.appendChild(pre);
        return;
      }
      var h = block.replace(/^[\s\u200e\u200f]+/, '').match(/^(#{1,4})\s+(.*)$/);
      if (h && h[1].length === 1) h = null;
      if (h) {
        var head = el(h[1].length === 2 ? 'h3' : 'h4');
        head.innerHTML = inline(h[2]);
        frag.appendChild(head);
        return;
      }
      if (/^&gt;\s?/.test(block)) {
        var q = el('blockquote');
        q.innerHTML = inline(block.replace(/^&gt;\s?/gm, '').replace(/\n/g, '<br>'));
        frag.appendChild(q);
        return;
      }
      var disp = block.match(/^\s*\$\$([\s\S]*?)\$\$\s*$/) || block.match(/^\s*\\\[([\s\S]*?)\\\]\s*$/);
      if (disp) {
        var eqBox = el('div', 'eq-block');
        eqBox.innerHTML = mathHtml(disp[1].trim(), true);
        frag.appendChild(eqBox);
        return;
      }

      /* leftovers of LaTeX-style maths: show them as clean centred equations */
      var eq = block.match(/^\s*(?:\\\[|\$\$)\s*([\s\S]*?)\s*(?:\\\]|\$\$)\s*$/);
      if (eq) {
        var box = el('div', 'eq');
        box.setAttribute('dir', 'ltr');
        box.textContent = eq[1].replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)').replace(/\\text\{([^{}]+)\}/g, '$1').replace(/\\times/g, '×').replace(/\\cdot/g, '·').replace(/[{}]/g, '').replace(/\^\{?2\}?/g, '²').replace(/\^\{?3\}?/g, '³').replace(/\\/g, '');
        frag.appendChild(box);
        return;
      }
      var lines = block.split('\n');
      var ordered = lines.every(function (l) { return /^\s*\d+[.)]\s+/.test(l); });
      var bulleted = lines.every(function (l) { return /^\s*[-*•]\s+/.test(l); });
      if (ordered || bulleted) {
        var list = el(ordered ? 'ol' : 'ul');
        lines.forEach(function (l) {
          if (!l.trim()) return;
          var li = el('li');
          li.innerHTML = inline(l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''));
          list.appendChild(li);
        });
        frag.appendChild(list);
        return;
      }
      /* a pipe table becomes a real table, whether or not the model put a pipe
         at the start and end of every row */
      var piped = lines.filter(function (l) { return (l.match(/\|/g) || []).length >= 2; });
      if (piped.length >= 2 && piped.length >= lines.filter(function (l) { return l.trim(); }).length - 1) {
        var rows = lines.filter(function (l) {
          return (l.match(/\|/g) || []).length >= 2 && !/^\s*[\s|:\-]+$/.test(l);
        });
        if (rows.length > 1) {
          var table = el('table', 'md-table');
          rows.forEach(function (row, ri) {
            var tr = el('tr');
            row.replace(/^\s*\||\|\s*$/g, '').split('|').forEach(function (cell) {
              var c = el(ri === 0 ? 'th' : 'td');
              c.innerHTML = inline(cell.trim());
              tr.appendChild(c);
            });
            table.appendChild(tr);
          });
          var wrap = el('div', 'md-table-wrap');
          wrap.appendChild(table);
          frag.appendChild(wrap);
          return;
        }
      }

      /* a block that mixes a lead line with list lines: split it into runs */
      var runs = [];
      lines.forEach(function (l) {
        var kind = /^\s*[-*•]\s+/.test(l) ? 'ul' : /^\s*\d+[.)]\s+/.test(l) ? 'ol' : 'p';
        var last = runs[runs.length - 1];
        if (last && last.kind === kind) last.lines.push(l);
        else runs.push({ kind: kind, lines: [l] });
      });
      runs.forEach(function (run) {
        if (run.kind === 'p') {
          var body = run.lines.join('\n').trim();
          if (!body) return;
          /* a line that is only bold type is a section head, not a paragraph */
          var only = body.match(/^\*\*([^*]{2,60})\*\*\s*:?$/);
          if (only) {
            var hd = el('h3');
            hd.innerHTML = inline(only[1]);
            frag.appendChild(hd);
            return;
          }
          var p = el('p');
          p.innerHTML = inline(body).replace(/\n/g, '<br>');
          frag.appendChild(p);
          return;
        }
        var list = el(run.kind);
        run.lines.forEach(function (l) {
          if (!l.trim()) return;
          var li = el('li');
          li.innerHTML = inline(l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''));
          list.appendChild(li);
        });
        frag.appendChild(list);
      });
    });
    return frag;
  }

  /* ---- turns --------------------------------------------------------- */

  function turn(kind, who) {
    var t = el('div', 'turn turn--' + kind);
    t.appendChild(el('span', 'turn__who', who || ''));
    var text = el('div', 'turn__text');
    t.appendChild(text);
    log.appendChild(t);
    scrollDown();
    return t;
  }

  function editPrompt(turnEl) {
    var body = turnEl.querySelector('.turn__text');
    var q = body ? body.innerText.trim() : '';
    if (!q) return;
    var node = turnEl.nextElementSibling;
    while (node) { var next = node.nextElementSibling; node.remove(); node = next; }
    turnEl.remove();
    /* the edited question and everything after it leave the thread, so the new
       send does not stack a second copy on top of the old context */
    for (var i = history.length - 1; i >= 0; i--) {
      if (history[i].role === 'user' && history[i].content === q) { history = history.slice(0, i); break; }
    }
    saveHistory();
    input.value = q;
    grow();
    input.focus();
  }

  function askTurn(q, shots, docs) {
    var t0 = turn('ask', T.you);
    var text = t0.querySelector('.turn__text');
    var ed = el('button', 'turn__edit', T.edit);
    ed.type = 'button';
    ed.addEventListener('click', function () { editPrompt(t0); });
    t0.appendChild(ed);
    if (q) text.appendChild(el('p', null, q));
    if (docs && docs.length) {
      var dl = el('div', 'turn__docs');
      docs.forEach(function (d) { dl.appendChild(el('span', 'turn__doc', d.name)); });
      text.appendChild(dl);
    }
    if (shots && shots.length) {
      var strip = el('div', 'turn__shots');
      shots.forEach(function (src) {
        var img = new Image();
        img.src = src;
        img.alt = '';
        img.addEventListener('click', function () { lightbox(src); });
        strip.appendChild(img);
      });
      text.appendChild(strip);
    }
  }

  function waitTurn() {
    var t = turn('answer', T.bot);
    var dots = el('span', 'dots');
    dots.appendChild(el('i')); dots.appendChild(el('i')); dots.appendChild(el('i'));
    t.querySelector('.turn__text').appendChild(dots);
    return t;
  }

  function pictureTurn(label) {
    var t = turn('answer', T.bot);
    var text = t.querySelector('.turn__text');
    var fig = el('figure', 'plate plate--working');
    var frame = el('div', 'plate__frame');
    frame.appendChild(el('span', 'plate__shimmer'));
    fig.appendChild(frame);
    var cap = el('figcaption', 'plate__steps');
    var step = el('span', null, label);
    cap.appendChild(step);
    fig.appendChild(cap);
    text.appendChild(fig);
    var steps = [label, T.step2, T.step3];
    var i = 0;
    var timer = setInterval(function () {
      i = Math.min(i + 1, steps.length - 1);
      step.classList.remove('is-in');
      void step.offsetWidth;
      step.textContent = steps[i];
      step.classList.add('is-in');
      if (i >= steps.length - 1) clearInterval(timer);
    }, 2600);
    t.__stopSteps = function () { clearInterval(timer); };
    scrollDown();
    return t;
  }

  function lightbox(src, prompt) {
    var box = el('div', 'lightbox');
    var img = new Image();
    img.src = src;
    img.alt = prompt || '';
    var close = el('button', 'lightbox__close', 'إغلاق');
    box.appendChild(img);
    box.appendChild(close);
    function shut() {
      if (box.parentNode) box.parentNode.removeChild(box);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    }
    function onKey(e) { if (e.key === 'Escape') shut(); }
    box.addEventListener('click', function (e) { if (e.target === box || e.target === close) shut(); });
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    document.body.appendChild(box);
  }

  function confirmTurn(q) {
    var t = turn('answer', T.bot);
    var text = t.querySelector('.turn__text');
    text.appendChild(el('p', null, T.askPicture));
    var row = el('div', 'confirm');
    var yes = el('button', 'confirm__yes', T.yes);
    var no = el('button', 'confirm__no', T.no);
    row.appendChild(yes);
    row.appendChild(no);
    text.appendChild(row);
    yes.addEventListener('click', function () {
      if (t.parentNode) t.parentNode.removeChild(t);
      busy = false;
      ask(q, true);
    });
    no.addEventListener('click', function () {
      if (t.parentNode) t.parentNode.removeChild(t);
      busy = false;
      ask(q, true);
    });
    scrollDown();
  }

  function answerActs(t, text) {
    var row = el('div', 'turn__acts');
    var copy = el('button', 'act', T.copy);
    copy.type = 'button';
    copy.addEventListener('click', function () {
      var done = function () {
        copy.textContent = T.copied;
        setTimeout(function () { copy.textContent = T.copy; }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
    });
    var redo = el('button', 'act', 'أعد الرد');
    redo.type = 'button';
    redo.addEventListener('click', function () { regenerate(t); });
    var again = el('button', 'act', T.again);
    again.type = 'button';
    again.addEventListener('click', function () {
      var q = '';
      var prev = t.previousElementSibling;
      while (prev && !q) {
        if (prev.classList.contains('turn--ask')) q = prev.querySelector('.turn__text').innerText;
        prev = prev.previousElementSibling;
      }
      if (q) ask(q);
    });
    var exp = el('button', 'act', T.export);
    exp.type = 'button';
    exp.addEventListener('click', function () {
      var blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'dezn-answer.md';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
    row.appendChild(exp);
    var up = el('button', 'act act--icon', '👍');
    var down = el('button', 'act act--icon', '👎');
    up.type = 'button'; down.type = 'button';
    up.title = T.good; down.title = T.bad;
    up.addEventListener('click', function () { up.classList.toggle('is-on'); down.classList.remove('is-on'); });
    down.addEventListener('click', function () { down.classList.toggle('is-on'); up.classList.remove('is-on'); });
    row.appendChild(copy);
    row.appendChild(redo);
    row.appendChild(again);
    row.appendChild(up);
    row.appendChild(down);
    t.appendChild(row);
    return row;
  }


  /* ---- the curriculum library ------------------------------------------
     Grades and paths come from the ministry's 2026/2027 baccalaureate plan;
     lesson order follows the student books. The library itself is served by
     the same function, so the page and the bot read one copy. */
  var curData = null, curStack = [];
  var curEl = document.getElementById('cur');
  var curList = document.getElementById('cur-list');
  var curCrumb = document.getElementById('cur-crumb');
  var curSrc = document.getElementById('cur-src');

  function curOpen() {
    if (!curEl) return;
    curEl.hidden = false;
    document.body.classList.add('cur-open');
    if (curData) curRender(); else curLoad();
  }
  function curClose() {
    if (!curEl) return;
    curEl.hidden = true;
    document.body.classList.remove('cur-open');
  }
  function curLoad() {
    curCrumb.textContent = 'مكتبة المنهج';
    curList.innerHTML = '<p class="cur__wait">بجيب المنهج…</p>';
    var a = authLoad() || {};
    fetch(FN, {
      method: 'POST',
      headers: { apikey: FN_KEY, Authorization: 'Bearer ' + (a.token || FN_KEY), 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'curriculum' })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.grades) throw new Error('empty');
      curData = d;
      curSrc.textContent = d.source || '';
      curRender();
    }).catch(function () {
      curList.innerHTML = '<p class="cur__wait">المنهج مش راضي يحمّل دلوقتي. جرب تاني.</p>';
    });
  }
  function curRow(title, sub, onClick) {
    var b = el('button', 'cur__row');
    b.type = 'button';
    var t = el('span', 'cur__row-t', title);
    b.appendChild(t);
    if (sub) b.appendChild(el('span', 'cur__row-s', sub));
    b.appendChild(el('span', 'cur__row-a', '‹'));
    b.addEventListener('click', onClick);
    return b;
  }
  function curRender() {
    if (!curData) return;
    var lvl = curStack.length;
    curList.innerHTML = '';
    if (!lvl) {
      curCrumb.textContent = 'مكتبة المنهج';
      curData.grades.forEach(function (g) {
        curList.appendChild(curRow(g.name, g.system, function () { curStack.push({ type: 'grade', g: g }); curRender(); }));
      });
      return;
    }
    var top = curStack[lvl - 1];
    if (top.type === 'grade') {
      curCrumb.textContent = top.g.name;
      if (top.g.paths.length === 1) {
        curStack.push({ type: 'path', g: top.g, p: top.g.paths[0] });
        return curRender();
      }
      top.g.paths.forEach(function (p) {
        curList.appendChild(curRow(p.name, p.subjects.length + ' مواد', function () { curStack.push({ type: 'path', g: top.g, p: p }); curRender(); }));
      });
      return;
    }
    if (top.type === 'path') {
      curCrumb.textContent = top.p.name;
      top.p.subjects.forEach(function (s) {
        var sub = s.lessons.length ? s.lessons.length + ' درس' : 'المنهج بيتضاف';
        curList.appendChild(curRow(s.name, sub, function () {
          if (!s.lessons.length) { noteTurn('منهج ' + s.name + ' لسه بيتضاف — قول لي الدرس اللي محتاجه وأنا أشرحه.'); curClose(); return; }
          curStack.push({ type: 'subject', s: s }); curRender();
        }));
      });
      return;
    }
    if (top.type === 'subject') {
      curCrumb.textContent = top.s.name;
      top.s.lessons.forEach(function (title, i) {
        curList.appendChild(curRow(title, '', function () { curStack.push({ type: 'lesson', s: top.s, i: i, t: title }); curRender(); }));
      });
      return;
    }
    if (top.type === 'lesson') {
      curCrumb.textContent = top.t;
      var acts = [
        ['اشرح الدرس', 'explain'],
        ['لخّصه', 'summary'],
        ['اختبرني', 'quiz'],
        ['بطاقات مراجعة', 'flashcards']
      ];
      var box = el('div', 'cur__acts');
      acts.forEach(function (a) {
        var b = el('button', 'cur__act', a[0]);
        b.type = 'button';
        b.addEventListener('click', function () { curStudy(top.s.id, top.i, a[1], top.t); });
        box.appendChild(b);
      });
      curList.appendChild(box);
      curList.appendChild(el('p', 'cur__hint', 'الشرح بيتكتب في المحادثة تحت، وتقدر تسأل عليه بعد كده عادي.'));
    }
  }
  function curStudy(subjectId, lessonIndex, action, title) {
    curClose();
    stage.classList.add('is-chat');
    var wait = turn('answer', T.bot);
    var textEl = wait.querySelector('.turn__text');
    textEl.innerHTML = '';
    textEl.appendChild(el('span', 'reading', 'بجهّز ' + title + '…'));
    var a = authLoad() || {};
    fetch(FN, {
      method: 'POST',
      headers: { apikey: FN_KEY, Authorization: 'Bearer ' + (a.token || FN_KEY), 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'study', study: { subjectId: subjectId, lessonIndex: lessonIndex, action: action }, name: (userNameGet() || ((authLoad() || {}).name || '')), lang: 'ar' })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || d.error) {
        if (wait.parentNode) wait.parentNode.removeChild(wait);
        noteTurn((d && d.message) || T.net);
        return;
      }
      textEl.innerHTML = '';
      textEl.appendChild(markdown(d.text));
      answerActs(wait, d.text);
      scrollDown();
    }).catch(function () {
      if (wait.parentNode) wait.parentNode.removeChild(wait);
      noteTurn(T.net);
    });
  }
  (function () {
    var openBtn = document.getElementById('cur-open');
    var backBtn = document.getElementById('cur-back');
    var xBtn = document.getElementById('cur-x');
    if (openBtn) openBtn.addEventListener('click', curOpen);
    if (xBtn) xBtn.addEventListener('click', curClose);
    if (backBtn) backBtn.addEventListener('click', function () {
      if (curStack.length) { curStack.pop(); curRender(); } else curClose();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && curEl && !curEl.hidden) curClose(); });
  })();


  /* ---- settings and projects -------------------------------------------- */
  var NAME_KEY = 'rz-eng-name';
  function userNameGet() { try { return localStorage.getItem(NAME_KEY) || ''; } catch (e) { return ''; } }
  function userNameSet(v) { try { localStorage.setItem(NAME_KEY, v); } catch (e) {} }

  function sheetOpen(id) {
    var s = document.getElementById(id);
    if (!s) return;
    s.hidden = false;
  }
  function sheetClose(id) {
    var s = document.getElementById(id);
    if (s) s.hidden = true;
  }
  function field(label, node) {
    var box = el('label', 'set__field');
    box.appendChild(el('span', 'set__label', label));
    box.appendChild(node);
    return box;
  }
  function openSettings() {
    var body = document.getElementById('set-body');
    if (!body) return;
    body.innerHTML = '';

    var nameInput = document.createElement('input');
    nameInput.className = 'set__input';
    nameInput.type = 'text';
    nameInput.value = userNameGet();
    nameInput.placeholder = 'اسمك';
    nameInput.addEventListener('change', function () {
      userNameSet(nameInput.value.trim().slice(0, 24));
      setNote(userNameGet() ? 'تمام يا ' + userNameGet() + '، هندهلك باسمك.' : 'تمام، مش هندهلك باسم.', false);
    });
    body.appendChild(field('الاسم اللي المساعد يناديك بيه', nameInput));

    var themeRow = el('div', 'set__row');
    [['نهاري', false], ['ليلي', true]].forEach(function (t) {
      var b = el('button', 'set__chip', t[0]);
      b.type = 'button';
      b.addEventListener('click', function () {
        var night = document.getElementById('stage').getAttribute('data-surface') === 'night';
        if (night !== t[1]) document.getElementById('ai-theme').click();
      });
      themeRow.appendChild(b);
    });
    body.appendChild(field('المظهر', themeRow));

    var depth = document.createElement('select');
    depth.className = 'set__input';
    [['fast', 'سريع — ردود قصيرة على طول'], ['deep', 'متوازن — يأخد وقته في التفكير']].forEach(function (o) {
      var op = document.createElement('option');
      op.value = o[0]; op.textContent = o[1];
      depth.appendChild(op);
    });
    var curDepth = document.getElementById('ai-depth');
    if (curDepth) depth.value = curDepth.value;
    depth.addEventListener('change', function () { if (curDepth) curDepth.value = depth.value; });
    body.appendChild(field('نوع الإجابة الافتراضي', depth));

    body.appendChild(el('div', 'set__group', 'بياناتك'));
    var expBtn = el('button', 'cur__row', 'نزّل كل محادثاتك');
    expBtn.type = 'button';
    expBtn.addEventListener('click', function () {
      var blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), conversations: db.convs, projects: db.projects }, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'dezn-conversations.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
    body.appendChild(expBtn);

    var clr = el('button', 'cur__row', 'امسح المحادثات من الجهاز');
    clr.type = 'button';
    clr.addEventListener('click', function () {
      if (!confirm('هتمسح المحادثات المحفوظة على المتصفح ده. متأكد؟')) return;
      db.convs = []; db.current = null; dbSave(db);
      log.innerHTML = ''; stage.classList.remove('is-chat'); renderList();
      setNote('اتمسحت المحادثات من الجهاز.', false);
      sheetClose('set');
    });
    body.appendChild(clr);

    body.appendChild(el('div', 'set__group', 'الخصوصية'));
    body.appendChild(el('p', 'set__note', 'المحادثات بتتحفظ في المتصفح ده، ولو سجلت دخول بتتحفظ في حسابك كمان. الردود بتتولد عن طريق مزودين ذكاء اصطناعي خارجيين، فمتبعتش بيانات شخصية أو حساسة. اللي تكتبه في بوت تيليجرام بيوصل لتيليجرام الأول، وبيتحفظ عندنا كسجل للمحادثة.'));

    sheetOpen('set');
  }

  function openProjects() {
    var body = document.getElementById('prj-body');
    if (!body) return;
    body.innerHTML = '';

    var row = el('div', 'set__row');
    var inp = document.createElement('input');
    inp.className = 'set__input';
    inp.type = 'text';
    inp.placeholder = 'اسم المشروع الجديد';
    row.appendChild(inp);
    var add = el('button', 'cur__act', 'أضف');
    add.type = 'button';
    add.style.flex = '0 0 auto';
    add.addEventListener('click', function () {
      var v = inp.value.trim();
      if (!v) return;
      if (db.projects.some(function (p) { return p.name === v; })) { setNote('فيه مشروع بالاسم ده.', false); return; }
      db.projects.push({ id: uid(), name: v });
      dbSave(db); renderList(); openProjects();
    });
    row.appendChild(add);
    body.appendChild(row);

    var loose = db.convs.filter(function (c) { return !c.projectId; }).length;
    if (!db.projects.length) {
      body.appendChild(el('p', 'set__note', 'لسه مفيش مشاريع. اعمل واحد وابدأ لمّ محادثاتك فيه — مثلًا «مشروع التخرج» أو «كود البناء».'));
      return;
    }
    db.projects.forEach(function (p) {
      var n = db.convs.filter(function (c) { return c.projectId === p.id; }).length;
      var card = el('div', 'prj__card');
      var head = el('div', 'prj__head');
      head.appendChild(el('span', 'prj__name', p.name));
      head.appendChild(el('span', 'prj__count', n + ' محادثة'));
      card.appendChild(head);
      var acts = el('div', 'prj__acts');

      var open = el('button', 'set__chip', 'المحادثات');
      open.type = 'button';
      open.addEventListener('click', function () {
        sheetClose('prj');
        openDrawer();
        var s = document.getElementById('ai-search');
        if (s) { s.value = p.name; s.dispatchEvent(new Event('input', { bubbles: true })); }
      });
      acts.appendChild(open);

      var ren = el('button', 'set__chip', 'إعادة تسمية');
      ren.type = 'button';
      ren.addEventListener('click', function () {
        var v = prompt('الاسم الجديد', p.name);
        if (!v || !v.trim()) return;
        p.name = v.trim(); dbSave(db); renderList(); openProjects();
      });
      acts.appendChild(ren);

      var del = el('button', 'set__chip', 'حذف');
      del.type = 'button';
      del.addEventListener('click', function () {
        if (!confirm('تحذف المشروع «' + p.name + '»؟ المحادثات هتفضل موجودة من غير مشروع.')) return;
        db.projects = db.projects.filter(function (x) { return x.id !== p.id; });
        db.convs.forEach(function (c) { if (c.projectId === p.id) c.projectId = null; });
        dbSave(db); renderList(); openProjects();
      });
      acts.appendChild(del);
      card.appendChild(acts);
      body.appendChild(card);
    });
    body.appendChild(el('p', 'set__note', loose + ' محادثة من غير مشروع.'));
    sheetOpen('prj');
  }

  function noteTurn(text) {
    turn('note', '').querySelector('.turn__text').textContent = text;
  }

  function plate(src, isData, holder) {
    var t = holder || turn('answer', T.bot);
    var text = t.querySelector('.turn__text');
    text.innerHTML = '';
    var fig = el('figure', 'plate');
    var frame = el('div', 'plate__frame');
    var img = new Image();
    img.alt = T.imageAlt;
    img.addEventListener('load', function () { frame.classList.add('is-ready'); });
    img.src = src;
    frame.appendChild(img);
    fig.appendChild(frame);
    var cap = el('figcaption');
    cap.appendChild(el('span', null, T.imageCap));
    var a = el('a', null, T.download);
    a.href = src;
    if (isData) a.setAttribute('download', 'red-zone-ai.jpg');
    else { a.target = '_blank'; a.rel = 'noopener'; }
    cap.appendChild(a);
    fig.appendChild(cap);
    fig.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') return;
      lightbox(src);
    });
    text.appendChild(fig);
    scrollDown();
  }

  /* ---- state --------------------------------------------------------- */

  function setNote(text, warn) {
    if (!note) return;
    note.textContent = text || '';
    note.className = 'count' + (warn ? ' count--warn' : '');
  }

  function lock(text) {
    busy = true;
    send.disabled = true;
    input.disabled = true;
    setNote(text, true);
  }

  function unlock() {
    var sb = document.querySelector('.stop-btn');
    if (sb) sb.remove();
    currentStop = null;
    busy = false;
    send.disabled = false;
    input.disabled = false;
  }

  function grow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 180) + 'px';
  }

  function handleError(d) {
    noteTurn((d && d.message) || T.net);
    if (d && d.error === 'visitor-cap') lock(T.usedUp);
    else if (d && d.error === 'site-cap') lock(T.siteUp);
    else unlock();
  }

  /* ---- the ask ------------------------------------------------------- */

  function looksLikePicture(q) {
    return /((اعمل|إعمل|ارسم|إرسم|صمم|ولّد|ولد|هات)\s+(لي|لى|ليا)?\s*(صورة|صوره|رسمة|بوستر|لوجو|تصميم))|(draw me|make (me )?(an? )?(image|picture)|generate (an? )?(image|picture))/i.test(q);
  }


  /* a fresh answer in the same place: the old one leaves the thread and the
     history loses it too, so the follow-up questions stay consistent */
  function regenerate(t) {
    var q = '';
    var prev = t.previousElementSibling;
    while (prev && !q) {
      if (prev.classList.contains('turn--ask')) q = prev.querySelector('.turn__text').innerText;
      prev = prev.previousElementSibling;
    }
    if (!q) return;
    if (history.length && history[history.length - 1].role === 'assistant') history = history.slice(0, -1);
    if (history.length && history[history.length - 1].role === 'user' && history[history.length - 1].content === q) history = history.slice(0, -1);
    saveHistory();
    if (t.parentNode) t.parentNode.removeChild(t);
    ask(q, false, true);
  }

  function ask(text, confirmed, noAsk) {
    if (busy) return;
    var q = (text != null ? text : input.value).trim();
    if (!q) { input.focus(); return; }
    if (!confirmed && !noAsk && !pending.length && (imageMode || looksLikePicture(q))) {
      stage.classList.add('is-chat');
      askTurn(q);
      input.value = '';
      grow();
      confirmTurn(q);
      return;
    }
    if (!imageMode && history.length > 11) history = history.slice(-10);

    var docs = pending.filter(function (p) { return p.doc; }).map(function (p) { return { name: p.name, mime: p.mime, data: p.data }; });
    var shots = pending.filter(function (p) { return !p.doc; }).map(function (p) { return p.data; });
    pending = [];
    renderAttached();
    stage.classList.add('is-chat');
    if (!confirmed && !noAsk) askTurn(q, shots, docs);
    input.value = '';
    grow();

    var wantsImage = !!confirmed && (imageMode || looksLikePicture(q));
    setImageMode(false);
    var ctrl = new AbortController();
    var stop = el('button', 'act stop-btn', T.stop);
    stop.type = 'button';
    stop.addEventListener('click', function () { ctrl.abort(); });
    document.querySelector('.composer').appendChild(stop);
    currentStop = function () { ctrl.abort(); };
    var wait = wantsImage ? pictureTurn(T.drawing) : waitTurn();
    if (!wantsImage && shots.length) {
      var wt = wait.querySelector('.turn__text');
      wt.innerHTML = '';
      wt.appendChild(el('span', 'reading', T.reading));
      var rd = el('span', 'dots');
      rd.appendChild(el('i')); rd.appendChild(el('i')); rd.appendChild(el('i'));
      wt.appendChild(rd);
    }
    busy = true;
    send.disabled = true;

    var body = {
      mode: wantsImage ? 'image' : 'chat',
      depth: (document.getElementById('ai-depth') || {}).value || 'fast',
      lang: 'ar',
      visitor: visitor(),
      name: userNameGet(),
      prompt: q,
      images: wantsImage ? [] : shots,
      files: wantsImage ? [] : docs,
      owner: (authLoad() || {}).userId || '',
      messages: wantsImage ? [] : history.concat([{ role: 'user', content: q }])
    };

    var answer = '';
    fetch(FN, {
      signal: ctrl.signal,
      method: 'POST',
      headers: (function () {
        var a = authLoad();
        return { apikey: FN_KEY, Authorization: 'Bearer ' + ((a && a.token) || FN_KEY), 'Content-Type': 'application/json' };
      })(),
      body: JSON.stringify(body)
    }).then(function (r) {
      var ct = r.headers.get('content-type') || '';

      if (!r.ok || ct.indexOf('text/event-stream') === -1) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (d && d.kind === 'image' && (d.image || d.imageUrl)) {
            var src = d.image || d.imageUrl;
            var probe = new Image();
            var settled = false;
            probe.addEventListener('load', function () {
              if (settled) return;
              settled = true;
              if (wait.__stopSteps) wait.__stopSteps();
              plate(src, !!d.image, wait);
              if (d.fallback) setNote(T.keyless, false);
              unlock();
            });
            probe.addEventListener('error', function () {
              if (settled) return;
              settled = true;
              if (wait.parentNode) wait.parentNode.removeChild(wait);
              busy = false;
              ask(q);
            });
            probe.src = src;
            return;
          }
          if (wantsImage) {
            /* the picture path came back empty: answer the question in words instead */
            if (wait.parentNode) wait.parentNode.removeChild(wait);
            busy = false;
            send.disabled = false;
            ask(q);
            return;
          }
          handleError(d);
        });
      }

      var textEl = wait.querySelector('.turn__text');
      textEl.innerHTML = '';
      var live = el('span');
      var caret = el('span', 'caret');
      textEl.appendChild(live);
      textEl.appendChild(caret);

      var reader = r.body.getReader();
      var dec = new TextDecoder();
      var buf = '';
      var done = false;

      function pump() {
        return reader.read().then(function (res) {
          if (res.done) return;
          buf += dec.decode(res.value, { stream: true });
          var i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            var chunk = buf.slice(0, i).trim();
            buf = buf.slice(i + 2);
            if (chunk.indexOf('data:') !== 0) continue;
            var payload;
            try { payload = JSON.parse(chunk.slice(5).trim()); } catch (e) { continue; }

            if (payload.delta) {
              answer += payload.delta;
              live.textContent = answer;
              scrollDown();
            } else if (payload.error) {
              done = true;
              if (wait.parentNode) wait.parentNode.removeChild(wait);
              handleError(payload);
              return;
            } else if (payload.done) {
              done = true;
              if (payload.text) answer = payload.text;
              textEl.innerHTML = '';
              textEl.appendChild(markdown(answer));
              if (payload.dead && payload.dead.length) {
                payload.dead.forEach(function (bad) {
                  Array.prototype.forEach.call(textEl.querySelectorAll('a[href="' + bad + '"]'), function (a) {
                    var span = el('span', 'link--dead', a.textContent);
                    span.title = T.deadLink;
                    a.parentNode.replaceChild(span, a);
                  });
                });
                textEl.appendChild(el('p', 'link-note', T.linkNote));
              }
              extras(wait.querySelector('.turn__text') || wait, payload);
              answerActs(wait, answer);
              if (!wantsImage) { history = history.concat([{ role: 'user', content: q }, { role: 'assistant', content: answer }]); saveHistory(); }
              if (!wantsImage) { remember('user', q, shots); remember('assistant', answer); }
              setNote('', false);
              unlock();
              scrollDown();
              return;
            }
          }
          if (!done) return pump();
        });
      }

      /* the stream can die mid-answer: a provider closing early, a proxy timing
         out, a phone dropping the socket. Rather than leave half a sentence on
         screen, the same request is replayed once and the finished answer is
         rendered in full; only if that also fails does the visitor see a note. */
      var replayed = false;
      function replay() {
        if (replayed) return Promise.resolve(false);
        replayed = true;
        setNote(T.finishing || 'بكمّل الرد…', false);
        var a = authLoad();
        return fetch(FN, {
          method: 'POST',
          headers: { apikey: FN_KEY, Authorization: 'Bearer ' + ((a && a.token) || FN_KEY), 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(function (r) {
          if (!r.ok) return null;
          return r.text();
        }).then(function (raw) {
          if (!raw) return false;
          var out = '', final = null;
          raw.split('\n\n').forEach(function (chunk) {
            chunk = chunk.trim();
            if (chunk.indexOf('data:') !== 0) return;
            var pl;
            try { pl = JSON.parse(chunk.slice(5).trim()); } catch (e) { return; }
            if (pl.delta) out += pl.delta;
            if (pl.done) { final = pl; if (pl.text) out = pl.text; }
          });
          if (!out) return false;
          textEl.innerHTML = '';
          textEl.appendChild(markdown(out));
          if (final) extras(wait.querySelector('.turn__text') || wait, final);
          answerActs(wait, out);
          if (!wantsImage) {
            history = history.concat([{ role: 'user', content: q }, { role: 'assistant', content: out }]);
            saveHistory();
            remember('user', q, shots);
            remember('assistant', out);
          }
          setNote('', false);
          unlock();
          scrollDown();
          return true;
        }).catch(function () { return false; });
      }

      return pump().then(function () {
        if (done) return;
        if (!answer) return replay().then(function (ok) { if (!ok) { textEl.innerHTML = ''; noteTurn(T.net); unlock(); } });
        return replay().then(function (ok) {
          if (ok) return;
          /* the replay failed too: keep what arrived rather than losing it */
          textEl.innerHTML = '';
          textEl.appendChild(markdown(answer));
          if (!wantsImage) { history = history.concat([{ role: 'user', content: q }, { role: 'assistant', content: answer }]); saveHistory(); }
          setNote(T.partial || 'الرد وصل ناقص — ابعت «كمّل» وأنا أكمل من مكانه.', true);
          unlock();
        });
      });
    }).catch(function () {
      if (answer) {
        return replay().then(function (ok) {
          if (ok) return;
          if (wait.parentNode) wait.parentNode.removeChild(wait);
          noteTurn(T.net);
          unlock();
        });
      }
      if (wait.parentNode) wait.parentNode.removeChild(wait);
      noteTurn(T.net);
      unlock();
    });
  }


  /* ---- real sources and real pictures ---------------------------------- */
  function hostOf(u) {
    try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; }
  }

  function sourcesBlock(list) {
    var box = el('div', 'srcs');
    box.appendChild(el('div', 'srcs__head', T.sourcesHead));
    var ol = el('ol', 'srcs__list');
    list.forEach(function (src) {
      var li = el('li');
      var a = el('a');
      a.href = src.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = src.title || hostOf(src.url);
      li.appendChild(a);
      li.appendChild(el('span', 'srcs__host', hostOf(src.url)));
      ol.appendChild(li);
    });
    box.appendChild(ol);
    return box;
  }

  function picsBlock(list) {
    var box = el('div', 'pics');
    box.appendChild(el('div', 'srcs__head', T.picsHead));
    var grid = el('div', 'pics__grid');
    list.forEach(function (p) {
      var fig = el('figure', 'pics__item');
      var img = el('img');
      img.src = p.thumb;
      img.alt = p.title || '';
      img.loading = 'lazy';
      fig.appendChild(img);
      var cap = el('figcaption');
      var a = el('a');
      a.href = p.page;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = p.title || T.picFallback;
      cap.appendChild(a);
      var line = [p.license, p.artist].filter(Boolean).join(' · ');
      if (line) cap.appendChild(el('span', 'pics__lic', line));
      fig.appendChild(cap);
      grid.appendChild(fig);
    });
    box.appendChild(grid);
    box.appendChild(el('p', 'pics__note', T.picsNote));
    return box;
  }

  function fileBlock(f) {
    var box = el('div', 'files');
    var a = el('a', 'files__btn');
    a.href = f.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.setAttribute('download', f.name || '');
    a.textContent = T.fileCta;
    box.appendChild(a);
    box.appendChild(el('span', 'files__meta', (f.name || 'ملف') + ' · ' + Math.round((f.bytes || 0) / 1024) + ' كيلوبايت'));
    box.appendChild(el('span', 'files__note', T.fileNote));
    return box;
  }

  function extras(parent, payload) {
    if (payload && payload.file && payload.file.url) parent.appendChild(fileBlock(payload.file));
    if (payload && payload.sources && payload.sources.length) parent.appendChild(sourcesBlock(payload.sources));
    if (payload && payload.images && payload.images.length) parent.appendChild(picsBlock(payload.images));
  }


  /* ---- telegram link: the same thread on both channels ------------------ */
  var TG_URL = AUTH.url + '/functions/v1/dezn-link';

  function tgCall(action) {
    var a = authLoad();
    if (!a || !a.token) return Promise.resolve(null);
    return fetch(TG_URL, {
      method: 'POST',
      headers: { apikey: AUTH.key, Authorization: 'Bearer ' + a.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: action })
    }).then(function (r) { return r.json(); }).catch(function () { return null; });
  }

  function tgBox(html) {
    var box = document.getElementById('ai-tg-box');
    if (!box) return;
    box.hidden = !html;
    if (html) box.innerHTML = html;
  }

  function tgPaint(linked, name) {
    var b = document.getElementById('ai-tg-btn');
    if (!b) return;
    b.textContent = linked ? 'تيليجرام: ' + (name || 'مربوط') + ' ✓' : 'اربط بتيليجرام';
    b.classList.toggle('is-on', !!linked);
  }

  function tgRefresh() {
    var a = authLoad();
    if (!a || !a.token) { tgPaint(false); tgBox(''); return; }
    tgCall('status').then(function (r) {
      if (!r) return;
      tgPaint(!!r.linked, r.tg_name);
      if (r.linked) {
        tgBox('<p>محادثاتك هنا هي نفسها على البوت. أي رسالة تبعتلها للبوت هتلاقيها في المحادثات هنا، والعكس.</p>' +
          '<button type="button" id="ai-tg-unlink">فك الربط</button>');
        var u = document.getElementById('ai-tg-unlink');
        if (u) u.addEventListener('click', function () {
          tgCall('unlink').then(function () { tgPaint(false); tgBox(''); });
        });
      }
    });
  }

  function tgStart() {
    var a = authLoad();
    if (!a || !a.token) {
      authPanel(true);
      setNote('سجّل دخول الأول عشان تربط تيليجرام بحسابك.', true);
      return;
    }
    tgCall('create').then(function (r) {
      if (!r || !r.code) { tgBox('<p>مش قادر أعمل كود دلوقتي، جرب تاني.</p>'); return; }
      tgBox('<p>ابعت للبوت <b dir="ltr">@deznai_bot</b> الكود ده:</p>' +
        '<p class="drawer__tg-code" dir="ltr">/link ' + r.code + '</p>' +
        '<p><a href="' + r.deep + '" target="_blank" rel="noopener">أو اضغط هنا وافتح البوت</a> — الكود صالح ١٥ دقيقة.</p>' +
        '<button type="button" id="ai-tg-done">عملت كده</button>');
      var d = document.getElementById('ai-tg-done');
      if (d) d.addEventListener('click', function () {
        tgRefresh();
        loadServerConversations();
      });
    });
  }

  /* ---- wiring -------------------------------------------------------- */

  form.addEventListener('submit', function (e) { e.preventDefault(); ask(); });

  input.addEventListener('input', grow);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(); }
  });

  function panelNote(text) {
    stage.classList.add('is-chat');
    var t = turn('note', '');
    t.querySelector('.turn__text').textContent = text;
    scrollDown();
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-rail]'), function (b) {
    b.addEventListener('click', function () {
      var k = b.getAttribute('data-rail');
      Array.prototype.forEach.call(document.querySelectorAll('[data-rail]'), function (x) { x.classList.remove('is-on'); });
      b.classList.add('is-on');
      if (k === 'home') { window.scrollTo({ top: 0, behavior: 'smooth' }); }
      else if (k === 'new') { document.getElementById('ai-new').click(); }
      else if (k === 'history') { openDrawer(); }
      else if (k === 'projects') { openProjects(); }
      else if (k === 'settings') { openSettings(); }
      else if (k === 'profile') { document.getElementById('ai-account').click(); }
      else if (k === 'tools') { panelNote('الأدوات الهندسية (حاسبة الوحدات، جداول القطاعات، تحويل الأحمال) هتتفتح هنا. دلوقتي اطلبها في الشات وهي بتتحل معاك.'); }
      else if (k === 'library') { panelNote('مكتبة الملفات هتتفتح هنا: الملفات اللي ترفعها هتتخزن وتتقري في أي محادثة.'); }
      else if (k === 'research') { panelNote('البحث التقني هيتفتح هنا: بحث في المصادر والمراجع وملخص بالمصادر.'); }
    });
  });

  var voiceBtn = document.getElementById('ai-voice');
  if (voiceBtn) {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    voiceBtn.addEventListener('click', function () {
      if (!SR) { panelNote('الإدخال بالصوت مش مدعوم في المتصفح ده.'); return; }
      var rec = new SR();
      rec.lang = 'ar-EG';
      rec.interimResults = true;
      voiceBtn.classList.add('is-on');
      rec.onresult = function (e) {
        var txt = '';
        for (var i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript;
        input.value = txt;
        grow();
      };
      rec.onend = function () { voiceBtn.classList.remove('is-on'); input.focus(); };
      rec.onerror = function () { voiceBtn.classList.remove('is-on'); };
      rec.start();
    });
  }

  var toolsBtn = document.getElementById('ai-tools');
  if (toolsBtn) {
    toolsBtn.addEventListener('click', function () {
      var menu = document.querySelector('.tools-menu');
      if (menu) { menu.remove(); return; }
      menu = el('div', 'tools-menu');
      [
        ['حل مسألة خطوة بخطوة', 'حل المسألة دي خطوة بخطوة مع المعادلات والوحدات: '],
        ['حوّل وحدات', 'حوّل الوحدات دي ووريني الخطوات: '],
        ['احسب حمل/عزم', 'احسب الأحمال والعزوم للمعطيات دي: '],
        ['راجع لوحة', 'راجع اللوحة دي من ناحية الإنشاء والملاءمة للمواصفات: '],
        ['لخّص مستند', 'لخّص المستند ده في نقاط وأرقام واشتراطات: ']
      ].forEach(function (it) {
        var b = el('button', 'tools-menu__item', it[0]);
        b.type = 'button';
        b.addEventListener('click', function () {
          input.value = it[1];
          menu.remove();
          input.focus();
          grow();
        });
        menu.appendChild(b);
      });
      document.querySelector('.composer').appendChild(menu);
    });
  }

  var accountBtn = document.getElementById('ai-account');
  if (accountBtn) {
    paintAccount();
    accountBtn.addEventListener('click', function () {
      var a = authLoad();
      if (a && a.token) {
        if (confirm('تخرج من الحساب؟')) { authSave(null); db.convs = []; db.current = null; dbSave(db); log.innerHTML = ''; stage.classList.remove('is-chat'); renderList(); }
        return;
      }
      authPanel(true);
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-auth]'), function (b) {
    b.addEventListener('click', function () { authMode(b.getAttribute('data-auth')); });
  });
  var authGo = document.getElementById('auth-go');
  if (authGo) authGo.addEventListener('click', authSubmit);
  var authCancel = document.getElementById('auth-cancel');
  if (authCancel) authCancel.addEventListener('click', function () { authPanel(false); });

  var tgBtn = document.getElementById('ai-tg-btn');
  if (tgBtn) tgBtn.addEventListener('click', function () {
    var a = authLoad();
    if (!a || !a.token) { tgStart(); return; }
    tgCall('status').then(function (r) {
      if (r && r.linked) { tgRefresh(); }
      else tgStart();
    });
  });

  ['set', 'prj'].forEach(function (id) {
    var x = document.getElementById(id + '-x');
    if (x) x.addEventListener('click', function () { sheetClose(id); });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    ['set', 'prj'].forEach(function (id) { sheetClose(id); });
  });

  var drawerOpen = document.getElementById('ai-drawer-open');
  refreshSession().then(function () { if (authLoad() && authLoad().token) loadServerConversations(); });

  if (drawerOpen) drawerOpen.addEventListener('click', openDrawer);
  var drawerClose = document.getElementById('ai-drawer-close');
  if (drawerClose) drawerClose.addEventListener('click', closeDrawer);
  var newBtn = document.getElementById('ai-new');
  if (newBtn) newBtn.addEventListener('click', function () {
    db.current = null;
    var c = ensureConv();
    dbSave(db);
    log.innerHTML = '';
    stage.classList.remove('is-chat');
    history = [];
    saveHistory();
    renderList();
    closeDrawer();
    input.focus();
  });
  var newProject = document.getElementById('ai-new-project');
  if (newProject) newProject.addEventListener('click', function () {
    var name = prompt('اسم المشروع');
    if (!name || !name.trim()) return;
    db.projects.push({ id: uid(), name: name.trim() });
    dbSave(db); renderList();
  });
  var search = document.getElementById('ai-search');
  if (search) search.addEventListener('input', renderList);

  /* the suggestion chips were decoration: now one tap puts the prompt in the box
     and sends it, and the picture chip opens the file picker instead */
  var suggestRow = document.getElementById('ai-suggest');
  if (suggestRow) {
    suggestRow.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('button[data-q]') : null;
      if (!b) return;
      input.value = b.getAttribute('data-q') || '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
      if (b.hasAttribute('data-image')) {
        if (fileInput) fileInput.click();
        setNote('ارفق اللوحة أو الصورة وهحللها لك.', false);
        return;
      }
      var form = document.getElementById('ai-form');
      if (!form) return;
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  }

  if (attachBtn && fileInput) {
    attachBtn.addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
      var files = Array.prototype.slice.call(fileInput.files || []).slice(0, 3 - pending.length);
      fileInput.value = '';
      Promise.all(files.map(function (f) {
        return /pdf$|wordprocessingml|^application\/msword$|\.docx$/i.test(f.type + ' ' + f.name) ? readDoc(f) : shrink(f);
      })).then(function (items) {
        items.forEach(function (it) {
          if (!it) return;
          if (it.error === 'big') { setNote('الملف أكبر من ٦ ميجا. ابعت نسخة أصغر.', true); return; }
          pending.push(it);
        });
        renderAttached();
        input.focus();
      });
    });
  }

  if (modeBtn) {
    modeBtn.addEventListener('click', function () {
      imageMode = !imageMode;
      modeBtn.setAttribute('aria-pressed', imageMode ? 'true' : 'false');
      input.placeholder = imageMode ? T.placeholderImage : T.placeholder;
      input.focus();
    });
  }

  if (prompts) {
    Array.prototype.forEach.call(prompts.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-image') === '1') {
          imageMode = true;
          if (modeBtn) modeBtn.setAttribute('aria-pressed', 'true');
          input.placeholder = T.placeholderImage;
        }
        ask(b.getAttribute('data-q') || b.textContent);
      });
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      log.innerHTML = '';
      history = [];
      saveHistory();
      stage.classList.remove('is-chat');
      setNote('', false);
      input.value = '';
      grow();
      input.focus();
    });
  }

  /* the surface: paper first (the site's own ground), night one tap away */
  try {
    var saved = null;
    try { saved = localStorage.getItem('rz-eng-surface') || localStorage.getItem('rz-ai-surface'); } catch (e) {}
    if (saved === 'night') stage.setAttribute('data-surface', 'night');
    else if (saved === 'paper') stage.removeAttribute('data-surface');
    document.documentElement.setAttribute('data-surface', saved === 'paper' ? 'paper' : 'night');
  } catch (e) {}

  function syncTheme() {
    var night = stage.getAttribute('data-surface') === 'night';
    themeBtn.setAttribute('aria-pressed', night ? 'true' : 'false');
    themeBtn.setAttribute('aria-label', night ? 'الوضع النهاري' : 'الوضع الليلي');
    themeBtn.setAttribute('title', night ? 'الوضع النهاري' : 'الوضع الليلي');
  }

  if (themeBtn) {
    syncTheme();
    themeBtn.addEventListener('click', function () {
      setTimeout(function () {
        var lab = document.getElementById('ai-theme-label');
        if (lab) lab.textContent = document.querySelector('.stage').getAttribute('data-surface') === 'night' ? 'نهاري' : 'ليلي';
      }, 0);
      var night = stage.getAttribute('data-surface') === 'night';
      if (night) stage.removeAttribute('data-surface');
      else stage.setAttribute('data-surface', 'night');
      try { localStorage.setItem('rz-eng-surface', night ? 'paper' : 'night'); } catch (e) {}
      document.documentElement.setAttribute('data-surface', night ? 'paper' : 'night');
      syncTheme();
    });
  }

  grow();
})();
