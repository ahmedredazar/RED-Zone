#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Builds the public pages of the Red Zone site from one shell.

    python3 build_pages.py

Writes index.html, article.html, search.html, contact.html, founder.html,
the publishing page. Copy lives here; the article text lives
in assets/data.js. No dependencies.
"""
import pathlib

ROOT = pathlib.Path(__file__).parent

FB = "https://www.facebook.com/profile.php?id=61597337556139"
YT = "https://www.youtube.com/@DEZN-x5p"

NAV = [
    ("index.html", "nav.home", "home", None),
    ("index.html?cat=heritage", "nav.heritage", "cat", "heritage"),
    ("index.html?cat=openings", "nav.openings", "cat", "openings"),
    ("index.html?cat=competitions", "nav.competitions", "cat", "competitions"),
    ("projects.html", "nav.projects", "projects", None),
    ("practices.html", "nav.practices", "practices", None),
    ("library.html", "nav.library", "library", None),
    ("founder.html", "nav.founder", "founder", None),
    ("contact.html", "nav.contact", "contact", None),
]

# The platform link sits at the end of the nav with a literal label: its name is
# a product name and does not translate, so it carries no data-i18n key. It lives
# here so a rebuild regenerates it instead of dropping it.
EXTRA_NAV = [
    ("https://ahmedredazar.github.io/RED-Zone/platform/index.html", "ai", "DEZN AI"),
]


def nav_html():
    out = []
    for href, key, kind, cat in NAV:
        attrs = ' data-nav="%s"' % (cat if kind == "cat" else kind)
        if kind == "cat":
            attrs += ' data-nav-cat="%s"' % cat
        out.append('<a href="%s"%s data-i18n="%s"></a>' % (href, attrs, key))
    for href, key, label in EXTRA_NAV:
        out.append('<a href="%s" data-nav="%s">%s</a>' % (href, key, label))
    return "\n        ".join(out)


HEADER = """<header>
  <div class="masthead">
    <div class="wrap">
{brand}
    </div>
  </div>

  <nav class="nav" aria-label="Sections">
    <div class="wrap">
      <div class="nav__links">
        {nav_html()}
      </div>
      <form class="nav__search" data-search-form role="search">
        <input type="search" name="q" data-i18n-ph="search.placeholder" aria-label="Search">
        <button type="submit" aria-label="Search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4.2-4.2"/></svg>
        </button>
      </form>
    </div>
  </nav>
</header>"""

FOOTER = f"""<footer class="footer">
  <div class="wrap">
    <div class="footer__brand">
      <div class="footer__mark">RED<span class="brand__sq" aria-hidden="true"></span>ZONE</div>
      <p data-i18n="footer.aboutText"></p>
    </div>
    <nav class="footer__col">
      <h4 data-i18n="footer.sections"></h4>
      <ul>
        <li><a href="index.html" data-i18n="nav.home"></a></li>
        <li><a href="index.html?cat=heritage" data-i18n="nav.heritage"></a></li>
        <li><a href="index.html?cat=openings" data-i18n="nav.openings"></a></li>
        <li><a href="index.html?cat=competitions" data-i18n="nav.competitions"></a></li>
        <li><a href="projects.html" data-i18n="nav.projects"></a></li>
        <li><a href="practices.html" data-i18n="nav.practices"></a></li>
        <li><a href="library.html" data-i18n="nav.library"></a></li>
      </ul>
    </nav>
    <div class="footer__pair">
      <div class="footer__col">
        <h4 data-i18n="footer.follow"></h4>
        <ul>
          <li><a href="{FB}" target="_blank" rel="noopener">Facebook</a></li>
          <li><a href="{YT}" target="_blank" rel="noopener">YouTube</a></li>
        </ul>
      </div>
      <div class="footer__col">
        <h4 data-i18n="nav.contact"></h4>
        <ul>
          <li><a href="contact.html">صفحة التواصل</a></li>
          <li><a href="founder.html" data-i18n="nav.founder"></a></li>
        </ul>
      </div>
    </div>
    <div class="footer__base">
      <span>&copy; <span data-year></span> <span data-i18n="site.name"></span></span>
      <span data-i18n="footer.rights"></span>
    </div>
  </div>
