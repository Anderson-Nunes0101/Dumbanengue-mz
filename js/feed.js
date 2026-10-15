import { supabase, WHATSAPP_ADMIN, announceText } from './supabase.js';

let user = null;
let vendedorAtual = null;
let feedState = { page: 0, limit: 9, loading: false, end: false, filtro: '', categoria: '', type: 'todos', targetServiceId: null };
let observer = null;
const servicesCache = {};
const CART_KEY = 'dumbanengue_cart_v1';

function getCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartCount();
}

function updateCartCount() {
  const count = getCart().reduce((sum, item) => sum + (Number(item.quantidade) || 1), 0);
  const badge = document.getElementById('cartCount');
  if (badge) badge.textContent = String(count);
}

function debounce(fn, wait = 300){
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

const suggestionsEl = () => document.getElementById('searchSuggestions');

const { data: { session } } = await supabase.auth.getSession();
user = session?.user || null;
renderNav();
showRulesModal();
renderTypeFilters();

function renderNav(){
  const el = document.getElementById('navAuth');
  if(user){
    el.innerHTML = `
      <a href="dashboard.html" class="btn btn-light"><i class="bi bi-speedometer2"></i> Dashboard</a>
      <a href="carrinho.html" class="btn btn-warning position-relative"><i class="bi bi-cart3"></i> Carrinho <span id="cartCount" class="badge text-bg-dark">0</span></a>
      <button class="btn btn-outline-light" id="btnSair"><i class="bi bi-box-arrow-right"></i></button>`;
    document.getElementById('btnSair').onclick = async () => {
      await supabase.auth.signOut();
      location.reload();
    };
  } else {
    el.innerHTML = `
      <a href="login.html" class="btn btn-light">Entrar</a>
      <a href="cadastro.html" class="btn btn-warning">Cadastrar</a>
      <a href="carrinho.html" class="btn btn-warning position-relative"><i class="bi bi-cart3"></i> Carrinho <span id="cartCount" class="badge text-bg-dark">0</span></a>`;
  }
  updateCartCount();
}

function renderTypeFilters(){
  const el = document.getElementById('tipoFilters');
  if(!el) return;
  const buttons = [
    { value: 'todos', label: 'Todos' },
    { value: 'servicos', label: 'Serviços' },
    { value: 'produtos', label: 'Produtos' }
  ];
  el.innerHTML = buttons.map(button => `
    <button type="button" class="btn btn-sm ${button.value === 'todos' ? 'btn-primary' : 'btn-outline-primary'} filterType" data-type="${button.value}">${button.label}</button>
  `).join('');

  el.querySelectorAll('.filterType').forEach(btn => {
    btn.onclick = () => {
      feedState.type = btn.dataset.type;
      feedState.page = 0; feedState.end = false;
      document.getElementById('feed').innerHTML = '';
      el.querySelectorAll('.filterType').forEach(item => item.classList.toggle('btn-primary', item.dataset.type === feedState.type));
      el.querySelectorAll('.filterType').forEach(item => item.classList.toggle('btn-outline-primary', item.dataset.type !== feedState.type));
      loadNextPage();
    };
  });
}

function showRulesModal(){
  const key = 'dumbanengue-regras-ok';
  if(localStorage.getItem(key) === '1') return;
  const modalEl = document.getElementById('modalRegras');
  if(!modalEl) return;
  const modal = new bootstrap.Modal(modalEl);
  const okBtn = document.getElementById('btnOkRegras');
  okBtn.onclick = () => {
    localStorage.setItem(key, '1');
    modal.hide();
    announceText('Regras do mundo do serviço, ok');
  };
  modal.show();
}

function renderSkeleton(count = 6){
  const feed = document.getElementById('feed');
  for(let i = 0; i < count; i++){
    feed.insertAdjacentHTML('beforeend', `
      <div class="col-md-6 col-lg-4">
        <div class="card h-100 shadow-sm placeholder-glow">
          <div class="placeholder-img"></div>
          <div class="card-body">
            <h5 class="placeholder col-6"></h5>
            <p class="placeholder col-7"></p>
          </div>
        </div>
      </div>
    `);
  }
}

function setLoadingState(loading){
  const el = document.getElementById('feedLoading');
  if(el){
    el.classList.toggle('d-none', !loading);
    el.innerHTML = '<span class="loading-spinner me-2"></span>Carregando produtos e serviços...';
  }
}

function getItemPhoto(item){
  let foto = 'https://via.placeholder.com/400x220?text=Sem+foto';
  const f = item.fotos;
  try{
    if(Array.isArray(f) && f.length){
      if(typeof f[0] === 'string') foto = f[0];
      else if(f[0] && (f[0].publicUrl || f[0].url)) foto = f[0].publicUrl || f[0].url;
    } else if(typeof f === 'string' && f.trim()){
      try{
        const parsed = JSON.parse(f);
        if(Array.isArray(parsed) && parsed[0]) foto = parsed[0];
        else if(typeof parsed === 'string') foto = parsed;
      }catch(err){
        if(f.startsWith('http')) foto = f;
      }
    }
  }catch(err){ console.warn('Erro ao processar campo fotos:', err, f); }
  return foto;
}

function formatPrice(value){
  return Number(value || 0).toLocaleString('pt-AO', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' mzn';
}

function addToCart(item){
  const cart = getCart();
  const key = `${item.tipo}:${item.id}`;
  const existing = cart.find(i => `${i.tipo}:${i.id}` === key);
  if(existing){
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
      entrega: item.tipo_entrega || 'imediata',
      quantidade: 1,
      categoria_id: item.categoria_id || null
    });
  }
  saveCart(cart);
  alert('Produto adicionado ao carrinho.');
}

