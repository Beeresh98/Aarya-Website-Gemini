// State silage pages. Loaded in <head>: the arrival flag must be set before the first paint.
(function () {
  // Arriving from the India map: play the zoom-in on the state map (see state.css .st-arrive)
  try {
    if (sessionStorage.getItem('st-arrive')) {
      sessionStorage.removeItem('st-arrive');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.classList.add('st-arrive');
    }
  } catch (e) {}

  // Bale calculator. Figures come from data attributes set by the page.
  function calc() {
    document.querySelectorAll('[data-calc]').forEach(function (box) {
      var d = box.dataset, input = box.querySelector('input[type=range]');
      if (!input) return;
      var film = +d.film, kg = +d.kg, b250 = +d.b250, b500 = +d.b500, cost = +d.cost;
      var out = function (k) { return box.querySelector('[data-out="' + k + '"]'); };
      var num = function (x, dp) { return (+x.toFixed(dp)).toLocaleString('en-IN'); };
      if (d.mode === 'bag') {
        var bagKg = +d.bagkg, pack = +d.pack, bagPrice = +d.price;
        var bagUpdate = function () {
          var t = +input.value, bags = Math.ceil(t * 1000 / bagKg), packs = Math.ceil(bags / pack);
          out('tons').textContent = t + (t === 1 ? ' ton' : ' tons');
          out('bags').textContent = bags.toLocaleString('en-IN') + ' bags';
          out('packs').textContent = packs + (packs === 1 ? ' packet' : ' packets');
          out('cost').textContent = '₹' + (packs * pack * bagPrice).toLocaleString('en-IN');
          input.style.setProperty('--fill', ((t - input.min) / (input.max - input.min) * 100) + '%');
        };
        input.addEventListener('input', bagUpdate);
        bagUpdate();
        return;
      }
      function update() {
        var b = +input.value;
        out('bales').textContent = b.toLocaleString('en-IN') + ' bales';
        out('silage').textContent = num(b * kg / 1000, 1) + ' tons';
        out('film').textContent = num(b * film, 0) + ' kg';
        out('rolls').textContent = Math.ceil(b / b250) + ' + ' + Math.ceil(b / b500);
        var c = out('cost');
        if (c && cost) c.textContent = '₹' + Math.round(b * cost).toLocaleString('en-IN');
        input.style.setProperty('--fill', ((b - input.min) / (input.max - input.min) * 100) + '%');
      }
      input.addEventListener('input', update);
      update();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', calc); else calc();
})();
