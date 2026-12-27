/* Muwassafa preview home: the nine paths, live from the catalog.
   Read-only. Access state is display only; the database decides what opens. */
(function () {
  'use strict';
  var URL_ = 'https://upnpsgjqrefsgmotqovs.supabase.co';
  var KEY = 'sb_publishable_CHPCtxsY3ufUXYEka320ww_HOMH85SJ';
  var grid = document.getElementById('pathsGrid');
  if (!grid || !window.supabase) return;

  var sb = window.supabase.createClient(URL_, KEY);
  var SHORT = { iso9001:'ISO 9001', iso22000:'ISO 22000', iso14001:'ISO 14001', iso45001:'ISO 45001',
                iso17025:'ISO/IEC 17025', data:'Data analysis', sigma:'Six Sigma', impl:'Implementation', audit:'Auditing' };
  var T = {
    free:  { ar:'مجاني في البيتا', en:'Free in the beta' },
    open:  { ar:'مفتوح لك',        en:'In your plan' },
    paid:  { ar:'بالاشتراك',       en:'With a subscription' },
    lessons:{ ar:'درسًا',          en:'lessons' },
    questions:{ ar:'سؤالًا',       en:'questions' },
    go:    { ar:'افتح المسار',     en:'Open the track' }
  };
  var L = function () { return document.documentElement.getAttribute('data-lang') || 'ar'; };
  var rows = [], subs = [], hero = null;

  function el(t, c, txt) { var n = document.createElement(t); if (c) n.className = c; if (txt != null) n.textContent = txt; return n; }

  function card(tr, i) {
    var lang = L();
    var a = document.createElement('a');
    a.className = 'path';
    a.href = '/course/#/track/' + tr.slug;

    var top = el('div', 'path-top');
    top.appendChild(el('span', 'path-num', ('0' + (i + 1)).slice(-2)));
    top.appendChild(el('div', 'path-code', SHORT[tr.slug] || tr.code));
    top.appendChild(el('div', 'path-title', lang === 'ar' ? tr.title_ar : tr.title_en));
    a.appendChild(top);

    var body = el('div', 'path-body');
    var meta = el('div', 'path-meta');
    var state = tr.is_free ? 'free' : (subs.indexOf(tr.slug) >= 0 || subs.indexOf('*') >= 0 ? 'open' : 'paid');
    var b = el('span', 'badge badge-' + state, T[state][lang]);
    meta.appendChild(b);
    body.appendChild(meta);

    var counts = el('div', 'path-counts');
    counts.textContent = (tr.on_site || 0) + ' ' + T.lessons[lang] + ' · ' + (tr.question_count || 0) + ' ' + T.questions[lang];
    body.appendChild(counts);

    var go = el('span', 'path-go', T.go[lang] + ' ');
    go.appendChild(el('i', null, lang === 'ar' ? '←' : '→'));
    body.appendChild(go);

    a.appendChild(body);
    return a;
  }

  function drawHero() {
    var t = document.getElementById('hvTitle');
    if (!t || !hero) return;
    var lang = L();
    document.getElementById('hvCode').textContent = SHORT[hero.track.slug] || hero.track.code;
    document.getElementById('hvStep').textContent = lang === 'ar'
      ? 'درس 01 من ' + hero.total
      : 'lesson 01 of ' + hero.total;
    t.textContent = lang === 'ar' ? hero.first.title_ar : hero.first.title_en;
    var box = document.getElementById('hvRows');
    box.innerHTML = '';
    hero.next.forEach(function (l) {
      var row = el('div', 'hv-row');
      row.appendChild(el('b', null, ('0' + l.ord).slice(-2)));
      row.appendChild(el('span', null, lang === 'ar' ? l.title_ar : l.title_en));
      box.appendChild(row);
    });
    document.getElementById('hvQ').textContent = hero.track.question_count || '—';
  }

  function draw() {
    drawHero();
    if (!rows.length) return;
    grid.innerHTML = '';
    rows.forEach(function (tr, i) { grid.appendChild(card(tr, i)); });
  }

  async function load() {
    var s = await sb.auth.getSession();
    var user = s.data && s.data.session ? s.data.session.user : null;
    if (user) {
      var r = await sb.from('subscriptions').select('track_slug,status,expires_at');
      if (!r.error) {
        var now = Date.now();
        subs = (r.data || []).filter(function (x) {
          return (x.status === 'active' || x.status === 'trialing') &&
                 (!x.expires_at || new Date(x.expires_at).getTime() > now);
        }).map(function (x) { return x.track_slug; });
      }
    }
    var t = await sb.from('tracks').select('slug,ord,code,title_ar,title_en,is_free,question_count').order('ord');
    if (t.error) { grid.innerHTML = ''; return; }
    var l = await sb.from('lessons').select('track_slug');
    var have = {};
    (l.data || []).forEach(function (row) { have[row.track_slug] = (have[row.track_slug] || 0) + 1; });
    rows = (t.data || []).map(function (tr) { tr.on_site = have[tr.slug] || 0; return tr; })
                        .filter(function (tr) { return tr.on_site > 0; });

    var pick = rows.filter(function (x) { return x.is_free; })[0] || rows[0];
    if (pick) {
      var hl = await sb.from('lessons')
        .select('ord,title_ar,title_en')
        .eq('track_slug', pick.slug).order('ord').limit(4);
      var ls = (hl.data || []);
      if (ls.length) {
        hero = { track: pick, total: pick.on_site, first: ls[0], next: ls.slice(1) };
      }
    }
    draw();
  }

  window.PreviewHome = { redraw: draw };
  load();
})();