function renderFeedCard(item){
  const foto = getItemPhoto(item);
  const isProduto = item.tipo === 'produto';
  const label = isProduto ? `Produto • ${item.tipo_entrega || 'imediata'}` : 'Serviço';
  const preco = isProduto ? formatPrice(item.preco) : (item.preco ? `${Number(item.preco).toLocaleString('pt-AO')} mzn` : 'A combinar');
  const actionButton = isProduto
    ? `<button class="btn btn-success btn-sm mt-2 addCartBtn" data-id="${item.id}" data-tipo="produto" data-nome="${item.nome}"><i class="bi bi-cart-plus"></i> Adicionar ao carrinho</button>`
    : `<button class="btn btn-success btn-sm mt-2 btnSolicitar" data-id="${item.id}" data-titulo="${item.titulo}"><i class="bi bi-whatsapp"></i> Solicitar Serviço</button>`;

  const lojaNome = isProduto && item.loja?.nome ? `<div class="small text-muted mb-1"><i class="bi bi-shop"></i> ${item.loja.nome}</div>` : isProduto ? '<div class="small text-muted mb-1"><i class="bi bi-shop"></i> Produto independente</div>' : '';

  return `
    <div class="col-md-6 col-lg-4 pop-in" data-id="${item.id}" data-type="${item.tipo}">
      <div class="card h-100 shadow-sm service-card">
        <a href="${isProduto ? `produto.html?produto=${item.id}` : `servico.html?servico=${item.id}`}"><img src="${foto}" loading="lazy" data-servico="${item.id}" class="card-img-top img-fade" style="height:200px;object-fit:cover" onload="this.classList.add('loaded')" onerror="this.src='https://via.placeholder.com/400x220?text=Sem+foto'"></a>
        <div class="card-body d-flex flex-column">
          <span class="small text-primary fw-semibold">${label}</span>
          <h5 class="card-title"><a href="${isProduto ? `produto.html?produto=${item.id}` : `servico.html?servico=${item.id}`}" class="text-decoration-none text-dark">${item.nome || item.titulo}</a></h5>
          <p class="small text-muted mb-1"><i class="bi bi-person"></i> ${item.profiles?.nome || 'Vendedor'}</p>
          ${lojaNome}
          <p class="card-text small flex-grow-1">${(item.descricao || '').slice(0,120)}${(item.descricao || '').length > 120 ? '...' : ''}</p>
          <div class="d-flex justify-content-between align-items-center mt-2">
            <strong class="text-success">${preco}</strong>
          </div>
          ${actionButton}
        </div>
      </div>
    </div>
  `;
}

