import { supabase, WHATSAPP_ADMIN, PRECO_SUBSCRICAO } from './supabase.js';

let user, perfil;

const { data:{ session } } = await supabase.auth.getSession();
if(!session){ location.href = 'login.html'; }
user = session.user;

const { data: p } = await supabase.from('profiles').select('*').eq('id', user.id).single();
perfil = p;

// Render inicial
document.querySelectorAll('#menu a').forEach(a => a.onclick = () => {
  document.querySelectorAll('#menu a').forEach(x=>x.classList.remove('active'));
  a.classList.add('active');
  render(a.dataset.tab);
});

document.getElementById('btnSair').onclick = async () => {
  await supabase.auth.signOut(); location.href='login.html';
};

function render(tab){
  const c = document.getElementById('conteudo');
  if(tab==='perfil') return tabPerfil(c);
  if(tab==='publicar') return tabPublicar(c);
  if(tab==='meus') return tabMeus(c);
  if(tab==='solicitacoes') return tabSolicitacoes(c);
  if(tab==='subscricao') return tabSubscricao(c);
  if(tab==='estatisticas') return tabEstatisticas(c);
}
render('perfil');

/* ---------- PERFIL ---------- */
function tabPerfil(c){
  c.innerHTML = `
    <div class="card shadow-sm">
      <div class="card-body">
        <h5>Meu Perfil</h5>
        <p><strong>Nome:</strong> ${perfil.nome}</p>
        <p><strong>Email:</strong> ${perfil.email}</p>
        <p><strong>Telefone:</strong> ${perfil.numero}</p>
        <p><strong>Tipo:</strong> <span class="badge bg-info">${perfil.role}</span></p>
        <p><strong>Subscrição:</strong> ${perfil.subscricao_ativa ? '<span class="badge bg-success">Ativa</span>' : '<span class="badge bg-secondary">Inativa</span>'}</p>
      </div>
    </div>`;
}

/* ---------- PUBLICAR ---------- */
async function tabPublicar(c){
  if(perfil.role==='cliente'){ c.innerHTML='<div class="alert alert-warning">Apenas vendedores podem publicar.</div>'; return; }
  if(!perfil.subscricao_ativa){ c.innerHTML='<div class="alert alert-warning">Precisa de subscrição ativa. Vá a "Subscrição".</div>'; return; }

  const { data: cats } = await supabase.from('categorias').select('*');
  c.innerHTML = `
    <div class="card shadow-sm">
      <div class="card-body">
        <h5>Publicar Serviço</h5>
        <form id="formServico">
          <input class="form-control mb-2" name="titulo" placeholder="Título" required>
          <textarea class="form-control mb-2" name="descricao" placeholder="Descrição, preços, etc." rows="3" required></textarea>
          <input class="form-control mb-2" name="preco" type="number" step="0.01" placeholder="Preço (mzn)">
          <select class="form-select mb-2" name="categoria_id" required>
            <option value="">Categoria...</option>
            ${cats.map(x=>`<option value="${x.id}">${x.nome}</option>`).join('')}
          </select>
          <label class="form-label">Fotos (máx 5)</label>
          <input type="file" class="form-control mb-2" id="fotos" accept="image/*" multiple>
          <label class="form-label">Localização</label>
          <input class="form-control mb-1" id="endereco" placeholder="Ex: Maputo,Marracuene">
          <button type="button" class="btn btn-outline-secondary btn-sm mb-2" id="btnGeo">
            <i class="bi bi-geo-alt"></i> Usar minha localização atual
          </button>
          <input type="hidden" id="lat"><input type="hidden" id="lng">
          <div id="mapaPreview" class="mb-2 small text-muted"></div>
          <button class="btn btn-primary w-100">Publicar</button>
        </form>
        <div id="msgPub" class="mt-2"></div>
      </div>
    </div>`;

  document.getElementById('btnGeo').onclick = () => {
    navigator.geolocation.getCurrentPosition(pos => {
      document.getElementById('lat').value = pos.coords.latitude;
      document.getElementById('lng').value = pos.coords.longitude;
      document.getElementById('mapaPreview').innerHTML =
        `📍 <a target="_blank" href="https://www.google.com/maps?q=${pos.coords.latitude},${pos.coords.longitude}">Ver no mapa</a>`;
    });
  };

  document.getElementById('formServico').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const files = document.getElementById('fotos').files;
    if(files.length > 5){ alert('Máximo 5 fotos'); return; }

    const urls = [];
    for(const file of files){
      const path = `${user.id}/${Date.now()}_${file.name}`;
      const { error } = await supabase.storage.from('servicos').upload(path, file);
      if(!error){
        const { data } = supabase.storage.from('servicos').getPublicUrl(path);
        urls.push(data.publicUrl);
      }
    }

    const { error } = await supabase.from('servicos').insert({
      vendedor_id: user.id,
      titulo: f.get('titulo'),
      descricao: f.get('descricao'),
      preco: f.get('preco') ? parseFloat(f.get('preco')) : null,
      categoria_id: parseInt(f.get('categoria_id')),
      fotos: urls,
      endereco: document.getElementById('endereco').value,
      latitude: parseFloat(document.getElementById('lat').value) || null,
      longitude: parseFloat(document.getElementById('lng').value) || null
    });
    document.getElementById('msgPub').innerHTML = error
      ? `<div class="alert alert-danger">${error.message}</div>`
      : `<div class="alert alert-success">Publicado com sucesso!</div>`;
  };
}

