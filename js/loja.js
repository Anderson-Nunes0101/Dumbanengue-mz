import { supabase, ASSETS, formatMoney, escapeHtml, showToast } from './supabase.js';

const params = new URLSearchParams(location.search);
const lojaId = params.get('loja');
const root = document.getElementById('lojaConteudo');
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

if (!lojaId) {
  root.innerHTML = '<div class="alert alert-warning">Loja não encontrada.</div>';
} else {
const { data: loja, error } = await supabase
  .from('lojas')
  .select('*, profiles:vendedor_id(nome,email,numero)')
  .eq('id', Number(lojaId))
  .single();

if (error || !loja) {
  root.innerHTML = '<div class="alert alert-warning">Loja não encontrada.</div>';
} else {
  const [{ data: produtos }, { data: servicos }, { data: avaliacoes }] = await Promise.all([
    supabase.from('produtos').select('*').eq('loja_id', loja.id).order('criado_em', { ascending: false }),
    supabase.from('servicos').select('*').eq('vendedor_id', loja.vendedor_id).order('criado_em', { ascending: false }),
    supabase.from('avaliacoes').select('estrelas, comentario, criado_em, profiles:cliente_id(nome)').eq('vendedor_id', loja.vendedor_id).order('criado_em', { ascending: false })
  ]);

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
              </div>
            </div>
          </div>

          <div class="d-flex flex-wrap gap-2">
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
