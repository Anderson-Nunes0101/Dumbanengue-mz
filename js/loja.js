import { supabase, ASSETS, formatMoney, escapeHtml, showToast, getStoreStarsMap, toggleStoreStar, subscribeStoreStars } from './supabase.js';

const params = new URLSearchParams(location.search);
const lojaId = params.get('loja');
const root = document.getElementById('lojaConteudo');
const { data: { session } } = await supabase.auth.getSession();
const currentUser = session?.user || null;
const CART_KEY = 'dumbanengue_cart_v1';

function getCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { return []; }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartCount(true);
}

function updateCartCount(animate = false) {
  const count = getCart().reduce((s, i) => s + (Number(i.quantidade) || 1), 0);
  const el = document.getElementById('cartCount');
  if (el) {
    el.textContent = String(count);
    if (animate) {
      el.classList.remove('cart-bump');
      void el.offsetWidth;
      el.classList.add('cart-bump');
    }
  }
}
updateCartCount();

function addToCart(item, loja) {
  const cart = getCart();
  const key = `produto:${item.id}`;
  const existing = cart.find(el => `${el.tipo}:${el.id}` === key);
  const foto = Array.isArray(item.fotos) && item.fotos[0] ? item.fotos[0] : ASSETS.productFallback;
  if (existing) {
    existing.quantidade += 1;
  } else {
    cart.push({
      id: item.id,
      tipo: 'produto',
      nome: item.nome,
      preco: Number(item.preco || 0),
      foto,
      vendedor_id: item.vendedor_id,
      loja_id: loja.id,
      loja_nome: loja.nome,
      origem_lat: loja.latitude || null,
      origem_lng: loja.longitude || null,
      origem_endereco: loja.endereco || null,
      quantidade: 1,
      entrega: item.tipo_entrega || 'imediata'
    });
  }
  saveCart(cart);
  showToast(`${item.nome} adicionado ao carrinho!`, 'success', true);
}

