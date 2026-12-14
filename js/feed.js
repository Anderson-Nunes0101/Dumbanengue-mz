import {
  supabase,
  WHATSAPP_ADMIN,
  ASSETS,
  announceText,
  showToast,
  formatMoney,
  escapeHtml,
  generateTrackingCode,
  safeInsert,
  recordTrackingEvent,
  createNotification,
  getSystemConfig,
  openAdminWhatsApp
} from './supabase.js';

let user = null;
let vendedorAtual = null;
let feedState = { page: 0, limit: 9, loading: false, end: false, filtro: '', categoria: '', type: 'todos' };
let observer = null;
let systemConfig = await getSystemConfig();
const CART_KEY = 'dumbanengue_cart_v1';

function getCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { return []; }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartCount(true);
}

function updateCartCount(animate = false) {
  const count = getCart().reduce((sum, item) => sum + (Number(item.quantidade) || 1), 0);
  const badge = document.getElementById('cartCount');
  if (badge) {
    badge.textContent = String(count);
    if (animate) {
      badge.classList.remove('cart-bump');
      void badge.offsetWidth;
      badge.classList.add('cart-bump');
    }
  }
}

function debounce(fn, wait = 280) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

const suggestionsEl = () => document.getElementById('searchSuggestions');

const { data: { session } } = await supabase.auth.getSession();
user = session?.user || null;

window.addEventListener('scroll', () => {
  const nav = document.getElementById('topNavbar');
  if (nav) nav.classList.toggle('scrolled', window.scrollY > 10);
});

renderNav();
renderTypeFilters();
loadStoresShowcase();

function renderNav() {
  const el = document.getElementById('navAuth');
  if (user) {
    el.innerHTML = `
      <a href="rastreio.html" class="btn btn-outline-secondary btn-sm d-md-none"><i class="bi bi-geo-alt"></i></a>
      <a href="dashboard.html" class="btn btn-outline-primary btn-sm"><i class="bi bi-speedometer2 me-1"></i>Dashboard</a>
      <a href="carrinho.html" class="btn btn-primary btn-sm position-relative">
        <i class="bi bi-cart3 me-1"></i>Carrinho
        <span id="cartCount" class="ms-1 tabular-nums">0</span>
      </a>
      <button class="btn btn-outline-secondary btn-sm" id="btnSair" title="Sair"><i class="bi bi-box-arrow-right"></i></button>`;
    document.getElementById('btnSair').onclick = async () => {
      await supabase.auth.signOut();
      location.reload();
    };
  } else {
    el.innerHTML = `
      <a href="login.html" class="btn btn-outline-primary btn-sm">Entrar</a>
      <a href="cadastro.html" class="btn btn-primary btn-sm">Cadastrar</a>
      <a href="carrinho.html" class="btn btn-outline-secondary btn-sm">
        <i class="bi bi-cart3 me-1"></i><span id="cartCount" class="tabular-nums">0</span>
      </a>`;
  }
  updateCartCount();
}

const btnAbrirRegras = document.getElementById('btnAbrirRegras');
if (btnAbrirRegras) {
  btnAbrirRegras.onclick = () => {
    const modal = new bootstrap.Modal('#modalRegras');
    modal.show();
  };
}

function renderTypeFilters() {
  const el = document.getElementById('tipoFilters');
  if (!el) return;
  const buttons = [
    { value: 'todos', label: 'Todos' },
    { value: 'servicos', label: 'Serviços' },
    { value: 'produtos', label: 'Produtos' }
  ];
  el.innerHTML = buttons.map(button => `
    <button type="button" class="segmented-btn ${button.value === 'todos' ? 'active' : ''}" data-type="${button.value}">${button.label}</button>
  `).join('');

  el.querySelectorAll('.segmented-btn').forEach(btn => {
    btn.onclick = () => {
      feedState.type = btn.dataset.type;
      feedState.page = 0;
      feedState.end = false;
      document.getElementById('feed').innerHTML = '';
      el.querySelectorAll('.segmented-btn').forEach(item => item.classList.toggle('active', item.dataset.type === feedState.type));
      loadNextPage();
    };
  });
}

