/* Muwassafa — home: the nine tracks, live from the catalog.
   Cards are navigation only; what a visitor may read is decided by the database. */
(function () {
  'use strict';
  var URL_ = 'https://upnpsgjqrefsgmotqovs.supabase.co';
  var KEY = 'sb_publishable_CHPCtxsY3ufUXYEka320ww_HOMH85SJ';
  var box = document.getElementById('liveTracks');
  if (!box || !window.supabase) return;

  var sb = window.supabase.createClient(URL_, KEY);
  var FAM = {iso9001:'quality', iso22000:'food', iso14001:'env', iso45001:'ohs', iso17025:'lab',
             data:'data', sigma:'sigma', impl:'impl', audit:'audit'};
  var SHORT = {iso9001:'ISO 9001', iso22000:'ISO 22000', iso14001:'ISO 14001', iso45001:'ISO 45001',
               iso17025:'ISO/IEC 17025', data:'Data', sigma:'Six Sigma', impl:'Implementation', audit:'Auditing'};
  var L = function () { return document.documentElement.getAttribute('data-lang') || 'ar'; };

  function el(t, c, txt) {
    var n = document.createElement(t);
    if (c) n.className = c;
    if (txt != null) n.textContent = txt;
    return n;
  }

  function card(tr, i, subs) {
    var lang = L();
    var n = ('0' + (i + 1)).slice(-2);
    var onSite = tr.on_site > 0;
    var node = document.createElement(onSite ? 'a' : 'div');
    node.className = 'tcard' + (onSite ? '' : ' is-soon');
    if (onSite) node.href = '/course/#/track/' + tr.slug;

    var media = el('div', 'tcard-media');
    var tile = el('div', 'tile tile-' + (FAM[tr.slug] || 'quality'));
    tile.appendChild(el('span', 'tnum', n));
    tile.appendChild(el('span', 'tbig', SHORT[tr.slug] || tr.code));
    media.appendChild(tile);

    var pill;
    if (!onSite) pill = el('span', 'pill pill-soon', lang === 'ar' ? 'قريبًا على الموقع' : 'Coming to the site');
    else if (tr.is_free) pill = el('span', 'pill pill-free', lang === 'ar' ? 'مجاني في البيتا' : 'Free in the beta');
    else if (subs.indexOf(tr.slug) >= 0 || subs.indexOf('*') >= 0) pill = el('span', 'pill pill-open', lang === 'ar' ? 'مفتوح لك' : 'In your plan');
    else pill = el('span', 'pill pill-paid', lang === 'ar' ? 'بالاشتراك' : 'With a subscription');
    pill.classList.add('badge-pos');
    media.appendChild(pill);
    node.appendChild(media);

    var body = el('div', 'tcard-body');
    body.appendChild(el('div', 'tcard-name', lang === 'ar' ? tr.title_ar : tr.title_en));
    if (onSite) {
      body.appendChild(el('div', 'tcard-meta',
        lang === 'ar' ? tr.lesson_count + ' درس · ' + tr.question_count + ' سؤال'
                      : tr.lesson_count + ' lessons · ' + tr.question_count + ' questions'));
      body.appendChild(el('div', 'tcard-cta', lang === 'ar' ? 'افتح المسار ←' : 'Open the track →'));
    }
    node.appendChild(body);
    return node;
  }

  async function draw() {
    var subs = [];
    var s = await sb.auth.getSession();
    var user = s.data && s.data.session ? s.data.session.user : null;
    var link = document.getElementById('accountLink');
    if (user && link) { link.href = '/course/'; link.textContent = user.email; }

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

    var t = await sb.from('tracks')
      .select('slug,ord,code,title_ar,title_en,is_free,lesson_count,question_count')
      .order('ord');
    if (t.error) { box.innerHTML = ''; return; }

    var l = await sb.from('lessons').select('track_slug');
    var have = {};
    (l.data || []).forEach(function (row) { have[row.track_slug] = (have[row.track_slug] || 0) + 1; });

    box.innerHTML = '';
    (t.data || []).forEach(function (tr, i) {
      tr.on_site = have[tr.slug] || 0;
      if (!tr.on_site) tr.lesson_count = 0;
      box.appendChild(card(tr, i, subs));
    });
  }

  draw();
  var langBtn = document.getElementById('langBtn');
  if (langBtn) langBtn.addEventListener('click', function () { setTimeout(draw, 80); });
})();