async function renderAllStoresDirectory() {
  const { data: lojas, error: dirErr } = await supabase
    .from('lojas')
    .select('id, nome, tipo, descricao, cor_tema, endereco, status, vendedor_id, profiles:vendedor_id(nome)')
    .eq('status', 'aprovada')
    .order('criado_em', { ascending: false });

  if (dirErr) {
    root.innerHTML = '<div class="alert alert-warning">Não foi possível carregar as lojas.</div>';
    return;
  }

  const allLojas = lojas || [];
  let starsMap = await getStoreStarsMap(allLojas.map(l => l.id), currentUser?.id || null);
  let searchQ = '';

  const renderGrid = () => {
    const q = searchQ.trim().toLowerCase();
    const filtered = allLojas.filter(l => {
      if (!q) return true;
      return `${l.nome || ''} ${l.tipo || ''} ${l.descricao || ''} ${l.endereco || ''} ${l.profiles?.nome || ''}`.toLowerCase().includes(q);
    });

    const grid = document.getElementById('dirLojasGrid');
    if (!grid) return;
    if (!filtered.length) {
      grid.innerHTML = '<div class="col-12"><div class="alert alert-info mb-0">Nenhuma loja encontrada.</div></div>';
      return;
    }

    grid.innerHTML = filtered.map((loja, i) => {
      const initial = (loja.nome || 'L').trim().charAt(0).toUpperCase();
      const color = loja.cor_tema || '#0f766e';
      const starInfo = starsMap.get(String(loja.id)) || { count: 0, starredByMe: false };
      return `
        <div class="col-md-6 col-lg-4 reveal-card" style="animation-delay:${(i % 9) * 45}ms">
          <div class="store-showcase-card h-100 flex-column align-items-stretch justify-content-between gap-3">
            <div class="d-flex align-items-start justify-content-between gap-2">
              <a href="loja.html?loja=${loja.id}" class="d-flex align-items-center gap-3 text-decoration-none text-reset flex-grow-1 min-w-0">
                <div class="store-monogram flex-shrink-0" style="background:${escapeHtml(color)};width:52px;height:52px;font-size:1.25rem;border-radius:12px;">
                  ${escapeHtml(initial)}
                </div>
                <div class="flex-grow-1 min-w-0">
                  <div class="fw-bold text-truncate">${escapeHtml(loja.nome)}</div>
                  <div class="meta-line">
                    <span>${escapeHtml(loja.tipo || 'Loja')}</span>
                    <span class="meta-sep">·</span>
                    <span class="text-truncate">${escapeHtml(loja.endereco || loja.profiles?.nome || 'Moçambique')}</span>
                  </div>
                </div>
              </a>
              <button type="button"
                class="btn btn-sm ${starInfo.starredByMe ? 'btn-warning text-dark' : 'btn-outline-warning text-dark'} btnStoreStar flex-shrink-0"
                data-loja="${loja.id}"
                data-nome="${escapeHtml(loja.nome)}"
                data-vendedor="${loja.vendedor_id || ''}"
                aria-pressed="${starInfo.starredByMe ? 'true' : 'false'}"
                title="${starInfo.starredByMe ? 'Clique para tirar estrela' : 'Clique para dar estrela'}">
                <i class="bi ${starInfo.starredByMe ? 'bi-star-fill text-dark' : 'bi-star text-warning'}"></i>
                <span class="tabular-nums fw-semibold ms-1">${starInfo.count}</span>
              </button>
            </div>
            ${loja.descricao ? `<p class="small text-muted mb-0">${escapeHtml(loja.descricao.slice(0, 100))}${loja.descricao.length > 100 ? '...' : ''}</p>` : ''}
            <div class="d-flex justify-content-between align-items-center pt-2 border-top">
              <span class="small text-muted"><i class="bi bi-person me-1"></i>${escapeHtml(loja.profiles?.nome || 'Vendedor')}</span>
              <a href="loja.html?loja=${loja.id}" class="btn btn-primary btn-sm">Visitar Loja <i class="bi bi-arrow-right ms-1"></i></a>
            </div>
          </div>
        </div>`;
    }).join('');

    grid.querySelectorAll('.btnStoreStar').forEach(btn => {
      btn.onclick = async e => {
        e.preventDefault();
        e.stopPropagation();
        if (btn.dataset.busy === '1') return;
        btn.dataset.busy = '1';
        const prevPressed = btn.getAttribute('aria-pressed') === 'true';
        const prevCount = Number(btn.textContent.trim()) || 0;
        const optActive = !prevPressed;
        const optCount = Math.max(0, prevCount + (optActive ? 1 : -1));
        btn.className = `btn btn-sm ${optActive ? 'btn-warning text-dark' : 'btn-outline-warning text-dark'} btnStoreStar flex-shrink-0`;
        btn.setAttribute('aria-pressed', optActive ? 'true' : 'false');
        btn.innerHTML = `<i class="bi ${optActive ? 'bi-star-fill text-dark' : 'bi-star text-warning'}"></i> <span class="tabular-nums fw-semibold ms-1">${optCount}</span>`;
        try {
          const res = await toggleStoreStar({
            lojaId: Number(btn.dataset.loja),
            lojaNome: btn.dataset.nome,
            vendedorId: btn.dataset.vendedor || null,
            userId: currentUser?.id || null
          });
          starsMap.set(String(btn.dataset.loja), res);
          btn.className = `btn btn-sm ${res.starredByMe ? 'btn-warning text-dark' : 'btn-outline-warning text-dark'} btnStoreStar flex-shrink-0`;
          btn.setAttribute('aria-pressed', res.starredByMe ? 'true' : 'false');
          btn.title = res.starredByMe ? 'Clique para tirar estrela' : 'Clique para dar estrela';
          btn.innerHTML = `<i class="bi ${res.starredByMe ? 'bi-star-fill text-dark' : 'bi-star text-warning'}"></i> <span class="tabular-nums fw-semibold ms-1">${res.count}</span>`;
        } finally {
          btn.dataset.busy = '0';
        }
      };
    });
  };

  root.innerHTML = `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
      <div>
        <h3 class="mb-1 fw-bold"><i class="bi bi-shop-window text-primary me-2"></i>Lojas no Dumbanengue</h3>
        <p class="text-muted small mb-0">Explore as lojas verificadas e clique na ★ para dar ou tirar estrela em tempo real.</p>
      </div>
      <div style="min-width: 260px; flex: 0 1 340px;">
        <input type="search" id="dirLojaSearch" class="form-control" placeholder="Pesquisar loja por nome, tipo ou localização...">
      </div>
    </div>
    <div class="row g-3" id="dirLojasGrid"></div>`;

  const searchEl = document.getElementById('dirLojaSearch');
  if (searchEl) {
    searchEl.addEventListener('input', () => {
      searchQ = searchEl.value || '';
      renderGrid();
    });
  }

  renderGrid();

  subscribeStoreStars(async () => {
    starsMap = await getStoreStarsMap(allLojas.map(l => l.id), currentUser?.id || null);
    document.querySelectorAll('#dirLojasGrid .btnStoreStar').forEach(btn => {
      const info = starsMap.get(String(btn.dataset.loja)) || { count: 0, starredByMe: false };
      btn.className = `btn btn-sm ${info.starredByMe ? 'btn-warning text-dark' : 'btn-outline-warning text-dark'} btnStoreStar flex-shrink-0`;
      btn.setAttribute('aria-pressed', info.starredByMe ? 'true' : 'false');
      btn.title = info.starredByMe ? 'Clique para tirar estrela' : 'Clique para dar estrela';
      btn.innerHTML = `<i class="bi ${info.starredByMe ? 'bi-star-fill text-dark' : 'bi-star text-warning'}"></i> <span class="tabular-nums fw-semibold ms-1">${info.count}</span>`;
    });
  });
}

