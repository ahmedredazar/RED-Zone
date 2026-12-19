/* ==========================================================================
   RED ZONE — publishing panel.
   Sign-in, publishing and moderation run against Supabase with the signed-in
   editor's own token. Whether that token may publish is decided by
   public.is_editor() in the database, never here.
   ========================================================================== */
(function () {
  'use strict';

  function cfg() { return window.RZ_CONFIG || {}; }
  var t = function (k) { var p = window.RZ_I18N.ar || window.RZ_I18N; return p[k] || k; };

  function base() { return (cfg().supabaseUrl || '').replace(/\/$/, ''); }
  /* the editor's session lives in this browser, not in one tab: closing the
     phone's browser and coming back should not mean signing in again */
  function token() {
    try {
      var t = localStorage.getItem('rz_token');
      if (!t) {
        var old = sessionStorage.getItem('rz_token');
        if (old) { localStorage.setItem('rz_token', old); sessionStorage.removeItem('rz_token'); t = old; }
      }
      return t || '';
    } catch (e) { return ''; }
  }

  var MESSAGES = {
    'Email not confirmed': 'الحساب اتعمل، بس الإيميل لسه مش متأكد. افتح اللينك اللي وصلك على البريد، وبعدها ادخل.',
    'Invalid login credentials': 'البريد أو كلمة السر مش صح.',
    'User already registered': 'البريد ده متسجل بالفعل. ادخل بيه من فوق.',
    'Password should be at least 6 characters': 'كلمة السر لازم ٦ حروف على الأقل.',
    'Unable to validate email address: invalid format': 'صيغة البريد غير صحيحة.',
    'Signups not allowed for this instance': 'التسجيل مقفول على المشروع.',
    'Email rate limit exceeded': 'بعتنالك رسائل كتير. استنى شوية وجرب تاني.'
  };
  function arabicError(msg) {
    for (var k in MESSAGES) { if (msg && msg.indexOf(k) > -1) return MESSAGES[k]; }
    logErr('auth', msg);
    return 'حصل خطأ. جرب تاني بعد شوية.';
  }

  function api(path, opts) {
    opts = opts || {};
    var h = { apikey: cfg().supabaseAnonKey, 'Content-Type': 'application/json' };
    h.Authorization = 'Bearer ' + (token() || cfg().supabaseAnonKey);
    if (opts.headers) Object.keys(opts.headers).forEach(function (k) { h[k] = opts.headers[k]; });
    return fetch(base() + '/rest/v1/' + path, {
      method: opts.method || 'GET',
      headers: h,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (x) { throw new Error(r.status + ' ' + x); });
      return r.status === 204 ? null : r.json();
    });
  }

  function auth(path, body) {
    return fetch(base() + '/auth/v1/' + path, {
      method: 'POST',
      headers: { apikey: cfg().supabaseAnonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error_description || j.msg || j.error || j.message || 'auth failed');
        return j;
      });
    });
  }

  /* Whatever the server says, the person reading the page gets one plain line.
     The status code and the response body go to the console, for me. */
  function logErr(where, e) {
    try { console.error('[redzone:' + where + ']', (e && e.message) ? e.message : e); } catch (x) {}
  }
  function failed(where, e, line) {
    logErr(where, e);
    return line;
  }

  function showEl(id, on) {
    var n = document.getElementById(id);
    if (n) n.hidden = !on;
  }

  /* The body is markdown, stored as one string. The four launch stories were
     written as a block list, and open in the field as the markdown they would
     have been. */
  function bodyToMarkdown(body) {
    if (typeof body === 'string') return body;
    return (body || []).map(function (b) {
      if (!b) return '';
      if (b.t === 'h2') return '## ' + b.x;
      if (b.t === 'h3') return '### ' + b.x;
      if (b.t === 'quote') return '> ' + b.x;
      return b.x;
    }).join('\n\n');
  }

  /* every picture written into the body, in the order it appears */
  var IMG_LINE = /^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)$/;

  function inlineImages(md) {
    return String(md || '').replace(/\r\n?/g, '\n').split('\n').map(function (line, i) {
      var m = IMG_LINE.exec(line.trim());
      return m ? { line: i, url: m[2], caption: m[1] || '', credit: m[3] || '' } : null;
    }).filter(Boolean);
  }

  function sourcesToText(srcs) {
    return (srcs || []).map(function (s) { return [s.name, s.url, s.what].join(' | '); }).join('\n');
  }

  function textToSources(text) {
    return text.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var p = l.split('|').map(function (x) { return x.trim(); });
      return { name: p[0] || '', url: p[1] || '', what: p[2] || '' };
    });
  }

  /* The rights a row may carry beyond its role. Each entry is one column on
     public.editors and one label on the row; adding a right here is the whole
     change needed in the panel. */
  var RIGHTS = [
    { key: 'can_publish', label: 'ينشر خبر', defaultOn: true },
    { key: 'can_edit', label: 'يعدل ويحذف الأخبار' },
    { key: 'can_manage', label: 'يدير المحررين' }
  ];

  var Admin = {
    boot: function () {
      if (!cfg().supabaseUrl || !cfg().supabaseAnonKey) {
        showEl('adminSetup', true);
        return;
      }
      if (token()) Admin.enter();
      else showEl('adminLogin', true);

      var lf = document.getElementById('loginForm');
      if (lf) lf.addEventListener('submit', function (e) {
        e.preventDefault();
        var err = document.getElementById('loginErr');
        err.hidden = true;
        auth('token?grant_type=password', {
          email: lf.email.value.trim(),
          password: lf.password.value
        }).then(function (j) {
          localStorage.setItem('rz_token', j.access_token);
          if (j.refresh_token) localStorage.setItem('rz_refresh', j.refresh_token);
          try { localStorage.setItem('rz_email', (j.user && j.user.email) || lf.email.value.trim()); } catch (e) {}
          showEl('adminLogin', false);
          showEl('adminSignup', false);
          Admin.enter();
        }).catch(function (e2) {
          err.textContent = arabicError(e2.message);
          err.hidden = false;
        });
      });

      var sf = document.getElementById('signupForm');
      if (sf) sf.addEventListener('submit', function (e) {
        e.preventDefault();
        var msg = document.getElementById('signupMsg');
        msg.className = 'notice';
        msg.textContent = 'جارٍ إنشاء الحساب…';
        msg.hidden = false;
        auth('signup', { email: sf.email.value.trim(), password: sf.password.value })
          .then(function (j) {
            try { localStorage.setItem('rz_email', (j.user && j.user.email) || sf.email.value.trim()); } catch (e) {}
            if (j.access_token) {
              localStorage.setItem('rz_token', j.access_token);
              if (j.refresh_token) localStorage.setItem('rz_refresh', j.refresh_token);
              showEl('adminSignup', false);
              Admin.enter();
              return;
            }
            msg.className = 'notice';
            msg.textContent = 'الحساب اتعمل. وصلك إيميل تأكيد على ' + sf.email.value.trim() +
              ' — افتح اللينك اللي فيه، وبعدها ادخل من فوق.';
            sf.reset();
          })
          .catch(function (e2) {
            msg.className = 'notice notice--err';
            msg.textContent = arabicError(e2.message);
          });
      });

      var toSignup = document.getElementById('toSignup');
      if (toSignup) toSignup.addEventListener('click', function () {
        showEl('adminLogin', false); showEl('adminSignup', true);
      });
      var toLogin = document.getElementById('toLogin');
      if (toLogin) toLogin.addEventListener('click', function () {
        showEl('adminSignup', false); showEl('adminLogin', true);
      });
      var ae = document.getElementById('addEditor');
      if (ae) ae.addEventListener('click', function () { Admin.addEditor(); });
      var ne = document.getElementById('newEditorEmail');
      if (ne) ne.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); Admin.addEditor(); }
      });
      var nx = document.getElementById('noEditorOut');
      if (nx) nx.addEventListener('click', function () {
        try {
          localStorage.removeItem('rz_token');
          localStorage.removeItem('rz_refresh');
          localStorage.removeItem('rz_email');
        } catch (e) {}
        location.reload();
      });
      var lo = document.getElementById('logout');
      if (lo) lo.addEventListener('click', function () {
        Admin.stopPresence();
        localStorage.removeItem('rz_token');
        localStorage.removeItem('rz_refresh');
        location.reload();
      });
      var np = document.getElementById('newPost');
      if (np) np.addEventListener('click', function () { Admin.edit(null); });
      var pf = document.getElementById('postForm');
      if (pf) pf.addEventListener('submit', function (e) { e.preventDefault(); Admin.save(); });
      var cf = document.getElementById('coverFile');
      if (cf) cf.addEventListener('change', function () {
        var file = cf.files && cf.files[0];
        if (!file) return;
        Admin.say('جارٍ تجهيز الصورة…');
        Admin.prepare(file).then(function (out) {
          Admin.say('جارٍ رفع الصورة…');
          return Admin.upload(out);
        }).then(function (url) {
          Admin.setCover(url);
          var cr = document.querySelector('#postForm [name=cover_credit]');
          if (cr && !cr.value.trim()) cr.value = 'الصورة: شركة DEZN';
          Admin.say('تم رفع الصورة. هتظهر مع الخبر بعد الحفظ. غيّر سطر الحقوق لو الصورة مش بتاعة الشركة.');
        }).catch(function (e) {
          Admin.say(failed('upload', e, 'مش قادر أرفع الصورة دي. جرب صورة تانية، ولو كل مرة تفشل جرّب صورة أصغر.'), true);
        }).then(function () { cf.value = ''; });
      });
      var bf = document.getElementById('bodyImgFile');
      if (bf) bf.addEventListener('change', function () {
        var file = bf.files && bf.files[0];
        if (!file) return;
        var capEl = document.getElementById('bodyImgCap');
        var crEl = document.getElementById('bodyImgCredit');
        var caption = capEl ? capEl.value.trim() : '';
        var credit = crEl ? crEl.value.trim() : '';
        if (!credit) credit = 'الصورة: شركة DEZN';
        Admin.say('جارٍ تجهيز الصورة…');
        Admin.prepare(file).then(function (out) {
          Admin.say('جارٍ رفع الصورة…');
          return Admin.upload(out);
        }).then(function (url) {
          Admin.insertAtCursor('![' + caption + '](' + url + ' "' + credit + '")');
          if (capEl) capEl.value = '';
          if (crEl) crEl.value = 'الصورة: شركة DEZN';
          Admin.say('الصورة اتحطت في النص عند مكان المؤشر. هتظهر مع الخبر بعد الحفظ.');
        }).catch(function (e) {
          Admin.say(failed('upload', e, 'مش قادر أرفع الصورة دي. جرب صورة تانية، ولو كل مرة تفشل جرّب صورة أصغر.'), true);
        }).then(function () { bf.value = ''; });
      });
      var bt = document.getElementById('postForm');
      if (bt) {
        var ta = bt.querySelector('[name=body]');
        if (ta) {
          var tmr = null;
          ta.addEventListener('input', function () {
            clearTimeout(tmr);
            tmr = setTimeout(function () { Admin.refreshBodyImages(); }, 250);
          });
        }
      }
      var cr = document.getElementById('coverRemove');
      if (cr) cr.addEventListener('click', function () {
        Admin.setCover('');
        Admin.say('اتشالت الصورة. الخبر هيتنشر من غير صورة لحد ما ترفع واحدة.');
      });
    },

    /* one plain line about what just happened; the detail goes to the console */
    say: function (text, bad) {
      var msg = document.getElementById('saveMsg');
      if (!msg) return;
      msg.className = 'notice' + (bad ? ' notice--err' : '');
      msg.textContent = text;
      msg.hidden = false;
    },

    /* the preview and the hidden field always move together */
    setCover: function (url) {
      var f = document.getElementById('postForm');
      if (!f) return;
      f.cover.value = url || '';
      var img = document.getElementById('coverPreviewImg');
      var box = document.getElementById('coverPreview');
      var empty = document.getElementById('coverEmpty');
      var rm = document.getElementById('coverRemove');
      if (!img || !box) return;
      if (url) {
        img.src = url;
        box.hidden = false;
        if (empty) empty.hidden = true;
        if (rm) rm.hidden = false;
      } else {
        img.removeAttribute('src');
        box.hidden = true;
        if (empty) empty.hidden = false;
        if (rm) rm.hidden = true;
      }
    },

    /* a picture goes in at the cursor, on its own line, so the body stays
       markdown the renderer understands */
    insertAtCursor: function (text) {
      var form = document.getElementById('postForm');
      if (!form) return;
      var ta = form.querySelector('[name=body]');
      if (!ta) return;
      var start = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
      var end = ta.selectionEnd == null ? start : ta.selectionEnd;
      var before = ta.value.slice(0, start);
      var after = ta.value.slice(end);
      var lead = before === '' ? '' : (/\n\n$/.test(before) ? '' : (before.slice(-1) === '\n' ? '\n' : '\n\n'));
      var tail = after === '' ? '' : (/^\n\n/.test(after) ? '' : (after.charAt(0) === '\n' ? '\n' : '\n\n'));
      ta.value = before + lead + text + tail + after;
      var pos = (before + lead + text).length;
      ta.focus();
      try { ta.setSelectionRange(pos, pos); } catch (e) {}
      Admin.refreshBodyImages();
    },

    /* the pictures in the body, shown under the field as they are written */
    refreshBodyImages: function () {
      var box = document.getElementById('bodyImgs');
      var form = document.getElementById('postForm');
      if (!box || !form) return;
      var ta = form.querySelector('[name=body]');
      var imgs = inlineImages(ta ? ta.value : '');
      box.innerHTML = '';
      if (!imgs.length) {
        var p = document.createElement('p');
        p.className = 'bodyimgs__none';
        p.textContent = 'مفيش صور جوه الموضوع. الصورة اللي فوق هي صورة الخبر.';
        box.appendChild(p);
        return;
      }
      imgs.forEach(function (im) {
        var row = document.createElement('div');
        row.className = 'bodyimgs__row';
        var img = document.createElement('img');
        img.src = im.url;
        img.alt = '';
        var meta = document.createElement('div');
        meta.className = 'bodyimgs__meta';
        var c = document.createElement('span');
        c.className = 'bodyimgs__cap';
        c.textContent = im.caption || 'من غير تعليق';
        var r = document.createElement('span');
        r.className = 'bodyimgs__credit';
        r.textContent = im.credit || 'من غير سطر حقوق';
        meta.appendChild(c);
        meta.appendChild(r);
        var rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'btn btn--ghost';
        rm.textContent = 'شيل';
        rm.addEventListener('click', function () { Admin.removeBodyImage(im.line); });
        row.appendChild(img);
        row.appendChild(meta);
        row.appendChild(rm);
        box.appendChild(row);
      });
    },

    removeBodyImage: function (line) {
      var form = document.getElementById('postForm');
      if (!form) return;
      var ta = form.querySelector('[name=body]');
      if (!ta) return;
      var lines = ta.value.replace(/\r\n?/g, '\n').split('\n');
      lines.splice(line, 1);
      ta.value = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      Admin.refreshBodyImages();
      Admin.say('اتشالت الصورة من النص.');
    },

    /* shrink before the upload: a 12MP phone photo should not be a 6 MB request */
    prepare: function (file) {
      return new Promise(function (resolve, reject) {
        if (!file || !/^image\//.test(file.type || '')) return reject(new Error('not an image'));
        /* a PNG keeps its alpha: no canvas, no white behind it, no JPEG */
        if (/png$/i.test(file.type || '') || /\.png$/i.test(file.name || '')) return resolve(file);
        var src = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          try {
            var max = 1800;
            var w = img.naturalWidth, h = img.naturalHeight;
            if (!w || !h) { URL.revokeObjectURL(src); return resolve(file); }
            if (w > max) { h = Math.round(h * max / w); w = max; }
            var c = document.createElement('canvas');
            c.width = w; c.height = h;
            var ctx = c.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            c.toBlob(function (blob) {
              URL.revokeObjectURL(src);
              if (!blob) return resolve(file);
              blob.name = 'cover.jpg';
              resolve(blob);
            }, 'image/jpeg', 0.86);
          } catch (err) {
            URL.revokeObjectURL(src);
            resolve(file);
          }
        };
        img.onerror = function () { URL.revokeObjectURL(src); reject(new Error('decode failed')); };
        img.src = src;
      });
    },

    /* a cover image goes into the public covers bucket, under the editor's token */
    upload: function (file, prefix) {
      var name = (prefix || '') + 'c' + Date.now() + '-' + String(file.name || 'cover.jpg').replace(/[^A-Za-z0-9._-]/g, '_');
      return fetch(base() + '/storage/v1/object/covers/' + encodeURIComponent(name), {
        method: 'POST',
        headers: {
          apikey: cfg().supabaseAnonKey,
          Authorization: 'Bearer ' + token(),
          'Content-Type': file.type || 'image/jpeg',
          'cache-control': '31536000',
          'x-upsert': 'true'
        },
        body: file
      }).then(function (r) {
        if (!r.ok) return r.text().then(function (x) { throw new Error(x); });
        return base() + '/storage/v1/object/public/covers/' + encodeURIComponent(name);
      });
    },




    /* ---------------- Egyptian projects ---------------- */
    projects: function () {
      if (!document.getElementById('projectsCard')) return;
      showEl('projectsCard', true);
      Admin.projectsList();
      var form = document.getElementById('projForm');
      if (!form) return;
      var cf = document.getElementById('projCoverFile');
      if (cf) cf.addEventListener('change', function () {
        var file = cf.files && cf.files[0];
        if (!file) return;
        Admin.say2('projMsg', 'جارٍ تجهيز الصورة…');
        Admin.prepare(file).then(function (out) {
          Admin.say2('projMsg', 'جارٍ رفع الصورة…');
          return Admin.upload(out, 'projects/');
        }).then(function (url) {
          form.cover.value = url;
          Admin.mediaPreview('projCoverPreview', 'projCoverImg', 'projCoverEmpty', 'projCoverRemove', url, 'مفيش صورة.');
          Admin.say2('projMsg', 'اترفعت الصورة.');
        }).catch(function (e) {
          Admin.say2('projMsg', failed('projcover', e, 'مش قادر أرفع الصورة دي. جرّب صورة أصغر.'), true);
        }).then(function () { cf.value = ''; });
      });
      var rm = document.getElementById('projCoverRemove');
      if (rm) rm.addEventListener('click', function () {
        form.cover.value = '';
        Admin.mediaPreview('projCoverPreview', 'projCoverImg', 'projCoverEmpty', 'projCoverRemove', '', 'مفيش صورة.');
      });
      var cancel = document.getElementById('projCancel');
      if (cancel) cancel.addEventListener('click', function () { Admin.projReset(); });
      form.addEventListener('submit', function (e) { e.preventDefault(); Admin.projSave(); });
    },

    mediaPreview: function (boxId, imgId, emptyId, rmId, url, emptyText) {
      var box = document.getElementById(boxId), img = document.getElementById(imgId);
      var empty = document.getElementById(emptyId), rm = document.getElementById(rmId);
      if (!box || !img) return;
      if (url) {
        img.src = url; box.hidden = false;
        if (empty) empty.hidden = true;
        if (rm) rm.hidden = false;
      } else {
        img.removeAttribute('src'); box.hidden = true;
        if (empty) { empty.hidden = false; empty.textContent = emptyText || 'مفيش صورة.'; }
        if (rm) rm.hidden = true;
      }
    },

    projReset: function () {
      var form = document.getElementById('projForm');
      if (!form) return;
      form.reset();
      form.dataset.id = '';
      form.cover.value = '';
      var save = document.getElementById('projSave');
      if (save) save.textContent = 'أضف مشروعًا';
      var cancel = document.getElementById('projCancel');
      if (cancel) cancel.hidden = true;
      Admin.mediaPreview('projCoverPreview', 'projCoverImg', 'projCoverEmpty', 'projCoverRemove', '', 'مفيش صورة.');
    },

    projSave: function () {
      var form = document.getElementById('projForm');
      if (!form) return;
      var id = form.dataset.id || '';
      var title = form.querySelector('[name=title]').value.trim();
      if (!title) { Admin.say2('projMsg', 'العنوان مطلوب.', true); return; }
      var slug = form.querySelector('[name=slug]').value.trim() ||
        title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80) || ('project-' + Date.now());
      var yearRaw = form.querySelector('[name=year]').value.trim();
      var year = yearRaw ? Number(yearRaw) : null;
      if (yearRaw && (!year || year < 1800 || year > 2100)) { Admin.say2('projMsg', 'السنة لازم تكون رقم زي 2025.', true); return; }
      var sortRaw = form.querySelector('[name=sort]').value.trim();
      var payload = {
        slug: slug,
        title: title,
        deck: form.querySelector('[name=deck]').value.trim() || null,
        city: form.querySelector('[name=city]').value.trim() || null,
        governorate: form.querySelector('[name=governorate]').value.trim() || null,
        architect: form.querySelector('[name=architect]').value.trim() || null,
        year: year,
        category: form.querySelector('[name=category]').value.trim() || null,
        status: form.querySelector('[name=status]').value,
        body: String(form.querySelector('[name=body]').value || '').trim(),
        cover: form.cover.value.trim() || null,
        cover_caption: form.querySelector('[name=cover_caption]').value.trim() || null,
        cover_credit: form.querySelector('[name=cover_credit]').value.trim() || null,
        sources: textToSources(form.querySelector('[name=sources]').value),
        verified: form.querySelector('[name=verified]').value,
        sort: sortRaw ? Number(sortRaw) : null,
        /* published is nullable in the table: set it explicitly every time */
        published: !!form.querySelector('[name=published]').checked
      };
      var req = id
        ? api('projects?id=eq.' + id, { method: 'PATCH', body: payload, headers: { Prefer: 'return=minimal' } })
        : api('projects', { method: 'POST', body: payload, headers: { Prefer: 'return=minimal' } });
      req.then(function () {
        Admin.say2('projMsg', (id ? 'تم تعديل المشروع. ' : 'تمت إضافة المشروع. ') +
          (payload.published ? 'وهو منشور على الموقع.' : 'وهو محفوظ كمسودة ومش ظاهر على الموقع لحد ما تعلّم «منشور».'));
        Admin.projReset();
        Admin.projectsList();
      }).catch(function (e) {
        Admin.say2('projMsg', Admin.whyFail(e, 'المشاريع'), true);
      });
    },

    projectsList: function () {
      var host = document.getElementById('projList');
      if (!host) return;
      api('projects?select=*&order=sort.asc.nullslast,created_at.desc').then(function (rows) {
        host.innerHTML = '';
        if (!rows || !rows.length) {
          var p = document.createElement('p');
          p.className = 'bookrows__none';
          p.textContent = 'مفيش مشاريع لسه.';
          host.appendChild(p);
          return;
        }
        rows.forEach(function (r) {
          var row = document.createElement('div');
          row.className = 'bookrows__row';
          var thumb = document.createElement('div');
          thumb.className = 'bookrows__thumb';
          if (r.cover) {
            var img = document.createElement('img');
            img.src = r.cover; img.alt = '';
            img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
            thumb.appendChild(img);
          }
          var meta = document.createElement('div');
          meta.className = 'bookrows__meta';
          var t = document.createElement('span');
          t.className = 'bookrows__t';
          t.textContent = r.title || '';
          var sub = document.createElement('span');
          sub.className = 'bookrows__sub';
          sub.textContent = [r.city, r.year ? String(r.year) : '', r.published ? 'منشور' : 'مسودة'].filter(Boolean).join(' · ');
          meta.appendChild(t); meta.appendChild(sub);
          var acts = document.createElement('div');
          acts.className = 'bookrows__acts';
          var ed = document.createElement('button');
          ed.type = 'button'; ed.className = 'mini'; ed.textContent = 'تعديل';
          ed.addEventListener('click', function () { Admin.projEdit(r); });
          var del = document.createElement('button');
          del.type = 'button'; del.className = 'mini'; del.textContent = 'حذف';
          del.addEventListener('click', function () { Admin.projDelete(r); });
          acts.appendChild(ed); acts.appendChild(del);
          row.appendChild(thumb); row.appendChild(meta); row.appendChild(acts);
          host.appendChild(row);
        });
      }).catch(function (e) {
        host.innerHTML = '';
        var p = document.createElement('p');
        p.className = 'bookrows__none';
        p.textContent = 'مش قادر أقرأ قايمة المشاريع دلوقتي.';
        host.appendChild(p);
        logErr('projects.list', e);
      });
    },

    projEdit: function (r) {
      var form = document.getElementById('projForm');
      if (!form) return;
      form.dataset.id = r.id;
      ['title', 'slug', 'deck', 'city', 'governorate', 'architect', 'category'].forEach(function (k) {
        form.querySelector('[name=' + k + ']').value = r[k] || '';
      });
      form.querySelector('[name=year]').value = r.year == null ? '' : String(r.year);
      form.querySelector('[name=status]').value = r.status || 'built';
      form.querySelector('[name=verified]').value = r.verified || 'pending';
      form.querySelector('[name=sort]').value = r.sort == null ? '' : String(r.sort);
      form.querySelector('[name=body]').value = typeof r.body === 'string' ? r.body : '';
      form.querySelector('[name=sources]').value = sourcesToText(r.sources);
      form.querySelector('[name=cover_caption]').value = r.cover_caption || '';
      form.querySelector('[name=cover_credit]').value = r.cover_credit || '';
      form.querySelector('[name=published]').checked = !!r.published;
      form.cover.value = r.cover || '';
      Admin.mediaPreview('projCoverPreview', 'projCoverImg', 'projCoverEmpty', 'projCoverRemove', r.cover || '', 'مفيش صورة.');
      var save = document.getElementById('projSave');
      if (save) save.textContent = 'احفظ التعديل';
      var cancel = document.getElementById('projCancel');
      if (cancel) cancel.hidden = false;
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },

    projDelete: function (r) {
      if (!window.confirm('تشيل مشروع «' + (r.title || '') + '»؟')) return;
      api('projects?id=eq.' + r.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).then(function () {
        Admin.say2('projMsg', 'اتشال المشروع.');
        Admin.projectsList();
      }).catch(function (e) { Admin.say2('projMsg', Admin.whyFail(e, 'المشاريع'), true); });
    },

    /* ---------------- the practices directory ---------------- */
    practices: function () {
      if (!document.getElementById('practicesCard')) return;
      showEl('practicesCard', true);
      Admin.practicesList();
      var form = document.getElementById('pracForm');
      if (!form) return;
      var cancel = document.getElementById('pracCancel');
      if (cancel) cancel.addEventListener('click', function () { Admin.pracReset(); });
      form.addEventListener('submit', function (e) { e.preventDefault(); Admin.pracSave(); });
    },

    pracReset: function () {
      var form = document.getElementById('pracForm');
      if (!form) return;
      form.reset();
      form.dataset.id = '';
      var save = document.getElementById('pracSave');
      if (save) save.textContent = 'أضف مكتبًا';
      var cancel = document.getElementById('pracCancel');
      if (cancel) cancel.hidden = true;
    },

    pracSave: function () {
      var form = document.getElementById('pracForm');
      if (!form) return;
      var id = form.dataset.id || '';
      var name = form.querySelector('[name=name]').value.trim();
      if (!name) { Admin.say2('pracMsg', 'الاسم مطلوب.', true); return; }
      var slug = form.querySelector('[name=slug]').value.trim() ||
        (form.querySelector('[name=name_en]').value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')) ||
        ('practice-' + Date.now());
      var fy = form.querySelector('[name=founded_year]').value.trim();
      var payload = {
        slug: slug,
        name: name,
        name_en: form.querySelector('[name=name_en]').value.trim() || null,
        founder: form.querySelector('[name=founder]').value.trim() || null,
        founded_year: fy ? Number(fy) : null,
        city: form.querySelector('[name=city]').value.trim() || null,
        governorate: form.querySelector('[name=governorate]').value.trim() || null,
        disciplines: form.querySelector('[name=disciplines]').value.trim() || null,
        about: form.querySelector('[name=about]').value.trim() || null,
        body: String(form.querySelector('[name=body]').value || '').trim(),
        website: form.querySelector('[name=website]').value.trim() || null,
        email: form.querySelector('[name=email]').value.trim() || null,
        phone: form.querySelector('[name=phone]').value.trim() || null,
        address: form.querySelector('[name=address]').value.trim() || null,
        sources: textToSources(form.querySelector('[name=sources]').value),
        published: !!form.querySelector('[name=published]').checked,
        paid: !!form.querySelector('[name=paid]').checked
      };
      var req = id
        ? api('practices?id=eq.' + id, { method: 'PATCH', body: payload, headers: { Prefer: 'return=minimal' } })
        : api('practices', { method: 'POST', body: payload, headers: { Prefer: 'return=minimal' } });
      req.then(function () {
        Admin.say2('pracMsg', (id ? 'تم تعديل المكتب. ' : 'تمت إضافة المكتب. ') +
          (payload.published ? 'وهو ظاهر في الدليل.' : 'وهو محفوظ كمسودة ومش ظاهر لحد ما تعلّم «منشور».'));
        Admin.pracReset();
        Admin.practicesList();
      }).catch(function (e) {
        Admin.say2('pracMsg', Admin.whyFail(e, 'المكاتب'), true);
      });
    },

    practicesList: function () {
      var host = document.getElementById('pracList');
      if (!host) return;
      api('practices?select=*&order=sort.asc.nullslast,created_at.desc').then(function (rows) {
        host.innerHTML = '';
        if (!rows || !rows.length) {
          var p = document.createElement('p');
          p.className = 'bookrows__none';
          p.textContent = 'مفيش مكاتب لسه.';
          host.appendChild(p);
          return;
        }
        rows.forEach(function (r) {
          var row = document.createElement('div');
          row.className = 'bookrows__row';
          var thumb = document.createElement('div');
          thumb.className = 'bookrows__thumb';
          var meta = document.createElement('div');
          meta.className = 'bookrows__meta';
          var t = document.createElement('span');
          t.className = 'bookrows__t';
          t.textContent = r.name || '';
          var sub = document.createElement('span');
          sub.className = 'bookrows__sub';
          sub.textContent = [r.city, r.published ? 'منشور' : 'مسودة'].filter(Boolean).join(' · ');
          meta.appendChild(t); meta.appendChild(sub);
          var acts = document.createElement('div');
          acts.className = 'bookrows__acts';
          var ed = document.createElement('button');
          ed.type = 'button'; ed.className = 'mini'; ed.textContent = 'تعديل';
          ed.addEventListener('click', function () { Admin.pracEdit(r); });
          var del = document.createElement('button');
          del.type = 'button'; del.className = 'mini'; del.textContent = 'حذف';
          del.addEventListener('click', function () { Admin.pracDelete(r); });
          acts.appendChild(ed); acts.appendChild(del);
          row.appendChild(thumb); row.appendChild(meta); row.appendChild(acts);
          host.appendChild(row);
        });
      }).catch(function (e) {
        host.innerHTML = '';
        var p = document.createElement('p');
        p.className = 'bookrows__none';
        p.textContent = 'مش قادر أقرأ الدليل دلوقتي.';
        host.appendChild(p);
        logErr('practices.list', e);
      });
    },

    pracEdit: function (r) {
      var form = document.getElementById('pracForm');
      if (!form) return;
      form.dataset.id = r.id;
      ['name', 'name_en', 'slug', 'founder', 'city', 'governorate', 'disciplines', 'about', 'website', 'email', 'phone', 'address'].forEach(function (k) {
        form.querySelector('[name=' + k + ']').value = r[k] || '';
      });
      form.querySelector('[name=founded_year]').value = r.founded_year == null ? '' : String(r.founded_year);
      form.querySelector('[name=body]').value = typeof r.body === 'string' ? r.body : '';
      form.querySelector('[name=sources]').value = sourcesToText(r.sources);
      form.querySelector('[name=published]').checked = !!r.published;
      form.querySelector('[name=paid]').checked = !!r.paid;
      var save = document.getElementById('pracSave');
      if (save) save.textContent = 'احفظ التعديل';
      var cancel = document.getElementById('pracCancel');
      if (cancel) cancel.hidden = false;
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },

    pracDelete: function (r) {
      if (!window.confirm('تشيل «' + (r.name || '') + '» من الدليل؟')) return;
      api('practices?id=eq.' + r.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).then(function () {
        Admin.say2('pracMsg', 'اتشال المكتب.');
        Admin.practicesList();
      }).catch(function (e) { Admin.say2('pracMsg', Admin.whyFail(e, 'المكاتب'), true); });
    },

    /* ---------------- sponsors ---------------- */
    /* the reason the database gave, said in one plain Arabic line; the raw
       response still goes to the console */
    whyFail: function (e, what) {
      var raw = String((e && e.message) || '');
      logErr('whyFail', e);
      var status = (raw.match(/^(\d{3})/) || [])[1] || '';
      var body = raw.slice(status.length).trim();
      var msg = '', code = '';
      try {
        var j = JSON.parse(body);
        msg = String(j.message || j.error_description || j.error || '');
        code = String(j.code || '');
      } catch (x) { msg = body; }
      if (status === '401') return 'الجلسة انتهت. اطلع وادخل تاني وبعدين جرب.';
      if (status === '403' || /row-level security|permission denied/i.test(msg)) {
        return 'الحساب اللي داخل مش مسموح له يعدل ' + what + ' في قاعدة البيانات.';
      }
      if (/not-null|null value in column/i.test(msg)) {
        var col = (msg.match(/column "([^"]+)"/) || [])[1] || '';
        return 'فيه خانة مطلوبة فاضية' + (col ? ' (' + col + ')' : '') + '. كمّلها وأعد الحفظ.';
      }
      if (/check constraint/i.test(msg)) {
        var cname = (msg.match(/constraint "([^"]+)"/) || [])[1] || '';
        if (/placement/i.test(msg + ' ' + cname)) return 'المكان لازم يكون «جانب المحتوى» أو «أسفل المحتوى» بس.';
        return 'فيه قيمة مرفوضة' + (cname ? ' (' + cname + ')' : '') + '. راجع الخانات وأعد الحفظ.';
      }
      if (/invalid input syntax|invalid date/i.test(msg)) return 'فيه تاريخ أو رقم مكتوب بشكل غلط.';
      if (/duplicate key/i.test(msg)) return 'فيه سجل بنفس البيانات موجود بالفعل.';
      if (!status) return 'مش قادر أوصل للسيرفر. اتأكد من النت وجرب تاني.';
      return 'الرفض جاي من قاعدة البيانات (' + status + (code ? ' ' + code : '') + '). التفاصيل في الكونسول.';
    },

    sponsors: function () {
      if (!document.getElementById('sponsorsCard')) return;
      showEl('sponsorsCard', true);
      Admin.sponsorsList();
      var form = document.getElementById('sponsorForm');
      if (!form) return;
      var lf = document.getElementById('sponsorLogoFile');
      if (lf) lf.addEventListener('change', function () {
        var file = lf.files && lf.files[0];
        if (!file) return;
        Admin.say2('sponsorMsg', 'جارٍ تجهيز الشعار…');
        Admin.prepare(file).then(function (out) {
          Admin.say2('sponsorMsg', 'جارٍ رفع الشعار…');
          return Admin.upload(out, 'sponsors/');
        }).then(function (url) {
          form.logo.value = url;
          Admin.sponsorLogo(url);
          Admin.say2('sponsorMsg', 'اترفع الشعار.');
        }).catch(function (e) {
          Admin.say2('sponsorMsg', failed('sponsorlogo', e, 'مش قادر أرفع الشعار ده. جرّب صورة أصغر.'), true);
        }).then(function () { lf.value = ''; });
      });
      var lr = document.getElementById('sponsorLogoRemove');
      if (lr) lr.addEventListener('click', function () { form.logo.value = ''; Admin.sponsorLogo(''); });
      var cancel = document.getElementById('sponsorCancel');
      if (cancel) cancel.addEventListener('click', function () { Admin.sponsorReset(); });
      form.addEventListener('submit', function (e) { e.preventDefault(); Admin.sponsorSave(); });
    },

    sponsorLogo: function (url) {
      var box = document.getElementById('sponsorLogoPreview');
      var img = document.getElementById('sponsorLogoImg');
      var empty = document.getElementById('sponsorLogoEmpty');
      var rm = document.getElementById('sponsorLogoRemove');
      if (!box || !img) return;
      if (url) {
        img.src = url;
        box.hidden = false;
        if (empty) empty.hidden = true;
        if (rm) rm.hidden = false;
      } else {
        img.removeAttribute('src');
        box.hidden = true;
        if (empty) empty.hidden = false;
        if (rm) rm.hidden = true;
      }
    },

    sponsorReset: function () {
      var form = document.getElementById('sponsorForm');
      if (!form) return;
      form.reset();
      form.dataset.id = '';
      form.logo.value = '';
      var save = document.getElementById('sponsorSave');
      if (save) save.textContent = 'أضف راعياً';
      var cancel = document.getElementById('sponsorCancel');
      if (cancel) cancel.hidden = true;
      Admin.sponsorLogo('');
    },

    sponsorSave: function () {
      var form = document.getElementById('sponsorForm');
      if (!form) return;
      var id = form.dataset.id || '';
      var name = form.querySelector('[name=name]').value.trim();
      if (!name) { Admin.say2('sponsorMsg', 'اسم الشركة مطلوب.', true); return; }
      var link = form.querySelector('[name=link]').value.trim();
      if (link && !/^https?:\/\//i.test(link)) { Admin.say2('sponsorMsg', 'الرابط لازم يبدأ بـ http أو https.', true); return; }
      var start = form.querySelector('[name=starts_at]').value || null;
      var end = form.querySelector('[name=ends_at]').value || null;
      if (start && end && end < start) { Admin.say2('sponsorMsg', 'تاريخ النهاية قبل البداية.', true); return; }
      var sortRaw = form.querySelector('[name=sort]').value.trim();
      var place = form.querySelector('[name=placement]').value;
      if (['below', 'side_right', 'side_left'].indexOf(place) === -1) place = 'below';
      var payload = {
        name: name,
        quote: form.querySelector('[name=quote]').value.trim() || null,
        link: link || null,
        logo: form.logo.value.trim() || null,
        placement: place,
        starts_at: start,
        ends_at: end,
        sort: sortRaw ? Number(sortRaw) : null
      };
      if (!id) {
        /* on a new row, leave out what he did not fill: a column with a default
           must not be sent as null */
        payload.active = true;
        ['quote', 'link', 'logo', 'starts_at', 'ends_at', 'sort'].forEach(function (k) {
          if (payload[k] === null) delete payload[k];
        });
      }
      var req = id
        ? api('sponsors?id=eq.' + id, { method: 'PATCH', body: payload, headers: { Prefer: 'return=minimal' } })
        : api('sponsors', { method: 'POST', body: payload, headers: { Prefer: 'return=minimal' } });
      req.then(function () {
        Admin.say2('sponsorMsg', id ? 'تم تعديل الراعي.' : 'تمت إضافة الراعي.');
        Admin.sponsorReset();
        Admin.sponsorsList();
      }).catch(function (e) {
        Admin.say2('sponsorMsg', Admin.whyFail(e, 'الراعي'), true);
      });
    },

    sponsorsList: function () {
      var host = document.getElementById('sponsorList');
      if (!host) return;
      api('sponsors?select=*&order=sort.asc.nullslast,created_at.desc').then(function (rows) {
        host.innerHTML = '';
        if (!rows || !rows.length) {
          var p = document.createElement('p');
          p.className = 'sponsorrows__none';
          p.textContent = 'مفيش رعاة. الموقع بيشتغل عادي من غيرهم.';
          host.appendChild(p);
          return;
        }
        rows.forEach(function (sp) {
          var row = document.createElement('div');
          row.className = 'sponsorrows__row';
          var thumb = document.createElement('div');
          thumb.className = 'sponsorrows__thumb';
          if (sp.logo) {
            var img = document.createElement('img');
            img.src = sp.logo;
            img.alt = '';
            img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
            thumb.appendChild(img);
          }
          var meta = document.createElement('div');
          meta.className = 'sponsorrows__meta';
          var t = document.createElement('span');
          t.className = 'sponsorrows__t';
          t.textContent = sp.name || '';
          var sub = document.createElement('span');
          sub.className = 'sponsorrows__sub';
          sub.textContent = (sp.placement === 'side_right' ? 'جانب المحتوى يمين' : sp.placement === 'side_left' ? 'جانب المحتوى شمال' : 'أسفل المحتوى')
            + (sp.starts_at ? ' · من ' + String(sp.starts_at).slice(0, 10) : '')
            + (sp.ends_at ? ' · إلى ' + String(sp.ends_at).slice(0, 10) : '');
          var st = document.createElement('span');
          var state = Admin.sponsorState(sp);
          st.className = 'sponsorrows__state sponsorrows__state--' + state.key;
          st.textContent = state.label;
          meta.appendChild(t);
          meta.appendChild(sub);
          meta.appendChild(st);
          var acts = document.createElement('div');
          acts.className = 'sponsorrows__acts';
          var ed = document.createElement('button');
          ed.type = 'button'; ed.className = 'mini'; ed.textContent = 'تعديل';
          ed.addEventListener('click', function () { Admin.sponsorEdit(sp); });
          var del = document.createElement('button');
          del.type = 'button'; del.className = 'mini'; del.textContent = 'حذف';
          del.addEventListener('click', function () { Admin.sponsorDelete(sp); });
          acts.appendChild(ed);
          acts.appendChild(del);
          row.appendChild(thumb);
          row.appendChild(meta);
          row.appendChild(acts);
          host.appendChild(row);
        });
      }).catch(function (e) {
        host.innerHTML = '';
        var p = document.createElement('p');
        p.className = 'sponsorrows__none';
        p.textContent = 'مش قادر أقرأ قايمة الرعاة دلوقتي.';
        host.appendChild(p);
        logErr('sponsors.list', e);
      });
    },

    sponsorState: function (sp) {
      var now = Date.now();
      if (sp.active === false) return { key: 'off', label: 'موقوف' };
      if (sp.starts_at && new Date(sp.starts_at).getTime() > now) return { key: 'future', label: 'لم يبدأ' };
      if (sp.ends_at && new Date(sp.ends_at).getTime() < now) return { key: 'done', label: 'منتهي' };
      return { key: 'live', label: 'شغّال دلوقتي' };
    },

    sponsorEdit: function (sp) {
      var form = document.getElementById('sponsorForm');
      if (!form) return;
      form.dataset.id = sp.id;
      form.querySelector('[name=name]').value = sp.name || '';
      form.querySelector('[name=link]').value = sp.link || '';
      form.querySelector('[name=quote]').value = sp.quote || '';
      form.querySelector('[name=placement]').value = ['below', 'side_right', 'side_left'].indexOf(sp.placement) > -1 ? sp.placement : 'below';
      form.querySelector('[name=sort]').value = sp.sort == null ? '' : String(sp.sort);
      form.querySelector('[name=starts_at]').value = sp.starts_at ? String(sp.starts_at).slice(0, 10) : '';
      form.querySelector('[name=ends_at]').value = sp.ends_at ? String(sp.ends_at).slice(0, 10) : '';
      form.logo.value = sp.logo || '';
      Admin.sponsorLogo(sp.logo || '');
      var save = document.getElementById('sponsorSave');
      if (save) save.textContent = 'احفظ التعديل';
      var cancel = document.getElementById('sponsorCancel');
      if (cancel) cancel.hidden = false;
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },

    sponsorDelete: function (sp) {
      if (!window.confirm('تشيل راعي «' + sp.name + '» من الموقع؟')) return;
      api('sponsors?id=eq.' + sp.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).then(function () {
        Admin.say2('sponsorMsg', 'اتشال الراعي.');
        Admin.sponsorsList();
      }).catch(function (e) {
        Admin.say2('sponsorMsg', failed('sponsor.delete', e, 'مش قادر أشيل الراعي ده. جرب تاني.'), true);
      });
    },

    /* ---------------- books ---------------- */
    /* public.books is the library. The cover is optional: a Drive link gives
       one, and the page falls back to a typed card when there is none. */
    say2: function (id, text, bad) {
      var n = document.getElementById(id);
      if (!n) return;
      n.className = 'notice' + (bad ? ' notice--err' : '');
      n.textContent = text;
      n.hidden = false;
    },

    books: function () {
      if (!document.getElementById('booksCard')) return;
      showEl('booksCard', true);
      Admin.booksList();
      var form = document.getElementById('bookForm');
      if (!form) return;
      var cf = document.getElementById('bookCoverFile');
      if (cf) cf.addEventListener('change', function () {
        var file = cf.files && cf.files[0];
        if (!file) return;
        Admin.say2('bookMsg', 'جارٍ تجهيز الغلاف…');
        Admin.prepare(file).then(function (out) {
          Admin.say2('bookMsg', 'جارٍ رفع الغلاف…');
          return Admin.upload(out, 'books/');
        }).then(function (url) {
          form.cover.value = url;
          Admin.bookPreview();
          Admin.say2('bookMsg', 'اترفع الغلاف.');
        }).catch(function (e) {
          Admin.say2('bookMsg', failed('bookcover', e, 'مش قادر أرفع الغلاف ده. جرّب صورة أصغر.'), true);
        }).then(function () { cf.value = ''; });
      });
      var rm = document.getElementById('bookCoverRemove');
      if (rm) rm.addEventListener('click', function () {
        form.cover.value = '';
        Admin.bookPreview();
      });
      var link = form.querySelector('[name=link]');
      if (link) link.addEventListener('input', function () { if (!form.cover.value) Admin.bookPreview(); });
      var cancel = document.getElementById('bookCancel');
      if (cancel) cancel.addEventListener('click', function () { Admin.bookReset(); });
      form.addEventListener('submit', function (e) { e.preventDefault(); Admin.bookSave(); });
      Admin.bookPreview();
    },

    bookPreview: function () {
      var form = document.getElementById('bookForm');
      if (!form) return;
      var box = document.getElementById('bookCoverPreview');
      var img = document.getElementById('bookCoverImg');
      var empty = document.getElementById('bookCoverEmpty');
      var rm = document.getElementById('bookCoverRemove');
      if (!box || !img) return;
      var stored = (form.cover.value || '').trim();
      var link = (form.querySelector('[name=link]') || {}).value || '';
      var src = stored || (window.RZ && RZ.driveThumb ? RZ.driveThumb(link) : '');
      if (rm) rm.hidden = !stored;
      if (!src) {
        img.removeAttribute('src');
        box.hidden = true;
        if (empty) { empty.hidden = false; empty.textContent = 'مفيش غلاف. لو الرابط درايف الغلاف بييجي منه، أو ارفع صورة.'; }
        return;
      }
      img.onerror = function () {
        box.hidden = true;
        if (empty) {
          empty.hidden = false;
          empty.textContent = stored
            ? 'الغلاف مش ظاهر.'
            : 'درايف مش راضي يعرض الغلاف (يمكن الملف مش متاح للكل). على الموقع هيظهر كارت بالعنوان بدل الغلاف.';
        }
      };
      img.onload = function () { box.hidden = false; if (empty) empty.hidden = true; };
      img.src = src;
    },

    bookReset: function () {
      var form = document.getElementById('bookForm');
      if (!form) return;
      form.reset();
      form.dataset.id = '';
      form.cover.value = '';
      var save = document.getElementById('bookSave');
      if (save) save.textContent = 'أضف الكتاب';
      var cancel = document.getElementById('bookCancel');
      if (cancel) cancel.hidden = true;
      Admin.bookPreview();
    },

    bookSave: function () {
      var form = document.getElementById('bookForm');
      if (!form) return;
      var id = form.dataset.id || '';
      var title = form.querySelector('[name=title]').value.trim();
      var link = form.querySelector('[name=link]').value.trim();
      if (!title || !link) {
        Admin.say2('bookMsg', 'العنوان والرابط مطلوبين. الباقي اختياري.', true);
        return;
      }
      if (!/^https?:\/\//i.test(link)) {
        Admin.say2('bookMsg', 'الرابط لازم يبدأ بـ http أو https.', true);
        return;
      }
      var yearRaw = form.querySelector('[name=year]').value.trim();
      var year = yearRaw ? Number(yearRaw) : null;
      if (yearRaw && (!year || year < 1000 || year > 2100)) {
        Admin.say2('bookMsg', 'السنة لازم تكون رقم زي 1998.', true);
        return;
      }
      var sortRaw = form.querySelector('[name=sort]').value.trim();
      var payload = {
        title: title,
        link: link,
        quote: form.querySelector('[name=quote]').value.trim() || null,
        author: form.querySelector('[name=author]').value.trim() || null,
        year: year,
        sort: sortRaw ? Number(sortRaw) : null,
        cover: form.cover.value.trim() || null
      };
      var req = id
        ? api('books?id=eq.' + id, { method: 'PATCH', body: payload, headers: { Prefer: 'return=minimal' } })
        : api('books', { method: 'POST', body: payload, headers: { Prefer: 'return=minimal' } });
      req.then(function () {
        Admin.say2('bookMsg', id ? 'تم تعديل الكتاب.' : 'تمت إضافة الكتاب.');
        Admin.bookReset();
        Admin.booksList();
      }).catch(function (e) {
        Admin.say2('bookMsg', failed('book.save', e, 'مش قادر أحفظ الكتاب ده. جرب تاني، ولو كل مرة تفشل اطلع وادخل تاني.'), true);
      });
    },

    booksList: function () {
      var host = document.getElementById('bookList');
      if (!host) return;
      api('books?select=*&order=sort.asc.nullslast,created_at.desc').then(function (rows) {
        host.innerHTML = '';
        if (!rows || !rows.length) {
          var p = document.createElement('p');
          p.className = 'bookrows__none';
          p.textContent = 'مفيش كتب لسه. أول كتاب تضيفه هيظهر هنا وفي صفحة المكتبة.';
          host.appendChild(p);
          return;
        }
        rows.forEach(function (b) {
          var row = document.createElement('div');
          row.className = 'bookrows__row';
          var thumb = document.createElement('div');
          thumb.className = 'bookrows__thumb';
          var src = b.cover || (window.RZ && RZ.driveThumb ? RZ.driveThumb(b.link) : '');
          if (src) {
            var img = document.createElement('img');
            img.src = src;
            img.alt = '';
            img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
            thumb.appendChild(img);
          }
          var meta = document.createElement('div');
          meta.className = 'bookrows__meta';
          var t = document.createElement('span');
          t.className = 'bookrows__t';
          t.textContent = b.title || '';
          var sub = document.createElement('span');
          sub.className = 'bookrows__sub';
          sub.textContent = [b.author, b.year ? String(b.year) : ''].filter(Boolean).join(' · ');
          meta.appendChild(t);
          if (sub.textContent) meta.appendChild(sub);
          var acts = document.createElement('div');
          acts.className = 'bookrows__acts';
          var ed = document.createElement('button');
          ed.type = 'button';
          ed.className = 'mini';
          ed.textContent = 'تعديل';
          ed.addEventListener('click', function () { Admin.bookEdit(b); });
          var del = document.createElement('button');
          del.type = 'button';
          del.className = 'mini';
          del.textContent = 'حذف';
          del.addEventListener('click', function () { Admin.bookDelete(b); });
          acts.appendChild(ed);
          acts.appendChild(del);
          row.appendChild(thumb);
          row.appendChild(meta);
          row.appendChild(acts);
          host.appendChild(row);
        });
      }).catch(function (e) {
        host.innerHTML = '';
        var p = document.createElement('p');
        p.className = 'bookrows__none';
        p.textContent = 'مش قادر أقرأ قايمة الكتب دلوقتي.';
        host.appendChild(p);
        logErr('books.list', e);
      });
    },

    bookEdit: function (b) {
      var form = document.getElementById('bookForm');
      if (!form) return;
      form.dataset.id = b.id;
      form.querySelector('[name=title]').value = b.title || '';
      form.querySelector('[name=link]').value = b.link || '';
      form.querySelector('[name=quote]').value = b.quote || '';
      form.querySelector('[name=author]').value = b.author || '';
      form.querySelector('[name=year]').value = b.year == null ? '' : String(b.year);
      form.querySelector('[name=sort]').value = b.sort == null ? '' : String(b.sort);
      form.cover.value = b.cover || '';
      var save = document.getElementById('bookSave');
      if (save) save.textContent = 'احفظ التعديل';
      var cancel = document.getElementById('bookCancel');
      if (cancel) cancel.hidden = false;
      Admin.bookPreview();
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },

    bookDelete: function (b) {
      if (!window.confirm('تشيل «' + b.title + '» من المكتبة؟')) return;
      api('books?id=eq.' + b.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).then(function () {
        Admin.say2('bookMsg', 'اتشال الكتاب من المكتبة.');
        Admin.booksList();
      }).catch(function (e) {
        Admin.say2('bookMsg', failed('book.delete', e, 'مش قادر أشيل الكتاب ده. جرب تاني.'), true);
      });
    },

    /* the only gate: the database function the policies use */
    checkEditor: function () {
      return fetch(base() + '/rest/v1/rpc/is_editor', {
        method: 'POST',
        headers: {
          apikey: cfg().supabaseAnonKey,
          Authorization: 'Bearer ' + token(),
          'Content-Type': 'application/json'
        },
        body: '{}'
      }).then(function (r) { return r.ok ? r.json() : false; })
        .then(function (v) { return v === true; })
        .catch(function () { return false; });
    },

    /* Supabase access tokens expire after an hour. The refresh token is kept
       with it, so an editor who comes back later is renewed rather than sent
       to the login as if the account were wrong. */
    refresh: function () {
      var rt = '';
      try { rt = localStorage.getItem('rz_refresh') || ''; } catch (e) {}
      if (!rt) return Promise.resolve(false);
      return fetch(base() + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { apikey: cfg().supabaseAnonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: rt })
      }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j || !j.access_token) return false;
        localStorage.setItem('rz_token', j.access_token);
        if (j.refresh_token) localStorage.setItem('rz_refresh', j.refresh_token);
        return true;
      }).catch(function () { return false; });
    },

    enter: function () {
      Admin.checkEditor().then(function (ok) {
        if (ok) return true;
        return Admin.refresh().then(function (renewed) { return renewed ? Admin.checkEditor() : false; });
      }).then(function (ok) {
        if (!ok) {
          // the account exists and is signed in; it simply may not publish
          var mail = '';
          try { mail = localStorage.getItem('rz_email') || ''; } catch (e) {}
          var who = document.getElementById('noEditorEmail');
          if (who) who.textContent = mail;
          showEl('adminLogin', false);
          showEl('adminSignup', false);
          showEl('adminNoEditor', true);
          return;
        }
        showEl('adminApp', true);
        Admin.startPresence();
        Admin.list();
        Admin.editors();
        Admin.analytics();
        Admin.books();
        Admin.sponsors();
        Admin.projects();
        Admin.practices();
      });
    },

    /* ---------------- who may publish ---------------- */
    /* The list is readable by any editor, but the section exists only for the
       owner: an editor sees the stories and nothing here. The database decides
       who may write to the table; this decides what is shown. */
    editorsMsg: function (text, bad) {
      var m = document.getElementById('editorsMsg');
      if (!m) return;
      m.className = bad ? 'notice notice--err' : 'notice';
      m.textContent = text;
      m.hidden = false;
    },

    myEmail: function () {
      try { return (localStorage.getItem('rz_email') || '').trim().toLowerCase(); } catch (e) { return ''; }
    },

    roleLabel: function (role) {
      return String(role || '').toLowerCase() === 'owner' ? 'المالك' : 'محرر';
    },

    /* presence: one short call a minute while the studio is open, so the list
       can say who is here now. A failure is silent; it is not his business. */
    presenceTimer: null,
    presence: function () {
      api('rpc/touch_presence', { method: 'POST', body: {} }).catch(function (e) { logErr('presence', e); });
    },
    startPresence: function () {
      if (Admin.presenceTimer) return;
      Admin.presence();
      Admin.presenceTimer = setInterval(Admin.presence, 60000);
    },
    stopPresence: function () {
      if (Admin.presenceTimer) { clearInterval(Admin.presenceTimer); Admin.presenceTimer = null; }
    },

    editors: function () {
      var host = document.getElementById('editorList');
      var card = document.getElementById('editorsCard');
      if (!host || !card) return;
      api('rpc/editors_overview', { method: 'POST', body: {} }).then(function (rows) {
        Admin.renderEditors(rows || []);
      }).catch(function (e) {
        logErr('editors.overview', e);
        /* an older database without the overview: read the table itself */
        api('editors?select=*&order=email.asc').then(function (rows) {
          Admin.renderEditors(rows || []);
      }).catch(function (e) {
        card.hidden = false;
        host.innerHTML = '<p class="notice notice--err">' +
            failed('editors.list', e, 'مش قادر أقرأ قائمة المحررين دلوقتي. جرب تحديث الصفحة.') +
            '</p>';
        });
      });
    },

    /* Rows are drawn from the columns the table carries: is_owner marks the
       owner, and the three rights are switches saved the moment they change. */
    renderEditors: function (rows) {
      var host = document.getElementById('editorList');
      var card = document.getElementById('editorsCard');
      if (!host || !card) return;
      var me = Admin.myEmail();
      var mine = null;
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].email || '').toLowerCase() === me) mine = rows[i];
      }
      var mayManage = !!mine && mine.can_manage === true;
      card.hidden = !mayManage;
      if (!mayManage) return;                // no right to manage editors: no section at all
      Admin.renderRightsChoices(null);

      host.innerHTML = '';
      if (!rows.length) {
        host.innerHTML = '<p class="admin__sub">القائمة فاضية.</p>';
        return;
      }
      rows.forEach(function (r) { host.appendChild(Admin.editorRow(r, rows, me)); });
    },

    /* who is here now, and when the others were last around */
    seenLine: function (r) {
      if (!r) return '';
      if (r.online === true) return 'متصل الآن';
      var at = r.last_seen_at;
      if (!at) return '';
      var d = new Date(at);
      if (isNaN(d)) return '';
      try {
        var today = new Date();
        var sameDay = d.toDateString() === today.toDateString();
        var opts = sameDay
          ? { hour: 'numeric', minute: '2-digit' }
          : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };
        return 'آخر ظهور ' + new Intl.DateTimeFormat('ar-EG', opts).format(d);
      } catch (e) { return ''; }
    },

    /* the columns editors_overview() sends: posts_count, published_count */
    countLine: function (r) {
      if (!r) return '';
      var n = function (v) { try { return Number(v).toLocaleString('ar-EG'); } catch (e) { return String(v); } };
      var has = function (v) { return v !== undefined && v !== null && v !== ''; };
      var bits = [];
      if (has(r.posts_count)) bits.push(n(r.posts_count) + ' خبر');
      if (has(r.published_count)) bits.push(n(r.published_count) + ' منشور');
      if (r.last_post_at) {
        var d = new Date(r.last_post_at);
        if (!isNaN(d)) {
          try { bits.push('آخر خبر ' + new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' }).format(d)); } catch (e) {}
        }
      }
      return bits.join(' · ');
    },

    isOwner: function (r) {
      if (!r) return false;
      if (r.is_owner === true) return true;
      return String(r.role || '').toLowerCase() === 'owner';
    },

    editorRow: function (r, rows, me) {
      var owner = Admin.isOwner(r);
      var isMe = String(r.email || '').toLowerCase() === me;

      var row = document.createElement('div');
      row.className = 'arow';
      var who = document.createElement('div');

      var mail = document.createElement('div');
      mail.className = 'arow__t';
      mail.textContent = r.email;
      mail.setAttribute('dir', 'ltr');
      mail.style.textAlign = 'start';
      who.appendChild(mail);

      var meta = document.createElement('div');
      meta.className = 'arow__m';
      var bits = [(owner ? 'المالك' : 'محرر') + (isMe ? ' — أنت' : '')];
      if (r.display_name) bits.push(String(r.display_name));
      var seen = Admin.seenLine(r);
      if (seen) bits.push(seen);
      var nums = Admin.countLine(r);
      if (nums) bits.push(nums);
      meta.textContent = bits.join(' · ');
      who.appendChild(meta);

      var rights = document.createElement('div');
      rights.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:8px';
      RIGHTS.forEach(function (x) {
        var lab = document.createElement('label');
        lab.style.cssText = 'font-size:12.5px;color:var(--dim);display:flex;gap:7px;align-items:center';
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.style.width = 'auto';
        cb.checked = owner ? true : r[x.key] === true;
        cb.disabled = owner;                 // the owner always has all three
        cb.onchange = function () { Admin.saveRight(r.email, x.key, cb, owner); };
        lab.appendChild(cb);
        lab.appendChild(document.createTextNode(x.label));
        rights.appendChild(lab);
      });
      who.appendChild(rights);
      row.appendChild(who);

      if (!owner) {
        var acts = document.createElement('div');
        acts.className = 'arow__a';
        var del = document.createElement('button');
        del.className = 'mini mini--danger';
        del.textContent = 'حذف';
        del.onclick = function () { Admin.removeEditor(r.email, rows); };
        acts.appendChild(del);
        row.appendChild(acts);
      }
      return row;
    },

    saveRight: function (email, key, cb, isOwnerRow) {
      if (isOwnerRow) { cb.checked = true; return; }
      var body = {};
      body[key] = !!cb.checked;
      api('editors?email=eq.' + encodeURIComponent(email), {
        method: 'PATCH', body: body, headers: { Prefer: 'return=minimal' }
      }).then(function () {
        Admin.editorsMsg('تم الحفظ: ' + (cb.checked ? 'الصلاحية اتفعّلت' : 'الصلاحية اتلغت') + ' لـ ' + email + '.', false);
      }).catch(function (e) {
        cb.checked = !cb.checked;            // put the switch back where it was
        Admin.editorsMsg(failed('editors.right', e, 'مش قادر أحفظ التغيير دلوقتي. جرب تاني.'), true);
      });
    },

    addEditor: function () {
      var inp = document.getElementById('newEditorEmail');
      var btn = document.getElementById('addEditor');
      if (!inp) return;
      var email = String(inp.value || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        Admin.editorsMsg('ده مش بريد إلكتروني. اكتبه بالشكل ده: name@example.com', true);
        inp.focus();
        return;
      }
      var nameEl = document.getElementById('newEditorName');
      var name = nameEl ? String(nameEl.value || '').trim() : '';
      if (!name) {
        Admin.editorsMsg('اكتب الاسم اللي هيظهر تحت أخبار المحرر ده.', true);
        if (nameEl) nameEl.focus();
        return;
      }
      var body = { email: email, is_owner: false, display_name: name };
      var boxes = document.querySelectorAll('#editorRights input[data-right]');
      for (var i = 0; i < boxes.length; i++) body[boxes[i].getAttribute('data-right')] = !!boxes[i].checked;
      if (btn) btn.disabled = true;
      api('editors', { method: 'POST', body: body, headers: { Prefer: 'return=minimal' } })
        .then(function () {
          inp.value = '';
          if (nameEl) nameEl.value = '';
          Admin.renderRightsChoices(null);
          Admin.editorsMsg('تمت الإضافة: ' + email + '.', false);
          Admin.editors();
        })
        .catch(function (e) {
          var raw = String((e && e.message) || '');
          var dup = raw.indexOf('23505') > -1 || raw.indexOf('duplicate') > -1;
          Admin.editorsMsg(dup ? 'البريد ده موجود بالفعل في القائمة.' : failed('editors.add', e, 'مش قادر أضيف البريد ده دلوقتي. جرب تاني.'), true);
        })
        .then(function () { if (btn) btn.disabled = false; });
    },

    removeEditor: function (email, rows) {
      var owners = (rows || []).filter(function (r) { return Admin.isOwner(r); });
      var target = (rows || []).filter(function (r) { return String(r.email || '').toLowerCase() === String(email || '').toLowerCase(); })[0];
      if (target && Admin.isOwner(target) && owners.length < 2) {
        Admin.editorsMsg('مش هينفع تحذف آخر مالك: الموقع هيفضل من غير أي حد يقدر ينشر.', true);
        return;
      }
      if (!confirm('حذف ' + email + ' من قائمة المحررين؟')) return;
      api('editors?email=eq.' + encodeURIComponent(email), { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
        .then(function () {
          Admin.editorsMsg('اتشال: ' + email + '.', false);
          Admin.editors();
        })
        .catch(function (e) {
          Admin.editorsMsg(failed('editors.remove', e, 'مش قادر أشيل البريد ده دلوقتي. جرب تاني.'), true);
        });
    },

    /* ---------------- readership numbers ---------------- */
    /* The database decides who may see this: analytics_summary() refuses anyone
       without can_manage(), so a refusal means the section simply does not exist
       for that account. */
    analytics: function () {
      var card = document.getElementById('analyticsCard');
      var host = document.getElementById('analyticsBody');
      if (!card || !host) return;
      api('rpc/analytics_summary', { method: 'POST', body: { days: 7 } })
        .then(function (j) { Admin.renderAnalytics(j || {}); })
        .catch(function (e) {
          var raw = String((e && e.message) || '');
          if (/^(401|403)/.test(raw)) { card.hidden = true; host.innerHTML = ''; return; }
          card.hidden = false;
          host.innerHTML = '<p class="notice notice--err">' +
            failed('analytics', e, 'مش قادر أقرأ أرقام الزيارات دلوقتي. جرب تحديث الصفحة.') + '</p>';
        });
    },

    renderAnalytics: function (j) {
      var card = document.getElementById('analyticsCard');
      var host = document.getElementById('analyticsBody');
      if (!card || !host) return;
      card.hidden = false;

      var num = function (v) {
        try { return Number(v || 0).toLocaleString('ar-EG'); } catch (e) { return String(v || 0); }
      };
      var esc = function (v) {
        return String(v === null || v === undefined ? '' : v)
          .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      };
      var PAGES = {
        '/': 'الرئيسية', '/index.html': 'الرئيسية',
        '/article.html': 'صفحة خبر', '/search.html': 'البحث',
        '/contact.html': 'تواصل', '/founder.html': 'عن المؤسس'
      };
      var list = function (rows, key, none) {
        if (!rows || !rows.length) return '<li class="stat__none">' + none + '</li>';
        return rows.slice(0, 6).map(function (r) {
          var v = r[key];
          var raw = (v === null || v === undefined || v === '') ? none : String(v);
          var name = PAGES[raw];
          var left = name
            ? name + ' <span class="stat__p" dir="ltr">' + esc(raw) + '</span>'
            : '<span dir="ltr">' + esc(raw) + '</span>';
          return '<li><span class="stat__k">' + left + '</span><span class="stat__v">' + num(r.views) + '</span></li>';
        }).join('');
      };

      /* a tile whose number the function did not send is hidden, not shown as zero */
      var has = function (k) { return j[k] !== undefined && j[k] !== null; };
      var tile = function (k, label, sub, lead) {
        if (!has(k)) return '';
        return '<div class="stat' + (lead ? ' stat--lead' : '') + '">' +
          '<span class="stat__n">' + num(j[k]) + '</span>' +
          '<span class="stat__l">' + label + '</span>' +
          (sub ? '<span class="stat__l stat__l--sub">' + sub + '</span>' : '') +
          '</div>';
      };
      var html = '';
      html += '<div class="statgrid">' +
        tile('views_all_time', 'إجمالي المشاهدات', '', true) +
        tile('views_today', 'مشاهدة اليوم') +
        tile('total_views', 'مشاهدة في آخر ' + num(j.days || 7) + ' أيام',
             has('unique_sessions') ? num(j.unique_sessions) + ' زائر في الفترة دي' : '') +
        tile('unique_sessions_all_time', 'زائر من الأول') +
        tile('likes', 'إعجاب') +
        tile('published_posts', 'خبر منشور') +
        '</div>';
      html += '<div class="statcols">' +
        '<div class="statcol"><h3>أكتر الصفحات قراءة</h3><ul class="statlist">' + list(j.top_paths, 'path', 'مفيش') + '</ul></div>' +
        '<div class="statcol"><h3>مصادر الزيارات</h3><ul class="statlist">' + list(j.top_referrers, 'referrer', 'مفيش') + '</ul></div>' +
        '<div class="statcol"><h3>الأجهزة</h3><ul class="statlist">' + list(j.devices, 'device', 'مفيش') + '</ul></div>' +
        '</div>';
      html += '<div class="statcol" style="margin-top:20px"><h3>الزيارات يوم بيوم</h3><ul class="statlist statlist--days">' +
        list(j.views_per_day, 'day', 'مفيش') + '</ul></div>';
      host.innerHTML = html;
    },

    /* the choices the add form offers, drawn from RIGHTS so the form grows with
       the rights themselves and never lists one the database does not have */
    renderRightsChoices: function () {
      var box = document.getElementById('editorRights');
      if (!box) return;
      if (!RIGHTS.length) { box.hidden = true; box.innerHTML = ''; return; }
      box.innerHTML = '';
      RIGHTS.forEach(function (x) {
        var lab = document.createElement('label');
        lab.style.cssText = 'font-size:13px;color:var(--dim);display:flex;gap:8px;align-items:center';
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.setAttribute('data-right', x.key);
        cb.style.width = 'auto';
        if (x.defaultOn) cb.checked = true;
        lab.appendChild(cb);
        lab.appendChild(document.createTextNode(x.label));
        box.appendChild(lab);
      });
      box.hidden = false;
    },

    list: function () {
      var host = document.getElementById('postList');
      if (!host) return;
      host.innerHTML = '<p class="admin__sub">' + t('ui.loading') + '</p>';
      api('posts?select=id,slug,title,date,published,featured&order=date.desc').then(function (rows) {
        host.innerHTML = '';
        if (!rows || !rows.length) {
          host.innerHTML = '<p class="admin__sub">لا أخبار في القاعدة بعد. اضغط «خبر جديد» لتكتب أول خبر.</p>';
          return;
        }
        rows.forEach(function (r) {
          var row = document.createElement('div');
          row.className = 'arow';
          row.innerHTML = '<div><div class="arow__t">' + r.title +
            '<span class="tag' + (r.published ? ' tag--live' : '') + '">' + (r.published ? 'منشور' : 'مسودة') + '</span>' +
            (r.featured ? '<span class="tag">رئيسي</span>' : '') + '</div>' +
            '<div class="arow__m">' + r.slug + ' · ' + (r.date || '').slice(0, 10) + '</div></div>';
          var acts = document.createElement('div');
          acts.className = 'arow__a';
          var edit = document.createElement('button');
          edit.className = 'mini'; edit.textContent = 'تعديل';
          edit.onclick = function () { Admin.edit(r.id); };
          var toggle = document.createElement('button');
          toggle.className = 'mini'; toggle.textContent = r.published ? t('admin.unpublish') : t('admin.publish');
          toggle.onclick = function () {
            api('posts?id=eq.' + r.id, { method: 'PATCH', body: { published: !r.published }, headers: { Prefer: 'return=minimal' } })
              .then(Admin.list).catch(function (e) { alert(failed('post.publish', e, 'مش قادر أغيّر حالة النشر دلوقتي. جرب تاني.')); });
          };
          var del = document.createElement('button');
          del.className = 'mini mini--danger'; del.textContent = t('admin.delete');
          del.onclick = function () {
            if (!confirm('حذف الخبر نهائيًا؟')) return;
            api('posts?id=eq.' + r.id, { method: 'DELETE' }).then(Admin.list).catch(function (e) { alert(failed('post.delete', e, 'مش قادر أحذف الخبر دلوقتي. جرب تاني.')); });
          };
          acts.appendChild(edit); acts.appendChild(toggle); acts.appendChild(del);
          row.appendChild(acts);
          host.appendChild(row);
        });
      }).catch(function (e) {
        host.innerHTML = '<p class="notice notice--err">' + failed('posts.list', e, 'مش قادر أقرأ الأخبار دلوقتي. جرب تحديث الصفحة.') + '</p>';
      });
    },

    edit: function (id) {
      var box = document.getElementById('editor');
      var f = document.getElementById('postForm');
      box.hidden = false;
      f.reset();
      f.dataset.id = id || '';
      document.getElementById('saveMsg').hidden = true;
      Admin.setCover('');
      if (!id) { box.scrollIntoView({ behavior: 'smooth' }); return; }
      api('posts?select=*&id=eq.' + id).then(function (rows) {
        var r = rows[0];
        if (!r) return;
        f.title.value = r.title || '';
        f.slug.value = r.slug || '';
        f.deck.value = r.deck || '';
        f.category.value = r.category || 'heritage';
        f.verified.value = r.verified || 'checked';
        f.body.value = bodyToMarkdown(r.body);
        Admin.refreshBodyImages();
        Admin.setCover(r.cover || '');
        f.cover_caption.value = r.cover_caption || '';
        f.cover_credit.value = r.cover_credit || '';
        f.sources.value = sourcesToText(r.sources);
        f.featured.checked = !!r.featured;
        f.published.checked = !!r.published;
        box.scrollIntoView({ behavior: 'smooth' });
      }).catch(function (e) { alert(failed('post.edit', e, 'مش قادر أفتح الخبر ده دلوقتي. جرب تاني.')); });
    },

    save: function () {
      var f = document.getElementById('postForm');
      var id = f.dataset.id;
      var msg = document.getElementById('saveMsg');
      var slug = f.slug.value.trim();
      if (!slug) {
        slug = f.title.value.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80) || ('post-' + Date.now());
      }
      var cover = f.cover.value.trim();
      if (cover && !f.cover_credit.value.trim()) {
        Admin.say('الصورة محتاجة سطر الحقوق: مين صاحبها وإيه الرخصة. اكتبه تحت الصورة وأعد الحفظ.', true);
        f.cover_credit.focus();
        return;
      }
      var imgs = inlineImages(f.body.value);
      var noCredit = imgs.filter(function (im) { return !im.credit.trim(); });
      if (noCredit.length) {
        Admin.say('كل صورة في الموضوع محتاجة سطر الحقوق: مين صاحبها وإيه الرخصة. شيل الصورة اللي من غير حقوق أو اكتب سطرها، وبعدين احفظ.', true);
        return;
      }
      var payload = {
        slug: slug,
        title: f.title.value.trim(),
        deck: f.deck.value.trim(),
        category: f.category.value,
        verified: f.verified.value,
        body: String(f.body.value || '').trim(),
        cover: cover || null,
        cover_caption: f.cover_caption.value.trim() || null,
        cover_credit: f.cover_credit.value.trim() || null,
        sources: textToSources(f.sources.value),
        featured: f.featured.checked,
        published: f.published.checked
      };
      var p = id
        ? api('posts?id=eq.' + id, { method: 'PATCH', body: payload, headers: { Prefer: 'return=minimal' } })
        : api('posts', { method: 'POST', body: payload, headers: { Prefer: 'return=minimal' } });
      p.then(function () {
        msg.className = 'notice';
        msg.textContent = 'تم الحفظ.';
        msg.hidden = false;
        Admin.list();
        if (!id) { document.getElementById('editor').hidden = true; }
      }).catch(function (e) {
        var raw = String((e && e.message) || '');
        logErr('post.save', e);
        msg.className = 'notice notice--err';
        msg.textContent = (raw.indexOf('23505') > -1 || raw.indexOf('duplicate') > -1)
          ? 'في خبر تاني بنفس الرابط. غيّر الرابط أو عدّل الخبر القديم.'
          : 'مش قادر أحفظ الخبر دلوقتي. جرب تاني.';
        msg.hidden = false;
      });
    }
  };

  window.RZAdmin = Admin;
})();