</footer>"""


BRAND_INNER = """      <a class="brand brand--stack brand--stack-sm" href="index.html" aria-label="Red Zone">
        <img class="brand__logo-lg" src="assets/brand/rz-mark-180.png" alt="" aria-hidden="true" width="44" height="44">
        <span class="brand__mark">RED<span class="brand__sq" aria-hidden="true"></span>ZONE</span>
      </a>"""

BRAND_HOME = """      <a class="brand brand--stack" href="index.html" aria-label="Red Zone">
        <img class="brand__logo-lg" src="assets/brand/rz-mark-512.png" alt="" aria-hidden="true" width="86" height="86">
        <span class="brand__mark">RED<span class="brand__sq" aria-hidden="true"></span>ZONE</span>
      </a>"""


def header_html(page):
    """Every page carries the mark above the wordmark, at the same size."""
    return (HEADER.replace("{brand}", BRAND_HOME if page == "home" else BRAND_INNER)
                  .replace("{nav_html()}", nav_html()))


def shell(page, title, title_key, body, extra_head=""):
    chrome = page != "admin"
    robots = ('<meta name="robots" content="noindex, nofollow">\n'
              if page == "admin" else '')
    return f"""<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="ريد زون: منصة معمارية تنشر أخبار العمارة والتراث والمشاريع، وتُظهر مصادرها لكل خبر.">
<meta property="og:title" content="{title}">
<meta property="og:type" content="website">
{robots}<link rel="icon" href="assets/brand/favicon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="assets/brand/apple-touch-icon-180.png">
<link rel="preload" href="assets/fonts/kufi-900.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="assets/style.css">
</head>
<body data-page="{page}" data-title-key="{title_key}">
<a class="skip" href="#main">تخطَّ إلى المحتوى</a>

{header_html(page) if chrome else ''}

<main id="main">
{body}
</main>

{FOOTER if chrome else ''}

<script src="assets/config.js"></script>
<script src="assets/i18n.js"></script>
<script src="assets/data.js"></script>
<script src="assets/app.js"></script>
{extra_head}
</body>
</html>
"""


HOME = """<div id="home" class="reveal"></div>
<section id="homeBooks" class="sect sect--books wrap" aria-label="من المكتبة" hidden></section>"""

ARTICLE = """<div id="article"></div>"""

SEARCH = """<section class="searchbox">
  <div class="wrap">
    <h1 class="ui" style="font-size:13px;color:var(--dim);margin-bottom:18px" data-i18n="search.title"></h1>
    <form method="get" action="search.html" id="searchForm">
      <div class="searchfield">
        <input id="q" name="q" type="search" data-i18n-ph="search.placeholder" aria-label="Search" autocomplete="off"
               role="combobox" aria-autocomplete="list" aria-controls="suggest" aria-expanded="false">
        <ul id="suggest" class="suggest" role="listbox" aria-label="اقتراحات" hidden></ul>
      </div>
      <button type="submit" aria-label="Search">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4.2-4.2"/></svg>
      </button>
    </form>
    <p id="searchMeta" class="results__count" style="margin-top:16px"></p>
    <div id="results" class="results"></div>
  </div>
</section>"""

CONTACT = f"""<section class="page">
  <div class="wrap">
    <header class="page__head">
      <div class="kicker" data-i18n="nav.contact"></div>
      <h1 data-i18n="page.contact.title"></h1>
      <p class="deck" data-i18n="page.contact.deck"></p>
    </header>
    <div class="page__grid">
    <div class="page__body">
      <p data-i18n="page.contact.body"></p>
    </div>
    <div class="rows">
      <div class="row">
        <div class="row__k" data-i18n="page.contact.channels"></div>
        <div class="row__v">
          <a href="{FB}" target="_blank" rel="noopener">Facebook — Red Zone</a>
        </div>
      </div>
      <div class="row">
        <div class="row__k" data-i18n="page.contact.social"></div>
        <div class="row__v">
          <a href="{YT}" target="_blank" rel="noopener">YouTube — DEZN</a>
        </div>
      </div>
    </div>
    </div>
  </div>
</section>"""

FOUNDER = """<section class="page">
  <div class="wrap">
    <header class="page__head">
      <div class="kicker" data-i18n="nav.founder"></div>
      <h1 data-i18n="page.founder.title"></h1>
      <p class="deck" data-i18n="page.founder.deck"></p>
    </header>
    <div class="page__body page__body--flow">
      <h2 class="founder__name">شركة <span class="name-latin">DEZN</span></h2>
      <p>شركة <span class="name-latin">DEZN</span> هي التي أنشأت ريد زون. تنتج محتوى معماريًا بالعربية عن المباني والتحف المعمارية، وهذا ما يُنشر هنا.</p>
      <p data-i18n="founder.p2"></p>
      <h2 data-i18n="founder.h2"></h2>
      <p data-i18n="founder.p3"></p>
    </div>
  </div>
</section>"""


READ = """<section class="page reader">
  <div class="wrap">
    <div id="reader"></div>
  </div>