async function loadStoresShowcase() {
  const wrap = document.getElementById('lojasShowcase');
  if (!wrap) return;
  try {
    const { data: lojas } = await supabase
      .from('lojas')
      .select('id, nome, tipo, descricao, cor_tema, endereco, status, profiles:vendedor_id(nome)')
      .eq('status', 'aprovada')
      .order('criado_em', { ascending: false })
      .limit(6);

    if (!lojas || !lojas.length) {
      wrap.innerHTML = '<div class="col-12"><div class="small text-muted">Ainda não existem lojas aprovadas em destaque.</div></div>';
      return;
    }

    wrap.innerHTML = lojas.map((loja, i) => {
      const initial = (loja.nome || 'L').trim().charAt(0).toUpperCase();
      const color = loja.cor_tema || '#0f766e';
      return `
        <div class="col-md-6 col-lg-4 reveal-card" style="animation-delay:${i * 55}ms">
          <a href="loja.html?loja=${loja.id}" class="store-showcase-card">
            <div class="store-monogram" style="background:${escapeHtml(color)};width:50px;height:50px;font-size:1.2rem;border-radius:12px;">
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
            <i class="bi bi-arrow-right text-muted"></i>
          </a>
        </div>`;
    }).join('');
  } catch (err) {
    console.warn('Erro ao carregar lojas em destaque:', err);
  }
}

function setLoadingState(loading) {
  const el = document.getElementById('feedLoading');
  if (el) el.classList.toggle('d-none', !loading);
}

function getItemPhoto(item) {
  const fallback = item.tipo === 'produto' ? ASSETS.productFallback : ASSETS.serviceFallback;
  const f = item.fotos;
  try {
    if (Array.isArray(f) && f.length) {
      if (typeof f[0] === 'string' && f[0].trim()) return f[0];
      if (f[0] && (f[0].publicUrl || f[0].url)) return f[0].publicUrl || f[0].url;
    } else if (typeof f === 'string' && f.trim()) {
      try {
        const parsed = JSON.parse(f);
        if (Array.isArray(parsed) && parsed[0]) return parsed[0];
        if (typeof parsed === 'string' && parsed.trim()) return parsed;
      } catch {
        if (f.startsWith('http')) return f;
      }
    }
  } catch { /* ignore */ }
  return fallback;
}

function addToCart(item) {
  const cart = getCart();
  const key = `${item.tipo}:${item.id}`;
  const existing = cart.find(i => `${i.tipo}:${i.id}` === key);
  if (existing) {
    existing.quantidade += 1;
  } else {
    cart.push({
      id: item.id,
      tipo: item.tipo,
      nome: item.nome || item.titulo,
      preco: Number(item.preco || 0),
      foto: getItemPhoto(item),
      vendedor_id: item.vendedor_id || item.profiles?.id,
      loja_id: item.loja_id || null,
      loja_nome: item.loja?.nome || null,
      origem_lat: item.loja?.latitude || null,
      origem_lng: item.loja?.longitude || null,
      origem_endereco: item.loja?.endereco || null,
      entrega: item.tipo_entrega || 'imediata',
      quantidade: 1,
      categoria_id: item.categoria_id || null
    });
  }
  saveCart(cart);
  showToast(`${item.nome || item.titulo} adicionado ao carrinho.`, 'success', true);
}

function renderFeedCard(item, index) {
  const foto = getItemPhoto(item);
  const fallback = item.tipo === 'produto' ? ASSETS.productFallback : ASSETS.serviceFallback;
  const isProduto = item.tipo === 'produto';
  const detailUrl = isProduto ? `produto.html?produto=${item.id}` : `servico.html?servico=${item.id}`;
  const preco = isProduto
    ? formatMoney(item.preco)
    : (item.preco ? formatMoney(item.preco) : 'A combinar');

  const metaParts = [
    isProduto ? `Produto` : 'Serviço',
    isProduto ? (item.tipo_entrega || 'Imediata') : (item.endereco || 'Local'),
    isProduto && item.loja?.nome ? item.loja.nome : (item.profiles?.nome || 'Vendedor')
  ];

  const actionButton = isProduto
    ? `<button class="btn btn-primary btn-sm addCartBtn" data-id="${item.id}"><i class="bi bi-cart-plus me-1"></i>Adicionar</button>`
    : `<button class="btn btn-outline-primary btn-sm btnSolicitar" data-id="${item.id}" data-titulo="${escapeHtml(item.titulo)}"><i class="bi bi-send me-1"></i>Solicitar</button>`;

  return `
    <div class="col-md-6 col-lg-4 reveal-card" style="animation-delay:${(index % 9) * 45}ms" data-id="${item.id}" data-type="${item.tipo}">
      <article class="market-card">
        <a href="${detailUrl}" class="market-card-media d-block">
          <img src="${escapeHtml(foto)}" alt="${escapeHtml(item.nome || item.titulo)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${fallback}'">
        </a>
        <div class="market-card-body">
          <div class="meta-line mb-1">
            ${metaParts.map(p => `<span>${escapeHtml(p)}</span>`).join('<span class="meta-sep">·</span>')}
          </div>
          <h5 class="h6 fw-bold mb-1">
            <a href="${detailUrl}" class="text-decoration-none text-dark stretched-link-title">${escapeHtml(item.nome || item.titulo)}</a>
          </h5>
          <p class="small text-muted flex-grow-1 mb-3">${escapeHtml((item.descricao || '').slice(0, 105))}${(item.descricao || '').length > 105 ? '...' : ''}</p>
          <div class="d-flex justify-content-between align-items-center pt-2 border-top gap-2">
            <strong class="tabular-nums text-primary">${preco}</strong>
            ${actionButton}
          </div>
        </div>
      </article>
    </div>
  `;
}

