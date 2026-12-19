/* DEZN AI on Red Zone — the reader asks, the desk answers.
   The model key lives in the function, never here: this page only posts to it. */
(function () {
  var form = document.getElementById('ai-form');
  if (!form) return;

  var FN = 'https://bbvfqbecfpmhcjbazjar.supabase.co/functions/v1/dezn-ai';
  var FN_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJidmZxYmVjZnBtaGNqYmF6amFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2MTExNTgsImV4cCI6MjExMzE4NzE1OH0.ZegzETyOzx6CRB48KWmnFplQpY2GD83RW_4uDufUaHg';

  var log = document.getElementById('ai-log');
  var prompts = document.getElementById('ai-prompts');
  var input = document.getElementById('ai-input');
  var send = document.getElementById('ai-send');
  var modeBtn = document.getElementById('ai-mode');
  var note = document.getElementById('ai-note');

  var imageMode = false;
  var busy = false;
  var history = [];

  var T = {
    you: 'سؤالك', bot: 'DEZN',
    placeholder: 'اكتب سؤالك هنا…',
    placeholderImage: 'اوصف الصورة اللي عايزها…',
    left: function (n, cap) { return 'فاضل لك ' + n + ' من ' + cap + ' النهارده'; },
    usedUp: 'وصلت لحد الاستخدام بتاعك النهارده. بكره يرجع تاني.',
    siteUp: 'خلص رصيد النهارده على الموقع كله، بيتجدد بكره.',
    net: 'النت قطع. جرب تاني.',
    imageFail: 'الصورة ماجاتش. جرب تاني.',
    download: 'افتح بالحجم الكامل',
    prompt: 'صورة',
    keyless: 'الصورة دي من خدمة مجانية بدون مفتاح، عشان كده عليها علامة صغيرة.'
  };

  function visitor() {
    var k = 'rz-ai-id', v = null;
    try { v = localStorage.getItem(k); } catch (e) {}
    if (!v) {
      v = 'v-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : String(Date.now()) + Math.random().toString(16).slice(2));
      try { localStorage.setItem(k, v); } catch (e) {}
    }
    return v.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* the model writes plain text with the odd **bold** and "- " line; this turns
     exactly that into markup and nothing else */
  function rich(text) {
    var esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    var out = [], list = null;
    esc.split('\n').forEach(function (line) {
      var bullet = /^\s*[-*•]\s+/.test(line);
      var body = bullet ? line.replace(/^\s*[-*•]\s+/, '') : line;
      body = body
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');
      if (bullet) {
        if (!list) { list = document.createElement('ul'); out.push(list); }
        var li = document.createElement('li');
        li.innerHTML = body;
        list.appendChild(li);
      } else {
        list = null;
        if (body.trim()) {
          var p = document.createElement('p');
          p.innerHTML = body;
          out.push(p);
        }
      }
    });
    var frag = document.createDocumentFragment();
    out.forEach(function (n) { frag.appendChild(n); });
    return frag;
  }

  function emptyState() {
    var e = el('div', 'empty');
    var b = el('b', null, 'من هنا');
    e.appendChild(b);
    e.appendChild(document.createTextNode('اكتب سؤالك تحت، أو اختار واحد من الأسئلة اللي على اليمين. الرد بيجي هنا زي مقابلة مطبوعة.'));
    log.appendChild(e);
  }

  function scrollDown() {
    var last = log.lastElementChild;
    if (last && last.scrollIntoView) last.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }

  function turn(kind, who) {
    var t = el('div', 'turn turn--' + kind);
    t.appendChild(el('span', 'turn__who', who));
    var text = el('div', 'turn__text');
    t.appendChild(text);
    log.appendChild(t);
    scrollDown();
    return t;
  }

  function askTurn(q) {
    var t = turn('ask', T.you);
    t.querySelector('.turn__text').textContent = q;
  }

  function botTurn() {
    var t = turn('answer', T.bot);
    var dots = el('span', 'dots');
    dots.appendChild(el('i')); dots.appendChild(el('i')); dots.appendChild(el('i'));
    t.querySelector('.turn__text').appendChild(dots);
    return t;
  }

  function noteTurn(text) {
    var t = turn('note', '');
    t.querySelector('.turn__text').textContent = text;
  }

  function plate(src, prompt, isData) {
    var t = turn('answer', T.bot);
    var fig = el('figure', 'plate');
    var img = new Image();
    img.alt = prompt || T.prompt;
    img.loading = 'lazy';
    img.src = src;
    fig.appendChild(img);
    var cap = el('figcaption');
    cap.appendChild(el('span', null, prompt ? prompt.slice(0, 80) : ''));
    var a = el('a', null, T.download);
    a.href = src;
    if (isData) a.setAttribute('download', 'red-zone-ai.jpg');
    else { a.target = '_blank'; a.rel = 'noopener'; }
    cap.appendChild(a);
    fig.appendChild(cap);
    img.addEventListener('error', function () {
      fig.innerHTML = '';
      fig.appendChild(el('p', null, T.imageFail));
    });
    t.querySelector('.turn__text').appendChild(fig);
    scrollDown();
  }

  function setNote(text, warn) {
    if (!note) return;
    note.textContent = text || '';
    note.className = 'ai__count' + (warn ? ' ai__count--warn' : '');
  }

  function lock(text) {
    busy = true;
    send.disabled = true;
    input.disabled = true;
    setNote(text, true);
  }

  function unlock() {
    busy = false;
    send.disabled = false;
    input.disabled = false;
  }

  function grow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 150) + 'px';
  }

  function ask(text) {
    if (busy) return;
    var q = (text != null ? text : input.value).trim();
    if (!q) { input.focus(); return; }
    if (!imageMode && history.length > 11) history = history.slice(-10);

    var empty = log.querySelector('.empty');
    if (empty) empty.remove();

    askTurn(q);
    input.value = '';
    grow();
    var wait = botTurn();
    busy = true;
    send.disabled = true;

    var body = {
      mode: imageMode ? 'image' : 'chat',
      lang: 'ar',
      visitor: visitor(),
      prompt: q,
      messages: imageMode ? [] : history.concat([{ role: 'user', content: q }])
    };

    fetch(FN, {
      method: 'POST',
      headers: { apikey: FN_KEY, Authorization: 'Bearer ' + FN_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
    }).then(function (res) {
      if (wait.parentNode) wait.parentNode.removeChild(wait);
      var d = res.data || {};

      if (res.ok && d.kind === 'chat' && d.text) {
        var t = turn('answer', T.bot);
        t.querySelector('.turn__text').appendChild(rich(d.text));
        if (!imageMode) history = history.concat([{ role: 'user', content: q }, { role: 'assistant', content: d.text }]);
        if (d.used && d.caps) setNote(T.left(Math.max(0, d.caps.visitor - d.used.visitor), d.caps.visitor), false);
        unlock();
        return;
      }

      if (res.ok && d.kind === 'image' && (d.image || d.imageUrl)) {
        plate(d.image || d.imageUrl, d.prompt || q, !!d.image);
        if (d.used && d.caps) setNote(T.left(Math.max(0, d.caps.visitor - d.used.visitor), d.caps.visitor), false);
        if (d.fallback) setNote(T.keyless, false);
        unlock();
        return;
      }

      noteTurn(d.message || T.net);
      if (d.error === 'visitor-cap') lock(T.usedUp);
      else if (d.error === 'site-cap') lock(T.siteUp);
      else unlock();
    }).catch(function () {
      if (wait.parentNode) wait.parentNode.removeChild(wait);
      noteTurn(T.net);
      unlock();
    });
  }

  form.addEventListener('submit', function (e) { e.preventDefault(); ask(); });
  input.addEventListener('input', grow);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(); }
  });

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

  grow();
  emptyState();
})();
