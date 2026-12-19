(() => {
  'use strict';

  const D = window.SITE;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const reduce = motion.matches;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = (n, w = 4) => String(Math.max(0, Math.round(n))).padStart(w, '0');
  const fmtDate = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const repoUrl = r => `${D.owner.github}/${r.name}`;
  const ARROW = '<svg class="arr" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 12 12 4M5.5 4H12v6.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  const ARROW_DOWN = '<svg class="arr" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2.5v10.5M3.5 8.5 8 13l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  // project sites live on this domain at /<repo>/; when previewing elsewhere (localhost) load them from the live domain
  const SITE_BASE = /(^|\.)ryanbow230\.com$/.test(location.hostname) ? '' : 'https://ryanbow230.com';
  const siteHref = path => SITE_BASE + path;
  // a link that opens a project inside the page (the explorer panel under Work) instead of a new tab
  const exploreLink = (path, label, cls, inner) =>
    `<a class="${cls}" href="${siteHref(path)}" data-explore="${esc(path)}" data-label="${esc(label)}">${inner}</a>`;

  // the harnesses a repo's agent runs on (unknown keys are ignored), defined once in data.js
  const harnessOf = r => (r.agent ? r.agent.harness : []).filter(k => D.harnesses[k]);

  /* ─────────────── theme + accent ─────────────── */
  function initTheme() {
    const accents = ['green', 'violet', 'pink', 'orange', 'blue'];
    const lab = $('#theme-lab');
    const sync = () => { lab.textContent = root.dataset.theme === 'dark' ? 'Light' : 'Dark'; };
    sync();
    $('#theme-btn').addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      store.set('rb-theme', root.dataset.theme);
      sync();
      document.dispatchEvent(new Event('themechange'));
    });
    const cycle = () => {
      const i = accents.indexOf(root.dataset.accent || 'green');
      root.dataset.accent = accents[(i + 1) % accents.length];
      store.set('rb-accent', root.dataset.accent);
      document.dispatchEvent(new Event('themechange'));
    };
    $('#accent-btn').addEventListener('click', cycle);
    document.addEventListener('click', e => { if (e.target.closest('.wm .sq')) cycle(); });
  }

  /* ─────────────── ticker ─────────────── */
  function initTicker() {
    const msg = $('#ticker-msg');
    const show = (name, pushed) => {
      const known = D.repos.find(r => r.name === name) || { name };
      msg.textContent = `latest push: ${name}, ${fmtDate(pushed)} ↗`;
      if (known.site) {
        msg.href = siteHref(known.site);
        msg.dataset.explore = known.site;
        msg.dataset.label = known.title;
        msg.removeAttribute('target');
      } else {
        msg.href = repoUrl(known);
        delete msg.dataset.explore;
        delete msg.dataset.label;
        msg.target = '_blank';
      }
    };

    // the data.js snapshot renders instantly and stays as the fallback if GitHub can't be reached
    const snap = [...D.repos].sort((a, b) => b.pushed.localeCompare(a.pushed))[0];
    show(snap.name, snap.pushed);

    // then the live latest push from GitHub; cached for 10 min to stay well inside the unauthenticated rate limit
    const KEY = 'rb-latest-push', TTL = 10 * 60 * 1000;
    const apply = r => { if (r && r.pushed >= snap.pushed) show(r.name, r.pushed); };
    let cached = null;
    try { cached = JSON.parse(store.get(KEY)); } catch (e) {}
    if (cached && Date.now() - cached.at < TTL) return apply(cached);

    const site = `${D.owner.handle}.github.io`.toLowerCase();
    fetch(`https://api.github.com/users/${D.owner.handle}/repos?sort=pushed&per_page=10&type=owner`, { headers: { Accept: 'application/vnd.github+json' } })
      .then(res => res.ok ? res.json() : Promise.reject(res.status))
      .then(list => {
        // skip this site's own repo, forks and archived repos: the ticker is about project work
        const top = list.find(r => !r.fork && !r.archived && !r.private && r.name.toLowerCase() !== site);
        if (!top) return;
        const r = { name: top.name, pushed: top.pushed_at.slice(0, 10), at: Date.now() };
        store.set(KEY, JSON.stringify(r));
        apply(r);
      })
      .catch(err => console.warn('[site] live latest push unavailable, showing snapshot:', err));
  }

  /* ─────────────── nav ─────────────── */
  function initNav() {
    const nav = $('#nav'), btn = $('#menu-btn');
    btn.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open);
    });
    $('#nav-links').addEventListener('click', e => {
      if (e.target.closest('a')) { nav.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); }
    });

    const links = $$('.nav__link');
    const targets = links.map(a => $(a.getAttribute('href'))).filter(Boolean);
    const bar = $('#progress');
    let queued = false;
    const onScroll = () => {
      queued = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.setProperty('--p', max > 0 ? Math.min(1, scrollY / max) : 0);
      const mid = innerHeight * 0.4;
      let active = null;
      targets.forEach(t => { if (t.getBoundingClientRect().top <= mid) active = t; });
      links.forEach(a => a.classList.toggle('is-active', !!active && a.getAttribute('href') === '#' + active.id));
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, { passive: true });
    onScroll();
  }

  /* ─────────────── wordmark ─────────────── */
  function initWordmarks() {
    $$('.wm').forEach(wm => {
      const words = wm.textContent.trim().split(/\s+/);
      let i = 0;
      wm.innerHTML = words.map((w, wi) =>
        '<span class="word" aria-hidden="true">' +
        [...w].map(ch => `<span class="ch" style="--i:${i++}">${esc(ch)}</span>`).join('') +
        (wi === words.length - 1 ? '<button class="sq" type="button" tabindex="-1" title="Change accent colour"></button>' : '') +
        '</span>').join('');
    });
    const fit = () => $$('[data-fit]').forEach(box => {
      const wm = $('.wm', box);
      const cs = getComputedStyle(box);
      const avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      wm.style.fontSize = '100px';
      const w = wm.getBoundingClientRect().width;
      if (w > 0) wm.style.fontSize = (100 * avail / w).toFixed(2) + 'px';
    });
    fit();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    addEventListener('load', fit);
    let t;
    addEventListener('resize', () => { clearTimeout(t); t = setTimeout(fit, 60); });
  }

  /* ─────────────── text effects ─────────────── */
  const GLYPHS = '!<>-_\\/[]{}=+*^?#%&()@$';
  function scramble(el) {
    const text = el.dataset.text || (el.dataset.text = el.textContent);
    if (reduce) { el.textContent = text; return; }
    cancelAnimationFrame(el._raf);
    const t0 = performance.now(), dur = Math.min(1200, 300 + text.length * 30);
    let last = 0;
    const frame = t => {
      const p = Math.min(1, (t - t0) / dur);
      if (t - last > 40 || p === 1) {
        last = t;
        const k = Math.floor(p * text.length);
        let out = text.slice(0, k);
        for (let i = k; i < text.length; i++) out += text[i] === ' ' ? ' ' : GLYPHS[Math.random() * GLYPHS.length | 0];
        el.textContent = out;
      }
      if (p < 1) el._raf = requestAnimationFrame(frame);
    };
    el._raf = requestAnimationFrame(frame);
  }

  function prepSlug(el) {
    const text = el.textContent.trim();
    el.setAttribute('aria-label', text);
    el.style.minHeight = el.offsetHeight + 'px';
    el.innerHTML = [...text].map(ch => `<span class="tc" aria-hidden="true">${ch === '/' ? '<b class="sl">/</b>' : esc(ch)}</span>`).join('') +
      '<span class="caret" aria-hidden="true"></span>';
  }
  function typeSlug(el) {
    const chars = $$('.tc', el), caret = $('.caret', el);
    if (reduce) { chars.forEach(c => c.classList.add('on')); caret.remove(); return; }
    let i = 0;
    const step = () => {
      if (i < chars.length) { chars[i++].classList.add('on'); setTimeout(step, 26 + Math.random() * 34); }
      else if (el.dataset.caret !== 'keep') setTimeout(() => caret.remove(), 2400);
    };
    step();
  }

  function countUp(el) {
    const target = +el.dataset.count;
    const show = v => { el.textContent = Math.round(v).toLocaleString('en-GB'); };
    if (reduce) { show(target); return; }
    const t0 = performance.now(), dur = 1500;
    const frame = t => {
      const p = Math.min(1, (t - t0) / dur);
      show(target * (1 - Math.pow(2, -10 * p)) / (1 - Math.pow(2, -10)));
      if (p < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function initReveals() {
    $$('[data-type]').forEach(prepSlug);
    $$('[data-scramble]').forEach(el => {
      el.dataset.text = el.textContent;
      el.addEventListener('pointerenter', () => scramble(el));
    });
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        const el = e.target;
        io.unobserve(el);
        if (el.hasAttribute('data-type')) typeSlug(el);
        if (el.hasAttribute('data-scramble')) scramble(el);
        if (el.hasAttribute('data-count')) countUp(el);
        if (el.classList.contains('rv')) el.classList.add('in');
      });
    }, { threshold: 0.2, rootMargin: '0px 0px -6% 0px' });
    $$('[data-type], [data-scramble], [data-count], .rv').forEach(el => io.observe(el));
  }

  /* ─────────────── Bellweather gameplay ─────────────── */
  function initShowcase() {
    const video = $('#bramble-preview'), toggle = $('#preview-toggle');
    let visible = false, requested = null;

    const label = () => {
      toggle.classList.toggle('is-playing', !video.paused);
      toggle.title = video.paused ? 'Play preview' : 'Pause preview';
      toggle.setAttribute('aria-label', toggle.title);
    };
    const sync = () => {
      // Scrolling away should suspend playback without undoing a manual pause.
      const autoplay = !motion.matches && !navigator.connection?.saveData;
      if (document.hidden || !visible || !(requested ?? autoplay)) {
        video.pause();
      } else if (video.paused) {
        video.play().catch(err => {
          if (err.name === 'AbortError' || !video.hasAttribute('src')) return; // paused or reverted to the poster
          requested = false;
          if (err.name !== 'NotAllowedError') console.warn('[site] preview playback failed:', err);
          label();
        });
      }
    };

    video.addEventListener('play', label);
    video.addEventListener('pause', label);
    video.addEventListener('error', () => {
      console.warn('[site] preview unavailable, showing still:', video.error);
      requested = false;
      toggle.hidden = true;
      $('#preview-label').textContent = 'game still';
      video.removeAttribute('src');
      video.load();
    }, { once: true });
    toggle.addEventListener('click', () => { requested = video.paused; sync(); });
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', () => {
      if (motion.matches && requested) requested = null;
      sync();
    });
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      sync();
    }).observe(video);
    toggle.hidden = false;
  }

  /* ─────────────── poster artwork (drawn from each project's own data) ─────────────── */
  const ART = {
    // refusal rate by load band from the load test: flat, then a hard knee at 175 a minute
    knee() {
      const v = [0, 0, 0, 20, 0.8, 3.3, 1.4, 8.8, 5, 39, 54, 64, 83];
      const bw = 22, gp = 9.5;
      const bars = v.map((n, i) => {
        const h = Math.max(6, n / 83 * 340);
        return `<rect x="${(i * (bw + gp)).toFixed(1)}" y="${(400 - h).toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" fill="${i < 6 ? 'var(--alt)' : 'currentColor'}"/>`;
      }).join('');
      const kx = 6 * (bw + gp) - gp / 2;
      return `<svg viewBox="0 0 400 400">${bars}<path d="M${kx} 26V400" stroke="currentColor" stroke-width="2" stroke-dasharray="5 6" fill="none"/><text class="art-t" x="${kx - 10}" y="40" font-size="17" text-anchor="end" fill="currentColor">175/MIN</text><text class="art-t" x="400" y="40" font-size="17" text-anchor="end" fill="currentColor">83% REFUSED</text></svg>`;
    },
    // the thirteen cat scores, out of ten: nothing gets near the right-hand edge
    scores() {
      const v = [5.9, 5.8, 5.7, 5.5, 5.4, 5.3, 5.2, 5.0, 3.9, 3.5, 2.5, 2.2, 1.8];
      const bh = 22, gp = 9.5;
      return `<svg viewBox="0 0 400 400">${v.map((n, i) => {
        const y = (i * (bh + gp)).toFixed(1);
        return `<rect x="0" y="${y}" width="400" height="${bh}" fill="currentColor" opacity=".14"/><rect x="0" y="${y}" width="${n * 40}" height="${bh}" fill="${i === 0 ? 'var(--alt)' : 'currentColor'}"/>`;
      }).join('')}</svg>`;
    },
    // a twin-spired cathedral silhouette (used only if the cathedral screenshot can't load)
    towers() {
      return `<svg viewBox="0 0 400 400"><path d="M70 150L110 18L150 150Z M250 150L290 18L330 150Z" fill="currentColor"/><rect x="70" y="150" width="80" height="210" fill="currentColor"/><rect x="250" y="150" width="80" height="210" fill="currentColor"/><rect x="150" y="250" width="100" height="110" fill="currentColor"/><path d="M0 362H400" stroke="currentColor" stroke-width="4"/><rect x="100" y="190" width="20" height="60" fill="var(--alt)"/><rect x="280" y="190" width="20" height="60" fill="var(--alt)"/><path d="M180 360v-54a20 20 0 0 1 40 0v54z" fill="var(--alt)"/></svg>`;
    },
    // the five historical reference manuals in the engineering-evidence corpus, by page count (the 392-page one is fully scanned)
    pages() {
      const v = [476, 449, 448, 392, 205];
      const bh = 52, gp = 22;
      return `<svg viewBox="0 0 400 400"><text class="art-t" x="400" y="26" font-size="17" text-anchor="end" fill="currentColor">PAGES PER MANUAL</text>${v.map((n, i) => {
        const y = 44 + i * (bh + gp), w = (n / 476 * 400).toFixed(1), scan = n === 392;
        return `<rect x="0" y="${y}" width="${w}" height="${bh}" fill="${scan ? 'var(--alt)' : 'currentColor'}"/>` +
          (scan ? `<text class="art-t" x="14" y="${y + 33}" font-size="17" fill="var(--fg)">SCANNED (OCR)</text>` : '');
      }).join('')}</svg>`;
    },
    // 49 builds, grouped the way the benchmark batches them: 20 + 9 + 3 + 2 + 5 + 3 + 5 + 2
    grid() {
      const groups = [[20, 'currentColor', 1], [9, 'var(--alt)', 1], [3, 'currentColor', .45], [2, 'var(--alt)', .55], [5, 'currentColor', 1], [3, 'var(--alt)', 1], [5, 'currentColor', .45], [2, 'var(--alt)', .55]];
      const cells = [];
      groups.forEach(([n, f, o]) => { for (let i = 0; i < n; i++) cells.push([f, o]); });
      return `<svg viewBox="0 0 400 400">${cells.map(([f, o], i) => `<rect x="${(i % 7) * 59}" y="${Math.floor(i / 7) * 59}" width="46" height="46" fill="${f}" opacity="${o}"/>`).join('')}</svg>`;
    },
    frames() {
      return `<svg viewBox="0 0 400 400"><rect x="118" y="36" width="280" height="176" fill="var(--bg)" stroke="currentColor" stroke-width="3"/><rect x="60" y="92" width="280" height="176" fill="var(--bg)" stroke="currentColor" stroke-width="3"/><rect x="2" y="148" width="280" height="176" fill="currentColor"/><path d="M118 198v76l66-38z" fill="var(--bg)"/><path d="M0 372h400" stroke="currentColor" stroke-width="3"/>${[0, 50, 100, 150, 200, 250, 300, 350, 400].map(x => `<path d="M${x} 362v20" stroke="currentColor" stroke-width="3"/>`).join('')}<rect x="118" y="358" width="28" height="28" fill="var(--alt)"/></svg>`;
    },
    code() {
      const lines = [['EVALUATE', 'var(--alt)'], ['SUMMARIZECOLUMNS(', 'currentColor'], ["  'Date'[Year],", 'currentColor'], ['  "Sales",', 'currentColor'], ['  [Total Sales]', 'currentColor'], [')', 'currentColor']];
      return `<svg viewBox="0 0 400 400">${lines.map(([t, f], i) => `<text class="art-t" x="0" y="${86 + i * 50}" font-size="29" fill="${f}" xml:space="preserve">${esc(t)}</text>`).join('')}<rect x="26" y="312" width="18" height="30" fill="var(--alt)"/><path d="M0 34h400" stroke="currentColor" stroke-width="3"/><path d="M0 372h400" stroke="currentColor" stroke-width="3"/></svg>`;
    },
    hub() {
      let out = '';
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + Math.PI / 8, x = 200 + 156 * Math.cos(a), y = 200 + 156 * Math.sin(a);
        out += `<path d="M200 200L${x.toFixed(1)} ${y.toFixed(1)}" stroke="currentColor" stroke-width="3"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="27" fill="${i % 2 ? 'var(--alt)' : 'currentColor'}"/>`;
      }
      return `<svg viewBox="0 0 400 400">${out}<circle cx="200" cy="200" r="58" fill="var(--alt)" stroke="currentColor" stroke-width="3"/><rect x="186" y="186" width="28" height="28" fill="currentColor"/></svg>`;
    },
    lanes() {
      const names = ['STUDIO', 'BUILDER', 'SHAREPOINT', 'FOUNDRY'];
      return `<svg viewBox="0 0 400 400">${names.map((n, i) => {
        const y = 22 + i * 96;
        return `<rect x="1.5" y="${y}" width="176" height="60" fill="none" stroke="currentColor" stroke-width="3"/><text class="art-t" x="16" y="${y + 37}" font-size="18" fill="currentColor">${n}</text><path d="M178 ${y + 30}C240 ${y + 30} 226 200 288 200" fill="none" stroke="currentColor" stroke-width="3"/>`;
      }).join('')}<rect x="288" y="144" width="112" height="112" fill="var(--alt)"/><text class="art-t" x="344" y="207" font-size="18" text-anchor="middle" fill="var(--bg)">REPORT</text></svg>`;
    }
  };

  /* ─────────────── project viewer ─────────────── */
  function initViewer() {
    const feats = D.repos.filter(r => r.feature).sort((a, b) => a.feature.order - b.feature.order);
    const viewer = $('#viewer'), list = $('#vlist'), poster = $('#poster'), wrap = $('#poster-wrap');
    const n = feats.length;
    let cur = -1;

    $('#work-count').textContent = `${pad(n, 2)} featured of ${D.repos.length} public`;

    // a project can show a real clip of its output instead of drawn artwork
    const clip = m =>
      `<a class="clip" href="${siteHref(m.live)}" data-explore="${esc(m.live)}" data-label="${esc(m.label)}" aria-label="Explore the ${esc(m.label)} result here">
        <span class="clip__bar"><span>${esc(m.label)}</span><span>${esc(m.tag)}</span></span>
        ${m.video
          ? `<video class="clip__video" src="${m.video}" poster="${m.still}" muted loop playsinline preload="metadata"${reduce ? '' : ' autoplay'}></video>`
          : `<img class="clip__video" src="${m.still}" alt="">`}
        <span class="clip__bar clip__bar--foot"><span>${esc((m.foot || [])[0] || 'unedited model output')}</span><span>${esc((m.foot || [])[1] || 'play with it')} ${ARROW}</span></span>
      </a>`;

    list.innerHTML = feats.map((r, i) => {
      const f = r.feature;
      return `<button class="vitem" type="button" role="tab" id="vtab-${i}" aria-selected="false" aria-controls="stage" tabindex="-1" data-i="${i}" style="--c:${f.bg};--bg:${f.bg};--fg:${f.fg};--alt:${f.alt}">
        <span class="vitem__bar"><i></i></span>
        <span class="vitem__thumb${f.media ? ' vitem__thumb--img' : ''}" aria-hidden="true">${f.media ? `<img src="${f.media.still}" alt="" data-art="${f.art}">` : ART[f.art]()}</span>
        <span class="vitem__name">${esc(r.name)}${r.ext}</span>
      </button>`;
    }).join('');
    const items = $$('.vitem', list);
    $$('.vitem__thumb img', list).forEach(img => img.addEventListener('error', () => {
      img.parentNode.classList.remove('vitem__thumb--img');
      img.parentNode.innerHTML = ART[img.dataset.art]();
    }));
    const playClip = on => {
      const v = $('video', poster);
      if (!v) return;
      if (on && !reduce) v.play().catch(() => {}); else v.pause();
    };

    const select = (i, focus) => {
      i = (i + n) % n;
      const r = feats[i], f = r.feature;
      if (i === cur) return;
      if (cur >= 0) wrap.style.setProperty('--prev', feats[cur].feature.bg);
      cur = i;

      items.forEach((el, k) => {
        const on = k === i;
        el.classList.toggle('is-active', on);
        el.setAttribute('aria-selected', on);
        el.tabIndex = on ? 0 : -1;
      });
      if (focus) items[i].focus();
      if (list.scrollWidth > list.clientWidth) list.scrollTo({ left: items[i].offsetLeft - 16, behavior: reduce ? 'auto' : 'smooth' });

      const videoOnly = f.videoOnly && !!f.media;
      const len = f.stat?.length || 0;
      const language = videoOnly ? '' : `<span>${esc(r.lang || 'Docs')}</span>`;
      poster.classList.toggle('poster--video-only', !!videoOnly);
      const fs = len <= 2 ? 27 : len === 3 ? 20 : len <= 6 ? 15 : 11.5;
      poster.style.cssText = `--bg:${f.bg};--fg:${f.fg};--alt:${f.alt};--fs:${fs}cqw`;
      poster.innerHTML =
        `<div class="poster__strip"><span>${esc(f.kicker)}</span>${language}<span>${pad(i + 1, 2)} / ${pad(n, 2)}</span></div>` +
        (f.media ? `<div class="poster__art poster__art--clip">${clip(f.media)}</div>` : `<div class="poster__art">${ART[f.art]()}</div>`) +
        (videoOnly ? '' : `<div class="poster__text"><div class="poster__stat">${esc(f.stat)}</div><div class="poster__cap">${esc(f.cap)}</div></div>`);
      poster.classList.toggle('poster--clip', !!f.media);
      if (f.media) {
        const art = $('.poster__art', poster);
        $('video, img', art).addEventListener('error', () => { art.className = 'poster__art'; art.innerHTML = ART[f.art](); });
        playClip(!viewer.classList.contains('is-off'));
      }
      poster.classList.remove('wipe');
      void poster.offsetWidth;
      poster.classList.add('wipe');

      $('#stage').setAttribute('aria-labelledby', 'vtab-' + i);
      $('#st-title').textContent = r.title;
      $('#st-desc').textContent = f.blurb;
      const hchips = harnessOf(r).map(k => { const h = D.harnesses[k]; return `<li class="fact-h" style="--c:${h.color};--on:${h.on}">${esc(h.label)}</li>`; }).join('');
      $('#st-facts').innerHTML = hchips + f.facts.map(t => `<li>${esc(t)}</li>`).join('');
      $('#st-cta').innerHTML =
        (r.site ? exploreLink(r.site, r.title, 'btn btn--accent', `<span>More details</span>${ARROW_DOWN}`) : '') +
        `<a class="btn btn--ghost" href="${repoUrl(r)}" target="_blank" rel="noopener"><span>View the repository</span>${ARROW}</a>`;
    };

    list.addEventListener('click', e => { const b = e.target.closest('.vitem'); if (b) select(+b.dataset.i); });
    list.addEventListener('keydown', e => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); select(cur + d, true); }
    });
    list.addEventListener('animationend', e => { if (e.animationName === 'bar-fill') select(cur + 1); });
    $('#st-prev').addEventListener('click', () => select(cur - 1));
    $('#st-next').addEventListener('click', () => select(cur + 1));
    // watch the poster, not the whole panel: the panel is taller than a short window, so a ratio of it may never be visible
    new IntersectionObserver(([e]) => { viewer.classList.toggle('is-off', !e.isIntersecting); playClip(e.isIntersecting); }, { threshold: 0.4 }).observe(wrap);

    select(0);
  }

  /* ─────────────── Copilot Studio agents, grouped and coloured by harness ─────────────── */
  function initAgents() {
    const list = D.repos.filter(r => harnessOf(r).length);
    const keys = Object.keys(D.harnesses);
    const key = $('#hkey'), grid = $('#agrid');
    $('#agents-count').textContent = `${pad(list.length, 2)} repos, ${pad(keys.length, 2)} harnesses`;

    grid.innerHTML = list.map(r => {
      const hs = harnessOf(r);
      const cols = hs.map(k => D.harnesses[k].color);
      // one colour for one harness, an even split when a repo covers several
      const bar = cols.length === 1 ? cols[0]
        : `linear-gradient(90deg, ${cols.map((c, i) => `${c} ${(i / cols.length * 100).toFixed(1)}% ${((i + 1) / cols.length * 100).toFixed(1)}%`).join(', ')})`;
      const badges = hs.map(k => { const h = D.harnesses[k]; return `<span class="hb" style="--c:${h.color};--on:${h.on}">${esc(h.label)}</span>`; }).join('');
      return `<article class="acard rv" data-h="${hs.join(' ')}" style="--bar:${bar}">
        <i class="acard__bar"></i>
        <div class="acard__body">
          <span class="mono acard__repo">${esc(r.name)}${r.ext}</span>
          <h3>${esc(r.title)}</h3>
          <p class="acard__desc">${esc(r.desc)}</p>
          ${r.agent.note ? `<p class="acard__note mono">${esc(r.agent.note)}</p>` : ''}
        </div>
        <div class="acard__foot">
          <span class="acard__tags">${badges}</span>
          <span class="acard__links">${r.site ? exploreLink(r.site, r.title, 'mini', 'details ↓') : ''}<a class="mini" href="${repoUrl(r)}" target="_blank" rel="noopener">repo ↗</a></span>
        </div>
      </article>`;
    }).join('');

    const count = k => list.filter(r => harnessOf(r).includes(k)).length;
    const items = [{ k: 'all', label: 'All agent projects', blurb: 'Every Copilot Studio agent repo, whichever harness it runs on.', n: list.length, color: 'var(--ink)', on: 'var(--paper)' }]
      .concat(keys.map(k => ({ k, label: D.harnesses[k].label, blurb: D.harnesses[k].blurb, n: count(k), color: D.harnesses[k].color, on: D.harnesses[k].on })));
    key.innerHTML = items.map((it, i) =>
      `<button class="hk" type="button" data-h="${it.k}" aria-pressed="${i === 0}" style="--c:${it.color};--on:${it.on}">
        <span class="mono hk__n"><i></i>${pad(it.n, 2)} ${it.n === 1 ? 'repo' : 'repos'}</span>
        <span class="hk__name">${esc(it.label)}</span>
        <span class="hk__blurb">${esc(it.blurb)}</span>
      </button>`).join('');

    key.addEventListener('click', e => {
      const b = e.target.closest('.hk');
      if (!b) return;
      const h = b.dataset.h;
      $$('.hk', key).forEach(x => x.setAttribute('aria-pressed', x === b));
      $$('.acard', grid).forEach(c => { c.hidden = h !== 'all' && !c.dataset.h.split(' ').includes(h); c.classList.add('in'); });
    });
  }

  /* ─────────────── marquee ─────────────── */
  function initMarquee() {
    const html = D.topics.map(t => `<span>${esc(t)}/</span>`).join('');
    $('#marquee').innerHTML = html + html;
  }

  /* ─────────────── repository index ─────────────── */
  function initIndex() {
    const box = $('#idx'), filters = $('#filters');
    const rows = [...D.repos].sort((a, b) => b.pushed.localeCompare(a.pushed) || a.name.localeCompare(b.name));
    $('#index-count').textContent = `${rows.length} public, snapshot ${fmtDate(D.snapshot)}`;

    box.innerHTML = rows.map((r, i) => {
      const c = D.categories[r.cat];
      return `<div class="irow rv" data-cat="${r.cat}" data-agent="${harnessOf(r).length ? 1 : 0}" style="--c:${c.color}">
        <span class="irow__n mono">${pad(i + 1, 2)}</span>
        ${r.site
          ? exploreLink(r.site, r.title, 'irow__name', `${esc(r.name)}<span class="ext">${r.ext}</span>`)
          : `<a class="irow__name" href="${repoUrl(r)}" target="_blank" rel="noopener">${esc(r.name)}<span class="ext">${r.ext}</span></a>`}
        <span class="irow__desc">${esc(r.desc)}</span>
        <span class="irow__cat mono">${c.label}${harnessOf(r).length ? `<span class="irow__hs">${harnessOf(r).map(k => `<span class="irow__h"><i style="background:${D.harnesses[k].color}"></i>${esc(D.harnesses[k].short)}</span>`).join('')}</span>` : ''}</span>
        <span class="irow__date mono">${fmtDate(r.pushed)}</span>
        <span class="irow__links">${r.site ? exploreLink(r.site, r.title, 'mini', 'details ↓') : ''}<a class="mini" href="${repoUrl(r)}" target="_blank" rel="noopener">repo ↗</a></span>
      </div>`;
    }).join('');

    const chips = [['all', 'all', rows.length]].concat(Object.entries(D.categories).map(([k, c]) => [k, c.label, rows.filter(r => r.cat === k).length]), [['agent', 'studio agents', rows.filter(r => harnessOf(r).length).length]]);
    filters.innerHTML = chips.map(([k, label, count], i) => `<button class="chip" type="button" data-cat="${k}" aria-pressed="${i === 0}">${label}<b>${pad(count, 2)}</b></button>`).join('');
    filters.addEventListener('click', e => {
      const b = e.target.closest('.chip');
      if (!b) return;
      $$('.chip', filters).forEach(c => c.setAttribute('aria-pressed', c === b));
      const f = b.dataset.cat;
      $$('.irow', box).forEach(row => { row.hidden = f !== 'all' && (f === 'agent' ? row.dataset.agent !== '1' : row.dataset.cat !== f); row.classList.add('in'); });
    });
  }

  /* ─────────────── about ─────────────── */
  function initAbout() {
    const img = $('#avatar');
    img.addEventListener('error', () => $('#portrait').remove());
    img.src = D.owner.avatar;
    const specs = [
      ['role', 'Solution Architect'],
      ['experience', '9 years'],
      ['focus', 'AI models, harnesses, agents'],
      ['on github since', D.owner.since],
      ['public repositories', D.repos.length]
    ];
    $('#specs').innerHTML = specs.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
  }

  /* ─────────────── project explorer: opens a project site inside the page, just under Work ─────────────── */
  function initExplore() {
    const panel = $('#explore'), frame = $('#explore-frame'), name = $('#explore-name');
    const full = $('#explore-full'), repoLink = $('#explore-repo'), closeBtn = $('#explore-close');
    let opener = null;
    const repoOf = path => path.split('/').filter(Boolean)[0] || '';

    const open = (path, label, from) => {
      const url = siteHref(path);
      opener = from || null;
      name.textContent = path.replace(/^\/|\/$/g, '');
      panel.setAttribute('aria-label', 'Exploring ' + label);
      frame.title = label;
      full.href = url;
      repoLink.href = 'https://github.com/' + D.owner.handle + '/' + repoOf(path);
      if (frame.getAttribute('src') !== url) { panel.classList.add('is-loading'); frame.src = url; }
      panel.hidden = false;
      panel.classList.remove('is-open'); void panel.offsetWidth; panel.classList.add('is-open');
      try { history.replaceState(null, '', '#explore' + path.replace(/\/$/, '')); } catch (e) {}
      panel.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      if (from?.closest('#bramble')) frame.focus({ preventScroll: true });
    };
    const shut = () => {
      panel.hidden = true;
      frame.removeAttribute('src');                 // stops any video or 3D scene inside
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      if (opener && document.contains(opener)) opener.focus();
    };

    frame.addEventListener('load', () => panel.classList.remove('is-loading'));
    closeBtn.addEventListener('click', shut);
    addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) shut(); });
    document.addEventListener('click', e => {
      const a = e.target.closest('a[data-explore]');
      // ctrl/cmd/shift/middle clicks still open a real tab
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      open(a.dataset.explore, a.dataset.label || a.textContent.trim(), a);
    });

    // deep link: ryanbow230.com/#explore/cat-benchmarks opens that project here
    const m = location.hash.match(/^#explore(\/[\w.\-\/]+)$/);
    if (m) open(m[1] + '/', m[1].slice(1));
  }

  /* ─────────────── boot ─────────────── */
  const boot = [initTheme, initTicker, initWordmarks, initViewer, initMarquee, initAgents, initIndex, initAbout, initReveals, initShowcase, initNav, initExplore];
  boot.forEach(fn => { try { fn(); } catch (err) { console.error('[site] ' + fn.name + ' failed:', err); } });
})();
