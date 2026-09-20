import { supabase, WHATSAPP_ADMIN } from './supabase.js';

let user = null;
let vendedorAtual = null;
let feedState = { page: 0, limit: 9, loading: false, end: false, filtro: '', categoria: '' };
let observer = null;
const servicesCache = {};

// debounce helper
function debounce(fn, wait=300){
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(()=>fn(...args), wait); };
}

const suggestionsEl = () => document.getElementById('searchSuggestions');

// ======= SESSÃO =======
const { data: { session } } = await supabase.auth.getSession();
user = session?.user || null;
renderNav();

function renderNav(){
  const el = document.getElementById('navAuth');
  if(user){
    el.innerHTML = `
      <a href="dashboard.html" class="btn btn-light"><i class="bi bi-speedometer2"></i> Dashboard</a>
      <button class="btn btn-outline-light" id="btnSair"><i class="bi bi-box-arrow-right"></i></button>`;
    document.getElementById('btnSair').onclick = async () => {
      await supabase.auth.signOut();
      location.reload();
    };
  } else {
    el.innerHTML = `
      <a href="login.html" class="btn btn-light">Entrar</a>
      <a href="cadastro.html" class="btn btn-warning">Cadastrar</a>`;
  }
}

// ======= FEED (with pagination/infinite scroll) =======
function renderSkeleton(count=6){
  const feed = document.getElementById('feed');
  for(let i=0;i<count;i++){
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

async function loadNextPage(){
  if(feedState.loading || feedState.end) return;
  feedState.loading = true;
  const feed = document.getElementById('feed');
  const start = feedState.page * feedState.limit;
  const end = start + feedState.limit - 1;
  renderSkeleton(3);

  let query = supabase
    .from('servicos')
    .select(`id, titulo, descricao, preco, fotos, latitude, longitude, endereco,
             profiles:vendedor_id (id, nome)`)
    .eq('ativo', true)
    .order('criado_em', { ascending:false })
    .range(start, end);

  if(feedState.categoria) query = query.eq('categoria_id', feedState.categoria);

  const { data, error } = await query;

  // remove skeletons
  document.querySelectorAll('.placeholder-glow').forEach(n => n.remove());

  if(error){ console.error(error); feedState.loading = false; return; }
  console.log('Dados carregados do feed (servicos):', data);

  if(!data || data.length === 0){
    feedState.end = true;
    document.getElementById('vazio').classList.toggle('d-none', start < 1 ? false : true);
    feedState.loading = false;
    return;
  }

  // filter client-side by filtro
  const lista = data.filter(s =>
    !feedState.filtro || s.titulo.toLowerCase().includes(feedState.filtro.toLowerCase()) ||
    s.descricao.toLowerCase().includes(feedState.filtro.toLowerCase())
  );

  // render categories to select (only once)
  try{
    if(!document.getElementById('filtroCategoria').dataset.loaded){
      const { data: cats } = await supabase.from('categorias').select('*').order('nome');
      const sel = document.getElementById('filtroCategoria');
      cats?.forEach(c => sel.insertAdjacentHTML('beforeend', `<option value="${c.id}">${c.nome}</option>`));
      sel.dataset.loaded = '1';
    }
  }catch(err){ console.warn('Erro ao carregar categorias:', err); }

  lista.forEach(s => {
    // Suporta vários formatos de `fotos`: array de strings, array de objetos { publicUrl },
    // ou string JSON armazenada por engano.
    let foto = 'https://via.placeholder.com/400x220?text=Sem+foto';
    const f = s.fotos;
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
    if(f && foto.includes('Sem+foto')) console.warn('Campo fotos presente mas não reconhecido:', f);
    const preco = s.preco ? `${Number(s.preco).toLocaleString('pt-AO')} mzn` : 'A combinar';
    const gps = s.latitude
      ? `https://www.google.com/maps?q=${s.latitude},${s.longitude}`
      : null;

    feed.insertAdjacentHTML('beforeend', `
      <div class="col-md-6 col-lg-4 pop-in" data-id="${s.id}">
        <div class="card h-100 shadow-sm">
          <a href="servico.html?servico=${s.id}"><img src="${foto}" loading="lazy" data-servico="${s.id}" class="card-img-top img-fade" style="height:200px;object-fit:cover" onload="this.classList.add('loaded')" onerror="this.src='https://via.placeholder.com/400x220?text=Sem+foto'"></a>
          <div class="card-body d-flex flex-column">
            <h5 class="card-title"><a href="servico.html?servico=${s.id}" class="openServico text-decoration-none text-dark" data-servico="${s.id}">${s.titulo}</a></h5>
            <p class="small text-muted mb-1">
              <i class="bi bi-person"></i>
              <a href="#" class="linkVendedor text-decoration-none" data-id="${s.profiles.id}" data-nome="${s.profiles.nome}">
                ${s.profiles.nome}
              </a>
            </p>
            <p class="card-text small flex-grow-1">${s.descricao.slice(0,120)}${s.descricao.length>120?'...':''}</p>
            ${gps ? `<p class="small mb-1"><i class="bi bi-geo-alt-fill text-danger"></i> 
              <a href="${gps}" target="_blank">${s.endereco || 'Ver no mapa'}</a></p>` : ''}
            <div class="d-flex justify-content-between align-items-center mt-2">
              <strong class="text-success">${preco}</strong>
            </div>
            <button class="btn btn-success btn-sm mt-2 btnSolicitar"
                    data-id="${s.id}" data-titulo="${s.titulo}">
              <i class="bi bi-whatsapp"></i> Solicitar Serviço
            </button>
          </div>
        </div>
      </div>
    `);
    // cache service
    servicesCache[s.id] = s;
  });
  // Eventos
  document.querySelectorAll('.btnSolicitar').forEach(b => { b.onclick = () => solicitar(b.dataset.id, b.dataset.titulo); });
  document.querySelectorAll('.linkVendedor').forEach(a => { a.onclick = (e) => { e.preventDefault(); abrirVendedor(a.dataset.id, a.dataset.nome); }; });
  // open detail on image/title click (delegation fallback)
  try{
    const feedEl = document.getElementById('feed');
    if(feedEl && !feedEl.dataset.delegation){
      feedEl.addEventListener('click', e => {
        // allow anchor links to behave normally
        if(e.target.closest('a')) return;
        const img = e.target.closest('[data-servico]');
        if(img && img.dataset && img.dataset.servico){ console.log('delegation: img (non-link) click', img.dataset.servico); return; }
        const title = e.target.closest('.openServico');
        if(title && title.dataset && title.dataset.servico){ console.log('delegation: title (non-link) click', title.dataset.servico); return; }
        const card = e.target.closest('[data-id]');
        if(card && card.dataset && card.dataset.id){ console.log('delegation: card click', card.dataset.id); return; }
        console.log('delegation: click no match, target=', e.target);
      });
      feedEl.dataset.delegation = '1';
      console.log('Delegation handler attached to #feed');
    }
  }catch(err){ console.warn('Erro ao adicionar delegation handler:', err); }

  // if page requested a specific service, try to open it when available
  if(feedState.targetServiceId){
    const id = feedState.targetServiceId;
    const el = document.querySelector(`[data-id="${id}"]`);
    if(el){ el.scrollIntoView({behavior:'smooth', block:'center'}); location.href = `servico.html?servico=${id}`; feedState.targetServiceId = null; }
    else {
      console.log('Target service requested not present in DOM, navigating directly to servico page for id', id);
      location.href = `servico.html?servico=${id}`;
      feedState.targetServiceId = null;
    }
  }

  feedState.page++;
  if(data.length < feedState.limit) feedState.end = true;
  feedState.loading = false;
}

// IntersectionObserver to trigger next page when sentinel visible
function setupObserver(){
  const sentinel = document.getElementById('feed-sentinel');
  if(observer) observer.disconnect();
  observer = new IntersectionObserver(entries => {
    entries.forEach(e => { if(e.isIntersecting) loadNextPage(); });
  }, { rootMargin: '500px' });
  if(sentinel) observer.observe(sentinel);
}

// Open service detail modal (fetch if not cached)
async function openServiceModal(id){
  if(!id) return;
  let s = servicesCache[id];
  if(!s){
    const { data, error } = await supabase.from('servicos').select('*').eq('id', id).single();
    if(error || !data){ console.warn('Serviço não encontrado', error); return; }
    s = data; servicesCache[id] = s;
  }

  const fotoMain = document.getElementById('servicoImgMain');
  const thumbs = document.getElementById('servicoThumbs');
  const tituloH = document.getElementById('servicoTituloH');
  const vendedorEl = document.getElementById('servicoVendedor');
  const precoEl = document.getElementById('servicoPreco');
  const descEl = document.getElementById('servicoDescricao');
  const endEl = document.getElementById('servicoEndereco');

  const fotos = Array.isArray(s.fotos) ? s.fotos : (typeof s.fotos==='string' ? (JSON.parse(s.fotos||'[]')||[]) : []);
  const main = fotos[0] || 'https://via.placeholder.com/800x450?text=Sem+foto';
  fotoMain.src = main;
  thumbs.innerHTML = '';
  fotos.forEach((u, i) => {
    const b = document.createElement('div'); b.style.width='72px'; b.style.height='72px'; b.className='border rounded';
    b.innerHTML = `<img src="${u}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;cursor:pointer">`;
    const imgEl = b.querySelector('img'); if(imgEl) imgEl.onclick = () => { fotoMain.src = u; };
    thumbs.appendChild(b);
  });

  tituloH.textContent = s.titulo;
  const vendorId = s.profiles?.id || s.vendedor_id || null;
  const vendorName = s.profiles?.nome || s.vendedor_nome || 'Vendedor';
  vendedorEl.innerHTML = `<a href="#" class="text-decoration-none" id="linkVendedorModal">${vendorName}</a>`;
  const linkVend = document.getElementById('linkVendedorModal');
  if(linkVend) linkVend.onclick = (ev) => { ev.preventDefault(); if(vendorId) abrirVendedor(vendorId, vendorName); };
  precoEl.textContent = s.preco ? `${Number(s.preco).toLocaleString('pt-AO')} mzn` : 'A combinar';
  descEl.textContent = s.descricao || '';
  endEl.innerHTML = s.endereco ? `<i class="bi bi-geo-alt-fill text-danger"></i> <a href="https://www.google.com/maps?q=${s.latitude || ''},${s.longitude || ''}" target="_blank">${s.endereco}</a>` : '';

  // bind solicitar button in modal
  const btnSol = document.getElementById('btnSolicitarModal'); if(btnSol) btnSol.onclick = () => solicitar(id, s.titulo);
  console.log('Abrindo modal para serviço', id);
  new bootstrap.Modal(document.getElementById('modalServico')).show();
}

// ======= SOLICITAR =======
async function solicitar(servicoId, titulo){
  if(!user){ alert('Faça login para solicitar.'); location.href='login.html'; return; }

  // pega vendedor_id
  const { data: serv } = await supabase.from('servicos').select('vendedor_id').eq('id', servicoId).single();

  // registra no histórico
  await supabase.from('solicitacoes').insert({
    cliente_id: user.id,
    servico_id: servicoId,
    vendedor_id: serv.vendedor_id
  });

  // gera link direto
  const link = `${location.origin}/index.html?servico=${servicoId}`;
  const msg = encodeURIComponent(`Quero solicitar esse serviço: ${titulo}\n${link}`);
  window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${msg}`, '_blank');
}

// ======= AVALIAÇÕES / PERFIL VENDEDOR =======
async function abrirVendedor(vendedorId, nome){
  vendedorAtual = vendedorId;
  document.getElementById('nomeVendedor').textContent = nome;

  const { data: avals } = await supabase
    .from('avaliacoes')
    .select('estrelas, comentario, criado_em, profiles:cliente_id(nome)')
    .eq('vendedor_id', vendedorId)
    .order('criado_em', { ascending:false });

  const lista = document.getElementById('listaAvaliacoes');
  const media = avals.length ? (avals.reduce((a,b)=>a+b.estrelas,0)/avals.length).toFixed(1) : '0';
  document.getElementById('mediaEstrelas').innerHTML =
    '★'.repeat(Math.round(media)) + '☆'.repeat(5-Math.round(media)) + ` <span class="text-dark fs-6">${media}/5</span>`;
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

  new bootstrap.Modal('#modalVendedor').show();
}

document.getElementById('btnEnviarAval').onclick = async () => {
  const estrelas = +document.getElementById('estrelasInput').value;
  const comentario = document.getElementById('comentarioInput').value;
  // pega um serviço qualquer do vendedor (obrigatório pela unique)
  const { data: s } = await supabase.from('servicos').select('id').eq('vendedor_id', vendedorAtual).limit(1).single();
  const { error } = await supabase.from('avaliacoes').insert({
    vendedor_id: vendedorAtual, cliente_id: user.id, servico_id: s?.id, estrelas, comentario
  });
  if(error){ alert('Já avaliou ou erro: '+error.message); return; }
  alert('Avaliação enviada!');
  bootstrap.Modal.getInstance(document.getElementById('modalVendedor')).hide();
  carregarFeed();
};

// ======= PESQUISA =======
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

// live suggestions & search-as-you-type
async function fetchSuggestions(q){
  const sugEl = suggestionsEl();
  if(!q || !q.trim()){ sugEl.style.display='none'; return; }
  try{
    const qEsc = q.replace(/%/g,'%25').replace(/_/g,'%5F');
    const orQuery = `titulo.ilike.%${qEsc}%,descricao.ilike.%${qEsc}%`;
    const { data, error } = await supabase.from('servicos')
      .select('id,titulo,descricao')
      .or(orQuery)
      .eq('ativo', true)
      .order('criado_em',{ascending:false})
      .limit(6);
    if(error){ console.warn('Sugestões erro', error); sugEl.style.display='none'; return; }
    sugEl.innerHTML = data.map(s => `<a class="list-group-item list-group-item-action" data-id="${s.id}">${s.titulo} <small class="text-muted d-block">${s.descricao?.slice(0,70) || ''}</small></a>`).join('');
    sugEl.style.display = data.length? 'block' : 'none';
    sugEl.querySelectorAll('.list-group-item').forEach(a => a.onclick = () => {
      document.getElementById('pesquisa').value = a.textContent.trim();
      sugEl.style.display='none';
      feedState.filtro = document.getElementById('pesquisa').value; feedState.page=0; feedState.end=false; document.getElementById('feed').innerHTML=''; loadNextPage();
    });
  }catch(err){ console.warn('Sugestões exception', err); }
}

const debouncedSuggestions = debounce(q => {
  fetchSuggestions(q);
  // also update feed as-you-type
  feedState.filtro = q;
  feedState.page = 0; feedState.end = false; document.getElementById('feed').innerHTML = '';
  loadNextPage();
}, 300);

const searchInput = document.getElementById('pesquisa');
searchInput.addEventListener('input', e => {
  const v = e.target.value;
  if(!v) {
    // empty -> restore
    document.getElementById('searchSuggestions').style.display='none';
    feedState.filtro = '';
    feedState.page = 0; feedState.end = false; document.getElementById('feed').innerHTML = '';
    loadNextPage();
    return;
  }
  debouncedSuggestions(v);
});

// hide suggestions on escape or click outside
document.addEventListener('click', e => {
  const s = suggestionsEl();
  if(!s) return;
  if(!document.getElementById('formPesquisa').contains(e.target)) s.style.display='none';
});
document.addEventListener('keydown', e => { if(e.key === 'Escape') { const s = suggestionsEl(); if(s) s.style.display='none'; } });

// ======= PARAM ?servico= =======
// infinite scroll trigger
// sentinel element used by IntersectionObserver
const sentinelEl = document.createElement('div'); sentinelEl.id='feed-sentinel'; document.body.appendChild(sentinelEl);


const params = new URLSearchParams(location.search);
if(params.get('servico')){
  feedState.filtro = '';
  feedState.targetServiceId = params.get('servico');
  setTimeout(() => { feedState.page = 0; feedState.end = false; document.getElementById('feed').innerHTML=''; loadNextPage(); }, 300);
  setTimeout(() => { setupObserver(); }, 800);
} else {
  loadNextPage();
  setupObserver();
}
