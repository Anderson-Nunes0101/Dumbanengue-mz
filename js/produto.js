import { supabase, ASSETS, formatMoney, escapeHtml, showToast, getStoreStarsMap, toggleStoreStar, subscribeStoreStars } from './supabase.js';

const params = new URLSearchParams(location.search);
const produtoId = params.get('produto');
const root = document.getElementById('conteudoProduto');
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

function addToCart(item) {
  const cart = getCart();
  const key = `produto:${item.id}`;
  const existing = cart.find(el => `${el.tipo}:${el.id}` === key);
  if (existing) {
    existing.quantidade += 1;
  } else {
    cart.push({
      id: item.id,
      tipo: 'produto',
      nome: item.nome,
      preco: Number(item.preco || 0),
      foto: item.fotos?.[0] || ASSETS.productFallback,
      vendedor_id: item.vendedor_id,
      loja_id: item.loja_id || null,
      loja_nome: item.loja?.nome || null,
      origem_lat: item.loja?.latitude || null,
      origem_lng: item.loja?.longitude || null,
      origem_endereco: item.loja?.endereco || null,
      quantidade: 1,
      entrega: item.tipo_entrega || 'imediata'
    });
  }
  saveCart(cart);
  showToast(`${item.nome} adicionado ao carrinho!`, 'success', true);
}

