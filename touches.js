'use strict';
/* Diagnostic provisoire des appuis perdus dans le chrono (Safari sur iPhone) : chargé seulement avec ?touches dans l'adresse.
   Montre ce que le navigateur reçoit, sans rien changer à l'app ni rien envoyer. À retirer une fois la cause trouvée. */
{
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:6px;right:6px;top:calc(env(safe-area-inset-top) + 70px);z-index:9999;pointer-events:none;font:10px/1.35 ui-monospace,Menlo,monospace;color:#fff;background:rgba(0,0,0,.72);padding:6px;border-radius:8px;white-space:pre-wrap';
  const dot = document.createElement('div');
  dot.style.cssText = 'position:fixed;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;background:rgba(255,0,0,.6);z-index:9999;pointer-events:none;left:-50px;top:0';
  document.documentElement.append(box, dot);
  const t0 = performance.now(), lines = [];
  let slow = 0, last = t0, presses = 0, lost = 0, before = '';
  const state = () => (P ? [P.idx, +P.paused, +!!P.overview, +P.done].join('') : '-');
  const name = (el) => {
    const b = el?.closest?.('button, .ring-wrap');
    if (!b) return '(' + (el?.className?.baseVal ?? el?.className ?? el?.nodeName) + ')';
    return b.matches('.ring-wrap') ? 'cercle' : Object.keys(b.dataset)[0] || b.className;
  };
  const show = () => {
    const v = window.visualViewport, app = document.querySelector('script[src*="app.js"]').src.split('v=')[1];
    box.textContent = `v${app} · appuis ${presses} · perdus ${lost} · image la plus lente ${Math.round(slow)} ms\n`
      + `écran ${innerWidth}x${innerHeight} · vue ${Math.round(v.height)} +${Math.round(v.offsetTop)} · page ${Math.round(scrollY)}\n`
      + `${navigator.standalone ? 'écran d’accueil' : 'navigateur'} · iOS ${(navigator.userAgent.match(/(?:OS|Version)[ /]([\d_.]+)/g) || []).join(' ')}\n` + lines.join('\n');
  };
  const add = (text) => { lines.push(((performance.now() - t0) / 1000).toFixed(2) + ' ' + text); if (lines.length > 12) lines.shift(); show(); };
  let timer = 0;
  for (const type of ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointercancel', 'click']) {
    window.addEventListener(type, (e) => {
      const p = e.changedTouches?.[0] || e;
      if (type === 'touchstart') before = state();
      if (type === 'touchstart' || type === 'pointerdown') { dot.style.left = p.clientX + 'px'; dot.style.top = p.clientY + 'px'; }
      const wait = Math.round(performance.now() - e.timeStamp); // retard entre le doigt et l'app
      add(`${type}${type === 'click' && !e.isTrusted ? '*' : ''} ${name(e.target)} ${Math.round(p.clientX)},${Math.round(p.clientY)}${e.touches ? ' d' + e.touches.length : ''}${wait > 30 ? ' +' + wait + 'ms' : ''}${type === 'touchend' && !e.cancelable ? ' !' : ''}`);
      if ((type === 'touchend' || type === 'touchcancel') && P && !name(e.target).startsWith('(')) {
        const was = before;
        presses++;
        clearTimeout(timer);
        timer = setTimeout(() => { if (state() === was) { lost++; add('   → RIEN'); } else add('   → ok ' + state()); }, 80);
      }
    }, { capture: true, passive: true });
  }
  const frame = (now) => { if (now - last < 2000) slow = Math.max(slow * .995, now - last); last = now; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  setInterval(show, 1000);
}