/* ---------- MEUS SERVIÇOS ---------- */
async function tabMeus(c){
  const { data } = await supabase.from('servicos').select('*').eq('vendedor_id', user.id).order('criado_em',{ascending:false});
  c.innerHTML = `<h5>Meus Serviços</h5>${data?.length? data.map(s=>`
    <div class="card mb-2"><div class="card-body d-flex justify-content-between">
      <div><strong>${s.titulo}</strong><br><small class="text-muted">${s.descricao.slice(0,80)}</small></div>
      <button class="btn btn-sm btn-outline-danger btnDel" data-id="${s.id}"><i class="bi bi-trash"></i></button>
    </div></div>
  `).join('') : '<p class="text-muted">Nada publicado.</p>'}`;
  document.querySelectorAll('.btnDel').forEach(b => b.onclick = async () => {
    if(!confirm('Eliminar?')) return;
    await supabase.from('servicos').delete().eq('id', b.dataset.id);
    tabMeus(c);
  });
}

/* ---------- SOLICITAÇÕES ---------- */
async function tabSolicitacoes(c){
  const { data } = await supabase
    .from('solicitacoes')
    .select('*, servicos(titulo), profiles:cliente_id(nome)')
    .order('criado_em',{ascending:false});
  c.innerHTML = `<h5>Histórico de Solicitações</h5>${data?.length? data.map(s=>`
    <div class="border rounded p-2 mb-2">
      <strong>${s.servicos?.titulo}</strong> - ${s.profiles?.nome}
      <span class="badge bg-secondary">${s.status}</span>
      <br><small class="text-muted">${new Date(s.criado_em).toLocaleString()}</small>
    </div>`).join('') : '<p class="text-muted">Sem solicitações.</p>'}`;
}

/* ---------- SUBSCRIÇÃO ---------- */
async function tabSubscricao(c){
  if(perfil.role!=='vendedor'){ c.innerHTML='<div class="alert alert-warning">Só para vendedores.</div>'; return; }
  c.innerHTML = `
    <div class="card shadow-sm">
      <div class="card-body">
        <h5><i class="bi bi-star-fill text-warning"></i> Subscrição Vendedor</h5>
        <p>Preço: <strong>${PRECO_SUBSCRICAO}</strong></p>
        <p>Estado: ${perfil.subscricao_ativa ? '<span class="badge bg-success">Ativa</span>' : '<span class="badge bg-secondary">Inativa</span>'}</p>
        <button class="btn btn-success" id="btnSub">
          <i class="bi bi-whatsapp"></i> Fazer Subscrição
        </button>
      </div>
    </div>`;
  document.getElementById('btnSub').onclick = async () => {
    await supabase.from('pedidos_subscricao').insert({ vendedor_id: user.id });
    const msg = encodeURIComponent(`Quero fazer subscrição (vendedor: ${perfil.nome} - ${perfil.email})`);
    window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${msg}`, '_blank');
    alert('Pedido enviado! Aguarde aprovação do admin.');
  };
}

/* ---------- ESTATÍSTICAS ---------- */
async function tabEstatisticas(c){
  const { count: totalServ } = await supabase.from('servicos').select('*',{count:'exact',head:true}).eq('vendedor_id', user.id);
  const { count: totalSol } = await supabase.from('solicitacoes').select('*',{count:'exact',head:true}).eq('vendedor_id', user.id);
  const { data: avals } = await supabase.from('avaliacoes').select('estrelas').eq('vendedor_id', user.id);
  const media = avals?.length ? (avals.reduce((a,b)=>a+b.estrelas,0)/avals.length).toFixed(1) : '—';
  c.innerHTML = `
    <h5>Estatísticas</h5>
    <div class="row g-3">
      <div class="col-md-4"><div class="card text-center p-3"><h2>${totalServ||0}</h2>Serviços</div></div>
      <div class="col-md-4"><div class="card text-center p-3"><h2>${totalSol||0}</h2>Solicitações</div></div>
      <div class="col-md-4"><div class="card text-center p-3"><h2>${media}★</h2>Avaliação</h2></div></div>
    </div>`;
}