async function loadNextPage() {
  if (feedState.loading || feedState.end) return;
  feedState.loading = true;
  setLoadingState(true);

  const feed = document.getElementById('feed');
  const start = feedState.page * feedState.limit;

  const serviceQuery = feedState.type !== 'produtos' ? supabase
    .from('servicos')
    .select('id, titulo, descricao, preco, fotos, latitude, longitude, endereco, categoria_id, ativo, criado_em, vendedor_id, profiles:vendedor_id (id, nome)')
    .order('criado_em', { ascending: false })
    .limit(24) : Promise.resolve({ data: [] });

  const productQuery = feedState.type !== 'servicos' ? supabase
    .from('produtos')
    .select('id, nome, descricao, preco, fotos, categoria_id, tipo_entrega, loja_id, ativo, criado_em, vendedor_id, profiles:vendedor_id (id, nome), loja:loja_id (id, nome, endereco, latitude, longitude)')
    .order('criado_em', { ascending: false })
    .limit(24) : Promise.resolve({ data: [] });

  const [{ data: services = [] }, { data: products = [] }] = await Promise.all([serviceQuery, productQuery]);
  setLoadingState(false);

  let rows = [
    ...(services || [])
      .filter(item => item.ativo !== false)
      .map(item => ({ ...item, tipo: 'servico', nome: item.titulo })),
    ...(products || [])
      .filter(item => item.ativo !== false)
      .map(item => ({ ...item, tipo: 'produto', titulo: item.nome }))
  ];

  if (feedState.categoria) {
    rows = rows.filter(item => Number(item.categoria_id) === Number(feedState.categoria));
  }

  if (feedState.filtro) {
    const q = feedState.filtro.toLowerCase();
    rows = rows.filter(item => `${item.nome || item.titulo || ''} ${item.descricao || ''}`.toLowerCase().includes(q));
  }

  rows.sort((a, b) => new Date(b.criado_em || 0) - new Date(a.criado_em || 0));
  const items = rows.slice(start, start + feedState.limit);

  const statsEl = document.getElementById('feedStatsText');
  if (statsEl) statsEl.textContent = `${rows.length} item(ns) disponíveis`;

  try {
    const sel = document.getElementById('filtroCategoria');
    if (sel && !sel.dataset.loaded) {
      const { data: cats } = await supabase.from('categorias').select('*').order('nome');
      cats?.forEach(c => sel.insertAdjacentHTML('beforeend', `<option value="${c.id}">${escapeHtml(c.nome)}</option>`));
      sel.dataset.loaded = '1';
    }
  } catch { /* ignore */ }

  if (!items.length) {
    feedState.end = true;
    document.getElementById('vazio').classList.toggle('d-none', start > 0);
    feedState.loading = false;
    return;
  }

  document.getElementById('vazio').classList.add('d-none');
  feed.insertAdjacentHTML('beforeend', items.map((item, idx) => renderFeedCard(item, idx)).join(''));

  document.querySelectorAll('.addCartBtn').forEach(btn => {
    btn.onclick = () => {
      const item = rows.find(x => x.id === Number(btn.dataset.id) && x.tipo === 'produto');
      if (item) addToCart(item);
    };
  });

  document.querySelectorAll('.btnSolicitar').forEach(b => {
    b.onclick = () => solicitar(b.dataset.id, b.dataset.titulo);
  });

  feedState.page++;
  if (rows.length <= start + items.length) feedState.end = true;
  feedState.loading = false;
}

