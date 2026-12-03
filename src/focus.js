/*
 * Insta focus script.
 * Runs at document start on every instagram.com page inside the app.
 * It hides, redirects and draws the app's own tab bar; it never reads or sends your data.
 * SETTINGS and CSS are filled in by scripts/build-inject.mjs.
 */
(function () {
  'use strict';
  if (window.__instaFocus) return;
  window.__instaFocus = true;

  var SETTINGS = __SETTINGS__;
  // Set by the iPhone app: each tab is its own page that stays loaded.
  var NATIVE = window.__instaNative || null;
  var NATIVE_CHROME = !!(NATIVE && NATIVE.chrome);
  var CSS = __CSS__;

  // At document start the <html> element may not exist yet.
  if (!document.documentElement) {
    var waitForRoot = new MutationObserver(function () {
      if (document.documentElement) { waitForRoot.disconnect(); boot(); }
    });
    waitForRoot.observe(document, { childList: true });
  } else {
    boot();
  }

  function boot() {
  var root = document.documentElement;
  // Instagram rewrites <html class="...">, so our state lives in data-insta="...".
  function flag(name, on) {
    var list = (root.getAttribute('data-insta') || '').split(' ').filter(Boolean);
    var i = list.indexOf(name);
    if (on && i === -1) list.push(name);
    if (!on && i !== -1) list.splice(i, 1);
    var value = list.join(' ');
    if (root.getAttribute('data-insta') !== value) root.setAttribute('data-insta', value);
  }
  if (SETTINGS.hideReelsTab) flag('hide-reels-tab', true);
  if (NATIVE_CHROME) flag('native-chrome', true);
  if (SETTINGS.followingOnlyFeed) flag('following-only', true);

  // ---- styles -----------------------------------------------------------
  // Constructed stylesheets are not blocked by a page's Content Security Policy,
  // a <style> tag can be, so try that first.
  var sheetAdded = false;
  function addStyle() {
    if (sheetAdded) return;
    try {
      if (document.adoptedStyleSheets !== undefined && window.CSSStyleSheet) {
        var sheet = new CSSStyleSheet();
        sheet.replaceSync(CSS);
        sheet.__insta = true;
        document.adoptedStyleSheets = document.adoptedStyleSheets.concat([sheet]);
        sheetAdded = true;
        return;
      }
    } catch (e) { /* fall through */ }
    if (document.getElementById('insta-focus-style')) return;
    var style = document.createElement('style');
    style.id = 'insta-focus-style';
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }
  function ensureStyle() {
    if (sheetAdded) {
      // Some page code replaces adoptedStyleSheets; re-add if ours went missing.
      var has = false;
      var list = document.adoptedStyleSheets || [];
      for (var i = 0; i < list.length; i++) if (list[i].__insta) has = true;
      if (!has) { sheetAdded = false; }
    }
    addStyle();
  }

  // ---- app viewport: no pinch zoom, draw under the home indicator --------
  function fixViewport() {
    var content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
    var meta = document.querySelector('meta[name="viewport"]');
    if (!meta) {
      if (!document.head) return;
      meta = document.createElement('meta');
      meta.name = 'viewport';
      document.head.appendChild(meta);
    }
    if (meta.getAttribute('content') !== content) meta.setAttribute('content', content);
  }

  // ---- redirects (Instagram is a single-page app, so we watch every URL change)
  function isHome(path) { return path === '/' || path === ''; }

  function targetFor(loc) {
    var path = loc.pathname;
    var params = new URLSearchParams(loc.search);
    // The Profile tab of the iOS app opens straight on your own profile.
    if (NATIVE && NATIVE.tab === 'profile' && isHome(path)) {
      var own = profilePath();
      if (own) return own;
    }
    if (SETTINGS.followingOnlyFeed && isHome(path) && params.get('variant') !== 'following') {
      return '/?variant=following';
    }
    if (SETTINGS.blockReelsPage && /^\/reels(\/|$)/.test(path)) {
      return '/?variant=following';
    }
    if (SETTINGS.searchWithoutExplore && /^\/explore\/?$/.test(path)) {
      return '/explore/search/';
    }
    return null;
  }

  function recentlyRedirected(target) {
    try {
      var last = JSON.parse(sessionStorage.getItem('instaFocusRedirect') || 'null');
      return last && last.to === target && Date.now() - last.at < 4000;
    } catch (e) { return false; }
  }

  var pageReady = false;
  function enforceUrl() {
    var target = targetFor(window.location);
    if (target && !recentlyRedirected(target)) {
      try { sessionStorage.setItem('instaFocusRedirect', JSON.stringify({ to: target, at: Date.now() })); } catch (e) {}
      if (pageReady) {
        // Already running: switch page in place, no reload.
        spaGo(target, true);
        return false;
      }
      window.location.replace(target);
      return true;
    }
    flag('on-explore', /^\/explore(\/|$)/.test(window.location.pathname));
    return false;
  }

  function patchHistory(name) {
    var original = history[name];
    history[name] = function () {
      var result = original.apply(this, arguments);
      setTimeout(onUrlChange, 0);
      return result;
    };
  }

  var lastHref = '';
  function onUrlChange() {
    if (window.location.href === lastHref) return;
    lastHref = window.location.href;
    if (enforceUrl()) return;
    scan();
  }

  // ---- links: point Home and Search at the calm versions -----------------
  function fixLinks(scope) {
    var links = scope.querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var href = a.getAttribute('href');
      if (SETTINGS.followingOnlyFeed && href === '/') a.setAttribute('href', '/?variant=following');
      if (SETTINGS.searchWithoutExplore && href === '/explore/') a.setAttribute('href', '/explore/search/');
    }
  }

  // ---- Instagram's own bottom navigation ---------------------------------
  var RESERVED = /^\/(explore|reels|direct|accounts|stories|p|reel|create|about|legal|developer|web|challenge|emails|session|privacy|terms|api|graphql|static|tv|ar|qr)(\/|$)/;
  var CREATE_LABEL = /new post|create|neuer beitrag|erstellen|beitrag erstellen/i;

  function closestFixed(el) {
    var node = el;
    for (var depth = 0; node && node !== document.body && depth < 12; depth++) {
      var pos = window.getComputedStyle(node).position;
      if (pos === 'fixed' || pos === 'sticky') return node;
      node = node.parentElement;
    }
    return null;
  }

  var createTarget = null;
  var unreadCount = '';

  function learnFromNativeNav(nav) {
    // Profile link: the nav entry pointing at "/<username>/".
    var links = nav.querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute('href') || '';
      if (/^\/[A-Za-z0-9._]+\/$/.test(href) && !RESERVED.test(href)) {
        try {
          localStorage.setItem('instaProfilePath', href);
          var img = links[i].querySelector('img');
          if (img && img.src) localStorage.setItem('instaProfilePic', img.src);
        } catch (e) {}
      }
    }
    // New post: a create link, or a button/svg labelled "New post".
    var create = nav.querySelector('a[href*="/create/"]');
    if (!create) {
      var svgs = nav.querySelectorAll('svg[aria-label]');
      for (var j = 0; j < svgs.length; j++) {
        if (CREATE_LABEL.test(svgs[j].getAttribute('aria-label') || '')) {
          create = svgs[j].closest('a, button, [role="button"], [role="link"]') || svgs[j].parentElement;
          break;
        }
      }
    }
    if (create) createTarget = create;
    // Unread messages badge on Instagram's DM link.
    var dm = nav.querySelector('a[href^="/direct/"]');
    if (dm) {
      var m = (dm.innerText || '').match(/\d+/);
      unreadCount = m ? m[0] : '';
    }
  }

  function learnCreate() {
    if (createTarget && document.contains(createTarget)) return;
    var head = document.querySelector('header');
    if (!head) return;
    var plain = head.querySelectorAll('a[href="#"], [role="button"]');
    for (var i = 0; i < plain.length; i++) {
      if (plain[i].querySelector('svg')) { createTarget = plain[i]; return; }
    }
  }

  function hideNativeNav() {
    if (!SETTINGS.appTabBar) return;
    var anchors = document.querySelectorAll('a[href="/direct/inbox/"], a[href^="/explore/"], a[href="/reels/"]');
    for (var i = 0; i < anchors.length; i++) {
      var bar = closestFixed(anchors[i]);
      if (!bar || bar.id === 'insta-tabbar' || bar.classList.contains('insta-native-nav')) continue;
      var rect = bar.getBoundingClientRect();
      // Only the bar along the bottom edge, not top headers.
      if (rect.top > window.innerHeight * 0.6) {
        learnFromNativeNav(bar);
        bar.classList.add('insta-native-nav');
      }
    }
  }

  // iOS app: Instagram's own bottom bar, found by its links (it isn't always "fixed",
  // e.g. while the page is still loading), so only the iOS tab bar shows.
  function hideBottomBarByLinks() {
    // Hidden by CSS from the first frame; here we only read your profile link, picture and unread count.
    var bars;
    try {
      bars = document.querySelectorAll('div:has(a[href="/"]):has(a[href^="/explore/"]):has(a[href^="/direct/"]):not(:has(article)):not(:has(main)):not(:has(header)):not(:has(input)):not(:has(canvas))');
    } catch (e) { return; }
    if (bars.length) learnFromNativeNav(bars[bars.length - 1]);
  }

  // Videos in their own shape (e.g. 9:16) instead of a 4:5 box with black sides.
  // The size is set before the video shows: from memory (posts seen before), from the
  // preview picture, or as 9:16 (what most videos are). The real size only corrects it.
  var MUTE_LABEL = /^(ton|audio|sound)/i;
  var ratioCache = {};
  try { ratioCache = JSON.parse(sessionStorage.getItem('instaRatios') || '{}') || {}; } catch (e) {}
  function saveRatio(id, ratio) {
    if (!id || ratioCache[id] === ratio) return;
    ratioCache[id] = ratio;
    try { sessionStorage.setItem('instaRatios', JSON.stringify(ratioCache)); } catch (e) {}
  }
  function postId(article) {
    var link = article.querySelector('a[href*="/p/"], a[href*="/reel/"]');
    var m = link && (link.getAttribute('href') || '').match(/\/(?:p|reel)\/([^/?#]+)/);
    return m ? m[1] : '';
  }
  function clampRatio(r) { return Math.max(0.5, Math.min(r, 16 / 9)); }
  function fitVideos(scope) {
    var articles = scope.querySelectorAll('article');
    for (var i = 0; i < articles.length; i++) {
      var art = articles[i];
      var video = art.querySelector('video');
      var isVideo = !!video;
      if (!isVideo) {
        var labels = art.querySelectorAll('svg[aria-label]');
        for (var k = 0; k < labels.length; k++) {
          if (MUTE_LABEL.test(labels[k].getAttribute('aria-label') || '')) { isVideo = true; break; }
        }
      }
      if (!isVideo) continue;
      var box = null;
      var boxes = art.querySelectorAll('[style*="padding-bottom"]');
      for (var j = 0; j < boxes.length; j++) {
        if (/[\d.]+%/.test(boxes[j].style.paddingBottom) && (!video || boxes[j].contains(video))) { box = boxes[j]; break; }
      }
      if (!box) continue;
      var id = postId(art);
      var ratio = 0;
      if (video && video.videoWidth) {
        ratio = clampRatio(video.videoHeight / video.videoWidth);
        saveRatio(id, ratio);
      } else if (id && ratioCache[id]) {
        ratio = ratioCache[id];
      } else {
        var imgs = box.querySelectorAll('img');
        for (var n = 0; n < imgs.length; n++) {
          if (imgs[n].complete && imgs[n].naturalWidth > 200) { ratio = clampRatio(imgs[n].naturalHeight / imgs[n].naturalWidth); break; }
          if (!imgs[n].__instaWait) {
            imgs[n].__instaWait = true;
            imgs[n].addEventListener('load', function () { fitVideos(document); });
          }
        }
        if (!ratio) ratio = 16 / 9;
      }
      if (video && !video.videoWidth && !video.__instaWait) {
        video.__instaWait = true;
        video.addEventListener('loadedmetadata', function () { fitVideos(document); });
      }
      var want = (ratio * 100).toFixed(3) + '%';
      if (box.style.paddingBottom !== want) box.style.paddingBottom = want;
    }
  }

  // One sound setting for all videos: unmute one and the next ones play with sound,
  // mute one and they all stay muted.
  var soundOn = false;
  try { soundOn = sessionStorage.getItem('instaSound') === 'on'; } catch (e) {}
  var syncing = false;
  // A tap on a video or its sound button: if that switched the sound, remember it.
  document.addEventListener('click', function (e) {
    if (syncing || !e.isTrusted) return;
    var art = e.target && e.target.closest && e.target.closest('article');
    var v = art && art.querySelector('video');
    if (!v) return;
    var before = v.muted;
    setTimeout(function () {
      if (v.muted !== before) {
        soundOn = !v.muted;
        try { sessionStorage.setItem('instaSound', soundOn ? 'on' : 'off'); } catch (err) {}
      }
    }, 150);
  }, true);
  function muteButtonFor(video) {
    var art = video.closest('article') || video.parentElement;
    if (!art) return null;
    var labels = art.querySelectorAll('svg[aria-label]');
    for (var i = 0; i < labels.length; i++) {
      if (MUTE_LABEL.test(labels[i].getAttribute('aria-label') || '')) {
        return labels[i].closest('button, [role="button"]') || labels[i].parentElement;
      }
    }
    return null;
  }
  function applySound(v) {
    if (!v || v.tagName !== 'VIDEO' || v.muted === !soundOn) return;
    syncing = true;
    var btn = muteButtonFor(v);
    if (btn) btn.click();
    setTimeout(function () {
      if (v.muted === soundOn) v.muted = !soundOn; // in case the button didn't do it
      syncing = false;
    }, 60);
  }
  document.addEventListener('play', function (e) { applySound(e.target); }, true);
  document.addEventListener('playing', function (e) { applySound(e.target); }, true);

  // ---- glass header: the bar fixed along the top edge ---------------------
  function glassHeader() {
    var hits = document.elementsFromPoint ? document.elementsFromPoint(window.innerWidth / 2, 4) : [];
    for (var i = 0; i < hits.length; i++) {
      if (hits[i] === document.body || hits[i] === root) break;
      var bar = closestFixed(hits[i]);
      if (bar && bar.id !== 'insta-tabbar') {
        var rect = bar.getBoundingClientRect();
        if (rect.top <= 2 && rect.height < 140 && rect.width > window.innerWidth * 0.8) {
          bar.classList.add('insta-glass-top');
          bar.classList.add('insta-native-top');
        }
        break;
      }
    }
  }

  // ---- "open in the app" prompts ------------------------------------------
  var BANNER_TEXT = /^(open app|use the app|get the app|open instagram|app öffnen|in der app öffnen|app verwenden|app holen|not now|jetzt nicht)$/i;
  function hideAppBanners() {
    var links = document.querySelectorAll('a[href*="apps.apple.com"], a[href*="itunes.apple.com"], a[href^="itms"], a[href*="play.google.com"], a[href*="/download/"]');
    for (var i = 0; i < links.length; i++) {
      var box = closestFixed(links[i]);
      (box || links[i]).classList.add('insta-app-banner');
    }
    var buttons = document.querySelectorAll('button, a[role="button"], div[role="button"]');
    for (var j = 0; j < buttons.length && j < 200; j++) {
      var t = (buttons[j].textContent || '').trim();
      if (/^(open app|use the app|app öffnen|in der app öffnen)$/i.test(t)) {
        var holder = closestFixed(buttons[j]);
        if (holder) holder.classList.add('insta-app-banner');
      }
    }
  }

  // ---- "use the app" sheets: dismiss them -------------------------------
  var USE_APP = /^(app verwenden|instagram-app verwenden|in der app öffnen|app öffnen|use the app|use app|open the app|open app|open instagram|get the app|zur app wechseln|switch to the app)$/i;
  var DISMISS = /^(nicht jetzt|not now|schließen|close|abbrechen|cancel|im browser fortfahren|weiter im browser|continue in browser|continue on web|im web fortfahren)$/i;
  function dismissUseAppSheets() {
    var els = document.querySelectorAll('button, a, [role="button"], [role="link"], span, div');
    var checked = 0;
    for (var i = 0; i < els.length && checked < 4000; i++) {
      var el = els[i];
      if (el.children.length > 2) continue;
      checked++;
      var t = (el.textContent || '').trim();
      if (!t || t.length > 30 || !USE_APP.test(t)) continue;
      var box = el.closest('[role="dialog"], [role="alertdialog"]') || closestFixed(el);
      if (!box || box.id === 'insta-tabbar' || box.id === 'insta-header') continue;
      var closed = false;
      var buttons = box.querySelectorAll('button, a, [role="button"], [aria-label]');
      for (var j = 0; j < buttons.length; j++) {
        var bt = (buttons[j].textContent || buttons[j].getAttribute('aria-label') || '').trim();
        if (DISMISS.test(bt)) { buttons[j].click(); closed = true; break; }
      }
      if (!closed) box.classList.add('insta-app-banner');
    }
  }

  // Search: "Cancel" only closes the keyboard.
  document.addEventListener('click', function (e) {
    if (!/^\/explore\/search/.test(window.location.pathname)) return;
    var node = e.target;
    for (var d = 0; node && d < 4; d++, node = node.parentElement) {
      if (/^(abbrechen|cancel)$/i.test((node.textContent || '').trim())) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        return;
      }
    }
  }, true);

  // ---- feed posts ---------------------------------------------------------
  var SUGGESTED = /^(suggested for you|suggested posts|suggested reels|suggestions for you|vorgeschlagen für dich|vorschläge für dich|vorgeschlagene beiträge|vorgeschlagene reels)$/i;
  var FOLLOW = /^(follow|folgen)$/i;

  function hidePosts(scope) {
    if (!isHome(window.location.pathname)) return;
    var articles = scope.querySelectorAll('article');
    for (var i = 0; i < articles.length; i++) {
      var post = articles[i];
      if (post.classList.contains('insta-hidden') || post.__instaChecked > 30) continue;
      post.__instaChecked = (post.__instaChecked || 0) + 1;

      if (SETTINGS.hideReelsInFeed && post.querySelector('a[href*="/reel/"]')) {
        post.classList.add('insta-hidden');
        continue;
      }
      var texts = post.querySelectorAll('span, div[role="button"], button');
      for (var j = 0; j < texts.length && j < 60; j++) {
        var t = (texts[j].textContent || '').trim();
        if (!t || t.length > 40) continue;
        // A "Follow" button on a feed post means you don't follow that account.
        if ((SETTINGS.hideSuggestedPosts && SUGGESTED.test(t)) ||
            (SETTINGS.hideNotFollowedPosts && FOLLOW.test(t))) {
          post.classList.add('insta-hidden');
          break;
        }
      }
    }
  }

  // ---- the app's own top bar on Home ------------------------------------
  var HEADER_ICONS = {
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 20.3s-7.8-4.6-8.9-9.6C2.4 7.4 4.6 4.6 7.6 4.6c2 0 3.4 1.1 4.4 2.6 1-1.5 2.4-2.6 4.4-2.6 3 0 5.2 2.8 4.5 6.1-1.1 5-8.9 9.6-8.9 9.6z"/></svg>'
  };
  var header = null;
  function buildHeader() {
    if (!SETTINGS.appTabBar || !document.body) return;
    if (header && document.body.contains(header)) return;
    header = document.createElement('div');
    header.id = 'insta-header';
    header.innerHTML = '<div class="insta-header-left"><button type="button" class="insta-create" aria-label="New post">' + ICONS.create + '</button>' +
      '<div class="insta-wordmark">Insta</div></div><div class="insta-header-actions">' +
      '<button type="button" data-go="/notifications/" aria-label="Activity">' + HEADER_ICONS.heart + '</button></div>';
    header.querySelector('[data-go]').addEventListener('click', function (e) {
      navigate(e.currentTarget.getAttribute('data-go'));
    });
    header.querySelector('.insta-create').addEventListener('click', function () {
      learnCreate();
      if (createTarget && document.contains(createTarget)) createTarget.click();
    });
    header.querySelector('.insta-wordmark').addEventListener('click', function () {
      scrollToTop();
    });
    document.body.appendChild(header);
  }

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    var main = document.querySelector('main');
    var node = main;
    while (node && node !== document.body) {
      if (node.scrollHeight > node.clientHeight + 10) {
        var oy = window.getComputedStyle(node).overflowY;
        if (oy === 'auto' || oy === 'scroll') { node.scrollTo({ top: 0, behavior: 'smooth' }); break; }
      }
      node = node.parentElement;
    }
  }

  function updateHeader() {
    if (!header) return;
    var show = isHome(window.location.pathname);
    header.classList.toggle('insta-header-hidden', !show);
    flag('has-header', show);
  }

  // ---- the app's own tab bar ---------------------------------------------
  var ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path class="fill-when-active" d="M3.5 10.2 12 3.5l8.5 6.7V20a1 1 0 0 1-1 1h-4.8v-6.2H9.3V21H4.5a1 1 0 0 1-1-1z"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.6 4.6"/></svg>',
    create: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M12 8v8M8 12h8"/></svg>',
    messages: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path class="fill-when-active" d="M12 3.6c-4.9 0-8.6 3.5-8.6 8 0 2.4 1 4.4 2.7 5.9l-.4 3 3-1.3c1 .3 2.1.4 3.3.4 4.9 0 8.6-3.5 8.6-8s-3.7-8-8.6-8z"/></svg>',
    profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle class="fill-when-active" cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1.3-3.6 4.2-5.3 7.5-5.3s6.2 1.7 7.5 5.3"/></svg>'
  };

  function profilePath() {
    try { return localStorage.getItem('instaProfilePath'); } catch (e) { return null; }
  }

  // Change page inside Instagram's app without reloading it.
  function spaGo(path, replace) {
    if (replace) history.replaceState(history.state, '', path);
    else history.pushState(history.state, '', path);
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  }

  function navigate(path) {
    if (window.location.pathname + window.location.search === path) return;
    spaGo(path, false);
  }

  var tabbar = null;
  function buildTabbar() {
    if (!SETTINGS.appTabBar || !document.body) return;
    if (tabbar && document.body.contains(tabbar)) return;
    tabbar = document.createElement('nav');
    tabbar.id = 'insta-tabbar';
    tabbar.setAttribute('aria-label', 'Tabs');
    var tabs = [
      ['home', 'Home'],
      ['messages', 'Messages'],
      ['search', 'Search'],
      ['profile', 'Profile']
    ];
    for (var i = 0; i < tabs.length; i++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-tab', tabs[i][0]);
      b.setAttribute('aria-label', tabs[i][1]);
      b.innerHTML = ICONS[tabs[i][0]];
      b.addEventListener('click', onTab);
      tabbar.appendChild(b);
    }
    document.body.appendChild(tabbar);
    flag('has-tabbar', true);
    updateTabbar();
  }

  var TAB_ROOT = { home: '/?variant=following', messages: '/direct/inbox/', search: '/explore/search/' };

  function onTab(event) {
    var tab = event.currentTarget.getAttribute('data-tab');
    if (NATIVE) {
      if (tab !== NATIVE.tab) {
        var path = tab === 'profile' ? (profilePath() || '/') : TAB_ROOT[tab];
        try { window.webkit.messageHandlers.insta.postMessage({ action: 'tab', tab: tab, path: path }); } catch (e) {}
        return;
      }
      // Tapping the tab you're on: back to its start, or scroll to top.
      var rootPath = tab === 'profile' ? profilePath() : TAB_ROOT[tab];
      var here = window.location.pathname + (tab === 'home' ? window.location.search : '');
      if (!rootPath || here === rootPath || (tab === 'home' && isHome(window.location.pathname))) scrollToTop();
      else navigate(rootPath);
      return;
    }
    if (tab === 'home') {
      if (isHome(window.location.pathname)) { scrollToTop(); return; }
      navigate('/?variant=following');
    } else if (tab === 'search') {
      navigate('/explore/search/');
    } else if (tab === 'create') {
      if (createTarget && document.contains(createTarget)) createTarget.click();
    } else if (tab === 'messages') {
      navigate('/direct/inbox/');
    } else if (tab === 'profile') {
      navigate(profilePath() || '/accounts/edit/');
    }
  }

  function currentTab() {
    if (NATIVE) return NATIVE.tab;
    var path = window.location.pathname;
    if (isHome(path)) return 'home';
    if (/^\/explore(\/|$)/.test(path)) return 'search';
    if (/^\/direct(\/|$)/.test(path)) return 'messages';
    if (/^\/create(\/|$)/.test(path)) return 'create';
    var p = profilePath();
    if (p && path.indexOf(p) === 0) return 'profile';
    return '';
  }

  function updateTabbar() {
    if (!tabbar) return;
    var path = window.location.pathname;
    // Inside a chat or while composing a post, the keyboard and composer need the space.
    var hide = /^\/direct\/t\//.test(path) || /^\/create\//.test(path) || /^\/stories\//.test(path) || /^\/accounts\/login/.test(path);
    tabbar.classList.toggle('insta-tabbar-hidden', hide);
    flag('has-tabbar', !hide);

    var active = currentTab();
    var buttons = tabbar.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      var name = buttons[i].getAttribute('data-tab');
      buttons[i].classList.toggle('insta-active', name === active);
      if (name === 'messages') {
        var badge = buttons[i].querySelector('.insta-badge');
        if (unreadCount) {
          if (!badge) { badge = document.createElement('span'); badge.className = 'insta-badge'; buttons[i].appendChild(badge); }
          badge.textContent = unreadCount;
        } else if (badge) {
          badge.remove();
        }
      }
    }
    var pic = null;
    try { pic = localStorage.getItem('instaProfilePic'); } catch (e) {}
    var profileBtn = tabbar.querySelector('[data-tab="profile"]');
    if (pic && profileBtn && !profileBtn.querySelector('img')) {
      var img = document.createElement('img');
      img.className = 'insta-avatar';
      img.alt = '';
      img.src = pic;
      img.onerror = function () { profileBtn.innerHTML = ICONS.profile; };
      profileBtn.innerHTML = '';
      profileBtn.appendChild(img);
    }
  }

  // Hide the bar while typing so it never covers the keyboard.
  document.addEventListener('focusin', function (e) {
    if (tabbar && e.target && e.target.matches && e.target.matches('input, textarea, [contenteditable="true"]')) {
      tabbar.classList.add('insta-tabbar-hidden');
    }
  });
  document.addEventListener('focusout', function () { setTimeout(updateTabbar, 50); });

  // ---- main loop ----------------------------------------------------------
  function scan() {
    if (!document.body) return;
    ensureStyle();
    fixViewport();
    fixLinks(document.body);
    hideNativeNav();
    learnCreate();
    hideAppBanners();
    dismissUseAppSheets();
    glassHeader();
    hidePosts(document.body);
    fitVideos(document.body);
    if (NATIVE_CHROME) {
      hideBottomBarByLinks();
      postState();
      return;
    }
    buildTabbar();
    updateTabbar();
    buildHeader();
    updateHeader();
  }

  // ---- iOS app: real iOS tab bar and title bar, drawn by the app itself ----
  // The page only tells the app what to show; the app calls back into window.__insta.
  var lastState = '';
  function postState() {
    var path = window.location.pathname;
    var onHome = isHome(path);
    flag('has-header', onHome);
    var pic = null;
    try { pic = localStorage.getItem('instaProfilePic'); } catch (e) {}
    var state = {
      action: 'state',
      header: onHome,
      tabbar: !(/^\/direct\/t\//.test(path) || /^\/create\//.test(path) || /^\/stories\//.test(path) || /^\/accounts\/login/.test(path)),
      unread: String(unreadCount || ''),
      pic: pic || '',
      profilePath: profilePath() || '',
      bg: pageBackground()
    };
    var key = JSON.stringify(state);
    if (key === lastState) return;
    lastState = key;
    try { window.webkit.messageHandlers.insta.postMessage(state); } catch (e) {}
  }

  function pageBackground() {
    var nodes = [document.body, document.documentElement];
    for (var i = 0; i < nodes.length; i++) {
      var m = nodes[i] && window.getComputedStyle(nodes[i]).backgroundColor.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
      if (m && (m[4] === undefined || parseFloat(m[4]) > 0.5)) return [+m[1], +m[2], +m[3]];
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? [0, 0, 0] : [255, 255, 255];
  }

  window.__insta = {
    // Tapping the tab you're already on: back to its start page, or scroll to top.
    retap: function () {
      var tab = NATIVE && NATIVE.tab;
      var rootPath = tab === 'profile' ? profilePath() : TAB_ROOT[tab];
      var here = window.location.pathname + (tab === 'home' ? window.location.search : '');
      if (!rootPath || here === rootPath || (tab === 'home' && isHome(window.location.pathname))) scrollToTop();
      else navigate(rootPath);
    },
    create: function () {
      learnCreate();
      if (createTarget && document.contains(createTarget)) createTarget.click();
      else navigate('/create/select/');
    },
    go: function (path) { navigate(path); },
    top: function () { scrollToTop(); }
  };

  if (enforceUrl()) return;
  pageReady = true;
  addStyle();
  patchHistory('pushState');
  patchHistory('replaceState');
  window.addEventListener('popstate', onUrlChange);
  lastHref = window.location.href;

  var pending = false;
  var observer = new MutationObserver(function () {
    if (pending) return;
    pending = true;
    window.requestAnimationFrame(function () {
      pending = false;
      onUrlChange();
      scan();
    });
  });

  function start() {
    scan();
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // URL changes that skip history.pushState (rare) are still caught here.
    setInterval(function () { onUrlChange(); }, 700);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
  }
})();
