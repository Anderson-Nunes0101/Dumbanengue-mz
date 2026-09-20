import { supabase } from './supabase.js';

const { data:{ session } } = await supabase.auth.getSession();
if(!session){ location.href = 'login.html'; }
const user = session.user;

// verifica admin
const { data: perfil } = await supabase.from('profiles').select('role').eq('id', user.id).single();
if(perfil.role !== 'admin'){
  alert('Acesso negado.');
  location.href = 'index.html';
}

document.getElementById('sair').onclick = async () => {
  await supabase.auth.signOut(); location.href = 'login.html';
};

document.querySelectorAll('#tabs a').forEach(a => a.onclick = () => {
  document.querySelectorAll('#tabs a').forEach(x=>x.classList.remove('active'));
  a.classList.add('active');
  rota(a.dataset.t);
});
rota('servicos');

function rota(t){
  if(t==='servicos') return renderServicos();
  if(t==='utilizadores') return renderUsers();
  if(t==='pedidos') return renderPedidos();
  if(t==='avaliacoes') return renderAvals();
}

/* SERVIÇOS */
async function renderServicos(){
  const { data } = await supabase.from('servicos')
    .select('*, profiles:vendedor_id(nome,email)')
    .order('criado_em',{ascending:false});

  document.getElementById('conteudo').innerHTML = `
    <h5>Serviços (${data.length})</h5>
    <table class="table table-dark table-striped">
      <thead><tr><th>Título</th><th>Vendedor</th><th>Preço</th><th>Estado</th><th>Ações</th></tr></thead>
      <tbody>${data.map(s=>`
        <tr>
          <td>${s.titulo}</td>
          <td>${s.profiles?.nome}<br><small>${s.profiles?.email}</small></td>
          <td>${s.preco||'-'}</td>
          <td><span class="badge ${s.ativo?'bg-success':'bg-secondary'}">${s.ativo?'Ativo':'Oculto'}</span></td>
          <td>
            <button class="btn btn-sm btn-warning btnEdit" data-id="${s.id}">Editar</button>
            <button class="btn btn-sm btn-danger btnDel" data-id="${s.id}">Eliminar</button>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>`;

  document.querySelectorAll('.btnDel').forEach(b => b.onclick = async () => {
    if(!confirm('Eliminar serviço?')) return;
    await supabase.from('servicos').delete().eq('id', b.dataset.id);
    renderServicos();
  });

  document.querySelectorAll('.btnEdit').forEach(b => b.onclick = async () => {
    const s = data.find(x => x.id === b.dataset.id);
    const titulo = prompt('Novo título:', s.titulo);
    if(titulo===null) return;
    const descricao = prompt('Nova descrição:', s.descricao);
    if(descricao===null) return;
    const preco = prompt('Novo preço:', s.preco||'');
    await supabase.from('servicos').update({
      titulo, descricao, preco: preco?parseFloat(preco):null
    }).eq('id', s.id);
    renderServicos();
  });
}

/* USERS */
async function renderUsers(){
  const q = prompt('Pesquisar nome/email (vazio = todos):') ?? '';
  let query = supabase.from('profiles').select('*').order('criado_em',{ascending:false});
  if(q) query = query.or(`nome.ilike.%${q}%,email.ilike.%${q}%`);
  const { data } = await query;

  document.getElementById('conteudo').innerHTML = `
    <h5>Utilizadores</h5>
    <table class="table table-dark table-striped">
      <thead><tr><th>Nome</th><th>Email</th><th>Contacto</th><th>Role</th><th>Subsc.</th></tr></thead>
      <tbody>${data.map(u=>`
        <tr><td>${u.nome}</td><td>${u.email}</td>
        <td>${u.numero||'-'}</td>
        <td><span class="badge bg-info">${u.role}</span></td>
        <td>${u.subscricao_ativa?'<span class="badge bg-success">Ativa</span>':'<span class="badge bg-secondary">Inativa</span>'}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

/* PEDIDOS */
async function renderPedidos(){
  const { data } = await supabase.from('pedidos_subscricao')
    .select('*, profiles:vendedor_id(nome,email,numero)')
    .order('criado_em',{ascending:false});
  document.getElementById('conteudo').innerHTML = `
    <h5>Pedidos de Subscrição</h5>
    <table class="table table-dark table-striped">
      <thead><tr><th>Vendedor</th><th>Contacto</th><th>Data</th><th>Estado</th><th>Ações</th></tr></thead>
      <tbody>${data.map(p=>`
        <tr>
          <td>${p.profiles?.nome}<br><small>${p.profiles?.email}</small></td>
          <td>${p.profiles?.numero||'-'}</td>
          <td>${new Date(p.criado_em).toLocaleString()}</td>
          <td><span class="badge bg-secondary">${p.status}</span></td>
          <td>
            <button class="btn btn-sm btn-success btnAprov" data-id="${p.id}" data-u="${p.vendedor_id}">Aprovar</button>
            <button class="btn btn-sm btn-danger btnRec" data-id="${p.id}">Recusar</button>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>`;

  document.querySelectorAll('.btnAprov').forEach(b => b.onclick = async () => {
    const uid = b.dataset.u;
    await supabase.from('pedidos_subscricao').update({ status:'aprovado' }).eq('id', b.dataset.id);
    const expira = new Date(); expira.setMonth(expira.getMonth()+1);
    await supabase.from('profiles').update({
      subscricao_ativa: true, subscricao_expira_em: expira.toISOString()
    }).eq('id', uid);
    renderPedidos();
  });
  document.querySelectorAll('.btnRec').forEach(b => b.onclick = async () => {
    await supabase.from('pedidos_subscricao').update({ status:'recusado' }).eq('id', b.dataset.id);
    await supabase.from('profiles').update({
      subscricao_ativa: false, subscricao_expira_em: null
    }).eq('id', uid);
    renderPedidos();
  });
}

/* AVALIAÇÕES */
async function renderAvals(){
  const { data } = await supabase.from('avaliacoes')
    .select('*, profiles:vendedor_id(nome), c:cliente_id(nome)')
    .order('criado_em',{ascending:false});
  document.getElementById('conteudo').innerHTML = `
    <h5>Avaliações</h5>
    ${data.map(a=>`
      <div class="border rounded p-2 mb-2">
        <strong>${a.c?.nome}</strong> → ${a.profiles?.nome}
        <span class="text-warning">${'★'.repeat(a.estrelas)}</span>
        <p class="mb-0 small">${a.comentario||''}</p>
      </div>`).join('')}`;
}
