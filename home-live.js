/* Muwassafa — homepage: the nine tracks, live from the catalog.
   The cards are only navigation; what a visitor may read is decided by the
   database when the reader asks for a lesson. */
(function () {
  'use strict';
  var URL_ = 'https://upnpsgjqrefsgmotqovs.supabase.co';
  var KEY = 'sb_publishable_CHPCtxsY3ufUXYEka320ww_HOMH85SJ';
  var box = document.getElementById('liveTracks');
  if (!box || !window.supabase) return;

  var sb = window.supabase.createClient(URL_, KEY);
  var lang = function () { return document.documentElement.getAttribute('data-lang') || 'ar'; };

  function el(t, c, txt) {
    var n = document.createElement(t);
    if (c) n.className = c;
    if (txt != null) n.textContent = txt;
    return n;
  }

  function draw(tracks, subs) {
    var L = lang();
    box.innerHTML = '';
    tracks.forEach(function (tr, i) {
      var n = ('0' + (i + 1)).slice(-2);
      var live = tr.lesson_count > 0;
      var node = document.createElement(live ? 'a' : 'div');
      node.className = 'lt-card' + (live ? '' : ' is-soon');
      if (live) node.href = '/course/#/track/' + tr.slug;

      var head = el('span', 'lt-top');
      head.appendChild(el('span', 'lt-num', n));
      var pill;
      if (!live) pill = el('span', 'lt-pill soon', L === 'ar' ? 'قريبًا على الموقع' : 'Coming to the site');
      else if (tr.is_free) pill = el('span', 'lt-pill free', L === 'ar' ? 'مجاني في البيتا' : 'Free in the beta');
      else if (subs.indexOf(tr.slug) >= 0 || subs.indexOf('*') >= 0) pill = el('span', 'lt-pill open', L === 'ar' ? 'مفتوح لك' : 'In your plan');
      else pill = el('span', 'lt-pill paid', L === 'ar' ? 'بالاشتراك' : 'With a subscription');
      head.appendChild(pill);
      node.appendChild(head);

      node.appendChild(el('b', 'lt-name', L === 'ar' ? tr.title_ar : tr.title_en));
      node.appendChild(el('small', 'lt-code', tr.code));
      if (live) {
        node.appendChild(el('span', 'lt-meta',
          (L === 'ar' ? tr.lesson_count + ' درس · ' + tr.question_count + ' سؤال'
                      : tr.lesson_count + ' lessons · ' + tr.question_count + ' questions')));
      }
      box.appendChild(node);
    });
  }

  async function boot() {
    var subs = [];
    var s = await sb.auth.getSession();
    var user = s.data && s.data.session ? s.data.session.user : null;
    var link = document.getElementById('accountLink');
    if (user && link) {
      link.href = '/course/';
      link.textContent = user.email;
    }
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
    // a track is openable only when its lessons are actually on the site
    var l = await sb.from('lessons').select('track_slug');
    var have = {};
    (l.data || []).forEach(function (row) { have[row.track_slug] = (have[row.track_slug] || 0) + 1; });
    (t.data || []).forEach(function (tr) {
      tr.on_site = have[tr.slug] || 0;
      if (!tr.on_site) tr.lesson_count = 0;
    });
    draw(t.data || [], subs);
  }

  boot();
  document.getElementById('langBtn').addEventListener('click', function () {
    setTimeout(boot, 60);
  });
})();