function setupObserver() {
  const sentinel = document.getElementById('feed-sentinel');
  if (observer) observer.disconnect();
  observer = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) loadNextPage(); });
  }, { rootMargin: '450px' });
  if (sentinel) observer.observe(sentinel);
}

async function solicitar(servicoId, titulo) {
  if (!user) {
    showToast('Faça login para solicitar este serviço.', 'warning');
    setTimeout(() => { location.href = 'login.html'; }, 800);
    return;
  }

  const { data: existing } = await supabase
    .from('solicitacoes')
    .select('id, codigo_rastreio')
    .eq('cliente_id', user.id)
    .eq('servico_id', servicoId)
    .in('status', ['pendente', 'aguardando_aprovacao', 'aprovado_admin', 'aceita', 'em_andamento'])
    .limit(1)
    .maybeSingle();

  if (existing) {
    showToast('Já possui uma solicitação ativa para este serviço.', 'info');
    return;
  }

  const { data: serv, error } = await supabase.from('servicos').select('vendedor_id, endereco, latitude, longitude').eq('id', servicoId).single();
  if (error || !serv) {
    showToast('Serviço não encontrado.', 'danger');
    return;
  }

  const codigo = generateTrackingCode('SRV');
  const autoApprove = Boolean(systemConfig.auto_aprovar_pedidos);
  const statusInicial = autoApprove ? 'aprovado_admin' : 'pendente';

  const primaryPayload = {
    cliente_id: user.id,
    servico_id: servicoId,
    vendedor_id: serv.vendedor_id,
    status: statusInicial,
    codigo_rastreio: codigo,
    aprovado_admin: autoApprove,
    aprovado_admin_em: autoApprove ? new Date().toISOString() : null
  };

  const fallbackPayload = {
    cliente_id: user.id,
    servico_id: servicoId,
    vendedor_id: serv.vendedor_id,
    status: statusInicial
  };

  const { data: inserted, error: insertError } = await safeInsert('solicitacoes', primaryPayload, fallbackPayload);
  if (insertError) {
    showToast('Erro ao registrar solicitação: ' + insertError.message, 'danger');
    return;
  }

  await recordTrackingEvent({
    codigo_rastreio: codigo,
    tipo_referencia: 'servico',
    referencia_id: inserted?.id || null,
    status: statusInicial,
    titulo: autoApprove ? 'Serviço aprovado automaticamente' : 'Solicitação enviada para aprovação do Admin',
    descricao: `${titulo} · O vendedor receberá o pedido após aprovação.`,
    ator_id: user.id
  });

  await createNotification({
    user_id: user.id,
    titulo: 'Solicitação registada',
    mensagem: `Pedido ${codigo} (${titulo}) criado. Acompanhe em Rastreio.`,
    tipo: 'success',
    link: `rastreio.html?codigo=${codigo}`
  });

  if (autoApprove) {
    await createNotification({
      user_id: serv.vendedor_id,
      titulo: 'Nova solicitação aprovada',
      mensagem: `Serviço "${titulo}" aprovado e disponível no seu Dashboard.`,
      tipo: 'info',
      link: 'dashboard.html?tab=solicitacoes'
    });
  }

  const waMsg = [
    'Olá Admin! Nova solicitação de serviço no Dumbanengue-mz:',
    `• Serviço: ${titulo}`,
    `• Código: ${codigo}`,
    `• Cliente: ${user.email || user.id}`
  ].join('\n');
  const waUrl = openAdminWhatsApp(waMsg);

  showToast(
    `Solicitação ${codigo} registada! Encaminhando para o WhatsApp do Admin.`,
    'success',
    true,
    { label: 'Abrir WhatsApp do Admin', href: waUrl }
  );
  setTimeout(() => {
    location.href = `rastreio.html?codigo=${encodeURIComponent(codigo)}`;
  }, 1500);
}