</section>"""

PROJECTS = """<section class="page lib">
  <div class="wrap">
    <header class="page__head">
      <div class="kicker">المشاريع</div>
      <h1>مشاريع مصرية</h1>
      <p class="deck">مشاريع معمارية في مصر، كل واحد بصفحته: الصور، والتحليل القصير، والمصادر اللي بيعتمد عليها.</p>
    </header>
    <div class="lib__bar">
      <div class="lib__search">
        <input id="projQ" type="search" placeholder="ابحث باسم المشروع أو المكتب أو المدينة" aria-label="بحث في المشاريع" autocomplete="off">
      </div>
      <p class="lib__count" id="projCount"></p>
    </div>
    <div class="lib__chips" id="projChips"></div>
    <div id="projBody"></div>
  </div>
</section>"""

PROJECT = """<div id="project"></div>"""

PRACTICES = """<section class="page lib">
  <div class="wrap">
    <header class="page__head">
      <div class="kicker">الدليل</div>
      <h1>مكاتب ومعماريون</h1>
      <p class="deck">دليل مكاتب العمارة والمعماريين في مصر، لكل مكتب صفحته ووسيلة تواصل معاه.</p>
    </header>
    <div class="lib__bar">
      <div class="lib__search">
        <input id="pracQ" type="search" placeholder="ابحث بالاسم أو المدينة أو التخصص" aria-label="بحث في الدليل" autocomplete="off">
      </div>
      <p class="lib__count" id="pracCount"></p>
    </div>
    <div class="lib__chips" id="pracChips"></div>
    <div id="pracBody"></div>
  </div>
</section>"""

PRACTICE = """<div id="practice"></div>"""

LIBRARY = """<section class="page lib">
  <div class="wrap">
    <header class="page__head">
      <div class="kicker" data-i18n="nav.library"></div>
      <h1>مكتبة العمارة</h1>
      <p class="deck">كتب ومراجع عن العمارة، تُفتح من مكانها الأصلي.</p>
      <p class="lib__note">الكتب تُفتح من المصدر اللي هي محفوظة عليه، والموقع مش بيستضيف نسخة منها.</p>
    </header>
    <div class="lib__bar">
      <div class="lib__search">
        <input id="libQ" type="search" placeholder="ابحث بالعنوان أو المؤلف" aria-label="بحث في المكتبة" autocomplete="off">
      </div>
      <p class="lib__count" id="libCount"></p>
    </div>
    <div id="libBody"></div>
  </div>
