/* ==========================================================================
   LONGSNAKE · jd-portfolio 공통 모션 레이어 (motion.js)
   - 히어로는 CSS(motion.css)가 담당하고, 이 파일은 스크롤 리빌만 맡습니다.
   - 화면에 이미 보이는 요소는 즉시 표시하고, 아래에 있는 블록만 나타났다 사라집니다.
   - JS가 없거나 오류가 나도 콘텐츠는 숨겨진 채 남지 않습니다(숨김은 data-rv 대상만).
   ========================================================================== */
(function () {
  var doc = document, html = doc.documentElement;
  html.classList.add('mo');

  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var hasIO = 'IntersectionObserver' in window;

  var io = null;
  if (hasIO && !reduce) {
    io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) {
          entries[i].target.classList.add('on');
          io.unobserve(entries[i].target);
        }
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.02 });
  }

  /* 애니메이션 대상에서 빼는 요소: 스크립트·장식(aria-hidden)·숨김 상태 */
  function skip(el) {
    var t = el.tagName;
    if (t === 'SCRIPT' || t === 'STYLE' || t === 'LINK' || t === 'TEMPLATE' || t === 'NOSCRIPT' ||
        t === 'BR' || t === 'HR' || t === 'META' || t === 'IFRAME') return true;
    if (el.hasAttribute('hidden')) return true;
    if (el.getAttribute('aria-hidden') === 'true') return true;
    if (t === 'CANVAS' && el.classList.contains('fx')) return true;
    return false;
  }
  function isReveal(el) { return el.hasAttribute('data-rv') || el.classList.contains('reveal'); }
  function hasReveal(el) { return !!el.querySelector('[data-rv],.reveal'); }
  function children(el) {
    var out = [], c = el.children;
    for (var i = 0; i < c.length; i++) if (!skip(c[i])) out.push(c[i]);
    return out;
  }
  function shown(el) { return el.getClientRects().length > 0; }
  function tall(el) {
    if (!shown(el)) return false;
    var r = el.getBoundingClientRect();
    return r.height >= 20 && r.width > 0;
  }

  /* 리빌 단위 뽑기
     - 섹션의 자식 → (래퍼 하나로 감싸여 있으면) 그 안쪽 자식 → …
     - 이미 리빌이 걸린 요소는 건드리지 않고, 그 안의 나머지 블록만 채웁니다. */
  function collect(box, depth, out) {
    if (depth > 4) return out;
    var list = children(box);
    if (!list.length) return out;
    if (list.length === 1) {
      var only = list[0];
      if (depth < 2 && !isReveal(only) && !only.hasAttribute('data-mo') && !hasReveal(only) &&
          children(only).length >= 2 && tall(only)) {
        return collect(only, depth + 1, out);
      }
    }
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.hasAttribute('data-mo') || isReveal(el)) continue;
      if (hasReveal(el)) { collect(el, depth + 1, out); continue; }
      if (!tall(el)) continue;
      out.push(el);
    }
    return out;
  }

  /* 이미 화면에 있거나 지나간 요소인지 (스크롤 컨테이너에 잘린 경우도 고려) */
  function inViewNow(el) {
    var r = el.getBoundingClientRect();
    if (r.bottom <= 0) return true;
    if (r.top >= window.innerHeight) return false;
    var p = el.parentElement, n = 0;
    while (p && p !== doc.body && n++ < 16) {
      var s = window.getComputedStyle(p);
      if (s.overflowY !== 'visible' || s.overflowX !== 'visible') {
        var pr = p.getBoundingClientRect();
        if (r.bottom <= pr.top || r.top >= pr.bottom || r.right <= pr.left || r.left >= pr.right) return false;
      }
      p = p.parentElement;
    }
    return true;
  }

  var tracked = [];
  function reveal(el, index) {
    el.style.setProperty('--mo-i', index);
    el.setAttribute('data-rv', '');
    if (inViewNow(el)) { el.classList.add('on'); return; }
    if (!io) { el.classList.add('on'); return; }
    io.observe(el);
    tracked.push(el);
  }

  /* 빠르게 지나친 블록이 숨은 채 남지 않도록, 화면 위로 지나간 요소는 즉시 표시합니다. */
  var sweeping = false;
  function sweep() {
    if (sweeping || !tracked.length) return;
    sweeping = true;
    (window.requestAnimationFrame || function (f) { setTimeout(f, 16); })(function () {
      sweeping = false;
      var keep = [];
      for (var i = 0; i < tracked.length; i++) {
        var el = tracked[i];
        if (el.classList.contains('on')) continue;
        if (el.getBoundingClientRect().bottom < 8) { el.classList.add('on'); if (io) io.unobserve(el); continue; }
        keep.push(el);
      }
      tracked = keep;
    });
  }
  doc.addEventListener('scroll', sweep, { passive: true, capture: true });
  window.addEventListener('resize', sweep);

  function scan() {
    if (reduce) return;
    var secs = doc.querySelectorAll('section');
    for (var i = 0; i < secs.length; i++) {
      var sec = secs[i];
      if (sec.hasAttribute('data-mo') || sec.hasAttribute('data-mo-scan')) continue;
      if (sec.closest('.app')) continue;   /* 입력형 앱 화면은 첫 화면 등장만 사용 */
      if (!shown(sec)) continue;
      sec.setAttribute('data-mo-scan', '');
      var blocks = collect(sec, 0, []);
      for (var j = 0; j < blocks.length; j++) reveal(blocks[j], Math.min(j, 5));
    }
  }

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    (window.requestAnimationFrame || function (f) { setTimeout(f, 16); })(function () {
      queued = false;
      scan();
    });
  }

  if ('MutationObserver' in window) {
    try {
      new MutationObserver(schedule).observe(doc.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'data-tpl']
      });
    } catch (e) {}
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', scan);
  else scan();
  window.addEventListener('load', scan);
})();