async function loadNextPage(){
  if(feedState.loading || feedState.end) return;
  feedState.loading = true;
  setLoadingState(true);

  const feed = document.getElementById('feed');
  const start = feedState.page * feedState.limit;
  renderSkeleton(3);

  const serviceQuery = feedState.type !== 'produtos' ? supabase
    .from('servicos')
    .select('id, titulo, descricao, preco, fotos, latitude, longitude, endereco, categoria_id, ativo, criado_em, profiles:vendedor_id (id, nome)')
    .order('criado_em', { ascending:false })
    .limit(20) : Promise.resolve({ data: [] });

  const productQuery = feedState.type !== 'servicos' ? supabase
    .from('produtos')
    .select('id, nome, descricao, preco, fotos, categoria_id, tipo_entrega, loja_id, ativo, criado_em, profiles:vendedor_id (id, nome), loja:loja_id (id, nome)')
    .order('criado_em', { ascending:false })
    .limit(20) : Promise.resolve({ data: [] });

  const [{ data: services = [] }, { data: products = [] }] = await Promise.all([serviceQuery, productQuery]);
  document.querySelectorAll('.placeholder-glow').forEach(n => n.remove());
  setLoadingState(false);

  let rows = [
    ...services
      .filter(item => item.ativo !== false)
      .map(item => ({ ...item, tipo: 'servico', nome: item.titulo, vendedor_id: item.vendedor_id, profiles: item.profiles })),
    ...products
      .filter(item => item.ativo !== false)
      .map(item => ({ ...item, tipo: 'produto', titulo: item.nome, vendedor_id: item.vendedor_id, profiles: item.profiles }))
  ];

  if(feedState.categoria){
    rows = rows.filter(item => Number(item.categoria_id) === Number(feedState.categoria));
  }

  if(feedState.filtro){
    const q = feedState.filtro.toLowerCase();
    rows = rows.filter(item => `${item.nome || item.titulo || ''} ${item.descricao || ''}`.toLowerCase().includes(q));
  }

  rows.sort((a, b) => new Date(b.criado_em || 0) - new Date(a.criado_em || 0));
  const items = rows.slice(start, start + feedState.limit);

  try{
    if(!document.getElementById('filtroCategoria').dataset.loaded){
      const { data: cats } = await supabase.from('categorias').select('*').order('nome');
      const sel = document.getElementById('filtroCategoria');
      cats?.forEach(c => sel.insertAdjacentHTML('beforeend', `<option value="${c.id}">${c.nome}</option>`));
      sel.dataset.loaded = '1';
    }
  }catch(err){ console.warn('Erro ao carregar categorias:', err); }

  if (!items.length) {
    feedState.end = true;
    document.getElementById('vazio').classList.toggle('d-none', start < 1 ? false : true);
    feedState.loading = false;
    return;
  }

  feed.insertAdjacentHTML('beforeend', items.map(renderFeedCard).join(''));

  document.querySelectorAll('.addCartBtn').forEach(btn => {
    btn.onclick = () => addToCart({
      id: Number(btn.dataset.id),
      tipo: 'produto',
      nome: btn.dataset.nome,
      preco: Number(rows.find(item => item.id === Number(btn.dataset.id) && item.tipo === 'produto')?.preco || 0),
      fotos: rows.find(item => item.id === Number(btn.dataset.id) && item.tipo === 'produto')?.fotos || [],
      vendedor_id: rows.find(item => item.id === Number(btn.dataset.id) && item.tipo === 'produto')?.vendedor_id || null,
      categoria_id: rows.find(item => item.id === Number(btn.dataset.id) && item.tipo === 'produto')?.categoria_id || null,
      tipo_entrega: rows.find(item => item.id === Number(btn.dataset.id) && item.tipo === 'produto')?.tipo_entrega || 'imediata'
    });
  });

  document.querySelectorAll('.btnSolicitar').forEach(b => {
    b.onclick = () => solicitar(b.dataset.id, b.dataset.titulo);
  });

  feedState.page++;
  if(rows.length <= start + items.length) feedState.end = true;
  feedState.loading = false;
}

function setupObserver(){
  const sentinel = document.getElementById('feed-sentinel');
  if(observer) observer.disconnect();
  observer = new IntersectionObserver(entries => {
    entries.forEach(e => { if(e.isIntersecting) loadNextPage(); });
  }, { rootMargin: '500px' });
  if(sentinel) observer.observe(sentinel);
}

