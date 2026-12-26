/* Muwassafa — course reader.
   Content is fetched from Supabase and gated by row-level security: the browser
   never receives a lesson body the account is not entitled to. The checks in this
   file only decide what to draw; the refusal itself happens in Postgres. */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://upnpsgjqrefsgmotqovs.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_CHPCtxsY3ufUXYEka320ww_HOMH85SJ';
  var BUCKET = 'track-media';

  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  var S = {
    lang: 'ar',
    user: null,
    tracks: [],
    lessons: [],
    progress: {},
    subs: [],
    signed: {},
    quiz: {}
  };

  var T = {
    ar: {
      signin: 'تسجيل الدخول',
      signup: 'حساب جديد',
      email: 'البريد الإلكتروني',
      password: 'كلمة السر',
      name: 'الاسم (اختياري)',
      have: 'عندك حساب؟ ادخل',
      need: 'مالكش حساب؟ اعمل واحد',
      out: 'خروج',
      tracks: 'المسارات',
      lessons: 'الدروس',
      back: 'رجوع',
      free: 'مجاني',
      paid: 'مدفوع',
      open: 'مفتوح',
      locked: 'مش ضمن خطتك',
      start: 'ابدأ',
      cont: 'كمّل',
      done: 'مكتمل',
      markDone: 'علّم الدرس كمنتهي',
      marked: 'تم',
      quiz: 'أسئلة الدرس',
      check: 'تحقق',
      correct: 'صح',
      wrong: 'غلط',
      why: 'ليه',
      next: 'الدرس اللي بعده',
      prev: 'الدرس اللي قبله',
      progress: 'التقدم',
      paywallTitle: 'الدرس ده مش ضمن خطتك',
      paywallBody: 'مسار سلامة الغذاء محتاج اشتراك. الدرسان الأولان مفتوحان للمعاينة، والباقي بيتفتح مع الاشتراك.',
      paywallCta: 'لو عندك اشتراك، سجّل الدخول بنفس الحساب اللي اتدفع بيه.',
      loading: 'بيحمّل…',
      errAuth: 'الإيميل أو كلمة السر غلط.',
      errMail: 'اكتب إيميل صحيح.',
      errShort: 'كلمة السر ٦ حروف على الأقل.',
      errUsed: 'الإيميل ده متسجل قبل كده، جرّب تدخل.',
      signedAs: 'داخل باسم',
      anonNote: 'المعاينة المجانية مفتوحة من غير حساب. سجّل الدخول عشان نحفظ تقدمك.',
      nothing: 'مفيش دروس متاحة هنا لسه.',
      videos: 'فيديو',
      questions: 'سؤال',
      of: 'من'
    },
    en: {
      signin: 'Sign in',
      signup: 'Create account',
      email: 'Email',
      password: 'Password',
      name: 'Name (optional)',
      have: 'Already have an account? Sign in',
      need: 'No account yet? Create one',
      out: 'Sign out',
      tracks: 'Tracks',
      lessons: 'Lessons',
      back: 'Back',
      free: 'Free',
      paid: 'Paid',
      open: 'Open',
      locked: 'Not in your plan',
      start: 'Start',
      cont: 'Continue',
      done: 'Completed',
      markDone: 'Mark lesson complete',
      marked: 'Saved',
      quiz: 'Lesson questions',
      check: 'Check',
      correct: 'Correct',
      wrong: 'Not quite',
      why: 'Why',
      next: 'Next lesson',
      prev: 'Previous lesson',
      progress: 'Progress',
      paywallTitle: 'This lesson is not in your plan',
      paywallBody: 'The food-safety track needs a subscription. The first two lessons are open as a preview; the rest open with the subscription.',
      paywallCta: 'If you already subscribed, sign in with the account you paid with.',
      loading: 'Loading…',
      errAuth: 'Email or password is wrong.',
      errMail: 'Enter a valid email.',
      errShort: 'Password must be at least 6 characters.',
      errUsed: 'That email already has an account. Try signing in.',
      signedAs: 'Signed in as',
      anonNote: 'The free preview works without an account. Sign in to keep your progress.',
      nothing: 'No lessons available here yet.',
      videos: 'video',
      questions: 'questions',
      of: 'of'
    }
  };
  function t(k) { return (T[S.lang] && T[S.lang][k]) || k; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function $(id) { return document.getElementById(id); }

  /* ---------- data ---------- */

  async function loadCatalog() {
    var r = await sb.from('tracks')
      .select('slug,ord,code,title_ar,title_en,blurb_ar,blurb_en,is_free,lesson_count,question_count')
      .order('ord');
    if (r.error) throw r.error;
    S.tracks = r.data || [];

    var l = await sb.from('lessons')
      .select('id,track_slug,ord,module_ar,module_en,clause,kind,title_ar,title_en,is_free')
      .order('track_slug').order('ord');
    if (l.error) throw l.error;
    S.lessons = l.data || [];
  }

  async function loadAccount() {
    S.progress = {}; S.subs = [];
    if (!S.user) return;
    var p = await sb.from('progress').select('lesson_id,done,score');
    if (!p.error) (p.data || []).forEach(function (row) { S.progress[row.lesson_id] = row; });
    var s = await sb.from('subscriptions').select('track_slug,status,expires_at');
    if (!s.error) S.subs = s.data || [];
  }

  function entitled(track) {
    if (track.is_free) return true;
    var now = Date.now();
    return S.subs.some(function (s) {
      if (s.status !== 'active' && s.status !== 'trialing') return false;
      if (s.expires_at && new Date(s.expires_at).getTime() < now) return false;
      return s.track_slug === track.slug || s.track_slug === '*';
    });
  }

  function lessonsOf(slug) {
    return S.lessons.filter(function (l) { return l.track_slug === slug; });
  }

  function doneCount(slug) {
    return lessonsOf(slug).filter(function (l) { return S.progress[l.id] && S.progress[l.id].done; }).length;
  }

  // Preview media for free lessons inside a paid track lives under preview/<track>/,
  // because the storage policy can only judge a file by its folder.
  function mediaBase(lesson, track) {
    return (lesson.is_free && !track.is_free) ? 'preview/' + track.slug : track.slug;
  }

  async function signedUrl(trackSlug, path) {
    var key = trackSlug + '/' + path;
    if (S.signed[key]) return S.signed[key];
    var r = await sb.storage.from(BUCKET).createSignedUrl(key, 3600);
    if (r.error || !r.data) return null;
    S.signed[key] = r.data.signedUrl;
    return S.signed[key];
  }

  /* ---------- views ---------- */

  function render() {
    var hash = location.hash.replace(/^#\/?/, '');
    var parts = hash.split('/').filter(Boolean);
    var app = $('app');
    app.innerHTML = '';
    if (parts[0] === 'track' && parts[1]) return viewTrack(parts[1]);
    if (parts[0] === 'lesson' && parts[1]) return viewLesson(parts[1]);
    return viewTracks();
  }

  function progressBar(done, total) {
    var wrap = el('div', 'bar');
    var fill = el('i');
    fill.style.width = (total ? Math.round(done * 100 / total) : 0) + '%';
    wrap.appendChild(fill);
    return wrap;
  }

  function viewTracks() {
    var app = $('app');
    var head = el('section', 'page-head');
    head.appendChild(el('h1', null, t('tracks')));
    var sub = el('p', 'lede');
    sub.textContent = S.user
      ? t('signedAs') + ' ' + S.user.email
      : t('anonNote');
    head.appendChild(sub);
    app.appendChild(head);

    var grid = el('div', 'track-grid');
    S.tracks.forEach(function (tr) {
      var isOpen = entitled(tr);
      var lessons = lessonsOf(tr.slug);
      var done = doneCount(tr.slug);
      var card = el('a', 'track-card' + (isOpen ? '' : ' is-locked'));
      card.href = '#/track/' + tr.slug;
      var top = el('div', 'track-top');
      top.appendChild(el('span', 'track-code', tr.code));
      top.appendChild(el('span', 'pill ' + (tr.is_free ? 'pill-free' : isOpen ? 'pill-open' : 'pill-locked'),
        tr.is_free ? t('free') : isOpen ? t('open') : t('locked')));
      card.appendChild(top);
      card.appendChild(el('h2', null, S.lang === 'ar' ? tr.title_ar : tr.title_en));
      card.appendChild(el('p', 'track-blurb', S.lang === 'ar' ? tr.blurb_ar : tr.blurb_en));
      var meta = el('div', 'track-meta');
      meta.appendChild(el('span', null, tr.lesson_count + ' ' + (S.lang === 'ar' ? 'درس' : 'lessons')));
      meta.appendChild(el('span', null, tr.question_count + ' ' + t('questions')));
      card.appendChild(meta);
      if (S.user && lessons.length) {
        var pr = el('div', 'track-progress');
        pr.appendChild(progressBar(done, lessons.length));
        pr.appendChild(el('small', null, done + ' ' + t('of') + ' ' + lessons.length));
        card.appendChild(pr);
      }
      grid.appendChild(card);
    });
    app.appendChild(grid);
  }

  function viewTrack(slug) {
    var app = $('app');
    var tr = S.tracks.filter(function (x) { return x.slug === slug; })[0];
    if (!tr) return viewTracks();
    var isOpen = entitled(tr);
    var lessons = lessonsOf(slug);

    if (!lessons.length) {
      var backTop = el('a', 'back', '← ' + t('tracks'));
      backTop.href = '#/';
      app.appendChild(backTop);
      var hd = el('section', 'page-head');
      hd.appendChild(el('span', 'track-code', tr.code));
      hd.appendChild(el('h1', null, S.lang === 'ar' ? tr.title_ar : tr.title_en));
      app.appendChild(hd);
      var soonPanel = el('div', 'note-lock');
      soonPanel.appendChild(el('strong', null, S.lang === 'ar' ? 'المسار ده بيتنقل للموقع دلوقتي' : 'This track is being moved to the site'));
      soonPanel.appendChild(el('p', null, S.lang === 'ar'
        ? 'دروسه لسه في نسخة التطبيق. هنا هتلاقيها أول ما تتنقل، وهنقول لما تبقى جاهزة.'
        : 'Its lessons are still in the app build. They will appear here as soon as they are moved, and we will say when they are ready.'));
      var backLink = el('a', 'btn btn-primary', S.lang === 'ar' ? 'رجوع للمسارات' : 'Back to the tracks');
      backLink.href = '#/';
      soonPanel.appendChild(backLink);
      app.appendChild(soonPanel);
      return;
    }

    var back = el('a', 'back', '← ' + t('tracks'));
    back.href = '#/';
    app.appendChild(back);

    var head = el('section', 'page-head');
    head.appendChild(el('span', 'track-code', tr.code));
    head.appendChild(el('h1', null, S.lang === 'ar' ? tr.title_ar : tr.title_en));
    head.appendChild(el('p', 'lede', S.lang === 'ar' ? tr.blurb_ar : tr.blurb_en));
    if (S.user) {
      var pr = el('div', 'track-progress wide');
      pr.appendChild(progressBar(doneCount(slug), lessons.length));
      pr.appendChild(el('small', null, doneCount(slug) + ' ' + t('of') + ' ' + lessons.length + ' · ' + t('progress')));
      head.appendChild(pr);
    }
    app.appendChild(head);

    if (!isOpen) {
      var note = el('div', 'note-lock');
      note.appendChild(el('strong', null, t('paywallTitle')));
      note.appendChild(el('p', null, t('paywallBody')));
      note.appendChild(el('p', 'muted', t('paywallCta')));
      app.appendChild(note);
    }

    var list = el('ol', 'lesson-list');
    lessons.forEach(function (l, i) {
      var locked = !isOpen && !l.is_free;
      var li = el('li', 'lesson-row' + (locked ? ' is-locked' : ''));
      var a = el('a');
      a.href = locked ? '#/track/' + slug : '#/lesson/' + l.id;
      var num = el('span', 'lesson-num', String(i + 1));
      var body = el('span', 'lesson-body');
      body.appendChild(el('b', null, S.lang === 'ar' ? l.title_ar : (l.title_en || l.title_ar)));
      var bits = [];
      if (l.module_ar) bits.push(S.lang === 'ar' ? l.module_ar : (l.module_en || l.module_ar));
      if (l.is_free) bits.push(t('free'));
      if (S.progress[l.id] && S.progress[l.id].done) bits.push('✓ ' + t('done'));
      if (locked) bits.push('🔒 ' + t('locked'));
      body.appendChild(el('small', null, bits.join(' · ')));
      a.appendChild(num);
      a.appendChild(body);
      li.appendChild(a);
      list.appendChild(li);
    });
    app.appendChild(list);
  }

  async function viewLesson(id) {
    var app = $('app');
    var lesson = S.lessons.filter(function (l) { return l.id === id; })[0];
    if (!lesson) return viewTracks();
    var tr = S.tracks.filter(function (x) { return x.slug === lesson.track_slug; })[0];
    var lessons = lessonsOf(lesson.track_slug);
    var idx = lessons.indexOf(lesson);

    var back = el('a', 'back', '← ' + (S.lang === 'ar' ? tr.title_ar : tr.title_en));
    back.href = '#/track/' + tr.slug;
    app.appendChild(back);

    var head = el('header', 'lesson-head');
    head.appendChild(el('span', 'track-code', lesson.clause || tr.code));
    head.appendChild(el('h1', null, S.lang === 'ar' ? lesson.title_ar : (lesson.title_en || lesson.title_ar)));
    app.appendChild(head);

    var holder = el('article', 'lesson');
    holder.appendChild(el('p', 'loading', t('loading')));
    app.appendChild(holder);

    var res = await sb.from('lesson_content')
      .select('lesson_id,blocks,blocks_en,quiz')
      .eq('lesson_id', id)
      .maybeSingle();

    holder.innerHTML = '';

    if (!res.data) {
      var lock = el('div', 'note-lock');
      lock.appendChild(el('strong', null, t('paywallTitle')));
      lock.appendChild(el('p', null, t('paywallBody')));
      lock.appendChild(el('p', 'muted', t('paywallCta')));
      holder.appendChild(lock);
    } else {
      var blocks = (S.lang === 'en' && res.data.blocks_en && res.data.blocks_en.length)
        ? res.data.blocks_en : res.data.blocks;
      for (var i = 0; i < blocks.length; i++) {
        holder.appendChild(await renderBlock(blocks[i], mediaBase(lesson, tr)));
      }
      if (res.data.quiz && res.data.quiz.length) {
        holder.appendChild(renderQuiz(id, res.data.quiz));
      }
      if (S.user) {
        var doneBtn = el('button', 'btn btn-primary mark', t('markDone'));
        doneBtn.type = 'button';
        if (S.progress[id] && S.progress[id].done) {
          doneBtn.textContent = '✓ ' + t('done');
          doneBtn.classList.add('is-done');
        }
        doneBtn.addEventListener('click', async function () {
          doneBtn.disabled = true;
          var r = await sb.from('progress').upsert({
            user_id: S.user.id,
            lesson_id: id,
            done: true,
            last_seen_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id,lesson_id' });
          doneBtn.disabled = false;
          if (!r.error) {
            S.progress[id] = { lesson_id: id, done: true };
            doneBtn.textContent = '✓ ' + t('marked');
            doneBtn.classList.add('is-done');
          }
        });
        holder.appendChild(doneBtn);
      }
    }

    var nav = el('nav', 'lesson-nav');
    if (idx > 0) {
      var p = el('a', 'btn btn-ghost', '← ' + t('prev'));
      p.href = '#/lesson/' + lessons[idx - 1].id;
      nav.appendChild(p);
    }
    if (idx < lessons.length - 1) {
      var n = el('a', 'btn btn-ghost', t('next') + ' →');
      n.href = '#/lesson/' + lessons[idx + 1].id;
      nav.appendChild(n);
    }
    app.appendChild(nav);
  }

  async function renderBlock(b, trackSlug) {
    var lang = S.lang;
    switch (b.type) {
      case 'heading': {
        var h = el('h2', 'b-heading');
        if (b.label) h.appendChild(el('span', 'b-label', b.label));
        h.appendChild(document.createTextNode(b.text || ''));
        return h;
      }
      case 'p':
        return el('p', null, b.text || '');
      case 'caption':
        return el('p', 'b-caption', b.text || '');
      case 'bullets': {
        var ul = el('ul', 'b-bullets');
        (b.items || []).forEach(function (it) { ul.appendChild(el('li', null, it)); });
        return ul;
      }
      case 'row': {
        var row = el('div', 'b-row');
        row.appendChild(el('b', null, b.name || ''));
        row.appendChild(el('p', null, b.text || ''));
        return row;
      }
      case 'callout': {
        var c = el('aside', 'b-callout');
        if (b.title) c.appendChild(el('b', null, b.title));
        c.appendChild(el('p', null, b.text || ''));
        return c;
      }
      case 'doc': {
        var d = el('div', 'b-doc');
        d.appendChild(el('div', 'doc-title', b.docTitle || ''));
        if (b.org) d.appendChild(el('div', 'doc-org', b.org));
        if (b.meta) {
          var m = el('div', 'doc-meta');
          b.meta.forEach(function (x) { m.appendChild(el('span', null, x)); });
          d.appendChild(m);
        }
        if (b.objHead) {
          if (b.objTitle) d.appendChild(el('div', 'doc-sub', b.objTitle));
          var tb = el('table', 'doc-table');
          var hr = el('tr');
          b.objHead.forEach(function (h2) { hr.appendChild(el('th', null, h2)); });
          tb.appendChild(hr);
          (b.objectives || []).forEach(function (o) {
            var tr2 = el('tr');
            (Array.isArray(o) ? o : [o]).forEach(function (cell) { tr2.appendChild(el('td', null, String(cell))); });
            tb.appendChild(tr2);
          });
          d.appendChild(tb);
        }
        (b.lines || []).forEach(function (line) { d.appendChild(el('p', 'doc-line', line)); });
        if (b.signName) d.appendChild(el('div', 'doc-sign', b.signName + ' — ' + (b.signRole || '') + ' · ' + (b.signDate || '')));
        return d;
      }
      case 'form': {
        var f = el('div', 'b-doc b-form');
        f.appendChild(el('div', 'doc-title', b.docTitle || ''));
        if (b.org) f.appendChild(el('div', 'doc-org', b.org));
        if (b.meta) {
          var m2 = el('div', 'doc-meta');
          b.meta.forEach(function (x) { m2.appendChild(el('span', null, x)); });
          f.appendChild(m2);
        }
        if (b.objHead) {
          if (b.objTitle) f.appendChild(el('div', 'doc-sub', b.objTitle));
          var tb2 = el('table', 'doc-table');
          var hr2 = el('tr');
          b.objHead.forEach(function (h3) { hr2.appendChild(el('th', null, h3)); });
          tb2.appendChild(hr2);
          for (var r2 = 0; r2 < (b.objCount || 3); r2++) {
            var tr3 = el('tr');
            b.objHead.forEach(function () { tr3.appendChild(el('td', null, '')); });
            tb2.appendChild(tr3);
          }
          f.appendChild(tb2);
        }
        var hints = b.lineHints || [];
        for (var li2 = 0; li2 < (b.lineCount || hints.length); li2++) {
          var box = el('div', 'form-line');
          box.appendChild(el('small', null, hints[li2] || ''));
          f.appendChild(box);
        }
        return f;
      }
      case 'image': {
        var fig = el('figure', 'b-figure');
        var src = await signedUrl(trackSlug, b.src);
        if (src) {
          var img = el('img');
          img.src = src;
          img.loading = 'lazy';
          img.alt = (lang === 'en' && b.caption_en) ? b.caption_en : (b.caption || '');
          fig.appendChild(img);
        } else {
          fig.appendChild(el('div', 'media-missing', '—'));
        }
        var cap = (lang === 'en' && b.caption_en) ? b.caption_en : b.caption;
        if (cap) fig.appendChild(el('figcaption', null, cap));
        return fig;
      }
      case 'video': {
        var vfig = el('figure', 'b-figure b-video');
        var vsrc = await signedUrl(trackSlug, b.src);
        if (vsrc) {
          var v = el('video');
          v.controls = true;
          v.preload = 'none';
          v.src = vsrc;
          if (b.poster) {
            var p2 = await signedUrl(trackSlug, b.poster);
            if (p2) v.poster = p2;
          }
          vfig.appendChild(v);
        } else {
          vfig.appendChild(el('div', 'media-missing', '—'));
        }
        return vfig;
      }
      case 'pdca':
        return el('div', 'b-pdca', 'PDCA');
      default:
        return el('div');
    }
  }

  function renderQuiz(lessonId, quiz) {
    var wrap = el('section', 'quiz');
    wrap.appendChild(el('h3', null, t('quiz')));
    var st = S.quiz[lessonId] || (S.quiz[lessonId] = { answers: {}, score: 0 });

    quiz.forEach(function (q, qi) {
      var box = el('div', 'q');
      var qText = (S.lang === 'en' && q.q_en) ? q.q_en : q.q_ar;
      box.appendChild(el('p', 'q-text', (qi + 1) + '. ' + qText));
      var opts = (S.lang === 'en' && q.options_en && q.options_en.length) ? q.options_en : q.options_ar;
      var list = el('div', 'q-opts');
      opts.forEach(function (opt, oi) {
        var btn = el('button', 'q-opt');
        btn.type = 'button';
        btn.textContent = opt;
        btn.addEventListener('click', function () {
          if (st.answers[qi] != null) return;
          st.answers[qi] = oi;
          var correct = oi === q.answer;
          btn.classList.add(correct ? 'ok' : 'no');
          if (!correct && list.children[q.answer]) list.children[q.answer].classList.add('ok');
          var why = el('p', 'q-why');
          why.appendChild(el('b', null, (correct ? t('correct') : t('wrong')) + ' — ' + t('why') + ': '));
          why.appendChild(document.createTextNode((S.lang === 'en' && q.why_en) ? q.why_en : (q.why_ar || '')));
          box.appendChild(why);
          Array.prototype.forEach.call(list.children, function (c) { c.disabled = true; });
        });
        list.appendChild(btn);
      });
      box.appendChild(list);
      wrap.appendChild(box);
    });
    return wrap;
  }

  /* ---------- auth ---------- */

  function viewAuth() {
    var app = $('app');
    var card = el('section', 'auth-card');
    card.appendChild(el('h1', null, t('signin')));
    var msg = el('p', 'auth-msg');
    var form = el('form');
    var email = el('input');
    email.type = 'email';
    email.required = true;
    email.autocomplete = 'email';
    email.placeholder = t('email');
    var pass = el('input');
    pass.type = 'password';
    pass.required = true;
    pass.autocomplete = 'current-password';
    pass.placeholder = t('password');
    form.appendChild(email);
    form.appendChild(pass);
    var submit = el('button', 'btn btn-primary', t('signin'));
    submit.type = 'submit';
    form.appendChild(submit);
    card.appendChild(form);
    card.appendChild(msg);

    var toggle = el('button', 'link', t('need'));
    toggle.type = 'button';
    card.appendChild(toggle);

    var mode = 'in';
    toggle.addEventListener('click', function () {
      mode = mode === 'in' ? 'up' : 'in';
      card.querySelector('h1').textContent = mode === 'in' ? t('signin') : t('signup');
      submit.textContent = mode === 'in' ? t('signin') : t('signup');
      toggle.textContent = mode === 'in' ? t('need') : t('have');
      pass.autocomplete = mode === 'in' ? 'current-password' : 'new-password';
      msg.textContent = '';
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      msg.textContent = '';
      var mail = email.value.trim();
      if (!mail || mail.indexOf('@') < 1) { msg.textContent = t('errMail'); return; }
      if (pass.value.length < 6) { msg.textContent = t('errShort'); return; }
      submit.disabled = true;
      var r = mode === 'in'
        ? await sb.auth.signInWithPassword({ email: mail, password: pass.value })
        : await sb.auth.signUp({ email: mail, password: pass.value });
      submit.disabled = false;
      if (r.error) {
        var m = r.error.message || '';
        msg.textContent = /already|registered|exists/i.test(m) ? t('errUsed') : t('errAuth');
        return;
      }
      await onAuth(r.data.user);
    });

    app.appendChild(card);
  }

  async function onAuth(user) {
    S.user = user || null;
    await loadAccount();
    paintHeader();
    render();
  }

  function paintHeader() {
    var box = $('account');
    box.innerHTML = '';
    if (S.user) {
      var chip = el('span', 'who', S.user.email);
      var out = el('button', 'link', t('out'));
      out.type = 'button';
      out.addEventListener('click', async function () {
        await sb.auth.signOut();
        S.user = null;
        S.progress = {}; S.subs = [];
        paintHeader();
        render();
      });
      box.appendChild(chip);
      box.appendChild(out);
    } else {
      var b = el('a', 'lang-btn', t('signin'));
      b.href = '#/account';
      box.appendChild(b);
    }
  }

  function paintLang() {
    document.documentElement.lang = S.lang;
    document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('data-lang', S.lang);
    var btn = $('langBtn');
    if (btn) btn.textContent = S.lang === 'ar' ? 'EN' : 'ع';
  }

  /* ---------- boot ---------- */

  document.addEventListener('DOMContentLoaded', async function () {
    paintLang();
    $('langBtn').addEventListener('click', function () {
      S.lang = S.lang === 'ar' ? 'en' : 'ar';
      paintLang();
      paintHeader();
      render();
    });
    window.addEventListener('hashchange', function () {
      if (location.hash === '#/account') return viewAuth();
      render();
    });

    var s = await sb.auth.getSession();
    S.user = (s.data && s.data.session) ? s.data.session.user : null;
    sb.auth.onAuthStateChange(function (_evt, session) {
      var u = session ? session.user : null;
      if ((u && u.id) !== (S.user && S.user.id)) onAuth(u);
    });

    try {
      await loadCatalog();
      await loadAccount();
    } catch (err) {
      $('app').innerHTML = '';
      $('app').appendChild(el('p', 'note-lock', t('nothing')));
      return;
    }
    paintHeader();
    if (location.hash === '#/account') viewAuth(); else render();
  });
})();