</section>"""

ADMIN = """<section class="admin">
  <div class="wrap">
    <header class="admin__head">
      <img class="admin__mark" src="assets/brand/rz-mark-180.png" alt="" width="44" height="44" aria-hidden="true">
      <h1 data-i18n="admin.title"></h1>
      <p class="admin__sub" data-i18n="admin.sub"></p>
    </header>

    <div id="adminSetup" class="acard" hidden>
      <h2 data-i18n="admin.notConnected"></h2>
      <p class="admin__sub" data-i18n="admin.notConnectedNote"></p>
      <ol style="margin:0;padding-inline-start:20px;color:var(--paper-2);font-size:14.5px;line-height:2">
        <li>افتح SQL Editor في مشروع Supabase، والصق محتوى <code>supabase/schema.sql</code>، ونفّذه مرة واحدة.</li>
        <li>اتأكد إن الدخول بالبريد مفعّل في المشروع.</li>
        <li>ارجع لهذه الصفحة واعمل حساب نشر بالبريد المسموح له.</li>
      </ol>
      <p class="admin__sub" style="margin-top:14px">بعد كده تختفي الرسالة دي، وتعمل الصفحة كاملة: نشر، تعديل، حذف، ومراجعة تعليقات. الصلاحية بتتحدد بالبريد جوه قاعدة البيانات، مش من الموقع.</p>
    </div>

    <div id="adminNoEditor" class="acard" hidden>
      <h2>الحساب مش من حسابات النشر</h2>
      <p class="admin__sub">دخلت بحساب <b id="noEditorEmail"></b>، والبريد ده مش موجود في قايمة المحررين، فمش مسموح له ينشر على ريد زون.</p>
      <p class="admin__sub">لو المفروض ينشر، المالك يضيف البريد ده من قسم «المحررون» في لوحة النشر، وبعدها ادخل تاني.</p>
      <button class="mini" id="noEditorOut" type="button">خروج</button>
    </div>

    <div id="adminLogin" class="acard" hidden>
      <h2>الدخول</h2>
      <form id="loginForm">
        <div class="afield"><label data-i18n="admin.email"></label><input type="email" name="email" required autocomplete="username"></div>
        <div class="afield"><label data-i18n="admin.password"></label><input type="password" name="password" required autocomplete="current-password"></div>
        <button class="btn" type="submit" data-i18n="admin.login"></button>
      </form>
      <p id="loginErr" class="notice notice--err" hidden></p>
      <p class="admin__sub" style="margin-top:14px">معندكش حساب؟ اعمل واحد من تحت وادخل على طول، من غير تأكيد إيميل. اللي بيحدد إذا كنت تنشر هو بريدك في قايمة المحررين.</p>
      <button class="mini" id="toSignup" type="button">أنشئ حساب نشر</button>
    </div>

    <div id="adminSignup" class="acard" hidden>
      <h2>حساب نشر جديد</h2>
      <form id="signupForm">
        <div class="afield"><label>البريد</label><input type="email" name="email" required autocomplete="username"></div>
        <div class="afield"><label>كلمة السر (٦ حروف على الأقل)</label><input type="password" name="password" required minlength="6" autocomplete="new-password"></div>
        <button class="btn" type="submit">إنشاء الحساب</button>
      </form>
      <p id="signupMsg" class="notice" hidden></p>
      <p class="admin__sub" style="margin-top:14px">الحساب بيدخل على طول بعد التسجيل، من غير تأكيد إيميل. الحساب لوحده مش بيدّي صلاحية نشر: البريد لازم يكون في قايمة المحررين.</p>
      <button class="mini" id="toLogin" type="button">رجوع للدخول</button>
    </div>

    <div id="adminApp" hidden>
      <div class="acard">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap">
          <h2 style="margin:0" data-i18n="admin.posts"></h2>
          <div style="display:flex;gap:8px">
            <button class="mini" id="newPost" data-i18n="admin.new"></button>
            <button class="mini" id="logout" data-i18n="admin.logout"></button>
          </div>
        </div>
        <div class="alist" id="postList" style="margin-top:14px"></div>
      </div>

      <div class="acard" id="editorsCard" hidden>
        <h2>المحررون</h2>
        <p class="admin__sub">العناوين المسموح لها بالنشر. المالك وحده هو اللي بيضيف ويحذف من القائمة؛ المحرر ينشر الأخبار وبس. القسم ده مش بيظهر غير للمالك.</p>
        <div class="alist" id="editorList"></div>
        <div class="edrow">
          <div class="afield" style="flex:1 1 180px;margin:0">
            <label for="newEditorName">الاسم اللي يظهر تحت الأخبار</label>
            <input id="newEditorName" type="text" placeholder="مثال: سارة منصور" autocomplete="off">
          </div>
          <div class="afield" style="flex:1 1 200px;margin:0">
            <label for="newEditorEmail">إضافة محرر — البريد</label>
            <input id="newEditorEmail" type="email" placeholder="name@example.com" dir="ltr" autocomplete="off" style="text-align:left">
          </div>
          <button class="btn" id="addEditor" type="button" style="flex:none">إضافة</button>
        </div>
        <div id="editorRights" hidden style="display:flex;flex-wrap:wrap;gap:10px 18px;margin-top:10px"></div>
        <p id="editorsMsg" class="notice" hidden style="margin-top:12px"></p>
      </div>

      <div class="acard" id="editor" hidden>
        <h2 data-i18n="admin.new"></h2>
        <form id="postForm">
          <div class="agrid">
            <div class="afield"><label>العنوان</label><input name="title" required></div>
            <div class="afield"><label>الرابط (slug)</label><input name="slug" required pattern="[a-z0-9\\-]+"></div>
          </div>
          <div class="afield"><label>الملخص</label><textarea name="deck" required style="min-height:70px"></textarea></div>
          <div class="agrid">
            <div class="afield"><label>القسم</label>
              <select name="category">
                <option value="heritage">تراث</option>
                <option value="openings">افتتاحات</option>
                <option value="competitions">مسابقات</option>
              </select>
            </div>
            <div class="afield"><label>حالة المصادر</label>
              <select name="verified">
                <option value="checked">مُتحقَّق منها</option>
                <option value="pending">بانتظار التحقق</option>
              </select>
            </div>
          </div>
          <div class="afield"><label>النص — markdown: «## » عنوان فرعي، «### » عنوان أصغر، سطر فاضي بين الفقرات، «- » قائمة، «1. » قائمة مرقمة، «&gt; » اقتباس، **عريض**، *مائل*، [نص](رابط). وصور الموضوع بتتحط بالزر تحت.</label><textarea name="body" required style="min-height:260px"></textarea></div>
          <div class="afield">
            <label>صور في الموضوع</label>
            <div class="bodyimg__add">
              <input id="bodyImgCap" type="text" placeholder="تعليق الصورة: بتبيّن إيه بالظبط">
              <input id="bodyImgCredit" type="text" placeholder="حقوق الصورة: … — رخصة …" value="الصورة: شركة DEZN">
              <label class="btn" for="bodyImgFile">أضف صورة في الموضوع</label>
              <input id="bodyImgFile" type="file" accept="image/*" hidden>
            </div>
            <div id="bodyImgs" class="bodyimgs"></div>
            <p class="coverbox__hint">الصورة بتتحط عند مكان المؤشر في النص، وبتتصغّر لوحدها قبل الرفع زي صورة الخبر. سطر الحقوق مطلوب قبل الحفظ.</p>
          </div>
          <div class="afield">
            <label>صورة الخبر</label>
            <div class="coverbox">
              <div class="coverbox__preview" id="coverPreview" hidden><img id="coverPreviewImg" alt=""></div>
              <div class="coverbox__side">
                <p class="coverbox__empty" id="coverEmpty">مفيش صورة للخبر ده.</p>
                <div class="coverbox__actions">
                  <label class="btn" for="coverFile">ارفع صورة من جهازك</label>
                  <input id="coverFile" type="file" accept="image/*" hidden>
                  <button class="btn btn--ghost" id="coverRemove" type="button" hidden>شيل الصورة</button>
                </div>
                <p class="coverbox__hint">صورة واحدة، وبتتصغّر لوحدها قبل الرفع. تظهر مع الخبر على الموقع.</p>
              </div>
            </div>
            <input name="cover" type="hidden">
          </div>
          <div class="agrid">
            <div class="afield"><label>تعليق الصورة</label><input name="cover_caption" placeholder="الصورة بتبيّن إيه بالظبط"></div>
            <div class="afield"><label>حقوق الصورة</label><input name="cover_credit" placeholder="الصورة: … — رخصة …"></div>
          </div>
          <div class="afield"><label>المصادر — سطر لكل مصدر: الاسم | الرابط | ما يدعمه</label><textarea name="sources" style="min-height:110px"></textarea></div>
          <div class="pubrow">
            <p id="saveMsg" class="notice" hidden></p>
            <button class="btn" type="submit" data-i18n="admin.save"></button>
            <label class="pubcheck">
              <input type="checkbox" name="featured"> رئيسي
            </label>
            <label class="pubcheck">
              <input type="checkbox" name="published"> منشور
            </label>
          </div>
        </form>
      </div>

      <div class="acard" id="projectsCard" hidden>
        <h2>المشاريع</h2>
        <p class="admin__sub">مشاريع مصرية، كل واحد بصفحته. لو المكتب أو السنة أو المدينة مش معروفين من مصدر، سيب الخانة فاضية.</p>
        <form id="projForm">
          <div class="agrid">
            <div class="afield"><label>العنوان</label><input name="title" required></div>
            <div class="afield"><label>الرابط (slug)</label><input name="slug" placeholder="يُولَّد من العنوان لو فاضي" dir="ltr"></div>
          </div>
          <div class="afield"><label>الملخص</label><textarea name="deck" style="min-height:64px"></textarea></div>
          <div class="agrid">
            <div class="afield"><label>المدينة</label><input name="city"></div>
            <div class="afield"><label>المحافظة</label><input name="governorate"></div>
          </div>
          <div class="agrid">
            <div class="afield"><label>المكتب / المعماري</label><input name="architect"></div>
            <div class="afield"><label>سنة الإنجاز</label><input name="year" inputmode="numeric" placeholder="2025"></div>
          </div>
          <div class="agrid">
            <div class="afield"><label>التصنيف</label><input name="category" placeholder="ثقافي / سكني / تعليمي / ديني / بنية / عام"></div>
            <div class="afield"><label>الحالة</label>
              <select name="status">
                <option value="built">منفَّذ</option>
                <option value="ongoing">قيد التنفيذ</option>
                <option value="competition">مسابقة</option>
              </select>
            </div>
          </div>
          <div class="afield"><label>النص — markdown: «## » عنوان فرعي، «- » قائمة، «&gt; » اقتباس، **عريض**، [نص](رابط)</label><textarea name="body" style="min-height:220px"></textarea></div>
          <div class="afield">
            <label>صورة المشروع (اختياري)</label>
            <div class="coverbox">
              <div class="coverbox__preview" id="projCoverPreview" hidden><img id="projCoverImg" alt=""></div>
              <div class="coverbox__side">
                <p class="coverbox__empty" id="projCoverEmpty">مفيش صورة.</p>
                <div class="coverbox__actions">
                  <label class="btn" for="projCoverFile">ارفع صورة</label>
                  <input id="projCoverFile" type="file" accept="image/*" hidden>
                  <button class="btn btn--ghost" id="projCoverRemove" type="button" hidden>شيل الصورة</button>
                </div>
              </div>
            </div>
            <input name="cover" type="hidden">
          </div>
          <div class="agrid">
            <div class="afield"><label>تعليق الصورة</label><input name="cover_caption"></div>
            <div class="afield"><label>حقوق الصورة</label><input name="cover_credit" placeholder="الصورة: … — رخصة …"></div>
          </div>
          <div class="afield"><label>المصادر — سطر لكل مصدر: الاسم | الرابط | ما يدعمه</label><textarea name="sources" style="min-height:110px"></textarea></div>
          <div class="agrid">
            <div class="afield"><label>حالة المصادر</label>
              <select name="verified">
                <option value="checked">مُتحقَّق منها</option>
                <option value="pending">بانتظار التحقق</option>
              </select>
            </div>
            <div class="afield"><label>الترتيب</label><input name="sort" inputmode="numeric" placeholder="اختياري"></div>
          </div>
          <div class="pubrow">
            <button class="btn" type="submit" id="projSave">أضف مشروعًا</button>
            <button class="btn btn--ghost" type="button" id="projCancel" hidden>إلغاء التعديل</button>
            <label style="font-size:13px;color:var(--dim);display:flex;gap:8px;align-items:center">
              <input type="checkbox" name="published" style="width:auto"> منشور
            </label>
          </div>
          <p id="projMsg" class="notice" hidden></p>
        </form>
        <div id="projList" class="bookrows"></div>
      </div>

      <div class="acard" id="practicesCard" hidden>
        <h2>المكاتب</h2>
        <p class="admin__sub">دليل المكاتب والمعماريين. بيانات التواصل من موقع المكتب نفسه فقط، وكل واحدة مسجلة في المصادر.</p>
        <form id="pracForm">
          <div class="agrid">
            <div class="afield"><label>الاسم</label><input name="name" required></div>
            <div class="afield"><label>الاسم بالإنجليزية</label><input name="name_en" dir="ltr"></div>
          </div>
          <div class="agrid">
            <div class="afield"><label>الرابط (slug)</label><input name="slug" placeholder="يُولَّد من الاسم لو فاضي" dir="ltr"></div>
            <div class="afield"><label>التخصصات</label><input name="disciplines" placeholder="عمارة، تصميم داخلي، تخطيط"></div>
          </div>
          <div class="agrid">
            <div class="afield"><label>المؤسس</label><input name="founder"></div>
            <div class="afield"><label>سنة التأسيس</label><input name="founded_year" inputmode="numeric"></div>
          </div>
          <div class="agrid">
            <div class="afield"><label>المدينة</label><input name="city"></div>
            <div class="afield"><label>المحافظة</label><input name="governorate"></div>
          </div>
          <div class="afield"><label>نبذة قصيرة</label><textarea name="about" style="min-height:70px"></textarea></div>
          <div class="afield"><label>النص (اختياري) — markdown</label><textarea name="body" style="min-height:140px"></textarea></div>
          <div class="agrid">
            <div class="afield"><label>الموقع</label><input name="website" dir="ltr"></div>
            <div class="afield"><label>البريد</label><input name="email" dir="ltr"></div>
          </div>
          <div class="agrid">
            <div class="afield"><label>الهاتف</label><input name="phone" dir="ltr"></div>
            <div class="afield"><label>العنوان</label><input name="address"></div>
          </div>
          <div class="afield"><label>المصادر — سطر لكل مصدر: الاسم | الرابط | ما يدعمه</label><textarea name="sources" style="min-height:90px"></textarea></div>
          <div class="pubrow">
            <button class="btn" type="submit" id="pracSave">أضف مكتبًا</button>
            <button class="btn btn--ghost" type="button" id="pracCancel" hidden>إلغاء التعديل</button>
            <label style="font-size:13px;color:var(--dim);display:flex;gap:8px;align-items:center">
              <input type="checkbox" name="published" style="width:auto"> منشور
            </label>
            <label style="font-size:13px;color:var(--dim);display:flex;gap:8px;align-items:center">
              <input type="checkbox" name="paid" style="width:auto"> مدفوع (لاحقًا)
            </label>
          </div>
          <p id="pracMsg" class="notice" hidden></p>
        </form>
        <div id="pracList" class="bookrows"></div>
      </div>

      <div class="acard" id="sponsorsCard" hidden>
        <h2>الرعاة</h2>
        <p class="admin__sub">الرعاة بيظهروا على كل صفحات الموقع في المدة المحددة. «جانب المحتوى» بيقف جنب المحتوى على الشاشات الواسعة وتحت المحتوى على الموبايل، و«أسفل المحتوى» تحت المحتوى في كل عرض. الراعي المنتهي أو اللي لسه ما بدأش مبيظهرش.</p>
        <form id="sponsorForm">
          <div class="agrid">
            <div class="afield"><label>اسم الشركة</label><input name="name" required></div>
            <div class="afield"><label>الرابط</label><input name="link" placeholder="https://…" dir="ltr"></div>
          </div>
          <div class="afield"><label>جملة قصيرة</label><input name="quote"></div>
          <div class="agrid">
            <div class="afield"><label>المكان</label>
              <select name="placement">
                <option value="below">أسفل المحتوى</option>
                <option value="side_right">جانب المحتوى يمين</option>
                <option value="side_left">جانب المحتوى شمال</option>
              </select>
            </div>
            <div class="afield"><label>الترتيب</label><input name="sort" inputmode="numeric" placeholder="اختياري"></div>
          </div>
          <div class="agrid">
            <div class="afield"><label>يبدأ في</label><input name="starts_at" type="date"></div>
            <div class="afield"><label>ينتهي في</label><input name="ends_at" type="date"></div>
          </div>
          <div class="afield">
            <label>الشعار (اختياري)</label>
            <div class="coverbox">
              <div class="coverbox__preview" id="sponsorLogoPreview" hidden><img id="sponsorLogoImg" alt=""></div>
              <div class="coverbox__side">
                <p class="coverbox__empty" id="sponsorLogoEmpty">مفيش شعار.</p>
                <div class="coverbox__actions">
                  <label class="btn" for="sponsorLogoFile">ارفع شعار</label>
                  <input id="sponsorLogoFile" type="file" accept="image/*" hidden>
                  <button class="btn btn--ghost" id="sponsorLogoRemove" type="button" hidden>شيل الشعار</button>
                </div>
              </div>
            </div>
            <input name="logo" type="hidden">
          </div>
          <div class="pubrow">
            <button class="btn" type="submit" id="sponsorSave">أضف راعياً</button>
            <button class="btn btn--ghost" type="button" id="sponsorCancel" hidden>إلغاء التعديل</button>
          </div>
          <p id="sponsorMsg" class="notice" hidden></p>
        </form>
        <div id="sponsorList" class="sponsorrows"></div>
      </div>

      <div class="acard" id="booksCard" hidden>
        <h2>الكتب</h2>
        <p class="admin__sub">كتب المكتبة. العنوان والرابط مطلوبين، والباقي اختياري. لو الرابط من Google Drive الغلاف بييجي منه لوحده، وتقدر ترفع غلاف من جهازك وهو اللي يغلب.</p>
        <form id="bookForm">
          <div class="afield"><label>العنوان</label><input name="title" required></div>
          <div class="afield"><label>الرابط — لينك الدرايف أو أي لينك مباشر</label><input name="link" required placeholder="https://drive.google.com/file/d/…/view" dir="ltr"></div>
          <div class="agrid">
            <div class="afield"><label>جملة قصيرة عن الكتاب</label><input name="quote"></div>
            <div class="afield"><label>المؤلف</label><input name="author"></div>
          </div>
          <div class="agrid">
            <div class="afield"><label>السنة</label><input name="year" inputmode="numeric" placeholder="1998"></div>
            <div class="afield"><label>الترتيب في المكتبة</label><input name="sort" inputmode="numeric" placeholder="اختياري"></div>
          </div>
          <div class="afield">
            <label>الغلاف (اختياري)</label>
            <div class="coverbox">
              <div class="coverbox__preview" id="bookCoverPreview" hidden><img id="bookCoverImg" alt=""></div>
              <div class="coverbox__side">
                <p class="coverbox__empty" id="bookCoverEmpty">مفيش غلاف. لو الرابط درايف الغلاف بييجي منه، أو ارفع صورة.</p>
                <div class="coverbox__actions">
                  <label class="btn" for="bookCoverFile">ارفع غلاف</label>
                  <input id="bookCoverFile" type="file" accept="image/*" hidden>
                  <button class="btn btn--ghost" id="bookCoverRemove" type="button" hidden>شيل الغلاف</button>
                </div>
              </div>
            </div>
            <input name="cover" type="hidden">
          </div>
          <div class="pubrow">
            <button class="btn" type="submit" id="bookSave">أضف الكتاب</button>
            <button class="btn btn--ghost" type="button" id="bookCancel" hidden>إلغاء التعديل</button>
          </div>
          <p id="bookMsg" class="notice" hidden></p>
        </form>
        <div id="bookList" class="bookrows"></div>
      </div>

      <div class="acard" id="analyticsCard" hidden>
        <h2>تحليل البيانات</h2>
        <p class="admin__sub">زيارات الموقع في آخر ٧ أيام. الأرقام من غير أي حاجة تعرّف الزائر شخصيًا.</p>
        <div id="analyticsBody"></div>
      </div>

    </div>
  </div>
