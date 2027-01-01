/* ==========================================================================
   RED ZONE — front end (Arabic, RTL).
   No framework, no build step. One data source: Supabase when configured,
   the seed bundle otherwise.
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.RZ_CONFIG || {};
  var I18N = (window.RZ_I18N.ar || window.RZ_I18N);
  var DATA = window.RZ_DATA;

  var RZ = { posts: [], post: null, db: false };
  window.RZ = RZ;

  function t(key) {
    return I18N[key] !== undefined ? I18N[key] : key;
  }
  RZ.t = t;

  /* ---------------- helpers ---------------- */

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    try {
      return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
    } catch (e) { return d.toISOString().slice(0, 10); }
  }

  function plain(s) { return String(s || '').replace(/<[^>]+>/g, ''); }
  function words(s) { return plain(s).trim().split(/\s+/).filter(Boolean).length; }

  /* the words of a body, whether it is markdown or the older block list */
  function bodyText(body) {
    if (typeof body === 'string') {
      return body.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/[#>*_`\[\]()|-]+/g, ' ');
    }
    return (body || []).map(function (b) { return b && b.x ? plain(b.x) : ''; }).join(' ');
  }


  /* ---------------- markdown body ----------------
     A story body is markdown, stored as one string. The source is escaped
     before anything else, so the only tags that reach the page are the ones
     built here: headings, paragraphs, lists, quotes, bold, italic, links and
     figures. Everything else stays text. */

  var MD_OK = { strong: 1, em: 1, a: 1, br: 1 };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function safeUrl(u) {
    var v = String(u || '').trim();
    if (/^(https?:\/\/|mailto:)/i.test(v)) return v;
    if (/^(\/|#)/.test(v)) return v;
    if (/^[A-Za-z0-9._~-]+\.html(\?|#|$)/.test(v)) return v;
    return '';
  }

  /* rebuild a node with only the inline tags and attributes we allow */
  function clean(node) {
    var out = document.createDocumentFragment();
    Array.prototype.slice.call(node.childNodes).forEach(function (c) {
      if (c.nodeType === 3) { out.appendChild(document.createTextNode(c.nodeValue)); return; }
      if (c.nodeType !== 1) return;
      var tag = c.tagName.toLowerCase();
      if (!MD_OK[tag]) { out.appendChild(clean(c)); return; }
      var n = document.createElement(tag);
      if (tag === 'a') {
        var href = safeUrl(c.getAttribute('href'));
        if (!href) { out.appendChild(clean(c)); return; }
        n.setAttribute('href', href);
        if (/^https?:/i.test(href)) { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
      }
      n.appendChild(clean(c));
      out.appendChild(n);
    });
    return out;
  }

  function htmlFrag(x) {
    var tpl = document.createElement('template');
    tpl.innerHTML = String(x == null ? '' : x);
    return clean(tpl.content);
  }

  function mdInline(src) {
    var s = esc(src).replace(/!\[[^\]]*\]\([^)]*\)/g, '');
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, text, url) {
      var href = safeUrl(url.replace(/&amp;/g, '&'));
      if (!href) return text;
      return '<a href="' + esc(href) + '">' + text + '</a>';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
    s = s.replace(/(^|[\s(«"'\u060C])_([^_\n]+)_/g, '$1<em>$2</em>');
    return htmlFrag(s);
  }

  /* ![caption](url "credit") on a line of its own is a figure in the body */
  var MD_IMG = /^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)$/;

  function mdBlocks(src) {
    var frag = document.createDocumentFragment();
    var lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    var para = [];
    var ul = /^[-*+]\s+(.+)$/, ol = /^(\d{1,3})[.)]\s+(.+)$/;

    function flush() {
      if (!para.length) return;
      var text = para.join(' ').replace(/\s+/g, ' ').trim();
      para = [];
      if (text) frag.appendChild(el('p', {}, [mdInline(text)]));
    }

    var i = 0;
    while (i < lines.length) {
      var line = lines[i].trim();
      if (!line) { flush(); i++; continue; }

      var im = MD_IMG.exec(line);
      if (im) {
        flush();
        var url = safeUrl(im[2]);
        if (url) {
          var fig = el('figure', { class: 'body__figure' });
          fig.appendChild(el('img', { src: url, alt: im[1] || '', loading: 'lazy' }));
          if (im[1] || im[3]) {
            var cap = el('figcaption');
            if (im[1]) cap.appendChild(el('span', { class: 'body__cap', text: im[1] }));
            if (im[3]) cap.appendChild(el('span', { class: 'body__credit', text: im[3] }));
            fig.appendChild(cap);
          }
          frag.appendChild(fig);
        }
        i++; continue;
      }

      var h = /^(#{1,4})\s+(.+)$/.exec(line);
      if (h) { flush(); frag.appendChild(el(h[1].length >= 3 ? 'h3' : 'h2', {}, [mdInline(h[2])])); i++; continue; }

      if (/^([-*_]\s*){3,}$/.test(line)) { flush(); frag.appendChild(el('hr')); i++; continue; }

      if (/^>\s?/.test(line)) {
        flush();
        var q = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          q.push(lines[i].trim().replace(/^>\s?/, '')); i++;
        }
        var bq = el('blockquote', { class: 'pullquote' });
        bq.appendChild(el('p', {}, [mdInline(q.join(' '))]));
        frag.appendChild(bq);
        continue;
      }

      if (ul.test(line)) {
        flush();
        var l1 = el('ul');
        while (i < lines.length && ul.test(lines[i].trim())) {
          l1.appendChild(el('li', {}, [mdInline(ul.exec(lines[i].trim())[1])])); i++;
        }
        frag.appendChild(l1); continue;
      }

      if (ol.test(line)) {
        flush();
        var l2 = el('ol');
        while (i < lines.length && ol.test(lines[i].trim())) {
          l2.appendChild(el('li', {}, [mdInline(ol.exec(lines[i].trim())[2])])); i++;
        }
        frag.appendChild(l2); continue;
      }

      para.push(line); i++;
    }
    flush();
    return frag;
  }

  /* one entry point for both body shapes: markdown string, or the block list
     the first four stories were written in */
  function renderBody(host, body) {
    host.innerHTML = '';
    if (typeof body === 'string') { host.appendChild(mdBlocks(body)); return; }
    (body || []).forEach(function (b) {
      if (!b) return;
      var kind = b.t || 'p';
      if (kind === 'h2' || kind === 'h3') host.appendChild(el(kind, {}, [htmlFrag(b.x)]));
      else if (kind === 'quote') {
        var bq = el('blockquote', { class: 'pullquote' });
        bq.appendChild(el('p', {}, [htmlFrag(b.x)]));
        host.appendChild(bq);
      } else if (kind === 'img' && b.src) {
        var fig = el('figure', { class: 'body__figure' });
        fig.appendChild(el('img', { src: b.src, alt: b.alt || '', loading: 'lazy' }));
        if (b.alt || b.credit) {
          var cap = el('figcaption');
          if (b.alt) cap.appendChild(el('span', { class: 'body__cap', text: b.alt }));
          if (b.credit) cap.appendChild(el('span', { class: 'body__credit', text: b.credit }));
          fig.appendChild(cap);
        }
        host.appendChild(fig);
      } else host.appendChild(el('p', {}, [htmlFrag(b.x)]));
    });
  }
  RZ.renderBody = renderBody;

  function catLabel(c) { return t('category.' + c) || c; }
  function qs(name) { return new URLSearchParams(location.search).get(name); }
  function articleURL(post) { return 'article.html?slug=' + encodeURIComponent(post.slug); }

  /* ---------------- data layer ---------------- */

  function sbHeaders(extra) {
    var h = { apikey: CFG.supabaseAnonKey, 'Content-Type': 'application/json' };
    h.Authorization = 'Bearer ' + (localStorage.getItem('rz_token') || CFG.supabaseAnonKey);
    // the reader's browser identity; the likes policies on the server read this
    // header, so an insert and a delete are scoped to the same value
    h['x-rz-device'] = LOCAL.device();
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  /* A request that never settles leaves the page with no posts at all, so every
     database call gets a deadline. When it expires the call rejects, loadPosts()
     falls back to the bundled stories, and a visitor on a network that cannot
     reach the database still sees the site instead of an empty page. The race is
     on the promise, not only on AbortController, so a request that hangs before
     it can be aborted is covered too. */
  var FETCH_TIMEOUT_MS = (CFG && CFG.fetchTimeoutMs) || 12000;

  function sb(path, opts) {
    opts = opts || {};
    var ms = opts.timeout || FETCH_TIMEOUT_MS;
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    var deadline = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('timeout after ' + ms + 'ms'));
      }, ms);
    });
    var call = fetch((CFG.supabaseUrl || '').replace(/\/$/, '') + '/rest/v1/' + path, {
      method: opts.method || 'GET',
      headers: sbHeaders(opts.headers),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (x) { throw new Error(r.status + ' ' + x); });
      return r.status === 204 ? null : r.json();
    });
    return Promise.race([call, deadline]).then(function (v) {
      clearTimeout(timer);
      return v;
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function rowToPost(r) {
    return {
      id: r.id, slug: r.slug, date: r.date, category: r.category,
      title: r.title, deck: r.deck, body: r.body || [],
      cover: r.cover, coverCaption: r.cover_caption, coverCredit: r.cover_credit,
      sources: r.sources || [], verified: r.verified, featured: !!r.featured,
      author: r.author_name || ''
    };
  }

  function loadPosts() {
    if (!RZ.db) {
      RZ.posts = DATA.posts.slice().sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
      return Promise.resolve(RZ.posts);
    }
    return sb('posts?select=*&published=eq.true&order=date.desc').then(function (rows) {
      var list = rows.map(rowToPost);
      if (list.length) {
        try { localStorage.setItem('rz_db_live', '1'); } catch (e) {}
      } else if (!(function () { try { return localStorage.getItem('rz_db_live'); } catch (e) { return null; } })()) {
        // the database is reachable but still empty: show the bundled launch
        // stories rather than a blank front page. Once the database has held
        // posts, the bundle is never merged again, so unpublishing works.
        var have = {};
        list.forEach(function (p) { have[p.slug] = true; });
        DATA.posts.forEach(function (p) { if (!have[p.slug]) list.push(p); });
      }
      RZ.posts = list.sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
      return RZ.posts;
    }).catch(function (err) {
      console.warn('posts fallback:', err.message);
      RZ.posts = DATA.posts.slice();
      return RZ.posts;
    });
  }

  function findPost(slug) {
    return RZ.posts.filter(function (p) { return p.slug === slug; })[0] || null;
  }

  /* a link to an older story is not in the first page of results: read it by slug */
  function fetchPost(slug) {
    if (!RZ.db || !slug) return Promise.resolve(null);
    return sb('posts?select=*&published=eq.true&slug=eq.' + encodeURIComponent(slug) + '&limit=1')
      .then(function (rows) { return rows && rows[0] ? rowToPost(rows[0]) : null; })
      .catch(function () { return null; });
  }

  /* ---------------- likes ---------------- */

  var LOCAL = {
    key: 'rz_local_v1',
    read: function () {
      try { return JSON.parse(localStorage.getItem(this.key) || '{}'); } catch (e) { return {}; }
    },
    write: function (o) { try { localStorage.setItem(this.key, JSON.stringify(o)); } catch (e) {} },
    device: function () {
      var d = localStorage.getItem('rz_device');
      if (!d) { d = 'd' + Math.random().toString(36).slice(2, 12); localStorage.setItem('rz_device', d); }
      return d;
    }
  };

  /* posts that still come from the bundled file carry a readable id, not a
     uuid; those never touch the database, so the reader sees no failed call */
  function isUuid(v) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
  }

  var Engage = {
    liked: function (post) {
      var s = LOCAL.read();
      return !!((s.mine || {})[post.id]);
    },
    likeCount: function (post) {
      if (!RZ.db || !isUuid(post.id)) {
        // a story that is not in the database yet has no server total; the only
        // honest number is this reader's own state, never a stored count
        return Promise.resolve(this.liked(post) ? 1 : 0);
      }
      return fetch((CFG.supabaseUrl || '').replace(/\/$/, '') + '/rest/v1/likes?post_id=eq.' + post.id + '&select=id', {
        headers: sbHeaders({ Prefer: 'count=exact', Range: '0-0' })
      }).then(function (r) {
        var cr = r.headers.get('content-range') || '0-0/0';
        return parseInt(cr.split('/')[1] || '0', 10) || 0;
      }).catch(function () { return 0; });
    },
    toggle: function (post) {
      var s = LOCAL.read();
      s.mine = s.mine || {};
      var now = !s.mine[post.id];
      s.mine[post.id] = now;
      LOCAL.write(s);
      if (!RZ.db || !isUuid(post.id)) return Promise.resolve(now);
      if (now) {
        return sb('likes', { method: 'POST', body: { post_id: post.id, device: LOCAL.device() }, headers: { Prefer: 'return=minimal' } })
          .then(function () { return now; }).catch(function () { return now; });
      }
      // the filter names only post_id: the delete policy already restricts the
      // rows to this reader's device, and naming `device` here would fail, since
      // the column is deliberately not readable by the public role
      return sb('likes?post_id=eq.' + post.id, { method: 'DELETE' })
        .then(function () { return now; }).catch(function () { return now; });
    }
  };
  RZ.Engage = Engage;

  /* ---------------- views ---------------- */

  /* the badge is computed from the data, never from the flag alone: a story
     with no sources cannot claim its sources were checked */
  function badgeFor(post) {
    if (!(post.sources || []).length) return null;
    var checked = post.verified === 'checked';
    var span = el('span', { class: 'badge' + (checked ? '' : ' badge--pending') });
    span.innerHTML = (checked
      ? '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 8.5l3.2 3.2L13 5"/></svg>'
      : '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="8" r="6"/><path d="M8 5v3.5M8 11v.5"/></svg>')
      + '<span>' + t(checked ? 'badge.checked' : 'badge.pending') + '</span>';
    return span;
  }

  function metaLine(post, withBadge) {
    var m = el('div', { class: 'meta' });
    /* the name the database put on the story; never an email address */
    if (post.author) {
      m.appendChild(el('span', { class: 'meta__author', text: 'بقلم ' + post.author }));
      m.appendChild(el('span', { class: 'dot' }));
    }
    m.appendChild(el('span', { text: fmtDate(post.date) }));
    var badge = withBadge ? badgeFor(post) : null;
    if (badge) {
      m.appendChild(el('span', { class: 'dot' }));
      m.appendChild(badge);
    }
    return m;
  }

  function markNav() {
    var page = document.body.getAttribute('data-page');
    var cat = qs('cat');
    var path = location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      var kind = a.getAttribute('data-nav');
      var navcat = a.getAttribute('data-nav-cat');
      var on = (kind === 'home' && page === 'home' && !cat) ||
        (navcat && page === 'home' && navcat === cat) ||
        (!navcat && kind !== 'home' && page === 'static' && path.indexOf(kind + '.html') > -1);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    /* on a narrow screen the bar scrolls sideways: keep the open section in view */
    var box = document.querySelector('.nav__links');
    var on2 = document.querySelector('.nav__links a[aria-current="page"]');
    if (box && on2 && box.scrollWidth > box.clientWidth + 4 && on2.scrollIntoView) {
      try { on2.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) {}
    }
  }

  function renderHome() {
    var host = document.getElementById('home');
    if (!host) return;
    host.innerHTML = '';

    var cat = qs('cat');
    var all = RZ.posts.slice();
    var posts = cat ? all.filter(function (p) { return p.category === cat; }) : all;

    if (!posts.length) {
      var e = el('section', { class: 'sect' });
      var ew = el('div', { class: 'wrap' });
      ew.appendChild(el('div', { class: 'empty', text: t('cat.empty') }));
      e.appendChild(ew);
      host.appendChild(e);
      return;
    }

    var lead = posts.filter(function (p) { return p.featured; })[0] || posts[0];
    var rest = posts.filter(function (p) { return p !== lead; });

    var sec = el('section', { class: 'lead' });
    var wrap = el('div', { class: 'wrap' });
    if (lead.cover) {
      wrap.appendChild(el('a', { class: 'lead__media', href: articleURL(lead), 'aria-label': plain(lead.title), html: '<img src="' + lead.cover + '" alt="" fetchpriority="high" decoding="async">' }));
      var lcap = el('div', { class: 'lead__caption' });
      lcap.appendChild(el('span', { text: lead.coverCaption || '' }));
      lcap.appendChild(el('span', { text: lead.coverCredit || '' }));
      wrap.appendChild(lcap);
    } else {
      wrap.classList.add('lead__wrap--wide');
    }
    var body = el('div', { class: 'lead__body' });
    body.appendChild(el('div', { class: 'kicker', text: (cat ? catLabel(cat) : t('home.lead')) }));
    body.appendChild(el('h1', { html: '<a href="' + articleURL(lead) + '">' + lead.title + '</a>' }));
    body.appendChild(el('p', { class: 'deck', text: lead.deck }));
    body.appendChild(metaLine(lead, true));
    wrap.appendChild(body);
    sec.appendChild(wrap);
    host.appendChild(sec);

    var sect = el('section', { class: 'sect' });
    var sw = el('div', { class: 'wrap' });
    var head = el('div', { class: 'sect__head' });
    head.appendChild(el('h2', { text: cat ? catLabel(cat) : t('home.latest') }));
    head.appendChild(el('span', { text: posts.length + ' ' + t('home.count') }));
    sw.appendChild(head);
    var feed = el('div', { class: 'feed' });
    rest.forEach(function (p) { feed.appendChild(feedItem(p)); });
    sw.appendChild(feed);
    sect.appendChild(sw);
    host.appendChild(sect);

  }

  function feedItem(p) {
    var a = el('article', { class: 'item' + (p.cover ? '' : ' item--text') });
    if (p.cover) {
      a.appendChild(el('a', { class: 'item__thumb', href: articleURL(p), 'aria-label': plain(p.title), html: '<img src="' + p.cover + '" alt="" loading="lazy">' }));
    }
    var text = el('div', { class: 'item__text' });
    text.appendChild(el('div', { class: 'kicker', text: catLabel(p.category) }));
    text.appendChild(el('h3', { html: '<a href="' + articleURL(p) + '">' + p.title + '</a>' }));
    text.appendChild(el('p', { class: 'deck', text: p.deck }));
    text.appendChild(metaLine(p, true));
    a.appendChild(text);
    return a;
  }

  function renderArticle() {
    var host = document.getElementById('article');
    if (!host) return;
    var slug = qs('slug');
    var post = slug ? findPost(slug) : null;
    host.innerHTML = '';
    if (!post) {
      host.appendChild(el('div', { class: 'wrap empty', text: t('article.notFound') }));
      return;
    }
    RZ.post = post;

    var art = el('article', { class: 'article' });
    var crumbs = el('div', { class: 'crumbs' });
    crumbs.appendChild(el('a', { href: 'index.html', text: '→ ' + t('article.back') }));
    art.appendChild(crumbs);
    var head = el('header', { class: 'article__head' });
    head.appendChild(el('div', { class: 'kicker', text: catLabel(post.category) }));
    head.appendChild(el('h1', { text: post.title }));
    head.appendChild(el('p', { class: 'deck', text: post.deck }));
    head.appendChild(metaLine(post, true));
    art.appendChild(head);

    if (post.cover) {
      var fig = el('figure', { class: 'article__figure' });
      fig.appendChild(el('img', { src: post.cover, alt: '' }));
      var cap = el('figcaption');
      cap.appendChild(el('span', { text: post.coverCaption || '' }));
      cap.appendChild(el('span', { text: post.coverCredit || '' }));
      fig.appendChild(cap);
      art.appendChild(fig);
    }

    var body = el('div', { class: 'article__body' });
    renderBody(body, post.body);
    art.appendChild(body);

    var srcList = post.sources || [];
    /* the sources block exists only when there is something in it */
    if (srcList.length) {
      var srcs = el('section', { class: 'sources' });
      srcs.appendChild(el('h2', { text: t('article.sources') }));
      srcs.appendChild(el('p', { class: 'sources__note', text: t('article.sourcesNote') }));
      var ol = el('ol');
      srcList.forEach(function (s) {
        var li = el('li');
        var inner = el('div');
        inner.appendChild(el('a', { href: s.url, target: '_blank', rel: 'noopener', text: s.name }));
        inner.appendChild(el('span', { class: 'src-what', text: s.what || '' }));
        li.appendChild(inner);
        ol.appendChild(li);
      });
      srcs.appendChild(ol);
      art.appendChild(srcs);
    }

    var eng = engageBlock(post);
    if (eng) art.appendChild(eng);

    var wrap = el('div', { class: 'wrap' });
    wrap.appendChild(art);
    host.appendChild(wrap);

    var others = RZ.posts.filter(function (p) { return p.id !== post.id; }).slice(0, 3);
    if (others.length) {
      var rel = el('section', { class: 'related' });
      var rw = el('div', { class: 'wrap' });
      var rh = el('div', { class: 'sect__head' });
      rh.appendChild(el('h2', { text: t('article.related') }));
      rw.appendChild(rh);
      var rf = el('div', { class: 'feed' });
      others.forEach(function (p) { rf.appendChild(feedItem(p)); });
      rw.appendChild(rf);
      rel.appendChild(rw);
      host.appendChild(rel);
    }
    document.title = plain(post.title) + ' — RED ZONE';
  }

  function engageBlock(post) {
    // a story that is not a database row has no uuid to hang a like on, so the
    // control is not shown at all rather than shown and silently dropped
    if (!RZ.db || !isUuid(post.id)) return null;
    var box = el('div', { class: 'engage' });
    var btn = el('button', { class: 'like', type: 'button', 'aria-pressed': Engage.liked(post) ? 'true' : 'false' });
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20s-7-4.4-7-9.3A4 4 0 0 1 12 7a4 4 0 0 1 7 3.7C19 15.6 12 20 12 20z"/></svg>';
    var label = el('span', { text: t(Engage.liked(post) ? 'article.liked' : 'article.like') });
    btn.appendChild(label);
    var count = el('span', { class: 'engage__count', text: '·' });
    btn.appendChild(count);
    box.appendChild(btn);

    Engage.likeCount(post).then(function (n) { count.textContent = n > 0 ? '· ' + n : ''; });

    btn.addEventListener('click', function () {
      Engage.toggle(post).then(function (now) {
        btn.setAttribute('aria-pressed', now ? 'true' : 'false');
        label.textContent = t(now ? 'article.liked' : 'article.like');
        Engage.likeCount(post).then(function (n) { count.textContent = n > 0 ? '· ' + n : ''; });
      });
    });
    return box;
  }

  /* ---------------- search (Arabic) ---------------- */

  /* Arabic matching fails quietly if the orthography is not levelled:
     alef with hamza, alef maqsura, ta marbuta, tashkeel, tatweel. */
  function normalize(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  RZ.normalize = normalize;

  function localSearch(q) {
    var nq = normalize(q);
    if (!nq) return [];
    var terms = nq.split(' ').filter(Boolean);
    var out = [];
    RZ.posts.forEach(function (p) {
      var hay = normalize([
        p.title, p.deck,
        bodyText(p.body),
        (p.sources || []).map(function (s) { return s.name; }).join(' ')
      ].join(' '));
      var titleHay = normalize(p.title);
      var score = 0;
      for (var i = 0; i < terms.length; i++) {
        if (hay.indexOf(terms[i]) === -1) { score = -1; break; }
        score += titleHay.indexOf(terms[i]) > -1 ? 6 : 1;
      }
      if (score > 0) out.push({ post: p, score: score });
    });
    return out.sort(function (a, b) { return b.score - a.score; }).map(function (x) { return x.post; });
  }

  function remoteSearch(q) {
    if (!RZ.db) return Promise.resolve([]);
    // the index is built on ar_norm()d text with the simple configuration, so
    // the query is levelled the same way here and run with plainto_tsquery
    var term = normalize(q);
    if (!term) return Promise.resolve([]);
    return sb('posts?select=*&published=eq.true&fts_ar=plfts(simple).' + encodeURIComponent(term))
      .catch(function () { return []; })
      .then(function (rows) { return rows.map(rowToPost); });
  }

  function renderSearch() {
    var host = document.getElementById('results');
    if (!host) return;
    var input = document.getElementById('q');
    var meta = document.getElementById('searchMeta');
    var form = document.getElementById('searchForm');
    var seq = 0;

    function urlFor(q) {
      return 'search.html' + (q ? '?q=' + encodeURIComponent(q) : '');
    }

    function paint(q, push) {
      var clean = String(q || '').trim();
      try {
        if (push) history.pushState({ q: clean }, '', urlFor(clean));
        else history.replaceState({ q: clean }, '', urlFor(clean));
      } catch (e) {}
      host.innerHTML = '';
      if (meta) meta.textContent = '';
      if (!clean) {
        if (meta) meta.textContent = t('search.hint');
        return;
      }
      if (meta) meta.textContent = t('ui.loading');
      var mine = ++seq;
      Promise.all([Promise.resolve(localSearch(clean)), remoteSearch(clean)]).then(function (res) {
        if (mine !== seq) return;              /* a later keystroke already answered */
        var seen = {}, hits = [];
        res[0].concat(res[1]).forEach(function (p) {
          if (p && !seen[p.id]) { seen[p.id] = true; hits.push(p); }
        });
        if (meta) {
          meta.textContent = hits.length
            ? (hits.length === 1 ? t('search.countOne') : hits.length + ' ' + t('search.count'))
            : '';
        }
        host.innerHTML = '';
        if (!hits.length) {
          var empty = el('div', { class: 'empty' });
          empty.appendChild(el('p', { text: t('search.none') }));
          empty.appendChild(el('p', { class: 'engage__count', text: t('search.noneHint') }));
          host.appendChild(empty);
          return;
        }
        hits.forEach(function (p) {
          var a = el('a', { class: 'hit', href: articleURL(p) });
          a.appendChild(el('div', { class: 'kicker', text: catLabel(p.category) + ' · ' + fmtDate(p.date) }));
          a.appendChild(el('h3', { text: p.title }));
          a.appendChild(el('p', { text: p.deck }));
          host.appendChild(a);
        });
      }).catch(function (e) {
        if (window.console && console.error) console.error(e);
        if (mine !== seq) return;
        host.innerHTML = '';
        if (meta) meta.textContent = '';
        var box = el('div', { class: 'empty' });
        box.appendChild(el('p', { text: 'البحث مش شغال دلوقتي. جرّب تاني بعد شوية.' }));
        host.appendChild(box);
      });
    }

    var first = qs('q') || '';
    if (input) input.value = first;
    paint(first, false);

    /* results follow the typing, a quarter second behind it */
    if (input) {
      var timer = null;
      input.addEventListener('input', function () {
        clearTimeout(timer);
        var v = input.value;
        timer = setTimeout(function () { paint(v, false); }, 250);
      });
    }

    /* Enter and the button still work, and leave a history entry behind */
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        clearTimeout(timer);
        paint(input ? input.value : '', true);
      });
    }

    window.addEventListener('popstate', function (e) {
      var q = (e.state && e.state.q != null) ? e.state.q : (qs('q') || '');
      if (input) input.value = q;
      paint(q, false);
    });
  }

  /* ---------------- routing ---------------- */

  function route() {
    var page = document.body.getAttribute('data-page');
    markNav();
    if (page === 'home' || page === 'article' || page === 'search') {
      loadPosts().then(function () {
        if (page === 'home') renderHome();
        else if (page === 'article') {
          var slug = qs('slug');
          if (slug && !findPost(slug)) {
            fetchPost(slug).then(function (p) { if (p) RZ.posts.push(p); renderArticle(); });
          } else renderArticle();
        } else renderSearch();
      });
    }
    if (page === 'admin' && window.RZAdmin) window.RZAdmin.boot();
  }

  function paintStrings() {
    document.querySelectorAll('[data-i18n]').forEach(function (n) {
      var k = n.getAttribute('data-i18n');
      if (I18N[k] !== undefined) n.textContent = I18N[k];
    });
    document.querySelectorAll('[data-i18n-ph]').forEach(function (n) {
      var k = n.getAttribute('data-i18n-ph');
      if (I18N[k] !== undefined) n.setAttribute('placeholder', I18N[k]);
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (n) {
      var k = n.getAttribute('data-i18n-aria');
      if (I18N[k] !== undefined) n.setAttribute('aria-label', I18N[k]);
    });
  }

  /* boot() waits for this before it renders anything, so a probe that hangs
     would leave the whole page blank. It gets the same deadline as every other
     database call: on timeout the answer is "no database", and the bundled
     stories render. */
  function probeDb() {
    if (!CFG.supabaseUrl || !CFG.supabaseAnonKey) return Promise.resolve(false);
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    var deadline = new Promise(function (resolve) {
      timer = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        resolve(false);
      }, FETCH_TIMEOUT_MS);
    });
    var probe = fetch((CFG.supabaseUrl || '').replace(/\/$/, '') + '/rest/v1/posts?select=id&limit=1', {
      headers: sbHeaders(),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) { return r.ok; }).catch(function () { return false; });
    return Promise.race([probe, deadline]).then(function (ok) {
      clearTimeout(timer);
      return ok;
    });
  }

  /* the publishing page is linked only for a signed-in editor; the database
     decides who that is, so the link can never appear for a reader */

  /* ---------------- readership beacon ----------------
     One row per page view: path, referrer, a random id kept for the tab, and
     a device guess. No cookies, nothing that names a person. The rows are
     insert-only for the public key and cannot be read back from here. */
  function rzSessionId() {
    try {
      var s = sessionStorage.getItem('rz_sid');
      if (!s) {
        s = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        sessionStorage.setItem('rz_sid', s);
      }
      return s;
    } catch (e) { return 's0'; }
  }

  function beacon() {
    if (!CFG.supabaseUrl || !CFG.supabaseAnonKey) return;
    var path = (location.pathname || '/') + (location.search || '');
    var device = (window.innerWidth || 1024) < 700 ? 'هاتف' : 'كمبيوتر';
    try {
      fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/rest/v1/page_views', {
        method: 'POST',
        keepalive: true,
        headers: {
          apikey: CFG.supabaseAnonKey,
          Authorization: 'Bearer ' + CFG.supabaseAnonKey,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify({
          path: path.slice(0, 300),
          referrer: String(document.referrer || '').slice(0, 2000),
          session_id: rzSessionId().slice(0, 100),
          device: device
        })
      }).catch(function () {});
    } catch (e) {}
  }

  /* ---------------- live suggestions in the search field ----------------
     Two characters up, a 200ms pause, then the published titles that match,
     newest first, six at most. Nothing appears if the query fails. */
  function suggestSetup() {
    var input = document.getElementById('q');
    var box = document.getElementById('suggest');
    if (!input || !box) return;

    var timer = null, rows = [], active = -1, seq = 0, lastQ = null;

    function close() {
      box.hidden = true;
      box.innerHTML = '';
      rows = [];
      active = -1;
      lastQ = null;              /* Escape then the same word again reopens it */
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }

    function select(i) {
      var opts = box.querySelectorAll('[role="option"]');
      if (!opts.length) return;
      if (i < 0) i = opts.length - 1;
      if (i >= opts.length) i = 0;
      active = i;
      for (var k = 0; k < opts.length; k++) opts[k].setAttribute('aria-selected', k === i ? 'true' : 'false');
      input.setAttribute('aria-activedescendant', opts[i].id);
      if (opts[i].scrollIntoView) opts[i].scrollIntoView({ block: 'nearest' });
    }

    function open(list) {
      if (!list.length) { close(); return; }
      rows = list;
      box.innerHTML = '';
      list.forEach(function (p, i) {
        var li = el('li', { role: 'option', id: 'sg-' + i, 'aria-selected': 'false' });
        li.appendChild(el('span', { class: 'suggest__t', text: p.title }));
        li.appendChild(el('span', { class: 'suggest__sec', text: catLabel(p.category) }));
        li.addEventListener('pointerdown', function (e) { e.preventDefault(); });
        li.addEventListener('click', function () { location.href = articleURL(p); });
        box.appendChild(li);
      });
      box.hidden = false;
      active = -1;
      input.setAttribute('aria-expanded', 'true');
    }

    function ask() {
      var q = input.value.trim();
      if (q.length < 2) { close(); lastQ = null; return; }
      if (q === lastQ) return;
      var mine = ++seq;
      sb('posts?select=slug,title,category,date,body&published=eq.true&title=ilike.' +
         encodeURIComponent('*' + q.replace(/[*,()%]/g, ' ') + '*') +
         '&order=date.desc&limit=6')
        .then(function (list) {
          if (mine !== seq) return;
          lastQ = q;
          open((list || []).map(rowToPost));
        })
        .catch(function () {
          if (mine === seq) close();
        });
    }

    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(ask, 200);
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { close(); return; }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (box.hidden) { clearTimeout(timer); ask(); return; }
        select(active + 1);
        return;
      }
      if (e.key === 'ArrowUp') {
        if (box.hidden) return;
        e.preventDefault();
        select(active - 1);
        return;
      }
      if (e.key === 'Enter' && !box.hidden && active > -1 && rows[active]) {
        e.preventDefault();
        location.href = articleURL(rows[active]);
      }
    });

    input.addEventListener('blur', function () { setTimeout(close, 120); });

    var form = document.getElementById('searchForm');
    if (form) form.addEventListener('submit', function () { close(); });
  }

  /* ---------------- library ----------------
     public.books is the whole list: the studio writes it, this page reads it.
     A cover is either a stored URL or, when the link is a Google Drive file,
     the Drive thumbnail for that file id. When neither works the card falls
     back to the title set as type, never a broken image. */

  function driveId(url) {
    var u = String(url || '');
    var m = /\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(u);
    if (m) return m[1];
    m = /[?&]id=([A-Za-z0-9_-]{10,})/.exec(u);
    if (m) return m[1];
    return '';
  }
  RZ.driveId = driveId;

  function driveThumb(url) {
    var id = driveId(url);
    return id ? 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1200' : '';
  }
  RZ.driveThumb = driveThumb;

  /* one book, in the card treatment the library and the home page share */
  function bookCard(b) {
    var card = el('article', { class: 'book' });
    var link = b.link || '';
    var cover = b.cover || driveThumb(link);

    var covA = el('a', { class: 'book__cover', href: link, target: '_blank', rel: 'noopener noreferrer' });
    var ph = el('div', { class: 'book__ph' });
    ph.appendChild(el('span', { text: b.title }));
    covA.appendChild(ph);
    if (cover) {
      var img = el('img', { src: cover, alt: '', loading: 'lazy' });
      img.addEventListener('error', function () {
        if (img.parentNode) img.parentNode.removeChild(img);
      });
      img.addEventListener('load', function () { ph.hidden = true; });
      covA.insertBefore(img, ph);
    }
    card.appendChild(covA);

    /* the text sits beside the cover, and the two actions sit under the text */
    var body = el('div', { class: 'book__body' });

    var t = el('h3', { class: 'book__t' });
    t.appendChild(el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', text: b.title }));
    body.appendChild(t);

    if (b.quote) body.appendChild(el('p', { class: 'book__q', text: b.quote }));

    var by = [b.author, b.year ? String(b.year) : ''].filter(Boolean).join(' · ');
    if (by) body.appendChild(el('p', { class: 'book__by', text: by }));

    var acts = el('div', { class: 'book__acts' });
    acts.appendChild(el('a', { href: 'read.html?book=' + encodeURIComponent(b.id || ''), text: 'قراءة' }));
    var dlHref = b.file_url || downloadUrl(link) || (archiveId(link) ? 'read.html?book=' + encodeURIComponent(b.id || '') + '&dl=1' : link);
    acts.appendChild(el('a', { href: dlHref, rel: 'noopener', text: 'تحميل' }));
    body.appendChild(acts);
    card.appendChild(body);
    return card;
  }

  /* the same five latest books, under the stories; the section does not exist
     when the library is empty */
  /* one book, one full-width row: cover, title, author, year, then the two
     actions at the far end, in the same column on every row */
  function bookRow(b) {
    var link = b.link || '';
    var row = el('article', { class: 'bookrow' });

    var cov = el('a', { class: 'bookrow__cover', href: link, target: '_blank', rel: 'noopener noreferrer' });
    var ph = el('div', { class: 'bookrow__ph' });
    ph.appendChild(el('span', { text: b.title }));
    cov.appendChild(ph);
    var cover = b.cover || driveThumb(link);
    if (cover) {
      var img = el('img', { src: cover, alt: '', loading: 'lazy' });
      img.addEventListener('error', function () { if (img.parentNode) img.parentNode.removeChild(img); });
      img.addEventListener('load', function () { ph.hidden = true; });
      cov.insertBefore(img, ph);
    }
    row.appendChild(cov);

    var t = el('h3', { class: 'bookrow__t' });
    t.appendChild(el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', text: b.title }));
    row.appendChild(t);

    row.appendChild(el('p', { class: 'bookrow__by', text: b.author || '' }));
    row.appendChild(el('p', { class: 'bookrow__year', text: b.year ? String(b.year) : '' }));

    var acts = el('div', { class: 'bookrow__acts' });
    ['قراءة', 'تحميل'].forEach(function (label) {
      acts.appendChild(el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', text: label }));
    });
    row.appendChild(acts);
    return row;
  }

  /* a Drive file downloads straight away from this address, and never opens
     the item page */
  function downloadUrl(link) {
    var id = driveId(link);
    return id ? 'https://drive.google.com/uc?export=download&id=' + id : '';
  }
  RZ.downloadUrl = downloadUrl;

  /* the reader: the book's own preview inside the site, or a plain statement
     when the file cannot be shown */
  /* an archive.org item: its identifier is the part after /details/ */
  function archiveId(link) {
    var m = /archive\.org\/(?:details|download)\/([^\/?#]+)/i.exec(String(link || ''));
    return m ? m[1] : '';
  }
  RZ.archiveId = archiveId;

  /* the file to download from an archive item, straight from its metadata */
  function archiveFile(id) {
    return fetch('https://archive.org/metadata/' + encodeURIComponent(id))
      .then(function (r) { if (!r.ok) throw new Error('meta ' + r.status); return r.json(); })
      .then(function (m) {
        var files = (m && m.files) || [];
        var pdf = null;
        for (var i = 0; i < files.length; i++) {
          if (/\.pdf$/i.test(files[i].name || '')) { pdf = files[i].name; break; }
        }
        return pdf ? 'https://archive.org/download/' + encodeURIComponent(id) + '/' + pdf.split('/').map(encodeURIComponent).join('/') : '';
      })
      .catch(function () { return ''; });
  }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var sc = document.createElement('script');
      sc.src = src;
      sc.onload = function () { res(); };
      sc.onerror = function () { rej(new Error('script ' + src)); };
      document.head.appendChild(sc);
    });
  }

  /* the book's own PDF, drawn page by page into his layout */
  function pdfReader(host, url) {
    var box = el('div', { class: 'pdf' });
    var bar = el('div', { class: 'pdf__bar' });
    var prev = el('button', { type: 'button', class: 'pdf__btn', text: 'السابق' });
    var next = el('button', { type: 'button', class: 'pdf__btn', text: 'التالي' });
    var count = el('span', { class: 'pdf__count', text: 'جارٍ تحميل الكتاب…' });
    bar.appendChild(prev);
    bar.appendChild(count);
    bar.appendChild(next);
    var pages = el('div', { class: 'pdf__pages' });
    box.appendChild(bar);
    box.appendChild(pages);
    host.appendChild(box);

    var PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
    loadScript(PDFJS + 'pdf.min.js').then(function () {
      if (!window.pdfjsLib) throw new Error('no pdfjs');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
      return window.pdfjsLib.getDocument({ url: url }).promise;
    }).then(function (pdf) {
      var total = pdf.numPages;
      var canvases = [];
      var drawn = {};
      var current = 1;

      function setCount() { count.textContent = 'صفحة ' + current + ' من ' + total; }
      setCount();

      function width() {
        return Math.max(280, Math.min(pages.clientWidth || 720, 900));
      }

      function draw(n) {
        if (drawn[n]) return drawn[n];
        drawn[n] = pdf.getPage(n).then(function (page) {
          var base = page.getViewport({ scale: 1 });
          var scale = width() / base.width;
          var vp = page.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
          var cv = canvases[n - 1];
          if (cv.__task) { try { cv.__task.cancel(); } catch (e) {} }
          cv.width = Math.floor(vp.width);
          cv.height = Math.floor(vp.height);
          cv.style.width = '100%';
          cv.style.height = 'auto';
          /* the page is drawn off-screen and copied in, so nothing the visible
             canvas carries (transform, leftover state) can turn it over */
          var off = document.createElement('canvas');
          off.width = cv.width;
          off.height = cv.height;
          var octx = off.getContext('2d');
          octx.setTransform(1, 0, 0, 1, 0, 0);
          var task = page.render({ canvasContext: octx, viewport: vp, transform: [1, 0, 0, 1, 0, 0] });
          cv.__task = task;
          return task.promise.then(function () {
            var ctx = cv.getContext('2d');
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, cv.width, cv.height);
            ctx.drawImage(off, 0, 0);
          });
        }).catch(function () {});
        return drawn[n];
      }

      for (var i = 1; i <= total; i++) {
        var cv = el('canvas', { class: 'pdf__page' });
        cv.setAttribute('data-page', String(i));
        canvases.push(cv);
        pages.appendChild(cv);
      }
      draw(1);

      /* draw each page as it comes into view */
      if (window.IntersectionObserver) {
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (!en.isIntersecting) return;
            var n = Number(en.target.getAttribute('data-page'));
            draw(n);
            if (n !== current) { current = n; setCount(); }
          });
        }, { rootMargin: '600px 0px' });
        canvases.forEach(function (c) { io.observe(c); });
      } else {
        for (var k = 1; k <= total; k++) draw(k);
      }

      function go(step) {
        var target = Math.min(total, Math.max(1, current + step));
        var cv2 = canvases[target - 1];
        if (cv2 && cv2.scrollIntoView) cv2.scrollIntoView({ behavior: 'smooth', block: 'start' });
        current = target;
        setCount();
      }
      prev.addEventListener('click', function () { go(-1); });
      next.addEventListener('click', function () { go(1); });
    }).catch(function (e) {
      if (window.console && console.error) console.error(e);
      if (box.parentNode) box.parentNode.removeChild(box);
      var none = el('div', { class: 'reader__none' });
      none.appendChild(el('p', { text: 'الملف ده مش قابل للعرض جوه الموقع. تقدر تحمّله أو تفتحه من المصدر بالأزرار اللي فوق.' }));
      host.appendChild(none);
    });
  }

  function initReader() {
    var host = document.getElementById('reader');
    if (!host || !CFG.supabaseUrl) return;
    var id = qs('book');
    if (!id) {
      host.appendChild(el('p', { class: 'lib__empty', text: 'الرابط ده مش بيوصل لكتاب.' }));
      return;
    }
    fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/rest/v1/books?select=id,title,quote,author,year,cover,link,file_url&id=eq.' + encodeURIComponent(id), {
      headers: { apikey: CFG.supabaseAnonKey }
    }).then(function (r) {
      if (!r.ok) throw new Error('book ' + r.status);
      return r.json();
    }).then(function (rows) {
      var b = rows && rows[0];
      if (!b) {
        host.appendChild(el('p', { class: 'lib__empty', text: 'الكتاب ده مش موجود في المكتبة.' }));
        return;
      }
      document.title = b.title + ' — RED ZONE';

      var back = el('div', { class: 'crumbs' });
      back.appendChild(el('a', { href: 'library.html', text: '→ المكتبة' }));
      host.appendChild(back);

      var head = el('header', { class: 'reader__head' });
      head.appendChild(el('div', { class: 'kicker', text: 'من المكتبة' }));
      head.appendChild(el('h1', { text: b.title }));
      var by = [b.author, b.year ? String(b.year) : ''].filter(Boolean).join(' · ');
      if (by) head.appendChild(el('p', { class: 'reader__by', text: by }));
      if (b.quote) head.appendChild(el('p', { class: 'reader__quote', text: b.quote }));
      host.appendChild(head);

      var acts = el('div', { class: 'reader__acts' });
      var fileUrl = b.file_url || '';
      var aid = archiveId(b.link);
      var fid = driveId(b.link);

      /* تحميل always ends at a file, never at an item page: the stored file when
         there is one, else the source's own file address */
      if (fileUrl) acts.appendChild(el('a', { class: 'btn', href: fileUrl, rel: 'noopener', text: 'تحميل' }));
      else if (fid) acts.appendChild(el('a', { class: 'btn', href: downloadUrl(b.link), rel: 'noopener', text: 'تحميل' }));
      else if (aid) acts.appendChild(el('a', { class: 'btn', href: 'read.html?book=' + encodeURIComponent(b.id || '') + '&dl=1', rel: 'noopener', text: 'تحميل' }));
      if (b.link) acts.appendChild(el('a', { class: 'btn btn--ghost', href: b.link, target: '_blank', rel: 'noopener noreferrer', text: 'افتح في المصدر' }));
      host.appendChild(acts);

      if (fileUrl) {
        if (qs('dl') === '1') { location.href = fileUrl; return; }
        pdfReader(host, fileUrl);
        return;
      }

      if (aid && qs('dl') === '1') {
        archiveFile(aid).then(function (f) { if (f) location.href = f; });
      }

      var noFile = el('div', { class: 'reader__none' });
      noFile.appendChild(el('p', { text: 'الكتاب ده بيتفتح من مصدره الأصلي.' }));
      if (b.link) noFile.appendChild(el('p', { class: 'reader__note', text: '«افتح في المصدر» بيفتحه عند الناشر أو الأرشيف اللي هو منشور عليه، و«تحميل» بينزّل الملف من نفس المكان. مفيش نسخة من الكتاب محفوظة على ريد زون.' }));
      host.appendChild(noFile);
    }).catch(function (e) {
      if (window.console && console.error) console.error(e);
      host.innerHTML = '';
      host.appendChild(el('p', { class: 'lib__empty', text: 'مش قادر أفتح الكتاب ده دلوقتي. جرّب تحديث الصفحة بعد شوية.' }));
    });
  }

  /* the block is the page's own wrap, so its cards sit on the same column as
     every other section */
  function fillBooksSection(slot, rows) {
    slot.innerHTML = '';
    var head = el('div', { class: 'sect__head' });
    head.appendChild(el('h2', { text: 'من المكتبة' }));
    head.appendChild(el('a', { class: 'sect__more', href: 'library.html', text: 'كل الكتب' }));
    slot.appendChild(head);
    var grid = el('div', { class: 'lib__grid lib__grid--home' });
    rows.forEach(function (b) { grid.appendChild(bookCard(b)); });
    slot.appendChild(grid);
    slot.hidden = false;
  }

  /* the sources block, shared by stories, projects and practices */
  function sourcesBlock(list) {
    if (!list || !list.length) return null;
    var srcs = el('section', { class: 'sources' });
    srcs.appendChild(el('h2', { text: t('article.sources') }));
    srcs.appendChild(el('p', { class: 'sources__note', text: t('article.sourcesNote') }));
    var ol = el('ol');
    list.forEach(function (s) {
      var li = el('li');
      var inner = el('div');
      inner.appendChild(el('a', { href: s.url, target: '_blank', rel: 'noopener', text: s.name }));
      inner.appendChild(el('span', { class: 'src-what', text: s.what || '' }));
      li.appendChild(inner);
      ol.appendChild(li);
    });
    srcs.appendChild(ol);
    return srcs;
  }

  /* the database first, the seeded file second: nothing is written to his
     tables before he has approved the shape */
  function loadRows(table, seedFile, query) {
    var url = CFG.supabaseUrl.replace(/\/$/, '') + '/rest/v1/' + table + '?' + query;
    return fetch(url, { headers: { apikey: CFG.supabaseAnonKey } })
      .then(function (r) { if (!r.ok) throw new Error(table + ' ' + r.status); return r.json(); })
      .then(function (rows) { return (rows && rows.length) ? rows : seedRows(seedFile); })
      .catch(function () { return seedRows(seedFile); });
  }

  /* the build stamp travels on this script's own URL; the seed files hang off
     it so a cached seed can never outlive a deploy */
  var RZ_V = (function () {
    var tag = document.currentScript || document.querySelector('script[src*="assets/app.js"]');
    var m = tag && tag.src ? tag.src.match(/[?&]v=([0-9a-f]+)/) : null;
    return m ? m[1] : '';
  })();

  function withV(file) {
    if (!RZ_V) return file;
    return file + (file.indexOf('?') === -1 ? '?' : '&') + 'v=' + RZ_V;
  }

  function seedRows(file) {
    return fetch(withV(file), { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; });
  }

  function initLibrary() {
    var host = document.getElementById('libBody');
    if (!host) return;
    var count = document.getElementById('libCount');
    var input = document.getElementById('libQ');
    var all = [];
    var shown = 8;                     /* the first two rows of four */

    fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/rest/v1/books?select=id,title,quote,author,year,cover,link,sort,created_at&order=sort.asc.nullslast,created_at.desc', {
      headers: { apikey: CFG.supabaseAnonKey }
    }).then(function (r) {
      if (!r.ok) throw new Error('books ' + r.status);
      return r.json();
    }).then(function (rows) {
      all = (rows || []).filter(function (b) { return b && b.title; });
      draw();
    }).catch(function (e) {
      if (window.console && console.error) console.error(e);
      host.innerHTML = '';
      host.appendChild(el('p', { class: 'lib__empty', text: 'المكتبة مش مفتوحة دلوقتي. جرّب تحديث الصفحة بعد شوية.' }));
      if (count) count.textContent = '';
    });

    function draw() {
      var terms = normalize(input ? input.value : '').split(' ').filter(Boolean);
      shown = Math.max(shown, 8);
      var list = all.filter(function (b) {
        var hay = normalize([b.title, b.author, b.quote, b.year].join(' '));
        for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) === -1) return false;
        return true;
      });
      host.innerHTML = '';
      if (count) count.textContent = list.length === all.length ? (all.length + ' كتاب') : (list.length + ' من ' + all.length);
      if (!list.length) {
        host.appendChild(el('p', { class: 'lib__empty', text: all.length ? 'مفيش كتاب مطابق. جرّب كلمة تانية.' : 'المكتبة فاضية دلوقتي. أول ما تنزل كتب هتظهر هنا.' }));
        return;
      }
      var grid = el('div', { class: 'lib__grid' });
      list.slice(0, shown).forEach(function (b) { grid.appendChild(bookCard(b)); });
      host.appendChild(grid);
      if (list.length > shown) {
        var more = el('button', { type: 'button', class: 'btn btn--ghost lib__more', text: 'عرض المزيد من الكتب' });
        more.addEventListener('click', function () {
          shown += 12;
          draw();
        });
        var moreWrap = el('div', { class: 'lib__morewrap' });
        moreWrap.appendChild(more);
        host.appendChild(moreWrap);
      }
    }

    if (input) {
      var timer = null;
      input.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(draw, 140);
      });
    }
  }

  /* ---------------- sponsors ----------------
     Site-wide, never part of a story. A sponsor renders only while it is
     active and inside its dates; with none, nothing is added to the page. */

  function sponsorCard(sp) {
    var card = el('article', { class: 'sponsor' });
    if (sp.logo) {
      var logo = el('img', { class: 'sponsor__logo', src: sp.logo, alt: '', loading: 'lazy' });
      logo.addEventListener('error', function () { if (logo.parentNode) logo.parentNode.removeChild(logo); });
      card.appendChild(logo);
    }
    var name = el('a', { class: 'sponsor__name', href: sp.link || '#', target: '_blank', rel: 'noopener noreferrer', text: sp.name || '' });
    card.appendChild(name);
    if (sp.quote) card.appendChild(el('p', { class: 'sponsor__q', text: sp.quote }));
    if (sp.link) card.appendChild(el('a', { class: 'sponsor__link', href: sp.link, target: '_blank', rel: 'noopener noreferrer', text: 'زيارة الموقع' }));
    return card;
  }

  function renderSponsors() {
    var main = document.getElementById('main');
    if (!main || !CFG.supabaseUrl) return;
    if ((document.body.getAttribute('data-page') || '') === 'admin') return;
    fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/rest/v1/sponsors?select=name,quote,link,logo,placement,starts_at,ends_at,sort,active&active=eq.true&order=sort.asc.nullslast', {
      headers: { apikey: CFG.supabaseAnonKey }
    }).then(function (r) {
      if (!r.ok) throw new Error('sponsors ' + r.status);
      return r.json();
    }).then(function (rows) {
      var now = Date.now();
      var live = (rows || []).filter(function (sp) {
        if (!sp || !sp.name) return false;
        if (sp.starts_at && new Date(sp.starts_at).getTime() > now) return false;
        if (sp.ends_at && new Date(sp.ends_at).getTime() < now) return false;
        return true;
      });
      /* only the bottom strip is rendered. A sponsor set to either side shows
         nowhere until it is moved to the strip; the studio keeps the option. */
      var below = live.filter(function (sp) { return sp.placement !== 'side_right' && sp.placement !== 'side_left'; });
      if (!below.length) return;

      var zone = el('div', { class: 'sponsorzone' });
      var wrap = el('div', { class: 'wrap' });
      var box = el('section', { class: 'sponsorblock' });
      var row = el('div', { class: 'sponsorrow' });
      below.forEach(function (sp) { row.appendChild(sponsorCard(sp)); });
      box.appendChild(row);
      wrap.appendChild(box);
      zone.appendChild(wrap);
      main.appendChild(zone);
    }).catch(function (e) {
      if (window.console && console.error) console.error(e);
    });
  }

  /* the library strip on the home page: its own slot, filled after the feed
     so a redraw of the stories cannot remove it */
  function renderHomeBooks() {
    var slot = document.getElementById('homeBooks');
    if (!slot || !CFG.supabaseUrl) return;
    if (qs('cat')) return;                      /* a category page is stories only */
    fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/rest/v1/books?select=id,title,quote,author,year,cover,link,file_url&order=sort.asc.nullslast,created_at.desc&limit=3', {
      headers: { apikey: CFG.supabaseAnonKey }
    }).then(function (r) {
      if (!r.ok) throw new Error('books ' + r.status);
      return r.json();
    }).then(function (rows) {
      if (!rows || !rows.length) return;
      fillBooksSection(slot, rows);
    }).catch(function (e) {
      if (window.console && console.error) console.error(e);
    });
  }


  /* ---------------- Egyptian projects ---------------- */
  function projectCard(p) {
    /* A card without a cover is laid out as a text entry: no frame, no
       placeholder, nothing that looks like an image failed to load. */
    var cls = 'proj' + (p.cover ? '' : ' proj--text');
    var a = el('a', { class: cls, href: 'project.html?slug=' + encodeURIComponent(p.slug || '') });
    if (p.cover) {
      var cov = el('div', { class: 'proj__cover' });
      var img = el('img', { src: p.cover, alt: '', loading: 'lazy' });
      img.addEventListener('error', function () {
        /* a broken file falls back to the text layout, never an empty frame */
        if (img.parentNode) img.parentNode.removeChild(img);
        if (cov.parentNode) cov.parentNode.removeChild(cov);
        a.className = 'proj proj--text';
      });
      cov.appendChild(img);
      a.appendChild(cov);
    }
    if (p.category) a.appendChild(el('div', { class: 'kicker', text: p.category }));
    a.appendChild(el('h3', { class: 'proj__t', text: p.title || '' }));
    var meta = [p.year ? String(p.year) : '', p.city].filter(Boolean).join(' · ');
    if (meta) a.appendChild(el('p', { class: 'proj__meta', text: meta }));
    if (p.deck) a.appendChild(el('p', { class: 'proj__deck', text: p.deck }));
    return a;
  }

  function initProjects() {
    var host = document.getElementById('projBody');
    if (!host) return;
    var chips = document.getElementById('projChips');
    var count = document.getElementById('projCount');
    var input = document.getElementById('projQ');
    var all = [], cat = '';

    loadRows('projects', 'assets/seed-projects.json', 'select=*&published=eq.true&order=sort.asc.nullslast,created_at.desc')
      .then(function (rows) {
        all = (rows || []).filter(function (p) { return p && p.published !== false; });
        if (chips) {
          var cats = [];
          all.forEach(function (p) { if (p.category && cats.indexOf(p.category) === -1) cats.push(p.category); });
          chips.innerHTML = '';
          [{ v: '', label: 'الكل' }].concat(cats.map(function (c) { return { v: c, label: c }; })).forEach(function (c) {
            var b = el('button', { type: 'button', class: 'lib__chip', text: c.label });
            b.setAttribute('aria-pressed', c.v === cat ? 'true' : 'false');
            b.addEventListener('click', function () {
              cat = c.v;
              Array.prototype.forEach.call(chips.querySelectorAll('.lib__chip'), function (n) { n.setAttribute('aria-pressed', 'false'); });
              b.setAttribute('aria-pressed', 'true');
              draw();
            });
            chips.appendChild(b);
          });
        }
        draw();
      });

    function draw() {
      var terms = normalize(input ? input.value : '').split(' ').filter(Boolean);
      var list = all.filter(function (p) {
        if (cat && p.category !== cat) return false;
        var hay = normalize([p.title, p.city, p.architect, p.category, p.deck].join(' '));
        for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) === -1) return false;
        return true;
      });
      host.innerHTML = '';
      if (count) count.textContent = list.length === all.length ? (all.length + ' مشروع') : (list.length + ' من ' + all.length);
      if (!list.length) {
        host.appendChild(el('p', { class: 'lib__empty', text: all.length ? 'مفيش مشروع مطابق.' : 'القسم لسه فاضي.' }));
        return;
      }
      var grid = el('div', { class: 'projgrid' });
      list.forEach(function (p) { grid.appendChild(projectCard(p)); });
      host.appendChild(grid);
    }

    if (input) {
      var timer = null;
      input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(draw, 150); });
    }
  }

  function initProject() {
    var host = document.getElementById('project');
    if (!host) return;
    var slug = qs('slug');
    if (!slug) { host.appendChild(el('p', { class: 'lib__empty', text: 'الرابط ده مش بيوصل لمشروع.' })); return; }
    loadRows('projects', 'assets/seed-projects.json', 'select=*&slug=eq.' + encodeURIComponent(slug))
      .then(function (rows) {
        var p = (rows || []).filter(function (r) { return r.slug === slug; })[0];
        if (!p) { host.appendChild(el('p', { class: 'lib__empty', text: 'المشروع ده مش موجود.' })); return; }
        document.title = (p.title || '') + ' — RED ZONE';
        var art = el('article', { class: 'article' });
        var crumbs = el('div', { class: 'crumbs' });
        crumbs.appendChild(el('a', { href: 'projects.html', text: '→ المشاريع' }));
        art.appendChild(crumbs);

        var head = el('header', { class: 'article__head' });
        head.appendChild(el('div', { class: 'kicker', text: p.category || 'مشروع' }));
        head.appendChild(el('h1', { text: p.title || '' }));
        if (p.deck) head.appendChild(el('p', { class: 'deck', text: p.deck }));
        var meta = el('div', { class: 'meta' });
        var bits = [];
        if (p.architect) bits.push(p.architect);
        if (p.city) bits.push(p.city);
        if (p.year) bits.push(String(p.year));
        bits.forEach(function (b, i) {
          if (i) meta.appendChild(el('span', { class: 'dot' }));
          meta.appendChild(el('span', { text: b }));
        });
        head.appendChild(meta);
        art.appendChild(head);

        if (p.cover) {
          var fig = el('figure', { class: 'article__figure' });
          fig.appendChild(el('img', { src: p.cover, alt: '' }));
          if (p.cover_caption || p.cover_credit) {
            var cap = el('figcaption');
            if (p.cover_caption) cap.appendChild(el('span', { text: p.cover_caption }));
            if (p.cover_credit) cap.appendChild(el('span', { text: p.cover_credit }));
            fig.appendChild(cap);
          }
          art.appendChild(fig);
        }

        var body = el('div', { class: 'article__body' });
        if (p.body) renderBody(body, p.body);
        art.appendChild(body);

        (p.gallery || []).forEach(function (g) {
          var f = el('figure', { class: 'body__figure' });
          f.appendChild(el('img', { src: g.url, alt: '', loading: 'lazy' }));
          if (g.caption || g.credit) {
            var c = el('figcaption');
            if (g.caption) c.appendChild(el('span', { class: 'body__cap', text: g.caption }));
            if (g.credit) c.appendChild(el('span', { class: 'body__credit', text: g.credit }));
            f.appendChild(c);
          }
          body.appendChild(f);
        });

        var src = sourcesBlock(p.sources);
        if (src) art.appendChild(src);

        var wrap = el('div', { class: 'wrap' });
        wrap.appendChild(art);
        host.appendChild(wrap);
      });
  }

  /* ---------------- the practices directory ---------------- */
  function practiceRow(p) {
    var row = el('article', { class: 'prac' });
    var name = el('h3', { class: 'prac__n' });
    name.appendChild(el('a', { href: 'practice.html?slug=' + encodeURIComponent(p.slug || ''), text: p.name || '' }));
    row.appendChild(name);
    if (p.name_en) row.appendChild(el('p', { class: 'prac__en', text: p.name_en }));
    var meta = [p.city, p.disciplines].filter(Boolean).join(' · ');
    if (meta) row.appendChild(el('p', { class: 'prac__meta', text: meta }));
    var acts = el('div', { class: 'prac__acts' });
    if (p.website) acts.appendChild(el('a', { href: p.website, target: '_blank', rel: 'noopener noreferrer', text: 'الموقع' }));
    acts.appendChild(el('a', { href: 'practice.html?slug=' + encodeURIComponent(p.slug || ''), text: 'الصفحة' }));
    row.appendChild(acts);
    return row;
  }

  function initPractices() {
    var host = document.getElementById('pracBody');
    if (!host) return;
    var chips = document.getElementById('pracChips');
    var count = document.getElementById('pracCount');
    var input = document.getElementById('pracQ');
    var all = [], city = '';

    loadRows('practices', 'assets/seed-practices.json', 'select=*&published=eq.true&order=paid.desc,sort.asc.nullslast,created_at.desc')
      .then(function (rows) {
        all = rows || [];
        if (chips) {
          var cities = [];
          all.forEach(function (p) { if (p.city && cities.indexOf(p.city) === -1) cities.push(p.city); });
          chips.innerHTML = '';
          [{ v: '', label: 'الكل' }].concat(cities.map(function (c) { return { v: c, label: c }; })).forEach(function (c) {
            var b = el('button', { type: 'button', class: 'lib__chip', text: c.label });
            b.setAttribute('aria-pressed', c.v === city ? 'true' : 'false');
            b.addEventListener('click', function () {
              city = c.v;
              Array.prototype.forEach.call(chips.querySelectorAll('.lib__chip'), function (n) { n.setAttribute('aria-pressed', 'false'); });
              b.setAttribute('aria-pressed', 'true');
              draw();
            });
            chips.appendChild(b);
          });
        }
        draw();
      });

    function draw() {
      var terms = normalize(input ? input.value : '').split(' ').filter(Boolean);
      var list = all.filter(function (p) {
        if (city && p.city !== city) return false;
        var hay = normalize([p.name, p.name_en, p.city, p.disciplines, p.about].join(' '));
        for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) === -1) return false;
        return true;
      });
      host.innerHTML = '';
      if (count) count.textContent = list.length === all.length ? (all.length + ' مكتب') : (list.length + ' من ' + all.length);
      if (!list.length) {
        host.appendChild(el('p', { class: 'lib__empty', text: all.length ? 'مفيش مكتب مطابق.' : 'الدليل لسه فاضي.' }));
        return;
      }
      var box = el('div', { class: 'praclist' });
      list.forEach(function (p) { box.appendChild(practiceRow(p)); });
      host.appendChild(box);
    }

    if (input) {
      var timer = null;
      input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(draw, 150); });
    }
  }

  function initPractice() {
    var host = document.getElementById('practice');
    if (!host) return;
    var slug = qs('slug');
    if (!slug) { host.appendChild(el('p', { class: 'lib__empty', text: 'الرابط ده مش بيوصل لمكتب.' })); return; }
    loadRows('practices', 'assets/seed-practices.json', 'select=*&slug=eq.' + encodeURIComponent(slug))
      .then(function (rows) {
        var p = (rows || []).filter(function (r) { return r.slug === slug; })[0];
        if (!p) { host.appendChild(el('p', { class: 'lib__empty', text: 'المكتب ده مش موجود.' })); return; }
        document.title = (p.name || '') + ' — RED ZONE';
        var art = el('article', { class: 'article' });
        var crumbs = el('div', { class: 'crumbs' });
        crumbs.appendChild(el('a', { href: 'practices.html', text: '→ المكاتب' }));
        art.appendChild(crumbs);

        var head = el('header', { class: 'article__head' });
        head.appendChild(el('div', { class: 'kicker', text: 'من الدليل' }));
        head.appendChild(el('h1', { text: p.name || '' }));
        if (p.name_en) head.appendChild(el('p', { class: 'deck', text: p.name_en }));
        if (p.about) head.appendChild(el('p', { class: 'deck', text: p.about }));
        var meta = el('div', { class: 'meta' });
        [p.city, p.founder, p.founded_year ? String(p.founded_year) : '', p.disciplines].filter(Boolean).forEach(function (b, i) {
          if (i) meta.appendChild(el('span', { class: 'dot' }));
          meta.appendChild(el('span', { text: b }));
        });
        head.appendChild(meta);
        art.appendChild(head);

        var contact = el('div', { class: 'contactcard' });
        [['الموقع', p.website], ['البريد', p.email], ['الهاتف', p.phone], ['العنوان', p.address]].forEach(function (row) {
          if (!row[1]) return;
          var line = el('div', { class: 'contactcard__row' });
          line.appendChild(el('span', { class: 'contactcard__k', text: row[0] }));
          if (row[0] === 'الموقع') line.appendChild(el('a', { href: row[1], target: '_blank', rel: 'noopener noreferrer', text: row[1] }));
          else if (row[0] === 'البريد') line.appendChild(el('a', { href: 'mailto:' + row[1], text: row[1] }));
          else if (row[0] === 'الهاتف') line.appendChild(el('a', { href: 'tel:' + row[1].replace(/\s/g, ''), text: row[1] }));
          else line.appendChild(el('span', { text: row[1] }));
          contact.appendChild(line);
        });
        if (contact.children.length) art.appendChild(contact);

        if (p.body) {
          var body = el('div', { class: 'article__body' });
          renderBody(body, p.body);
          art.appendChild(body);
        }

        var src = sourcesBlock(p.sources);
        if (src) art.appendChild(src);

        var wrap = el('div', { class: 'wrap' });
        wrap.appendChild(art);
        host.appendChild(wrap);
      });
  }

  function boot() {
    paintStrings();
    suggestSetup();
    if ((document.body.getAttribute('data-page') || '') !== 'admin') beacon();
    if (document.getElementById('libBody')) initLibrary();
    if (document.getElementById('projBody')) initProjects();
    if (document.getElementById('project')) initProject();
    if (document.getElementById('pracBody')) initPractices();
    if (document.getElementById('practice')) initPractice();
    renderSponsors();
    renderHomeBooks();
    if (document.getElementById('reader')) initReader();

    document.querySelectorAll('[data-today]').forEach(function (n) {
      try {
        n.textContent = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
      } catch (e) {}
    });
    document.querySelectorAll('[data-year]').forEach(function (n) { n.textContent = new Date().getFullYear(); });

    var sform = document.querySelector('[data-search-form]');
    if (sform) {
      sform.addEventListener('submit', function (e) {
        e.preventDefault();
        var v = (sform.querySelector('input') || {}).value || '';
        location.href = 'search.html?q=' + encodeURIComponent(v.trim());
      });
    }

    probeDb().then(function (ok) {
      RZ.db = ok;
      route();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