// Review modal handler
document.getElementById('btnEnviarAval').onclick = async () => {
  if (!user) {
    showToast('Faça login para avaliar.', 'warning');
    return;
  }
  const estrelas = +document.getElementById('estrelasInput').value;
  const comentario = document.getElementById('comentarioInput').value.trim();

  const { data: existing } = await supabase
    .from('avaliacoes')
    .select('id')
    .eq('cliente_id', user.id)
    .eq('vendedor_id', vendedorAtual)
    .maybeSingle();

  if (existing) {
    showToast('Você só pode avaliar um vendedor uma vez.', 'warning');
    return;
  }

  const { data: s } = await supabase.from('servicos').select('id').eq('vendedor_id', vendedorAtual).limit(1).maybeSingle();
  const { error } = await supabase.from('avaliacoes').insert({
    vendedor_id: vendedorAtual,
    cliente_id: user.id,
    servico_id: s?.id || null,
    estrelas,
    comentario
  });

  if (error) {
    showToast('Erro ao enviar avaliação: ' + error.message, 'danger');
    return;
  }

  showToast('Avaliação enviada!', 'success', true);
  bootstrap.Modal.getInstance(document.getElementById('modalVendedor'))?.hide();
};

document.getElementById('formPesquisa').onsubmit = e => {
  e.preventDefault();
  feedState.filtro = document.getElementById('pesquisa').value;
  feedState.page = 0;
  feedState.end = false;
  document.getElementById('feed').innerHTML = '';
  loadNextPage();
};

document.getElementById('filtroCategoria').onchange = e => {
  feedState.categoria = e.target.value;
  feedState.page = 0;
  feedState.end = false;
  document.getElementById('feed').innerHTML = '';
  loadNextPage();
};

async function fetchSuggestions(q) {
  const sugEl = suggestionsEl();
  if (!q || !q.trim()) { sugEl.style.display = 'none'; return; }
  try {
    const qEsc = q.replace(/%/g, '%25').replace(/_/g, '%5F');
    const [servicosRes, produtosRes] = await Promise.all([
      supabase.from('servicos').select('id,titulo,descricao,ativo').or(`titulo.ilike.%${qEsc}%,descricao.ilike.%${qEsc}%`).order('criado_em', { ascending: false }).limit(5),
      supabase.from('produtos').select('id,nome,descricao,ativo').or(`nome.ilike.%${qEsc}%,descricao.ilike.%${qEsc}%`).order('criado_em', { ascending: false }).limit(5)
    ]);

    const data = [
      ...(servicosRes.data || []).filter(i => i.ativo !== false).map(i => ({ id: i.id, titulo: i.titulo, descricao: i.descricao, tipo: 'servico' })),
      ...(produtosRes.data || []).filter(i => i.ativo !== false).map(i => ({ id: i.id, titulo: i.nome, descricao: i.descricao, tipo: 'produto' }))
    ];
    sugEl.innerHTML = data.map(s => `<a class="list-group-item list-group-item-action" data-title="${escapeHtml(s.titulo)}">${escapeHtml(s.titulo)} <small class="text-muted d-block">${escapeHtml((s.descricao || '').slice(0, 65))}</small></a>`).join('');
    sugEl.style.display = data.length ? 'block' : 'none';
    sugEl.querySelectorAll('.list-group-item').forEach(a => {
      a.onclick = () => {
        document.getElementById('pesquisa').value = a.dataset.title;
        sugEl.style.display = 'none';
        feedState.filtro = a.dataset.title;
        feedState.page = 0;
        feedState.end = false;
        document.getElementById('feed').innerHTML = '';
        loadNextPage();
      };
    });
  } catch { /* ignore */ }
}

const debouncedSuggestions = debounce(q => {
  fetchSuggestions(q);
  feedState.filtro = q;
  feedState.page = 0;
  feedState.end = false;
  document.getElementById('feed').innerHTML = '';
  loadNextPage();
}, 280);

document.getElementById('pesquisa').addEventListener('input', e => {
  const v = e.target.value;
  if (!v) {
    suggestionsEl().style.display = 'none';
    feedState.filtro = '';
    feedState.page = 0;
    feedState.end = false;
    document.getElementById('feed').innerHTML = '';
    loadNextPage();
    return;
  }
  debouncedSuggestions(v);
});

document.addEventListener('click', e => {
  const s = suggestionsEl();
  if (!s) return;
  if (!document.getElementById('formPesquisa').contains(e.target)) s.style.display = 'none';
});

const sentinelEl = document.createElement('div');
sentinelEl.id = 'feed-sentinel';
document.body.appendChild(sentinelEl);

loadNextPage();
setupObserver();