</section>"""

PAGES = [
    ("index.html", "ريد زون — منصة معمارية", "site.tagline", HOME, "home"),
    ("article.html", "ريد زون", "site.name", ARTICLE, "article"),
    ("search.html", "بحث — ريد زون", "search.title", SEARCH, "search"),
    ("contact.html", "تواصل — ريد زون", "page.contact.title", CONTACT, "static"),
    ("library.html", "المكتبة — ريد زون", "nav.library", LIBRARY, "static"),
    ("read.html", "قراءة — ريد زون", "nav.library", READ, "static"),
    ("projects.html", "مشاريع مصرية — ريد زون", "nav.projects", PROJECTS, "static"),
    ("project.html", "مشروع — ريد زون", "nav.projects", PROJECT, "static"),
    ("practices.html", "مكاتب ومعماريون — ريد زون", "nav.practices", PRACTICES, "static"),
    ("practice.html", "مكتب — ريد زون", "nav.practices", PRACTICE, "static"),
    ("founder.html", "عن المؤسس — ريد زون", "page.founder.title", FOUNDER, "static"),
    ("studio-9k2x7q.html", "النشر — ريد زون", "admin.title", ADMIN, "admin"),
]

FAVICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" fill="#F6F2EA"/>
<rect x="15" y="15" width="34" height="34" fill="#9C1F17"/>
</svg>
"""

