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

  /* ---- a small, safe markdown renderer -------------------------------
     Everything is escaped first, so nothing the model writes can become
     markup; then the few block and inline forms it actually uses are
     turned into elements. Code blocks always run left to right, even
     inside an RTL page. */
  function inline(text) {
    return text
      .replace(/`([^`]+)`/g, '<code dir="ltr">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }

  function markdown(src) {
    var esc = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    var frag = document.createDocumentFragment();
    var blocks = esc.split(/\n{2,}/);
    blocks.forEach(function (block) {
      var lines = block.split('\n');
      var fence = block.match(/^```([a-z]*)\n([\s\S]*?)\n?```$/);
      if (fence) {
        var pre = document.createElement('pre');
        var code = document.createElement('code');
        if (fence[1]) code.className = 'lang-' + fence[1];
        code.setAttribute('dir', 'ltr');
        code.textContent = fence[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
        pre.appendChild(code);
        frag.appendChild(pre);
        return;
      }
      var h = block.match(/^(#{2,4})\s+(.*)$/);
      if (h) {
        var el = document.createElement(h[1].length === 2 ? 'h3' : 'h4');
        el.innerHTML = inline(h[2]);
        frag.appendChild(el);
        return;
      }
      if (/^&gt;\s?/.test(block)) {
        var q = document.createElement('blockquote');
        q.innerHTML = inline(block.replace(/^&gt;\s?/gm, '').replace(/\n/g, '<br>'));
        frag.appendChild(q);
        return;
      }
      var ordered = lines.every(function (l) { return /^\s*\d+[.)]\s+/.test(l); });
      var bulleted = lines.every(function (l) { return /^\s*[-*•]\s+/.test(l); });
      if (ordered || bulleted) {
        var list = document.createElement(ordered ? 'ol' : 'ul');
        lines.forEach(function (l) {
          if (!l.trim()) return;
          var li = document.createElement('li');
          li.innerHTML = inline(l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''));
          list.appendChild(li);
        });
        frag.appendChild(list);
        return;
      }
      var p = document.createElement('p');
      p.innerHTML = inline(block).replace(/\n/g, '<br>');
      frag.appendChild(p);
    });
    return frag;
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
      var ct = r.headers.get('content-type') || '';
      if (!r.ok || ct.indexOf('text/event-stream') === -1) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (wait.parentNode) wait.parentNode.removeChild(wait);
          if (d && d.kind === 'image' && (d.image || d.imageUrl)) {
            plate(d.image || d.imageUrl, d.prompt || q, !!d.image);
            if (d.used && d.caps) setNote(T.left(Math.max(0, d.caps.visitor - d.used.visitor), d.caps.visitor), false);
            if (d.fallback) setNote(T.keyless, false);
            unlock();
            return;
          }
          return handleError(d);
        });
      }

      var textEl = wait.querySelector('.turn__text');
      textEl.innerHTML = '';
      var live = el('span', 'live');
      var caret = el('span', 'caret');
      textEl.appendChild(live);
      textEl.appendChild(caret);

      var reader = r.body.getReader();
      var dec = new TextDecoder();
      var buf = '';
      var answer = '';
      var finished = false;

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
              finished = true;
              if (wait.parentNode) wait.parentNode.removeChild(wait);
              return handleError(payload);
            } else if (payload.done) {
              finished = true;
              textEl.innerHTML = '';
              textEl.appendChild(markdown(answer));
              if (!imageMode) history = history.concat([{ role: 'user', content: q }, { role: 'assistant', content: answer }]);
              if (payload.used && payload.caps) {
                setNote(T.left(Math.max(0, payload.caps.visitor - payload.used.visitor), payload.caps.visitor), false);
              }
              unlock();
              scrollDown();
              return;
            }
          }
          if (!finished) return pump();
        });
      }

      return pump().then(function () {
        if (!finished) {
          textEl.innerHTML = '';
          if (answer) {
            textEl.appendChild(markdown(answer));
            if (!imageMode) history = history.concat([{ role: 'user', content: q }, { role: 'assistant', content: answer }]);
          } else {
            noteTurn(T.net);
          }
          unlock();
        }
      });
    }).catch(function () {
      if (wait.parentNode) wait.parentNode.removeChild(wait);
      noteTurn(T.net);
      unlock();
    });
  }

  function handleError(d) {
    if (wait) {}
    var msg = (d && d.message) || T.net;
    noteTurn(msg);
    if (d && d.error === 'visitor-cap') lock(T.usedUp);
    else if (d && d.error === 'site-cap') lock(T.siteUp);
    else unlock();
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