if (!produtoId) {
  root.innerHTML = '<div class="alert alert-warning">Produto não encontrado.</div>';
} else {
const { data: produto, error } = await supabase
  .from('produtos')
  .select('*, profiles:vendedor_id(id,nome), loja:loja_id(id,nome,endereco,latitude,longitude)')
  .eq('id', Number(produtoId))
  .single();

if (error || !produto) {
  root.innerHTML = '<div class="alert alert-warning">Produto não encontrado.</div>';
} else {
  let fotos = [];
  if (Array.isArray(produto.fotos)) fotos = produto.fotos;
  else if (typeof produto.fotos === 'string') {
    try { fotos = JSON.parse(produto.fotos || '[]') || []; } catch { fotos = []; }
  }

  const main = fotos[0] || ASSETS.productFallback;
  let lojaStarState = { count: 0, starredByMe: false };
  if (produto.loja?.id) {
    const sMap = await getStoreStarsMap([produto.loja.id], currentUser?.id || null);
    lojaStarState = sMap.get(String(produto.loja.id)) || lojaStarState;
  }
  const lojaHtml = produto.loja
    ? `<a href="loja.html?loja=${produto.loja.id}" class="text-decoration-none fw-semibold text-primary">${escapeHtml(produto.loja.nome)}</a>
       <button type="button" id="btnProdLojaStar" class="btn btn-sm ms-1 py-0 px-2 ${lojaStarState.starredByMe ? 'btn-warning text-dark' : 'btn-outline-warning text-dark'}" title="${lojaStarState.starredByMe ? 'Tirar estrela da loja' : 'Dar estrela à loja'}">
         <i class="bi ${lojaStarState.starredByMe ? 'bi-star-fill text-dark' : 'bi-star text-warning'}"></i> <span class="tabular-nums">${lojaStarState.count}</span>
       </button>`
    : '<span>Produto independente</span>';

  root.innerHTML = `
    <div class="row g-4 align-items-start tab-animate">
      <div class="col-lg-7">
        <div class="card border-0 shadow-sm overflow-hidden" style="border: 1px solid var(--border-hairline) !important; border-radius: var(--radius-lg);">
          <div style="aspect-ratio:4/3;background:var(--surface-alt);display:flex;align-items:center;justify-content:center;overflow:hidden;">
            <img id="imgMain" src="${escapeHtml(main)}" alt="${escapeHtml(produto.nome)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${ASSETS.productFallback}'" style="width:100%;height:100%;object-fit:cover;" />
          </div>
        </div>
        <div id="thumbs" class="d-flex gap-2 mt-3 flex-wrap"></div>
      </div>

      <div class="col-lg-5">
        <div class="card border-0 shadow-sm p-4" style="border: 1px solid var(--border-hairline) !important; border-radius: var(--radius-lg);">
          <div class="meta-line mb-2">
            <span>Produto</span>
            <span class="meta-sep">·</span>
            <span>${escapeHtml(produto.tipo_entrega || 'Entrega imediata')}</span>
          </div>
          <h2 class="h3 fw-bold mb-2">${escapeHtml(produto.nome)}</h2>
          <div class="meta-line mb-3">
            <span>Loja: ${lojaHtml}</span>
            <span class="meta-sep">·</span>
            <span>Vendedor: ${escapeHtml(produto.profiles?.nome || 'Vendedor')}</span>
          </div>

          <div class="fs-3 fw-bold text-primary tabular-nums mb-3">${formatMoney(produto.preco)}</div>
          <p class="text-muted mb-4" style="line-height:1.65;">${escapeHtml(produto.descricao || 'Sem descrição detalhada.')}</p>

          <div class="p-3 rounded-3 mb-4 small" style="background: var(--surface-alt); border: 1px solid var(--border-hairline);">
            <div class="fw-semibold mb-1"><i class="bi bi-shield-check text-primary me-1"></i>Compra Verificada &amp; Rastreio GPS</div>
            <div class="text-muted">Após o pedido, o Admin aprova antes do envio ao vendedor. Pode adicionar frete ao vivo no carrinho.</div>
          </div>

          <div class="d-grid gap-2">
            <button id="btnAddCarrinho" class="btn btn-primary py-2">
              <i class="bi bi-cart-plus me-1"></i>Adicionar ao carrinho
            </button>
            <a href="carrinho.html" class="btn btn-outline-primary">
              <i class="bi bi-truck me-1"></i>Ir para Carrinho &amp; Frete
            </a>
          </div>
        </div>
      </div>
    </div>
  `;

  const thumbs = document.getElementById('thumbs');
  fotos.forEach((url) => {
    const d = document.createElement('div');
    d.style.width = '76px';
    d.style.height = '76px';
    d.className = 'rounded-3 overflow-hidden border';
    d.innerHTML = `<img src="${escapeHtml(url)}" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;cursor:pointer">`;
    const img = d.querySelector('img');
    if (img) img.onclick = () => { document.getElementById('imgMain').src = url; };
    thumbs.appendChild(d);
  });

  document.getElementById('btnAddCarrinho').onclick = () => addToCart({
    ...produto,
    fotos
  });

  if (produto.loja?.id) {
    const applyProdStar = state => {
      lojaStarState = state;
      const b = document.getElementById('btnProdLojaStar');
      if (!b) return;
      b.className = `btn btn-sm ms-1 py-0 px-2 ${state.starredByMe ? 'btn-warning text-dark' : 'btn-outline-warning text-dark'}`;
      b.title = state.starredByMe ? 'Tirar estrela da loja' : 'Dar estrela à loja';
      b.innerHTML = `<i class="bi ${state.starredByMe ? 'bi-star-fill text-dark' : 'bi-star text-warning'}"></i> <span class="tabular-nums">${state.count}</span>`;
    };
    const btnStar = document.getElementById('btnProdLojaStar');
    if (btnStar) {
      btnStar.onclick = async () => {
        if (btnStar.dataset.busy === '1') return;
        btnStar.dataset.busy = '1';
        applyProdStar({
          starredByMe: !lojaStarState.starredByMe,
          count: Math.max(0, lojaStarState.count + (!lojaStarState.starredByMe ? 1 : -1))
        });
        try {
          const synced = await toggleStoreStar({
            lojaId: produto.loja.id,
            lojaNome: produto.loja.nome,
            vendedorId: produto.vendedor_id,
            userId: currentUser?.id || null
          });
          applyProdStar(synced);
        } finally {
          btnStar.dataset.busy = '0';
        }
      };
    }
    subscribeStoreStars(async () => {
      const fresh = await getStoreStarsMap([produto.loja.id], currentUser?.id || null);
      const info = fresh.get(String(produto.loja.id));
      if (info) applyProdStar(info);
    });
  }
}
}