def drop_reading_time():
    """Keep the reading-time line off the article meta, permanently.

    The meta line is «بقلم … | التاريخ | المصادر مُتحقَّق منها» and nothing else.
    This runs on every build, before the stamp, so a source copy that still
    carries the renderer cannot put «دقائق» back on the page: the function and
    its two appends are removed from assets/app.js, and the two i18n strings
    with it. Idempotent — a clean tree is left byte-identical.
    """
    import re

    app = ROOT / "assets" / "app.js"
    changed = []
    if app.exists():
        s = app.read_text(encoding="utf-8")
        before = s
        s = re.sub(r"\n  function readingTime\(post\) \{.*?\n  \}\n", "\n", s, flags=re.S)
        s = re.sub(
            r"\n\s*m\.appendChild\(el\('span', \{ class: 'dot' \}\)\);"
            r"\n\s*m\.appendChild\(el\('span', \{ text: readingTime\(post\) \}\)\);",
            "", s)
        if s != before:
            app.write_text(s, encoding="utf-8")
            changed.append("app.js")

    i18n = ROOT / "assets" / "i18n.js"
    if i18n.exists():
        s = i18n.read_text(encoding="utf-8")
        before = s
        s = re.sub(r"\n\s*'meta\.min(?:One)?':\s*'[^']*',", "", s)
        if s != before:
            i18n.write_text(s, encoding="utf-8")
            changed.append("i18n.js")
    return changed


