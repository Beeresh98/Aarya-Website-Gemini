/* Silage film calculator: /india/silage-film-calculator.html
   One question per screen, like an app. The farmer gives silage in quintal or ton (or bales), picks the bale weight,
   and gets boxes, rolls and an approximate cost. The answer can be saved as a branded picture.
   Language and price follow the visitor's state, with a small button to change the language. */
(function () {
  var form = document.querySelector('form.cx');
  if (!form) return;
  var D = JSON.parse(form.getAttribute('data-fc'));
  var I18N = {};
  try { I18N = JSON.parse(document.getElementById('cx-i18n').textContent); } catch (x) {}
  var byId = {};
  D.narrow.concat(D.wide).forEach(function (f) { byId[f.id] = f; });
  var el = form.elements;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var out = function (k) { return form.querySelector('[data-o="' + k + '"]'); };
  var num = function (n, d) { var v = parseFloat(el[n].value); return isFinite(v) && v >= 0 ? v : (d || 0); };
  var radio = function (n) { var r = form.querySelector('input[name="' + n + '"]:checked'); return r ? r.value : ''; };
  var setRadio = function (n, v) { $$('input[name="' + n + '"]', form).forEach(function (r) { r.checked = r.value === v; }); };
  var fmt = function (n) { return Math.round(n).toLocaleString('en-IN'); };
  var inr = function (n) { return '₹' + fmt(n); };
  var dec = function (n, d) { return n.toLocaleString('en-IN', { maximumFractionDigits: d }); };
  var from = 'qty', last = {};

  /* ---------- language ---------- */
  var NAMES = {};
  $$('.cx-langs [data-lang]').forEach(function (b) { NAMES[b.getAttribute('data-lang')] = b.textContent; });
  var lang = 'en';
  function t(k, v) {
    var s = (I18N[lang] && I18N[lang][k]) || (I18N.en && I18N.en[k]) || '';
    if (v) for (var a in v) s = s.split('{' + a + '}').join(v[a]);
    return s;
  }
  function setLang(l, chosen) {
    if (!I18N[l]) l = 'en';
    lang = l;
    document.documentElement.lang = l === 'en' ? 'en-IN' : l + '-IN';
    $$('[data-t]').forEach(function (x) { x.textContent = t(x.getAttribute('data-t')); });
    $('[data-langname]').textContent = NAMES[l] || 'English';
    $$('.cx-langs [data-lang]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-lang') === l); });
    if (chosen) try { localStorage.setItem('cx-lang', l); } catch (x) {}
    calc(); progress();
  }
  var STATE_LANG = { 'Karnataka': 'kn', 'Tamil Nadu': 'ta', 'Puducherry': 'ta', 'Kerala': 'ml', 'Andhra Pradesh': 'te', 'Telangana': 'te',
    'Maharashtra': 'mr', 'Goa': 'mr', 'Madhya Pradesh': 'hi', 'Uttar Pradesh': 'hi', 'Bihar': 'hi', 'Rajasthan': 'hi', 'Haryana': 'hi',
    'Delhi': 'hi', 'National Capital Territory of Delhi': 'hi', 'Jharkhand': 'hi', 'Chhattisgarh': 'hi', 'Uttarakhand': 'hi',
    'Himachal Pradesh': 'hi', 'Chandigarh': 'hi', 'Punjab': 'hi', 'Gujarat': 'hi' };
  function applyRegion(region, country) {
    if (country && country !== 'IN') return;
    if (region && !params.has('price')) { el.state.value = region; el.price.value = region === 'Tamil Nadu' ? 177 : 165; }   // the price follows the state, no screen for it
    var saved = null; try { saved = localStorage.getItem('cx-lang'); } catch (x) {}
    if (!saved && !params.has('lang') && STATE_LANG[region]) setLang(STATE_LANG[region]); else calc();
  }
  function detect() {
    var saved = null; try { saved = localStorage.getItem('cx-lang'); } catch (x) {}
    if (params.has('lang')) setLang(params.get('lang'));
    else if (saved) setLang(saved);
    else {   // until the location answers, the phone's own language is the best guess
      var nav = (navigator.languages || [navigator.language || '']).map(function (s) { return String(s).slice(0, 2); });
      for (var i = 0; i < nav.length; i++) if (I18N[nav[i]]) { setLang(nav[i]); break; }
    }
    var cached = null; try { cached = JSON.parse(sessionStorage.getItem('cx-geo') || 'null'); } catch (x) {}
    if (cached) return applyRegion(cached.r, cached.c);
    if (!window.fetch) return;
    var ctl = window.AbortController ? new AbortController() : null;
    if (ctl) setTimeout(function () { ctl.abort(); }, 3500);
    fetch('https://get.geojs.io/v1/ip/geo.json', ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.json(); }).then(function (g) {
      try { sessionStorage.setItem('cx-geo', JSON.stringify({ r: g.region, c: g.country_code })); } catch (x) {}
      applyRegion(g.region, g.country_code);
    }).catch(function () {});
  }

  /* ---------- amounts ---------- */
  var curUnit = 't', unit = function () { return curUnit; };   // ton is the default
  var qtyKg = function () { return num('qty') * (unit() === 't' ? 1000 : 100); };
  function amount(kgTotal) {   // "500 quintal" or "50 ton", in the unit the farmer chose
    var u = unit(), v = kgTotal / (u === 't' ? 1000 : 100);
    return dec(v, v < 10 ? 1 : 0) + ' ' + t(u === 't' ? 'tonW' : 'quintalW');
  }
  function setUnit(u) {
    var was = curUnit;
    curUnit = u; setRadio('unit', u);
    if (was !== u) el.qty.value = Math.max(1, Math.round(num('qty') * (u === 't' ? 0.1 : 10) * 10) / 10);
    el.qty.step = u === 't' ? 1 : 10;
    $$('[data-d]', el.qty.parentNode).forEach(function (b) { var d = u === 't' ? 1 : 10; b.setAttribute('data-d', b.getAttribute('data-d').charAt(0) === '-' ? -d : d); });
    $$('.cx-quick[data-unit]', form).forEach(function (x) { x.hidden = x.getAttribute('data-unit') !== u; });
  }

  /* ---------- showing the right parts ---------- */
  function showParts() {
    var mode = radio('mode');
    $$('[data-show]', form).forEach(function (x) { x.hidden = x.getAttribute('data-show') !== mode; });
    $$('[data-from]', form).forEach(function (x) { x.hidden = x.getAttribute('data-from') !== from; });
    var N = byId[radio('narrow')], W = byId[radio('wide')];
    out('filmname').textContent = N.w + ' mm ' + N.mic + ' µm + ' + W.w + ' mm ' + W.mic + ' µm';
    $$('[data-set]', form).forEach(function (x) { var kv = x.getAttribute('data-set').split(':'); x.classList.toggle('on', String(num(kv[0])) === kv[1]); });
  }

  /* ---------- maths ---------- */
  function calc() {
    showParts();
    var mode = radio('mode'), N = byId[radio('narrow')], W = byId[radio('wide')];
    var kg = parseFloat(radio('kg')) || 60, price = num('price', 165);
    var scale = Math.pow(kg / 60, 2 / 3), mN = N.m60 * scale, mW = W.m60 * scale;   // film per bale grows with the bale's surface
    var perBoxN = N.len * N.perBox / mN, perRollW = W.len / mW, kgBoxN = N.kgBox;
    var r = { mode: mode, N: N, W: W, kg: kg };
    if (mode === 'need') {
      var silage = from === 'qty' ? qtyKg() : num('bales') * kg;
      var bales = Math.max(1, from === 'qty' ? Math.ceil(silage / kg) : Math.ceil(num('bales')));
      var boxes = Math.ceil(bales / perBoxN), rolls = Math.ceil(bales / perRollW);
      var cost = (boxes * kgBoxN + rolls * W.kgBox) * price * 1.18;   // tax included in the total, never shown separately
      out('cost').textContent = inr(cost);
      out('per').textContent = (unit() === 't' ? t('perT', { x: fmt(cost / (silage / 1000)) }) : t('perQ', { x: fmt(cost / (silage / 100)) })) + '  ·  ' + t('perBale', { x: fmt(cost / bales) });
      out('boxes').textContent = fmt(boxes);
      out('boxesL').textContent = t(boxes === 1 ? 'boxes1' : 'boxesN', { w: N.w });
      out('rolls').textContent = fmt(rolls);
      out('rollsL').textContent = t(rolls === 1 ? 'rolls1' : 'rollsN', { w: W.w });
      out('needline').textContent = from === 'qty'
        ? t('qtyLine', { q: amount(silage), b: fmt(bales), kg: fmt(kg) })
        : t('balesLine', { b: fmt(bales), kg: fmt(kg), q: amount(silage) });
      out('qtyhint').textContent = t('qtyLine', { q: amount(qtyKg()), b: fmt(Math.ceil(qtyKg() / kg)), kg: fmt(kg) });
      r.silage = silage; r.bales = bales; r.boxes = boxes; r.rolls = rolls; r.cost = cost;
    } else {
      var hb = num('hboxes'), hr = num('hrolls');
      var bn = Math.floor(hb * perBoxN), bw = Math.floor(hr * perRollW), b = Math.min(bn, bw), line;
      out('hbales').textContent = fmt(b);
      out('hqty').textContent = t('haveQty', { q: amount(b * kg) });
      out('hn').textContent = fmt(bn); out('hnL').textContent = t('fromW', { w: N.w });
      out('hw').textContent = fmt(bw); out('hwL').textContent = t('fromW', { w: W.w });
      if (!hb || !hr) line = t('needBoth');
      else if (bn < bw) { r.addBoxes = Math.ceil((bw - bn) / perBoxN); line = t(r.addBoxes === 1 ? 'runsBox1' : 'runsBox', { w: N.w, w2: W.w, n: fmt(r.addBoxes) }); }
      else if (bw < bn) { r.addRolls = Math.ceil((bn - bw) / perRollW); line = t(r.addRolls === 1 ? 'runsRoll1' : 'runsRoll', { w: W.w, w2: N.w, n: fmt(r.addRolls) }); }
      else line = t('matched');
      out('haveline').textContent = line;
      r.bales = b; r.hb = hb; r.hr = hr; r.line = line;
    }
    // the order goes to our sales team, so it is always in English
    var label = function (f) { return f.w + ' mm ' + f.mic + ' micron ' + f.colour.toLowerCase(); };
    var pl = function (n, one, many) { return fmt(n) + ' ' + (n === 1 ? one : many); };
    var st = el.state.value ? ' State: ' + el.state.value + '.' : '', order;
    var qEn = function (k) { var u = unit(), v = k / (u === 't' ? 1000 : 100); return dec(v, v < 10 ? 1 : 0) + (u === 't' ? ' ton' : ' quintal'); };
    if (mode === 'need') order = 'Hi, I want to order REINLAND silage film: ' + pl(r.boxes, 'box', 'boxes') + ' of ' + label(N) + ' and ' +
      pl(r.rolls, 'roll', 'rolls') + ' of ' + label(W) + ', for about ' + qEn(r.silage) + ' of silage (' + fmt(r.bales) + ' bales of ' + fmt(kg) + ' kg).' + st;
    else order = 'Hi, I have ' + pl(r.hb, 'box', 'boxes') + ' of ' + label(N) + ' and ' + pl(r.hr, 'roll', 'rolls') + ' of ' + label(W) + '.' +
      (r.addBoxes ? ' I want to order ' + pl(r.addBoxes, 'more box', 'more boxes') + ' of ' + label(N) + '.' : r.addRolls ? ' I want to order ' + pl(r.addRolls, 'more roll', 'more rolls') + ' of ' + label(W) + '.' : ' I want to order more REINLAND silage film.') + st;
    out('order').href = 'https://wa.me/' + D.wa + '?text=' + encodeURIComponent(order);
    last = r;
    chips(r);
  }
  /* the answers so far, each one a button back to its screen */
  function chips(r) {
    var c = [], N = r.N, W = r.W;
    if (r.mode === 'need') c.push(['qty', from === 'qty' ? amount(r.silage) : fmt(r.bales) + ' ' + t('balesW')]);
    else { c.push(['hboxes', fmt(r.hb) + ' × ' + N.w + ' mm']); c.push(['hrolls', fmt(r.hr) + ' × ' + W.w + ' mm']); }
    c.push(['kg', fmt(r.kg) + ' kg']);
    var box = out('chips'); box.innerHTML = '';
    c.forEach(function (x) { var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-go', x[0]); b.textContent = x[1]; box.appendChild(b); });
  }

  /* ---------- the answer as a picture, with our name on it ---------- */
  var pics = {};
  function pic(src) {
    if (!pics[src]) pics[src] = new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = src; });
    return pics[src];
  }
  function wrap(c, text, x, y, maxW, lh, maxLines) {
    var words = String(text).split(' '), line = '', n = 0;
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (c.measureText(test).width > maxW && line) { c.fillText(line, x, y); y += lh; line = words[i]; if (++n >= (maxLines || 9) - 1) { line = words.slice(i).join(' '); break; } }
      else line = test;
    }
    c.fillText(line, x, y);
    return y + lh;
  }
  function rr(c, x, y, w, h, r, fill) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); c.fillStyle = fill; c.fill(); }
  function fit(c, img, cx, top, maxW, maxH) { if (!img) return; var k = Math.min(maxW / img.width, maxH / img.height), w = img.width * k, h = img.height * k; c.drawImage(img, cx - w / 2, top + (maxH - h), w, h); }
  function drawPicture() {
    var IMG = '/assets/img/calc/', r = last;
    return Promise.all([pic('/assets/img/aarya-logo.png'), pic(IMG + 'box.svg'), pic(IMG + 'roll500.svg'), pic(IMG + 'bale.svg'),
      document.fonts && document.fonts.load ? document.fonts.load('800 40px Montserrat').catch(function () {}) : 0]).then(function (im) {
      var W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      var c = cv.getContext('2d'), F = function (w, s) { return w + ' ' + s + 'px Montserrat, "Noto Sans", system-ui, sans-serif'; };
      var NAVY = '#132A40', INK = '#3A4A5C', MUTED = '#7A8796', BLUE = '#5468E8';
      c.fillStyle = '#EEF1F8'; c.fillRect(0, 0, W, H);
      rr(c, 40, 40, W - 80, H - 80, 44, '#fff');
      // header: our logo and name
      if (im[0]) c.drawImage(im[0], 96, 92, 88, 88);
      c.textBaseline = 'alphabetic'; c.fillStyle = NAVY; c.font = F(800, 44); c.fillText('Aarya Plastopet', 204, 136);
      c.fillStyle = MUTED; c.font = F(700, 26); c.fillText('REINLAND SILAGE FILM', 206, 176);
      c.fillStyle = '#E4E8F0'; c.fillRect(96, 222, W - 192, 3);
      var y = 300;
      if (r.mode === 'need') {
        c.fillStyle = NAVY; c.font = F(800, 54); y = wrap(c, t('youNeed'), 96, y, W - 192, 64, 2);
        c.fillStyle = INK; c.font = F(600, 32); y = wrap(c, out('needline').textContent, 96, y + 4, W - 192, 44, 2);
        var ty = y + 16, tw = 410, th = 400;
        [[96, im[1], r.boxes, out('boxesL').textContent, t('inBox2')], [W - 96 - tw, im[2], r.rolls, out('rollsL').textContent, '']].forEach(function (s) {
          rr(c, s[0], ty, tw, th, 32, '#F4F6FA');
          fit(c, s[1], s[0] + tw / 2, ty + 26, 230, 150);
          c.textAlign = 'center'; c.fillStyle = NAVY; c.font = F(800, 112); c.fillText(fmt(s[2]), s[0] + tw / 2, ty + 290);
          c.fillStyle = INK; c.font = F(700, 30); var yy = wrap(c, s[3], s[0] + tw / 2, ty + 338, tw - 40, 36, 2);
          if (s[4]) { c.fillStyle = MUTED; c.font = F(600, 24); c.fillText(s[4], s[0] + tw / 2, Math.min(yy + 2, ty + th - 18)); }
          c.textAlign = 'left';
        });
        c.fillStyle = '#B4BDCB'; c.font = F(800, 56); c.textAlign = 'center'; c.fillText('+', W / 2, ty + th / 2 + 20); c.textAlign = 'left';
        y = ty + th + 32;
        rr(c, 96, y, W - 192, 214, 32, '#EEF1FE');
        c.fillStyle = MUTED; c.font = F(700, 28); c.fillText(t('resTotal'), 136, y + 58);
        c.fillStyle = NAVY; c.font = F(800, 84); c.fillText(inr(r.cost), 136, y + 138);
        c.fillStyle = BLUE; c.font = F(700, 28); c.fillText(out('per').textContent, 136, y + 182);
        y += 214 + 40;
      } else {
        c.fillStyle = NAVY; c.font = F(800, 54); y = wrap(c, t('haveK'), 96, y, W - 192, 64, 2);
        fit(c, im[3], 96 + 140, y, 280, 230);
        c.fillStyle = NAVY; c.font = F(800, 150); c.fillText(fmt(r.bales), 420, y + 170);
        var bw = c.measureText(fmt(r.bales)).width; c.fillStyle = INK; c.font = F(700, 40); c.fillText(t('balesW'), 436 + bw, y + 170);
        c.fillStyle = BLUE; c.font = F(700, 32); wrap(c, out('hqty').textContent, 420, y + 224, W - 516, 40, 2);
        y += 300;
        c.fillStyle = INK; c.font = F(600, 32);
        y = wrap(c, fmt(num('hboxes')) + ' × ' + r.N.w + ' mm  +  ' + fmt(num('hrolls')) + ' × ' + r.W.w + ' mm  ·  ' + fmt(r.kg) + ' kg', 96, y + 20, W - 192, 44, 2);
        c.fillStyle = INK; c.font = F(600, 30); y = wrap(c, r.line, 96, y + 16, W - 192, 42, 3) + 30;
      }
      // approximate note
      c.fillStyle = MUTED; c.font = F(600, 27); y = wrap(c, 'ⓘ ' + t('approx'), 96, Math.max(y, 1090), W - 192, 38, 3);
      // footer: how to reach us
      c.fillStyle = '#E4E8F0'; c.fillRect(96, H - 176, W - 192, 3);
      c.fillStyle = '#1FA855'; c.font = F(800, 32); c.fillText('WhatsApp +91 74836 43028', 96, H - 104);
      c.fillStyle = BLUE; c.textAlign = 'right'; c.fillText('aaryaplastopet.com', W - 96, H - 104); c.textAlign = 'left';
      return cv;
    });
  }
  /* Phone: many phone browsers (above all the ones inside WhatsApp, Instagram and Facebook) quietly block a direct
     download, so on a touch screen the picture opens on top of the page instead: a Share/Save button where the
     phone allows it, and "press and hold" to save, which works everywhere. */
  function touch() { return window.matchMedia && matchMedia('(pointer: coarse)').matches; }
  var photo = null;
  function closePhoto() { if (photo) { photo.hidden = true; document.documentElement.classList.remove('cx-photo-open'); } }
  function showPhoto(cv, blob, name) {
    if (!photo) {
      photo = document.createElement('div'); photo.className = 'cx-photo'; photo.setAttribute('role', 'dialog'); photo.setAttribute('aria-modal', 'true');
      photo.innerHTML = '<div class="cx-photo-in"><button type="button" class="cx-photo-x"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>' +
        '<img alt=""><button type="button" class="cx-photo-share"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13V3M6 6.5 10 2.5l4 4M4 11v5.5h12V11"/></svg><span></span></button><p class="cx-photo-hint"></p></div>';
      document.body.appendChild(photo);
      photo.addEventListener('click', function (e) { if (e.target === photo || e.target.closest('.cx-photo-x')) closePhoto(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePhoto(); });
    }
    var file = null;
    try { file = new File([blob], name, { type: 'image/png' }); } catch (x) {}
    var canShare = !!(file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] }));
    var img = $('img', photo), sh = $('.cx-photo-share', photo);
    img.src = cv.toDataURL('image/png');   // a data address, not a blob one: in-app browsers can save it on press and hold
    img.alt = 'Aarya Plastopet · REINLAND silage film';
    photo.setAttribute('aria-label', t('download'));
    $('.cx-photo-x', photo).setAttribute('aria-label', t('close'));
    $('span', sh).textContent = t('shareSave');
    $('.cx-photo-hint', photo).textContent = t('holdSave');
    sh.hidden = !canShare;
    sh.onclick = function () { navigator.share({ files: [file], title: 'Aarya Plastopet' }).catch(function () {}); };
    photo.hidden = false; document.documentElement.classList.add('cx-photo-open');
    try { (canShare ? sh : $('.cx-photo-x', photo)).focus({ preventScroll: true }); } catch (x) {}
  }
  function download(btn) {
    btn.disabled = true;
    drawPicture().then(function (cv) {
      var name = 'aarya-silage-film-' + (last.mode === 'need' ? (from === 'qty' ? amount(last.silage).replace(/[^0-9a-z.]+/gi, '-') : last.bales + '-bales') : last.bales + '-bales') + '.png';
      name = name.replace(/-+/g, '-').replace(/-\.png$/, '.png');
      cv.toBlob(function (blob) {
        if (touch()) { showPhoto(cv, blob, name); btn.disabled = false; return; }
        var a = document.createElement('a'), url = URL.createObjectURL(blob);
        a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        btn.disabled = false;
      }, 'image/png');
    }).catch(function () { btn.disabled = false; });
  }

  /* ---------- screens ---------- */
  var FLOW = { need: ['mode', 'qty', 'kg', 'result'], have: ['mode', 'hboxes', 'hrolls', 'kg', 'result'] };
  var screens = {}, cur = 'mode', card = form, bar = $('.cx-prog', form), back = $('.cx-back', form);
  $$('.cx-scr', form).forEach(function (s) { screens[s.getAttribute('data-s')] = s; });
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function flow() { return FLOW[radio('mode')] || FLOW.need; }
  function progress() {
    var f = flow(), i = Math.max(0, f.indexOf(cur)), pc = Math.round(i / (f.length - 1) * 100);
    bar.firstChild.style.width = pc + '%'; bar.setAttribute('aria-valuenow', pc);
    bar.setAttribute('aria-label', t('stepOf', { n: i + 1, m: f.length }));
    back.hidden = i === 0;
  }
  function show(name, dir, push) {
    if (!screens[name] || name === cur && dir) return;
    $$('.cx-scr', form).forEach(function (s) { s.classList.remove('on', 'fwd', 'bwd'); });
    var s = screens[name];
    s.classList.add('on'); if (dir && !still) s.classList.add(dir === 'back' ? 'bwd' : 'fwd');
    cur = name; if (name === 'result' || name === 'mode') editing = false;
    form.setAttribute('data-at', name);
    progress();
    if (push && history.pushState) try { history.pushState({ cx: name, mode: radio('mode') }, ''); depth = name === 'mode' ? 0 : depth + 1; } catch (x) {}
    sheet(name !== 'mode');
    if (dir && card.classList.contains('cx-up')) {
      card.scrollTop = 0;
      var h0 = $$('h2[tabindex]', s).filter(function (x) { return x.offsetParent; })[0];
      if (h0) try { h0.focus({ preventScroll: true }); } catch (x) {}
    } else if (dir) {
      var h = $$('h2[tabindex]', s).filter(function (x) { return x.offsetParent; })[0];
      if (h) try { h.focus({ preventScroll: true }); } catch (x) {}   // focus first: focusing after would stop the smooth scroll
      var top = card.getBoundingClientRect().top, hdr = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hdr')) || 64;
      if (innerWidth < 640 ? Math.abs(top - hdr) > 4 : top < 0 || top > innerHeight * 0.5)   // on a phone the card always fills the screen under the header
        window.scrollTo({ top: scrollY + top - (innerWidth < 640 ? hdr : hdr + 12), behavior: still ? 'auto' : 'smooth' });
    }
  }
  /* ---------- phone: the steps open in a sheet that slides up from the bottom ---------- */
  var dim = null, hold = null, depth = 0;   // depth: steps pushed since the first screen
  function closeSheet() { if (depth > 0 && history.go) history.go(-depth); else show('mode', 'back', true); }
  function phone() { return innerWidth < 640; }
  function sheet(on) {
    var open = card.classList.contains('cx-up');
    if (on && phone() && !open) {
      hold = document.createElement('div'); hold.className = 'cx-hold';
      hold.style.setProperty('--cx-h', card.offsetHeight + 'px');
      card.parentNode.insertBefore(hold, card);
      dim = document.createElement('div'); dim.className = 'cx-dim';
      dim.addEventListener('click', closeSheet);
      document.body.appendChild(dim);
      card.classList.remove('cx-out'); card.classList.add('cx-up');
      document.documentElement.classList.add('cx-lock');
    } else if ((!on || !phone()) && open) {
      var c = card, d = dim, hd = hold; dim = hold = null;
      document.documentElement.classList.remove('cx-lock');
      function done() { c.classList.remove('cx-up', 'cx-out'); c.style.transform = ''; if (d) d.remove(); if (hd) hd.remove(); }
      if (still || !phone()) done();
      else { c.classList.add('cx-out'); if (d) d.classList.add('cx-out'); setTimeout(done, 240); }
    }
  }
  window.addEventListener('resize', function () { sheet(cur !== 'mode'); });
  (function () {   // drag the grip down to close
    var grip = $('.cx-grip', form), y0 = null, dy = 0;
    if (!grip) return;
    grip.addEventListener('touchstart', function (e) { y0 = e.touches[0].clientY; dy = 0; card.style.transition = 'none'; }, { passive: true });
    grip.addEventListener('touchmove', function (e) { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); card.style.transform = 'translateY(' + dy + 'px)'; }, { passive: true });
    grip.addEventListener('touchend', function () {
      if (y0 === null) return; y0 = null; card.style.transition = '';
      if (dy > 90) { card.style.transform = ''; closeSheet(); } else card.style.transform = '';
    });
  })();
  var editing = false;   // came from a chip on the answer: Next goes straight back to the answer
  function next() { var f = flow(), i = f.indexOf(cur); if (i < f.length - 1) { calc(); show(editing ? 'result' : f[i + 1], 'fwd', true); } }
  function prev() { var f = flow(), i = f.indexOf(cur); editing = false; if (i > 0) show(f[i - 1], 'back', true); }
  window.addEventListener('popstate', function (e) {
    var st = e.state || {};
    if (st.mode) setRadio('mode', st.mode);
    editing = false; depth = Math.max(0, depth - 1); if (!st.cx || st.cx === 'mode') depth = 0; show(st.cx || 'mode', 'back', false);
  });

  /* ---------- a link with answers opens on the answer ---------- */
  var params = new URLSearchParams(location.search);
  params.forEach(function (v, k) {
    var f = el[k];
    if (!f || k === 'unit') return;
    if (f.length !== undefined && !f.tagName) setRadio(k, v); else f.value = v;
  });
  if (params.get('unit') === 'q') { var q0 = el.qty.value; setUnit('q'); el.qty.value = q0; }
  if (params.has('bales') && !params.has('qty')) from = 'bales';
  var shared = params.has('mode');

  /* ---------- events ---------- */
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); next(); } });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || !form.contains(b)) return;
    var nav = b.getAttribute('data-nav');
    if (nav === 'next') next();
    else if (nav === 'back') prev();
    else if (nav === 'again') show('mode', 'back', true);
    else if (b.getAttribute('data-mode')) { setRadio('mode', b.getAttribute('data-mode')); calc(); next(); }
    else if (b.getAttribute('data-go')) { show(b.getAttribute('data-go'), 'back', true); editing = true; }
    else if (b.getAttribute('data-open')) {
      var dr = form.querySelector('[data-drawer="' + b.getAttribute('data-open') + '"]');
      dr.hidden = !dr.hidden; b.setAttribute('aria-expanded', String(!dr.hidden));
    }
    else if (b.getAttribute('data-d')) {
      var inp = b.parentNode.querySelector('input'), d = parseFloat(b.getAttribute('data-d')), mn = parseFloat(inp.min) || 0;
      inp.value = Math.max(mn, Math.round(((parseFloat(inp.value) || 0) + d) * 10) / 10);
      calc();
    } else if (b.getAttribute('data-set')) {
      var kv = b.getAttribute('data-set').split(':'); el[kv[0]].value = kv[1]; calc();
    } else if (b.getAttribute('data-use')) {
      from = b.getAttribute('data-use'); calc();
      var f = form.querySelector('[data-from="' + from + '"] input[type=number]'); if (f) try { f.focus({ preventScroll: true }); } catch (x) {}
    } else if (b.getAttribute('data-act') === 'download') download(b);
  });
  form.addEventListener('change', function (e) {
    if (e.target.name === 'unit') setUnit(e.target.value);
    calc();
  });
  form.addEventListener('input', calc);
  $$('.cx-langs [data-lang]').forEach(function (b) {
    b.addEventListener('click', function () { setLang(b.getAttribute('data-lang'), true); var d = b.closest('details'); if (d) d.open = false; });
  });
  document.addEventListener('click', function (e) { var d = $('.cx-lang'); if (d && d.open && !d.contains(e.target)) d.open = false; });

  calc();
  detect();
  if (history.replaceState) try { history.replaceState({ cx: shared ? 'result' : 'mode', mode: radio('mode') }, ''); } catch (x) {}
  show(shared ? 'result' : 'mode');
})();