async function solicitar(servicoId, titulo){
  if(!user){
    alert('Faça login para solicitar.');
    location.href = 'login.html';
    return;
  }

  const { data: existing } = await supabase
    .from('solicitacoes')
    .select('id')
    .eq('cliente_id', user.id)
    .eq('servico_id', servicoId)
    .limit(1)
    .maybeSingle();

  if(existing){
    alert('Você já solicitou este serviço.');
    return;
  }

  const { data: serv, error } = await supabase.from('servicos').select('vendedor_id').eq('id', servicoId).single();
  if(error || !serv){
    alert('Serviço não foi encontrado.');
    return;
  }

  const { error: insertError } = await supabase.from('solicitacoes').insert({
    cliente_id: user.id,
    servico_id: servicoId,
    vendedor_id: serv.vendedor_id,
    status: 'pendente'
  });

  if(insertError){
    alert('Não foi possível registrar a solicitação: ' + insertError.message);
    return;
  }

  const link = `${location.origin}/index.html?servico=${servicoId}`;
  const msg = encodeURIComponent(`Quero solicitar esse serviço: ${titulo}\n${link}`);
  window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${msg}`, '_blank');
  announceText('Solicitação enviada');
  alert('Solicitação enviada com sucesso!');
}

async function abrirVendedor(vendedorId, nome){
  vendedorAtual = vendedorId;
  document.getElementById('nomeVendedor').textContent = nome;

  let avals = [];
  try{
    const { data } = await supabase
      .from('avaliacoes')
      .select('estrelas, comentario, criado_em, profiles:cliente_id(nome)')
      .eq('vendedor_id', vendedorId)
      .order('criado_em', { ascending:false });
    avals = data || [];
  }catch(err){ console.warn('Erro ao carregar avaliações:', err); }

  const lista = document.getElementById('listaAvaliacoes');
  const media = avals.length ? (avals.reduce((a,b)=>a+b.estrelas,0)/avals.length).toFixed(1) : '0';
  document.getElementById('mediaEstrelas').innerHTML = '★'.repeat(Math.round(Number(media))) + '☆'.repeat(5 - Math.round(Number(media))) + ` <span class="text-dark fs-6">${media}/5</span>`;
  document.getElementById('totalAval').textContent = `${avals.length} avaliação(ões)`;

  lista.innerHTML = avals.length ? avals.map(a => `
    <div class="border rounded p-2 mb-2">
      <strong>${a.profiles?.nome || 'Anónimo'}</strong>
      <span class="text-warning">${'★'.repeat(a.estrelas)}</span>
      <p class="mb-0 small">${a.comentario || ''}</p>
    </div>
  `).join('') : '<p class="text-muted small">Sem avaliações ainda.</p>';

  document.getElementById('avisoLogin').textContent = user ? '' : 'Faça login para avaliar.';
  document.getElementById('btnEnviarAval').disabled = !user;
  const btnDeleteAval = document.getElementById('btnDeleteAval');
  if (btnDeleteAval) {
    btnDeleteAval.style.display = 'none';
  }

  if(user){
    const { data: review } = await supabase
      .from('avaliacoes')
      .select('id')
      .eq('vendedor_id', vendedorId)
      .eq('cliente_id', user.id)
      .maybeSingle();
    if(review && btnDeleteAval){
      btnDeleteAval.style.display = 'inline-block';
      btnDeleteAval.onclick = async () => {
        await supabase.from('avaliacoes').delete().eq('id', review.id);
        bootstrap.Modal.getInstance(document.getElementById('modalVendedor')).hide();
        alert('Comentário eliminado.');
      };
    }
  }

  new bootstrap.Modal('#modalVendedor').show();
}

document.getElementById('btnEnviarAval').onclick = async () => {
  if(!user){
    alert('Faça login para avaliar.');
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

  if(existing){
    alert('Você só pode avaliar um vendedor uma vez.');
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

  if(error){
    alert('Já avaliou ou erro: ' + error.message);
    return;
  }

  alert('Avaliação enviada!');
  announceText('Avaliação enviada');
  bootstrap.Modal.getInstance(document.getElementById('modalVendedor')).hide();
}

document.getElementById('formPesquisa').onsubmit = e => {
  e.preventDefault();
  feedState.filtro = document.getElementById('pesquisa').value;
  feedState.page = 0; feedState.end = false; document.getElementById('feed').innerHTML = '';
  loadNextPage();
};

document.getElementById('filtroCategoria').onchange = e => {
  feedState.categoria = e.target.value;
  feedState.page = 0; feedState.end = false; document.getElementById('feed').innerHTML = '';
  loadNextPage();
};

async function fetchSuggestions(q){
  const sugEl = suggestionsEl();
  if(!q || !q.trim()){ sugEl.style.display = 'none'; return; }
  try{
    const qEsc = q.replace(/%/g,'%25').replace(/_/g,'%5F');
    const orQuery = `titulo.ilike.%${qEsc}%,descricao.ilike.%${qEsc}%`;
    const [servicosRes, produtosRes] = await Promise.all([
      supabase.from('servicos').select('id,titulo,descricao,ativo').or(orQuery).order('criado_em', { ascending:false }).limit(6),
      supabase.from('produtos').select('id,nome,descricao,ativo').or(`nome.ilike.%${qEsc}%,descricao.ilike.%${qEsc}%`).order('criado_em', { ascending:false }).limit(6)
    ]);

    const servicosFiltrados = (servicosRes.data || []).filter(item => item.ativo !== false);
    const produtosFiltrados = (produtosRes.data || []).filter(item => item.ativo !== false);
    const data = [
      ...servicosFiltrados.map(item => ({ id: item.id, titulo: item.titulo, descricao: item.descricao, tipo: 'servico' })),
      ...produtosFiltrados.map(item => ({ id: item.id, titulo: item.nome, descricao: item.descricao, tipo: 'produto' }))
    ];
    sugEl.innerHTML = data.map(s => `<a class="list-group-item list-group-item-action" data-id="${s.id}" data-tipo="${s.tipo}">${s.titulo} <small class="text-muted d-block">${s.descricao?.slice(0,70) || ''}</small></a>`).join('');
    sugEl.style.display = data.length ? 'block' : 'none';
    sugEl.querySelectorAll('.list-group-item').forEach(a => a.onclick = () => {
      document.getElementById('pesquisa').value = a.textContent.trim();
      sugEl.style.display = 'none';
      feedState.filtro = document.getElementById('pesquisa').value;
      feedState.page = 0; feedState.end = false; document.getElementById('feed').innerHTML = '';
      loadNextPage();
    });
  }catch(err){ console.warn('Sugestões exception', err); }
}

const debouncedSuggestions = debounce(q => {
  fetchSuggestions(q);
  feedState.filtro = q;
  feedState.page = 0; feedState.end = false; document.getElementById('feed').innerHTML = '';
  loadNextPage();
}, 300);

const searchInput = document.getElementById('pesquisa');
searchInput.addEventListener('input', e => {
  const v = e.target.value;
  if(!v){
    document.getElementById('searchSuggestions').style.display='none';
    feedState.filtro = '';
    feedState.page = 0; feedState.end = false; document.getElementById('feed').innerHTML = '';
    loadNextPage();
    return;
  }
  debouncedSuggestions(v);
});

document.addEventListener('click', e => {
  const s = suggestionsEl();
  if(!s) return;
  if(!document.getElementById('formPesquisa').contains(e.target)) s.style.display = 'none';
});

document.addEventListener('keydown', e => { if(e.key === 'Escape') { const s = suggestionsEl(); if(s) s.style.display='none'; } });

const sentinelEl = document.createElement('div');
sentinelEl.id = 'feed-sentinel';
document.body.appendChild(sentinelEl);

const params = new URLSearchParams(location.search);
if(params.get('servico')){
  feedState.filtro = '';
  feedState.targetServiceId = params.get('servico');
  setTimeout(() => { feedState.page = 0; feedState.end = false; document.getElementById('feed').innerHTML = ''; loadNextPage(); }, 300);
  setTimeout(() => { setupObserver(); }, 800);
} else {
  loadNextPage();
  setupObserver();
}