def stamp_assets():
    """Put a build stamp on every asset URL.

    Browsers and the studio's service worker both hold files by URL, so a
    changed file under an unchanged URL can lose for days. The stamp is a hash
    of the assets themselves: change one and every URL moves, so a normal
    refresh is always enough. Deterministic, so an unchanged build keeps its
    URLs.
    """
    import hashlib
    import re

    h = hashlib.sha256()
    for p in sorted(x for x in (ROOT / "assets").rglob("*") if x.is_file()):
        h.update(str(p.relative_to(ROOT)).encode())
        h.update(p.read_bytes())
    stamp = h.hexdigest()[:10]

    ref = re.compile(
        r"(assets/[\w./-]+\.(?:css|js|png|jpg|jpeg|webp|svg|woff2|json|webmanifest))(?:\?v=[0-9a-f]+)?"
    )
    man = re.compile(r"""(["'])manifest\.webmanifest(?:\?v=[0-9a-f]+)?\1""")
    cache = re.compile(r"var CACHE = '[^']*';")

    targets = [p for p in ROOT.glob("*.html")] + [ROOT / "manifest.webmanifest", ROOT / "sw.js"]
    for f in targets:
        if not f.exists():
            continue
        text = f.read_text(encoding="utf-8")
        new = ref.sub(lambda m: m.group(1) + "?v=" + stamp, text)
        new = man.sub(lambda m: m.group(1) + "manifest.webmanifest?v=" + stamp + m.group(1), new)
        new = cache.sub("var CACHE = 'rz-studio-" + stamp + "';", new)
        if new != text:
            f.write_text(new, encoding="utf-8")
    return stamp


if __name__ == "__main__":
    for name, title, tkey, body, page in PAGES:
        extra = (
            '<link rel="manifest" href="manifest.webmanifest">'
            '<meta name="theme-color" content="#9C1F17">'
            '<link rel="apple-touch-icon" href="assets/icons/apple-touch-icon-180.png">'
            '<script src="assets/admin.js"></script>'
            '<script>if ("serviceWorker" in navigator) { window.addEventListener("load", function () {'
            ' navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(function () {}); }); }</script>'
        ) if page == "admin" else ""
        (ROOT / name).write_text(shell(page, title, tkey, body, extra), encoding="utf-8")
    removed = drop_reading_time()
    if removed:
        print("reading-time removed from", ", ".join(removed))
    stamp = stamp_assets()
    print("build stamp", stamp)
    # the tab icon is now a PNG under assets/brand/, written by the brand step