if (!lojaId) {
  await renderAllStoresDirectory();
} else {
const { data: loja, error } = await supabase
  .from('lojas')
  .select('*, profiles:vendedor_id(nome,email,numero)')
  .eq('id', Number(lojaId))
  .single();

if (error || !loja) {
  root.innerHTML = '<div class="alert alert-warning">Loja não encontrada.</div>';
} else {
  const [{ data: produtos }, { data: servicos }, { data: avaliacoes }, starsMap] = await Promise.all([
    supabase.from('produtos').select('*').eq('loja_id', loja.id).order('criado_em', { ascending: false }),
    supabase.from('servicos').select('*').eq('vendedor_id', loja.vendedor_id).order('criado_em', { ascending: false }),
    supabase.from('avaliacoes').select('estrelas, comentario, criado_em, profiles:cliente_id(nome)').eq('vendedor_id', loja.vendedor_id).order('criado_em', { ascending: false }),
    getStoreStarsMap([loja.id], currentUser?.id || null)
  ]);

  let starState = starsMap.get(String(loja.id)) || { count: 0, starredByMe: false };

  const produtosAtivos = (produtos || []).filter(item => item.ativo !== false);
  const servicosAtivos = (servicos || []).filter(item => item.ativo !== false);
  const avgRating = avaliacoes?.length
    ? (avaliacoes.reduce((s, a) => s + Number(a.estrelas || 0), 0) / avaliacoes.length).toFixed(1)
    : 'Novo';

  const bannerSrc = loja.banner_url || ASSETS.storeBanner;
  const themeColor = loja.cor_tema || '#0f766e';
  const monogram = (loja.nome || 'L').trim().charAt(0).toUpperCase();

  let storeState = { filter: 'todos', search: '', sort: 'recentes' };

  function renderStoreItems() {
    let items = [
      ...produtosAtivos.map(p => ({ ...p, _kind: 'produto', _title: p.nome })),
      ...servicosAtivos.map(s => ({ ...s, _kind: 'servico', _title: s.titulo }))
    ];

    if (storeState.filter !== 'todos') {
      items = items.filter(i => i._kind === (storeState.filter === 'produtos' ? 'produto' : 'servico'));
    }
    if (storeState.search.trim()) {
      const q = storeState.search.trim().toLowerCase();
      items = items.filter(i => `${i._title} ${i.descricao || ''}`.toLowerCase().includes(q));
    }
    if (storeState.sort === 'menor_preco') {
      items.sort((a, b) => Number(a.preco || 0) - Number(b.preco || 0));
    } else if (storeState.sort === 'maior_preco') {
      items.sort((a, b) => Number(b.preco || 0) - Number(a.preco || 0));
    } else {
      items.sort((a, b) => new Date(b.criado_em || 0) - new Date(a.criado_em || 0));
    }

    const grid = document.getElementById('storeGrid');
    if (!items.length) {
      grid.innerHTML = '<div class="col-12"><div class="alert alert-info">Nenhum item encontrado nesta loja com os filtros atuais.</div></div>';
      return;
    }

    grid.innerHTML = items.map((item, idx) => {
      const isProd = item._kind === 'produto';
      const fallback = isProd ? ASSETS.productFallback : ASSETS.serviceFallback;
      const foto = Array.isArray(item.fotos) && item.fotos[0] ? item.fotos[0] : fallback;
      const href = isProd ? `produto.html?produto=${item.id}` : `servico.html?servico=${item.id}`;
      const priceStr = item.preco ? formatMoney(item.preco) : 'A combinar';

      return `
        <div class="col-md-6 col-lg-4 reveal-card" style="animation-delay:${(idx % 9) * 45}ms">
          <article class="market-card">
            <a href="${href}" class="market-card-media d-block">
              <img src="${escapeHtml(foto)}" alt="${escapeHtml(item._title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${fallback}'">
            </a>
            <div class="market-card-body">
              <div class="meta-line mb-1">
                <span>${isProd ? 'Produto' : 'Serviço'}</span>
                <span class="meta-sep">·</span>
                <span>${isProd ? escapeHtml(item.tipo_entrega || 'Entrega imediata') : escapeHtml(item.endereco || loja.endereco || 'Local')}</span>
              </div>
              <h5 class="h6 fw-bold mb-1">
                <a href="${href}" class="text-decoration-none text-dark">${escapeHtml(item._title)}</a>
              </h5>
              <p class="small text-muted flex-grow-1 mb-3">${escapeHtml((item.descricao || '').slice(0, 110))}${(item.descricao || '').length > 110 ? '...' : ''}</p>
              <div class="d-flex justify-content-between align-items-center pt-2 border-top gap-2">
                <strong class="tabular-nums text-primary">${priceStr}</strong>
                ${isProd
                  ? `<button type="button" class="btn btn-primary btn-sm" data-add-product="${item.id}"><i class="bi bi-cart-plus me-1"></i>Adicionar</button>`
                  : `<a href="${href}" class="btn btn-outline-primary btn-sm">Ver serviço</a>`}
              </div>
            </div>
          </article>
        </div>`;
    }).join('');

    grid.querySelectorAll('[data-add-product]').forEach(btn => {
      btn.onclick = () => {
        const p = produtosAtivos.find(x => Number(x.id) === Number(btn.dataset.addProduct));
        if (p) addToCart(p, loja);
      };
    });
  }

  root.innerHTML = `
    <section class="store-hero-banner mb-4">
      <div class="store-cover-wrap">
        <img src="${escapeHtml(bannerSrc)}" alt="${escapeHtml(loja.nome)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${ASSETS.storeBanner}'">
        <div class="store-cover-scrim"></div>
      </div>

      <div class="store-identity-bar">
        <div class="d-flex flex-wrap justify-content-between align-items-start gap-3">
          <div class="d-flex align-items-start gap-3">
            <div class="store-monogram" style="background:${escapeHtml(themeColor)}">${escapeHtml(monogram)}</div>
            <div>
              <div class="meta-line mb-1">
                <span>${escapeHtml(loja.tipo || 'Loja')}</span>
                <span class="meta-sep">·</span>
                <span>${loja.status === 'aprovada' ? 'Loja Verificada' : escapeHtml(loja.status || 'Pendente')}</span>
                <span class="meta-sep">·</span>
                <span>Frete GPS disponível</span>
              </div>
              <h2 class="mb-1">${escapeHtml(loja.nome)}</h2>
              <p class="text-muted mb-2" style="max-width: 65ch;">${escapeHtml(loja.descricao || 'Loja oficial no Dumbanengue-mz.')}</p>
              <div class="meta-line">
                <span><i class="bi bi-person me-1"></i>${escapeHtml(loja.profiles?.nome || 'Vendedor')}</span>
                <span class="meta-sep">·</span>
                <span><i class="bi bi-geo-alt me-1"></i>${escapeHtml(loja.endereco || 'Moçambique')}</span>
                <span class="meta-sep">·</span>
                <span><i class="bi bi-clock me-1"></i>${escapeHtml(loja.horario || '08:00 - 18:00')}</span>
                <span class="meta-sep">·</span>
                <span class="tabular-nums fw-semibold text-dark"><i class="bi bi-star-fill text-warning me-1"></i>${avgRating} (${avaliacoes?.length || 0})</span>
                <span class="meta-sep">·</span>
                <span class="tabular-nums fw-semibold text-dark" id="lojaStarMeta"><i class="bi bi-stars text-warning me-1"></i><span id="lojaStarMetaCount">${starState.count}</span> estrela(s)</span>
              </div>
            </div>
          </div>

          <div class="d-flex flex-wrap gap-2">
            <button type="button" class="btn btn-sm ${starState.starredByMe ? 'btn-warning text-dark' : 'btn-outline-warning text-dark'}" id="btnToggleLojaStar" aria-pressed="${starState.starredByMe ? 'true' : 'false'}">
              <i class="bi ${starState.starredByMe ? 'bi-star-fill text-dark' : 'bi-star text-warning'} me-1"></i>
              <span>${starState.starredByMe ? 'Com Estrela' : 'Dar Estrela'}</span>
              <span class="badge bg-white text-dark border ms-1 tabular-nums" id="lojaStarBtnCount">${starState.count}</span>
            </button>
            <button class="btn btn-outline-primary btn-sm" id="btnCopyLoja"><i class="bi bi-share me-1"></i>Partilhar Loja</button>
            <a href="rastreio.html?modo=frete" class="btn btn-primary btn-sm"><i class="bi bi-truck me-1"></i>Pedir Frete desta Loja</a>
          </div>
        </div>
      </div>
    </section>

    <section class="mb-4">
      <div class="row g-2 align-items-center mb-3">
        <div class="col-md-4">
          <div class="segmented-bar" id="storeFilterTabs">
            <button type="button" class="segmented-btn active" data-filter="todos">Todos (${produtosAtivos.length + servicosAtivos.length})</button>
            <button type="button" class="segmented-btn" data-filter="produtos">Produtos (${produtosAtivos.length})</button>
            <button type="button" class="segmented-btn" data-filter="servicos">Serviços (${servicosAtivos.length})</button>
          </div>
        </div>
        <div class="col-md-5">
          <input type="search" id="storeSearch" class="form-control form-control-sm" placeholder="Pesquisar dentro desta loja...">
        </div>
        <div class="col-md-3">
          <select id="storeSort" class="form-select form-select-sm">
            <option value="recentes">Mais recentes</option>
            <option value="menor_preco">Menor preço</option>
            <option value="maior_preco">Maior preço</option>
          </select>
        </div>
      </div>

      <div class="row g-3" id="storeGrid"></div>
    </section>

    ${(avaliacoes || []).length ? `
    <section class="card border-0 shadow-sm p-4" style="border: 1px solid var(--border-hairline) !important;">
      <h5 class="mb-3">Avaliações Recentes dos Clientes</h5>
      <div class="row g-3">
        ${(avaliacoes || []).slice(0, 6).map(a => `
          <div class="col-md-4">
            <div class="p-3 rounded-3" style="background: var(--surface-alt);">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <strong class="small">${escapeHtml(a.profiles?.nome || 'Cliente')}</strong>
                <span class="text-warning small">${'★'.repeat(a.estrelas || 5)}</span>
              </div>
              <p class="small text-muted mb-0">${escapeHtml(a.comentario || 'Excelente atendimento.')}</p>
            </div>
          </div>`).join('')}
      </div>
    </section>` : ''}
  `;

  function applyLojaStarUi(state) {
    starState = state;
    const btn = document.getElementById('btnToggleLojaStar');
    const metaCount = document.getElementById('lojaStarMetaCount');
    if (metaCount) metaCount.textContent = String(state.count);
    if (btn) {
      btn.className = `btn btn-sm ${state.starredByMe ? 'btn-warning text-dark' : 'btn-outline-warning text-dark'}`;
      btn.setAttribute('aria-pressed', state.starredByMe ? 'true' : 'false');
      btn.innerHTML = `
        <i class="bi ${state.starredByMe ? 'bi-star-fill text-dark' : 'bi-star text-warning'} me-1"></i>
        <span>${state.starredByMe ? 'Com Estrela' : 'Dar Estrela'}</span>
        <span class="badge bg-white text-dark border ms-1 tabular-nums" id="lojaStarBtnCount">${state.count}</span>
      `;
    }
  }

  const starBtn = document.getElementById('btnToggleLojaStar');
  if (starBtn) {
    starBtn.onclick = async () => {
      if (starBtn.dataset.busy === '1') return;
      starBtn.dataset.busy = '1';
      const optimistic = {
        starredByMe: !starState.starredByMe,
        count: Math.max(0, starState.count + (!starState.starredByMe ? 1 : -1))
      };
      applyLojaStarUi(optimistic);
      try {
        const synced = await toggleStoreStar({
          lojaId: loja.id,
          lojaNome: loja.nome,
          vendedorId: loja.vendedor_id,
          userId: currentUser?.id || null
        });
        applyLojaStarUi(synced);
        showToast(synced.starredByMe ? `Estrela adicionada à ${loja.nome}!` : `Estrela removida da ${loja.nome}.`, synced.starredByMe ? 'success' : 'info');
      } finally {
        starBtn.dataset.busy = '0';
      }
    };
  }

  subscribeStoreStars(async () => {
    const fresh = await getStoreStarsMap([loja.id], currentUser?.id || null);
    const info = fresh.get(String(loja.id));
    if (info) applyLojaStarUi(info);
  });

  document.getElementById('btnCopyLoja').onclick = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}?loja=${loja.id}`);
      showToast('Link da loja copiado!');
    } catch {
      showToast('Não foi possível copiar o link.', 'warning');
    }
  };

  document.querySelectorAll('#storeFilterTabs [data-filter]').forEach(btn => {
    btn.onclick = () => {
      storeState.filter = btn.dataset.filter;
      document.querySelectorAll('#storeFilterTabs [data-filter]').forEach(x => x.classList.toggle('active', x.dataset.filter === storeState.filter));
      renderStoreItems();
    };
  });

  document.getElementById('storeSearch').addEventListener('input', e => {
    storeState.search = e.target.value;
    renderStoreItems();
  });

  document.getElementById('storeSort').onchange = e => {
    storeState.sort = e.target.value;
    renderStoreItems();
  };

  renderStoreItems();
}
}
