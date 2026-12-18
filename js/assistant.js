/* Dumbanengue-mz — Assistente Virtual Flutuante (responsivo, sem acesso ao painel admin) */
(function () {
  'use strict';

  var currentPath = (window.location.pathname || '').toLowerCase();
  if (currentPath.indexOf('admin.html') !== -1 || /\/admin(\/|$)/.test(currentPath)) {
    return;
  }

  if (document.getElementById('dmbAssistantRoot')) return;

  var STORAGE_KEY = 'dmb_assistant_state_v1';
  var ALLOWED_PAGES = {
    'index.html': true,
    'loja.html': true,
    'carrinho.html': true,
    'rastreio.html': true,
    'dashboard.html': true,
    'login.html': true,
    'cadastro.html': true,
    'funcionario.html': true,
    'downloads/Dumbanengue-mz.apk': true
  };

  var QUICK_PROMPTS = [
    'Como funcionam as taxas e o frete?',
    'Aceder às lojas',
    'Como pedir um frete?',
    'Como começar a vender?'
  ];

  var DEFAULT_WELCOME =
    'Olá! Sou o assistente virtual do **Dumbanengue-mz**. Posso tirar dúvidas sobre compras, serviços, lojas, taxas, fretes e rastreio — e ajudar-te a navegar pelo site. Em que posso ajudar?';

  var state = loadState();
  var sending = false;
  var pendingNavTimer = null;

  function loadState() {
    try {
      var raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.messages)) {
          var migrated = parsed.messages.slice(-24).map(function (m) {
            if (m && m.role === 'assistant' && typeof m.content === 'string') {
              return Object.assign({}, m, {
                content: m.content.replace(' (exceto no painel administrativo)', '')
              });
            }
            return m;
          });
          return {
            open: Boolean(parsed.open),
            messages: migrated
          };
        }
      }
    } catch (_) { /* ignore */ }
    return {
      open: false,
      messages: [
        { role: 'assistant', content: DEFAULT_WELCOME, actions: [] }
      ]
    };
  }

  function saveState() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        open: state.open,
        messages: state.messages.slice(-24)
      }));
    } catch (_) { /* ignore */ }
  }

  function isSafeInternalUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return false;
    var u = rawUrl.trim();
    if (!u || u.length > 200) return false;
    if (/admin/i.test(u)) return false;
    if (/^(javascript|data|vbscript|http|https):/i.test(u)) return false;
    if (u.indexOf('//') === 0 || u.indexOf('..') !== -1 || u.indexOf('\\') !== -1) return false;
    var base = u.split('?')[0].split('#')[0];
    if (base.charAt(0) === '/') base = base.slice(1);
    return Boolean(ALLOWED_PAGES[base]);
  }

  function getCurrentPageLabel() {
    var base = (window.location.pathname || '/index.html').split('/').pop() || 'index.html';
    return base + (window.location.search || '');
  }

  function isSameDestination(targetUrl) {
    try {
      var cur = new URL(window.location.href);
      var dst = new URL(targetUrl, window.location.origin + '/');
      return cur.pathname === dst.pathname && cur.search === dst.search;
    } catch (_) {
      return false;
    }
  }

  function executeNavigation(url, isDownload) {
    if (!isSafeInternalUrl(url)) return;
    cancelPendingNav();

    if (isDownload) {
      var a = document.createElement('a');
      a.href = url;
      a.setAttribute('download', '');
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }

    // Fast in-page tab switch on dashboard.html
    try {
      var curBase = (window.location.pathname || '').split('/').pop() || 'index.html';
      var dstUrl = new URL(url, window.location.origin + '/');
      var dstBase = dstUrl.pathname.split('/').pop() || 'index.html';
      if (curBase === 'dashboard.html' && dstBase === 'dashboard.html') {
        var tab = dstUrl.searchParams.get('tab');
        if (tab) {
          var tabBtn = document.querySelector('.dash-nav-btn[data-tab="' + CSS.escape(tab) + '"]');
          if (tabBtn) {
            tabBtn.click();
            if (window.innerWidth < 640) setOpen(false);
            return;
          }
        }
      }
      if (curBase === 'rastreio.html' && dstBase === 'rastreio.html') {
        var modo = dstUrl.searchParams.get('modo');
        if (modo === 'frete') {
          var modeBtn = document.querySelector('#modeTabs .segmented-btn[data-mode="frete"]');
          if (modeBtn) {
            modeBtn.click();
            if (window.innerWidth < 640) setOpen(false);
            return;
          }
        }
      }
    } catch (_) { /* fallback to full navigation */ }

    saveState();
    window.location.href = url;
  }

  function cancelPendingNav() {
    if (pendingNavTimer) {
      clearTimeout(pendingNavTimer);
      pendingNavTimer = null;
    }
    var banner = document.getElementById('dmbNavBanner');
    if (banner) banner.remove();
  }

  function scheduleAutoNavigation(action) {
    if (!action || !action.autoNavigate || !isSafeInternalUrl(action.url)) return;
    if (!action.download && isSameDestination(action.url)) return;
    cancelPendingNav();

    var banner = document.createElement('div');
    banner.id = 'dmbNavBanner';
    banner.className = 'dmb-asst-nav-banner';

    var textSpan = document.createElement('span');
    textSpan.textContent = 'A abrir ' + String(action.label || action.url) + '...';

    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dmb-asst-nav-cancel';
    cancelBtn.textContent = 'Cancelar';
    cancelBtn.addEventListener('click', cancelPendingNav);

    banner.appendChild(textSpan);
    banner.appendChild(cancelBtn);

    var footer = panel.querySelector('.dmb-asst-footer');
    panel.insertBefore(banner, footer);

    pendingNavTimer = setTimeout(function () {
      executeNavigation(action.url, Boolean(action.download));
    }, 1100);
  }

  // Safe inline text renderer (no raw innerHTML injection)
  function appendFormattedInline(parent, text) {
    var str = String(text || '');
    var pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    var lastIndex = 0;
    var match;
    while ((match = pattern.exec(str)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(str.slice(lastIndex, match.index)));
      }
      var token = match[0];
      if (token.slice(0, 2) === '**' && token.slice(-2) === '**') {
        var strong = document.createElement('strong');
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      } else if (token.charAt(0) === '`' && token.charAt(token.length - 1) === '`') {
        var code = document.createElement('code');
        code.className = 'dmb-asst-code';
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      } else {
        parent.appendChild(document.createTextNode(token));
      }
      lastIndex = pattern.lastIndex;
    }
    if (lastIndex < str.length) {
      parent.appendChild(document.createTextNode(str.slice(lastIndex)));
    }
  }

  function renderSafeMessageContent(container, rawText) {
    var lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    var listEl = null;

    function flushList() {
      if (listEl) {
        container.appendChild(listEl);
        listEl = null;
      }
    }

    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) {
        flushList();
        return;
      }
      var headingMatch = /^#{1,4}\s+(.*)$/.exec(trimmed);
      var bulletMatch = /^[-*•]\s+(.*)$/.exec(trimmed);
      var numMatch = /^\d+\.\s+(.*)$/.exec(trimmed);
      if (headingMatch) {
        flushList();
        var h = document.createElement('p');
        h.className = 'dmb-asst-p fw-semibold';
        appendFormattedInline(h, headingMatch[1]);
        container.appendChild(h);
      } else if (bulletMatch || numMatch) {
        if (!listEl) {
          listEl = document.createElement(numMatch ? 'ol' : 'ul');
          listEl.className = 'dmb-asst-list';
        }
        var li = document.createElement('li');
        appendFormattedInline(li, (bulletMatch ? bulletMatch[1] : numMatch[1]));
        listEl.appendChild(li);
      } else {
        flushList();
        var p = document.createElement('p');
        p.className = 'dmb-asst-p';
        appendFormattedInline(p, trimmed);
        container.appendChild(p);
      }
    });
    flushList();
  }

  // Build DOM structure
  var root = document.createElement('div');
  root.id = 'dmbAssistantRoot';
  root.className = 'dmb-asst-root';

  var backdrop = document.createElement('div');
  backdrop.className = 'dmb-asst-backdrop';
  backdrop.addEventListener('click', function () { setOpen(false); });

  var panel = document.createElement('section');
  panel.className = 'dmb-asst-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Assistente virtual Dumbanengue-mz');
  panel.setAttribute('aria-modal', 'false');

  // Header
  var header = document.createElement('div');
  header.className = 'dmb-asst-header';

  var titleWrap = document.createElement('div');
  titleWrap.className = 'dmb-asst-title-wrap';
  var avatar = document.createElement('div');
  avatar.className = 'dmb-asst-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.innerHTML = '<i class="bi bi-chat-dots-fill"></i>';
  var titleText = document.createElement('div');
  var titleEl = document.createElement('div');
  titleEl.className = 'dmb-asst-title';
  titleEl.textContent = 'Assistente Dumbanengue';
  var subEl = document.createElement('div');
  subEl.className = 'dmb-asst-subtitle';
  subEl.textContent = 'Tira dúvidas e navega pelo site';
  titleText.appendChild(titleEl);
  titleText.appendChild(subEl);
  titleWrap.appendChild(avatar);
  titleWrap.appendChild(titleText);

  var headerBtns = document.createElement('div');
  headerBtns.className = 'dmb-asst-header-actions';

  var clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'dmb-asst-icon-btn';
  clearBtn.title = 'Limpar conversa';
  clearBtn.setAttribute('aria-label', 'Limpar conversa');
  clearBtn.innerHTML = '<i class="bi bi-arrow-counterclockwise"></i>';
  clearBtn.addEventListener('click', function () {
    cancelPendingNav();
    state.messages = [{ role: 'assistant', content: DEFAULT_WELCOME, actions: [] }];
    saveState();
    renderMessages();
  });

  var closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'dmb-asst-icon-btn';
  closeBtn.title = 'Fechar';
  closeBtn.setAttribute('aria-label', 'Fechar assistente');
  closeBtn.innerHTML = '<i class="bi bi-x-lg"></i>';
  closeBtn.addEventListener('click', function () { setOpen(false); });

  headerBtns.appendChild(clearBtn);
  headerBtns.appendChild(closeBtn);
  header.appendChild(titleWrap);
  header.appendChild(headerBtns);

  // Body (messages)
  var body = document.createElement('div');
  body.className = 'dmb-asst-body';
  body.setAttribute('aria-live', 'polite');

  // Footer (input)
  var footer = document.createElement('form');
  footer.className = 'dmb-asst-footer';

  var input = document.createElement('textarea');
  input.className = 'dmb-asst-input';
  input.rows = 1;
  input.maxLength = 1200;
  input.placeholder = 'Pergunta sobre o site ou pede para abrir uma página...';
  input.setAttribute('aria-label', 'Mensagem para o assistente virtual');

  var sendBtn = document.createElement('button');
  sendBtn.type = 'submit';
  sendBtn.className = 'dmb-asst-send';
  sendBtn.setAttribute('aria-label', 'Enviar mensagem');
  sendBtn.innerHTML = '<i class="bi bi-send-fill"></i>';

  footer.appendChild(input);
  footer.appendChild(sendBtn);

  panel.appendChild(header);
  panel.appendChild(body);
  panel.appendChild(footer);

  // Round Floating Action Button
  var fab = document.createElement('button');
  fab.type = 'button';
  fab.id = 'dmbAssistantFab';
  fab.className = 'dmb-asst-fab';
  fab.setAttribute('aria-label', 'Abrir assistente virtual');
  fab.setAttribute('aria-expanded', 'false');
  fab.innerHTML = '<i class="bi bi-chat-dots-fill dmb-asst-fab-open" aria-hidden="true"></i><i class="bi bi-x-lg dmb-asst-fab-close" aria-hidden="true"></i>';
  fab.addEventListener('click', function () { setOpen(!state.open); });

  root.appendChild(backdrop);
  root.appendChild(panel);
  root.appendChild(fab);
  document.body.appendChild(root);

  function scrollToBottom() {
    requestAnimationFrame(function () {
      body.scrollTop = body.scrollHeight;
    });
  }

  function renderMessages() {
    body.innerHTML = '';

    state.messages.forEach(function (msg) {
      var row = document.createElement('div');
      row.className = 'dmb-asst-msg-row ' + (msg.role === 'user' ? 'is-user' : 'is-bot') + (msg.isError ? ' is-error' : '');

      var bubble = document.createElement('div');
      bubble.className = 'dmb-asst-bubble';

      if (msg.role === 'user') {
        bubble.textContent = msg.content;
      } else {
        renderSafeMessageContent(bubble, msg.content);
      }

      if (Array.isArray(msg.actions) && msg.actions.length > 0) {
        var actionsWrap = document.createElement('div');
        actionsWrap.className = 'dmb-asst-actions';
        msg.actions.forEach(function (act) {
          if (!act || !isSafeInternalUrl(act.url)) return;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'dmb-asst-action-btn';
          var icon = document.createElement('i');
          icon.className = act.download ? 'bi bi-download' : 'bi bi-arrow-right-circle';
          icon.setAttribute('aria-hidden', 'true');
          btn.appendChild(icon);
          btn.appendChild(document.createTextNode(String(act.label || act.url)));
          btn.addEventListener('click', function () {
            executeNavigation(act.url, Boolean(act.download));
          });
          actionsWrap.appendChild(btn);
        });
        if (actionsWrap.children.length > 0) {
          bubble.appendChild(actionsWrap);
        }
      }

      row.appendChild(bubble);
      body.appendChild(row);
    });

    // Show quick starter prompts when conversation just started
    if (state.messages.length === 1 && !sending) {
      var quickWrap = document.createElement('div');
      quickWrap.className = 'dmb-asst-quick';
      QUICK_PROMPTS.forEach(function (label) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'dmb-asst-quick-btn';
        chip.textContent = label;
        chip.addEventListener('click', function () { sendMessage(label); });
        quickWrap.appendChild(chip);
      });
      body.appendChild(quickWrap);
    }

    if (sending) {
      var typingRow = document.createElement('div');
      typingRow.className = 'dmb-asst-msg-row is-bot';
      var typingBubble = document.createElement('div');
      typingBubble.className = 'dmb-asst-bubble dmb-asst-typing';
      typingBubble.innerHTML = '<span></span><span></span><span></span>';
      typingBubble.setAttribute('aria-label', 'Assistente a escrever');
      typingRow.appendChild(typingBubble);
      body.appendChild(typingRow);
    }

    scrollToBottom();
  }

  function setOpen(nextOpen) {
    state.open = Boolean(nextOpen);
    root.classList.toggle('is-open', state.open);
    fab.setAttribute('aria-expanded', state.open ? 'true' : 'false');
    fab.setAttribute('aria-label', state.open ? 'Fechar assistente virtual' : 'Abrir assistente virtual');
    if (state.open) {
      renderMessages();
      setTimeout(function () {
        if (window.innerWidth >= 640) {
          try { input.focus(); } catch (_) {}
        }
      }, 120);
    } else {
      cancelPendingNav();
    }
    saveState();
  }

  function autoResizeInput() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 108) + 'px';
  }

  async function sendMessage(rawText) {
    var text = String(rawText || '').trim();
    if (!text || sending) return;

    cancelPendingNav();
    var priorHistory = state.messages
      .filter(function (m) { return !m.isError && (m.role === 'user' || m.role === 'assistant'); })
      .slice(-10)
      .map(function (m) { return { role: m.role, content: m.content }; });

    state.messages.push({ role: 'user', content: text, actions: [] });
    input.value = '';
    autoResizeInput();
    sending = true;
    sendBtn.disabled = true;
    renderMessages();
    saveState();

    try {
      var res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: priorHistory,
          currentPage: getCurrentPageLabel()
        })
      });

      var data = null;
      try { data = await res.json(); } catch (_) { data = null; }

      if (!res.ok || !data || typeof data.reply !== 'string') {
        var errMsg = (data && data.error) ? String(data.error) : 'Não foi possível obter resposta do assistente.';
        state.messages.push({ role: 'assistant', content: errMsg, actions: [], isError: true });
      } else {
        var safeActions = Array.isArray(data.actions)
          ? data.actions.filter(function (a) { return a && isSafeInternalUrl(a.url); })
          : [];
        state.messages.push({
          role: 'assistant',
          content: data.reply,
          actions: safeActions
        });
        var autoAct = safeActions.find(function (a) { return a.autoNavigate; });
        if (autoAct) {
          scheduleAutoNavigation(autoAct);
        }
      }
    } catch (_) {
      state.messages.push({
        role: 'assistant',
        content: 'Sem ligação ao servidor do assistente. Verifica a tua internet e tenta novamente.',
        actions: [],
        isError: true
      });
    } finally {
      sending = false;
      sendBtn.disabled = false;
      renderMessages();
      saveState();
      if (state.open && window.innerWidth >= 640) {
        try { input.focus(); } catch (_) {}
      }
    }
  }

  footer.addEventListener('submit', function (e) {
    e.preventDefault();
    sendMessage(input.value);
  });

  input.addEventListener('input', autoResizeInput);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input.value);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.open) {
      setOpen(false);
    }
  });

  // Restore open state cleanly across navigation
  if (state.open) {
    root.classList.add('is-open');
    fab.setAttribute('aria-expanded', 'true');
    fab.setAttribute('aria-label', 'Fechar assistente virtual');
    renderMessages();
  }
})();
