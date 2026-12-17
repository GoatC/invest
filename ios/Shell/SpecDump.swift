#if DEBUG
/// The page's measured spec for the fidelity run (ios/tests/fidelity.sh): the script `dump` runs in the
/// page. It waits for a still page, then returns JSON: every box under `main` with its own text, type,
/// colours, radii, padding and motion, in document coordinates (CSS px = pt), and the animations seen.
enum SpecDump {
    /// Hides Next's dev indicator (the site's `next dev` draws it over the page, a native screen never has it),
    /// then waits for a still page: no running animation and the page's text and elements unchanged for a second.
    /// The animations seen on the way are kept for the dump.
    static let still = """
    const pause = ms => new Promise(r => setTimeout(r, ms));
    const root = document.querySelector('main') || document.body;
    const sel = el => {
      const parts = [];
      for (let e = el; e && e !== root && e !== document.body; e = e.parentElement) {
        const c = e.classList && e.classList[0];
        parts.unshift(e.tagName.toLowerCase() + (c ? '.' + c : ''));
      }
      return parts.join(' > ');
    };
    if (!document.getElementById('lv-fidelity')) {
      const style = document.createElement('style');
      style.id = 'lv-fidelity';
      style.textContent = 'nextjs-portal{display:none!important}';
      document.head.appendChild(style);
    }
    const seen = new Map();
    const note = () => {
      for (const a of document.getAnimations()) {
        const t = a.effect && a.effect.getTiming(), n = a.effect && a.effect.target;
        if (!t || !n) continue;
        const name = a.animationName || a.transitionProperty || '';
        const key = sel(n) + '|' + name + '|' + t.duration + '|' + t.delay;
        seen.set(key, { sel: sel(n), name, duration: t.duration, delay: t.delay, easing: t.easing, fill: t.fill, iterations: t.iterations, playState: a.playState });
      }
    };
    // shortcut: an animation that never ends (a spinner) is waited for 20 s, then dumped as it is; upgrade if a page keeps one.
    let quiet = 0, last = '';
    for (let i = 0; i < 80 && quiet < 4; i++) {
      note();
      const busy = document.getAnimations().some(a => a.playState === 'running');
      const signature = root.innerText.length + ':' + root.getElementsByTagName('*').length;
      quiet = !busy && signature === last ? quiet + 1 : 0;
      last = signature;
      await pause(250);
    }
    note();
    """

    /// The page's spec after `still`.
    static let script = still + """
    const px = v => parseFloat(v) || 0;
    const boxes = [];
    for (const el of root.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const s = getComputedStyle(el);
      const text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).filter(Boolean).join(' ');
      // The first line's own inline box and baseline: the first character's range rect (top, bottom) and, where the element lays its text out inline (not flex or grid),
      // the bottom of a zero-size inline-block set on the baseline just before the text, put there and taken away at once.
      let line = null;
      const tn = text && [...el.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      if (tn) {
        const at = tn.textContent.search(/[^ \\n\\t]/), range = document.createRange();
        range.setStart(tn, at); range.setEnd(tn, at + 1);
        const q = range.getClientRects()[0];
        let baseline = null;
        if (!/flex|grid/.test(s.display)) {
          const mark = document.createElement('i');
          mark.style.cssText = 'display:inline-block;width:0;height:0;margin:0;padding:0;border:0;vertical-align:baseline';
          tn.parentNode.insertBefore(mark, tn);
          baseline = mark.getBoundingClientRect().bottom + scrollY;
          mark.remove();
        }
        if (q) line = { top: q.top + scrollY, bottom: q.bottom + scrollY, left: q.left + scrollX, baseline };
      }
      boxes.push({
        sel: sel(el), text, line,
        x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height,
        font: { family: s.fontFamily, size: px(s.fontSize), weight: s.fontWeight, lineHeight: s.lineHeight, letterSpacing: s.letterSpacing, numeric: s.fontVariantNumeric },
        color: s.color, background: s.backgroundColor,
        radius: [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map(px),
        padding: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(px),
        border: s.borderTopWidth + ' ' + s.borderTopStyle + ' ' + s.borderTopColor,
        shadow: s.boxShadow, opacity: px(s.opacity), transform: s.transform
      });
    }
    return JSON.stringify({
      path: location.pathname + location.search + location.hash,
      viewport: { w: innerWidth, h: innerHeight },
      rootFontPx: px(getComputedStyle(document.documentElement).fontSize),
      boxes, animations: [...seen.values()]
    });
    """
}
#endif
