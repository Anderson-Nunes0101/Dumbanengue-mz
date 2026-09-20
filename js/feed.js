import { supabase, WHATSAPP_ADMIN } from './supabase.js';

let user = null;
let vendedorAtual = null;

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

// ======= FEED =======
async function carregarFeed(filtro=''){
  const { data, error } = await supabase
    .from('servicos')
    .select(`id, titulo, descricao, preco, fotos, latitude, longitude, endereco,
             profiles:vendedor_id (id, nome)`)
    .eq('ativo', true)
    .order('criado_em', { ascending:false });

  if(error){ console.error(error); return; }

  const lista = data.filter(s =>
    !filtro || s.titulo.toLowerCase().includes(filtro.toLowerCase()) ||
    s.descricao.toLowerCase().includes(filtro.toLowerCase())
  );

  const feed = document.getElementById('feed');
  feed.innerHTML = '';
  document.getElementById('vazio').classList.toggle('d-none', lista.length > 0);

  lista.forEach(s => {
    const foto = s.fotos?.[0] || 'https://via.placeholder.com/400x220?text=Sem+foto';
    const preco = s.preco ? `${Number(s.preco).toLocaleString('pt-AO')} mzn` : 'A combinar';
    const gps = s.latitude
      ? `https://www.google.com/maps?q=${s.latitude},${s.longitude}`
      : null;

    feed.insertAdjacentHTML('beforeend', `
      <div class="col-md-6 col-lg-4">
        <div class="card h-100 shadow-sm">
          <img src="${foto}" class="card-img-top" style="height:200px;object-fit:cover">
          <div class="card-body d-flex flex-column">
            <h5 class="card-title">${s.titulo}</h5>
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
  });

  // Eventos
  document.querySelectorAll('.btnSolicitar').forEach(b => {
    b.onclick = () => solicitar(b.dataset.id, b.dataset.titulo);
  });
  document.querySelectorAll('.linkVendedor').forEach(a => {
    a.onclick = (e) => { e.preventDefault(); abrirVendedor(a.dataset.id, a.dataset.nome); };
  });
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
  carregarFeed(document.getElementById('pesquisa').value);
};

// ======= PARAM ?servico= =======
const params = new URLSearchParams(location.search);
if(params.get('servico')){
  // rola/realça — simplificado
  setTimeout(() => carregarFeed(), 300);
} else carregarFeed();
