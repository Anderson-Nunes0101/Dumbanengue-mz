/* Dumbanengue-mz — comportamento responsivo partilhado (menu móvel, tabelas, alturas) */
(function () {
  'use strict';

  var LG = 992;

  function navEl() {
    return document.querySelector('.site-navbar, .admin-topbar');
  }

  function setNavHeight() {
    var n = navEl();
    if (n) document.documentElement.style.setProperty('--nav-h', n.offsetHeight + 'px');
  }

  /* ---------- Menu móvel (hamburger) ---------- */
  function buildDrawer() {
    var nav = document.querySelector('.site-navbar');
    if (!nav || nav.querySelector('.nav-burger')) return;
    var row = nav.querySelector('.container') || nav;

    var burger = document.createElement('button');
    burger.type = 'button';
    burger.className = 'nav-burger';
    burger.setAttribute('aria-label', 'Abrir menu');
    burger.setAttribute('aria-expanded', 'false');
    burger.innerHTML = '<i class="bi bi-list"></i>';
    row.appendChild(burger);

    var drawer = document.createElement('div');
    drawer.className = 'mobile-drawer';
    drawer.setAttribute('role', 'menu');
    nav.appendChild(drawer);

    function fill() {
      var seen = {};
      var html = '';
      function add(href, icon, text, active) {
        var key = href + '|' + text;
        if (seen[key]) return;
        seen[key] = 1;
        html += '<a role="menuitem" href="' + href + '"' + (active ? ' class="active"' : '') + '>' +
          (icon ? '<i class="bi ' + icon + '"></i>' : '') + text + '</a>';
      }
      var icons = { 'index.html': 'bi-shop', 'loja.html': 'bi-shop-window', 'rastreio.html': 'bi-geo-alt', 'carrinho.html': 'bi-cart3', 'dashboard.html': 'bi-speedometer2', 'login.html': 'bi-box-arrow-in-right', 'cadastro.html': 'bi-person-plus' };
      function iconFor(href) {
        var h = href.split('?')[0];
        if (href.indexOf('modo=frete') > -1) return 'bi-truck';
        return icons[h] || 'bi-chevron-right';
      }

      nav.querySelectorAll('.site-nav-links a').forEach(function (a) {
        var href = a.getAttribute('href');
        add(href, iconFor(href), a.textContent.trim(), a.classList.contains('active'));
      });
      add('carrinho.html', 'bi-cart3', 'Carrinho');

      var extra = '';
      var before = html;
      html = '';
      row.querySelectorAll('#navAuth a, .btn[href]').forEach(function (a) {
        if (a.closest('.mobile-drawer') || a.classList.contains('navbar-brand')) return;
        var href = a.getAttribute('href');
        if (!href || href.charAt(0) === '#') return;
        var label = (a.getAttribute('title') || a.textContent || '').replace(/\s+/g, ' ').trim();
        if (!label || /^\d+$/.test(label)) {
          label = href.indexOf('carrinho') > -1 ? 'Carrinho' : label;
        }
        if (!label) return;
        if (href.indexOf('carrinho') > -1) return;
        var isDownload = a.hasAttribute('download');
        add(href, isDownload ? 'bi-android2' : iconFor(href), label.replace(/\s*\d+$/, ''));
      });
      extra = html;
      drawer.innerHTML = before + (extra ? '<div class="drawer-sep">Conta</div>' + extra : '');
    }

    function close() {
      drawer.classList.remove('open');
      burger.setAttribute('aria-expanded', 'false');
      burger.innerHTML = '<i class="bi bi-list"></i>';
    }
    function open() {
      fill();
      setNavHeight();
      drawer.classList.add('open');
      burger.setAttribute('aria-expanded', 'true');
      burger.innerHTML = '<i class="bi bi-x-lg"></i>';
    }

    burger.addEventListener('click', function (e) {
      e.stopPropagation();
      drawer.classList.contains('open') ? close() : open();
    });
    drawer.addEventListener('click', function (e) {
      if (e.target.closest('a')) close();
    });
    document.addEventListener('click', function (e) {
      if (!nav.contains(e.target)) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') close();
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth >= LG) close();
    });
  }

  /* ---------- Tabelas sempre com scroll horizontal ---------- */
  function wrapTables(root) {
    (root || document).querySelectorAll('table').forEach(function (t) {
      if (t.closest('.table-responsive') || t.dataset.noWrap) return;
      var w = document.createElement('div');
      w.className = 'table-responsive';
      t.parentNode.insertBefore(w, t);
      w.appendChild(t);
    });
  }

  /* ---------- Tabs laterais: mantém o separador ativo visível ---------- */
  function keepActiveTabVisible() {
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('.admin-nav-btn, .dash-nav-btn');
      if (!btn || window.innerWidth >= LG) return;
      setTimeout(function () {
        try { btn.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } catch (_) {}
      }, 30);
    });
  }

  function loadAssistant() {
    var path = (window.location.pathname || '').toLowerCase();
    if (path.indexOf('admin.html') !== -1 || /\/admin(\/|$)/.test(path)) return;
    if (document.getElementById('dmbAssistantScript')) return;
    var s = document.createElement('script');
    s.id = 'dmbAssistantScript';
    s.src = 'js/assistant.js';
    s.defer = true;
    document.body.appendChild(s);
  }

  function init() {
    setNavHeight();
    buildDrawer();
    wrapTables();
    keepActiveTabVisible();
    loadAssistant();

    var pending = false;
    new MutationObserver(function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        wrapTables();
      });
    }).observe(document.body, { childList: true, subtree: true });

    window.addEventListener('resize', setNavHeight);
    window.addEventListener('orientationchange', function () { setTimeout(setNavHeight, 250); });
    if (window.ResizeObserver && navEl()) new ResizeObserver(setNavHeight).observe(navEl());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
