import { supabase } from './supabase.js';

const { data:{ session } } = await supabase.auth.getSession();
if(!session){ location.href = 'login.html'; }
const user = session.user;

const { data: perfil } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
if(!perfil || perfil.role !== 'admin'){
  alert('Acesso negado.');
  location.href = 'index.html';
}

document.getElementById('sair').onclick = async () => {
  await supabase.auth.signOut();
  location.href = 'login.html';
};

document.querySelectorAll('#tabs a').forEach(a => a.onclick = () => {
  document.querySelectorAll('#tabs a').forEach(x => x.classList.remove('active'));
  a.classList.add('active');
  rota(a.dataset.t);
});
rota('servicos');

function rota(t){
  if(t === 'servicos') return renderServicos();
  if(t === 'utilizadores') return renderUsers();
  if(t === 'pedidos') return renderPedidos();
  if(t === 'solicitacoes') return renderSolicitacoes();
  if(t === 'convites') return renderConvites();
  if(t === 'avaliacoes') return renderAvals();
}

function formatDate(value){
  if(!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-AO', { dateStyle:'short', timeStyle:'short' });
}

async function renderServicos(){
  const { data } = await supabase.from('servicos')
    .select('*, profiles:vendedor_id(nome,email)')
    .order('criado_em', { ascending:false });

  document.getElementById('conteudo').innerHTML = `
    <h5>Serviços (${data?.length || 0})</h5>
    <div class="table-responsive">
      <table class="table table-dark table-striped align-middle">
        <thead><tr><th>Título</th><th>Vendedor</th><th>Preço</th><th>Estado</th><th>Ações</th></tr></thead>
        <tbody>${(data || []).map(s => `
          <tr>
            <td>${s.titulo}</td>
            <td>${s.profiles?.nome || '—'}<br><small>${s.profiles?.email || '—'}</small></td>
            <td>${s.preco || '-'}</td>
            <td><span class="badge ${s.ativo ? 'bg-success' : 'bg-secondary'}">${s.ativo ? 'Ativo' : 'Oculto'}</span></td>
            <td>
              <button class="btn btn-sm btn-warning btnEdit" data-id="${s.id}">Editar</button>
              <button class="btn btn-sm btn-secondary btnToggle" data-id="${s.id}" data-ativo="${s.ativo ? 1 : 0}">${s.ativo ? 'Ocultar' : 'Ativar'}</button>
              <button class="btn btn-sm btn-danger btnDel" data-id="${s.id}">Eliminar</button>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  document.querySelectorAll('.btnDel').forEach(b => b.onclick = async () => {
    if(!confirm('Eliminar serviço?')) return;
    await supabase.from('servicos').delete().eq('id', b.dataset.id);
    renderServicos();
  });

  document.querySelectorAll('.btnToggle').forEach(b => b.onclick = async () => {
    await supabase.from('servicos').update({ ativo: !(b.dataset.ativo === '1') }).eq('id', b.dataset.id);
    renderServicos();
  });

  document.querySelectorAll('.btnEdit').forEach(b => b.onclick = async () => {
    const s = (data || []).find(x => String(x.id) === String(b.dataset.id));
    if(!s) return;
    const titulo = prompt('Novo título:', s.titulo);
    if(titulo === null) return;
    const descricao = prompt('Nova descrição:', s.descricao);
    if(descricao === null) return;
    const preco = prompt('Novo preço:', s.preco || '');
    await supabase.from('servicos').update({
      titulo,
      descricao,
      preco: preco ? parseFloat(preco) : null
    }).eq('id', s.id);
    renderServicos();
  });
}

async function renderUsers(){
  const q = prompt('Pesquisar nome/email (vazio = todos):') ?? '';
  let query = supabase.from('profiles').select('*').order('criado_em', { ascending:false });
  if(q) query = query.or(`nome.ilike.%${q}%,email.ilike.%${q}%`);
  const { data } = await query;

  document.getElementById('conteudo').innerHTML = `
    <h5>Utilizadores</h5>
    <div class="table-responsive">
      <table class="table table-dark table-striped align-middle">
        <thead><tr><th>Nome</th><th>Email</th><th>Contacto</th><th>Role</th><th>Subsc.</th><th>Expira</th></tr></thead>
        <tbody>${(data || []).map(u => `
          <tr>
            <td>${u.nome || '—'}</td>
            <td>${u.email || '—'}</td>
            <td>${u.numero || '-'}</td>
            <td><span class="badge bg-info text-dark">${u.role}</span></td>
            <td>${u.subscricao_ativa ? '<span class="badge bg-success">Ativa</span>' : '<span class="badge bg-secondary">Inativa</span>'}</td>
            <td>${u.subscricao_expira_em ? formatDate(u.subscricao_expira_em) : '—'}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

async function renderPedidos(){
  const { data } = await supabase.from('pedidos_subscricao')
    .select('*, profiles:vendedor_id(nome,email,numero)')
    .order('criado_em', { ascending:false });

  document.getElementById('conteudo').innerHTML = `
    <h5>Pedidos de Subscrição</h5>
    <div class="table-responsive">
      <table class="table table-dark table-striped align-middle">
        <thead><tr><th>Vendedor</th><th>Contacto</th><th>Data</th><th>Estado</th><th>Ações</th></tr></thead>
        <tbody>${(data || []).map(p => `
          <tr>
            <td>${p.profiles?.nome || '—'}<br><small>${p.profiles?.email || '—'}</small></td>
            <td>${p.profiles?.numero || '-'}</td>
            <td>${formatDate(p.criado_em)}</td>
            <td><span class="badge bg-secondary">${p.status || 'pendente'}</span></td>
            <td>
              <button class="btn btn-sm btn-success btnAprov" data-id="${p.id}" data-u="${p.vendedor_id}">Aprovar</button>
              <button class="btn btn-sm btn-danger btnRec" data-id="${p.id}" data-u="${p.vendedor_id}">Recusar</button>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  document.querySelectorAll('.btnAprov').forEach(b => b.onclick = async () => {
    const uid = b.dataset.u;
    await supabase.from('pedidos_subscricao').update({ status:'aprovado' }).eq('id', b.dataset.id);
    const expira = new Date();
    expira.setMonth(expira.getMonth() + 1);
    await supabase.from('profiles').update({
      subscricao_ativa: true,
      subscricao_expira_em: expira.toISOString()
    }).eq('id', uid);
    renderPedidos();
  });

  document.querySelectorAll('.btnRec').forEach(b => b.onclick = async () => {
    const uid = b.dataset.u;
    await supabase.from('pedidos_subscricao').update({ status:'recusado' }).eq('id', b.dataset.id);
    await supabase.from('profiles').update({
      subscricao_ativa: false,
      subscricao_expira_em: null
    }).eq('id', uid);
    renderPedidos();
  });
}

async function renderSolicitacoes(){
  const { data } = await supabase
    .from('solicitacoes')
    .select('*, servicos(titulo), profiles:cliente_id(nome,email), vendedor: vendedor_id(nome,email)')
    .order('criado_em', { ascending:false });

  document.getElementById('conteudo').innerHTML = `
    <h5>Solicitações</h5>
    ${((data || []).map(s => `
      <div class="border rounded p-3 mb-3 bg-dark-subtle text-dark">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <strong>${s.servicos?.titulo || 'Serviço'}</strong>
          <span class="badge bg-secondary">${s.status || 'pendente'}</span>
        </div>
        <div class="small text-muted">Cliente: ${s.profiles?.nome || '—'} • Vendedor: ${s.vendedor?.nome || '—'}</div>
        <div class="small text-muted">${formatDate(s.criado_em)}</div>
        <div class="mt-2 d-flex gap-2">
          <button class="btn btn-sm btn-success btnSolAprov" data-id="${s.id}">Aceitar</button>
          <button class="btn btn-sm btn-primary btnSolConcluir" data-id="${s.id}">Concluir</button>
        </div>
      </div>
    `).join('') || '<p class="text-muted">Sem solicitações.</p>' )}
  `;

  document.querySelectorAll('.btnSolAprov').forEach(b => b.onclick = async () => {
    await supabase.from('solicitacoes').update({ status: 'aceita' }).eq('id', b.dataset.id);
    renderSolicitacoes();
  });

  document.querySelectorAll('.btnSolConcluir').forEach(b => b.onclick = async () => {
    await supabase.from('solicitacoes').update({ status: 'concluida', concluida_em: new Date().toISOString() }).eq('id', b.dataset.id);
    renderSolicitacoes();
  });
}

async function renderConvites(){
  const { data } = await supabase.from('profiles').select('*').order('criado_em', { ascending:false });

  // Para cada utilizador (vendedor) obter quantos perfis usaram o seu código de convite
  const rows = await Promise.all((data || []).map(async u => {
    let usados = '—';
    if (u.role === 'vendedor' && u.convite_codigo) {
      try {
        const { count } = await supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('convite_codigo_usado', u.convite_codigo);
        usados = String(count || 0);
      } catch (err) {
        console.warn('Erro ao contar convites para', u.id, err);
        usados = '—';
      }
    }

    return `
      <tr>
        <td>${u.nome || '—'}<br><small>${u.email || '—'}</small></td>
        <td>${u.convite_codigo || '—'}</td>
        <td>${u.role === 'vendedor' ? usados : '—'}</td>
        <td><button class="btn btn-sm btn-outline-light" onclick="alert('Código: ${u.convite_codigo || '—'}')">Ver</button></td>
      </tr>`;
  }));

  document.getElementById('conteudo').innerHTML = `
    <h5>Convites</h5>
    <div class="table-responsive">
      <table class="table table-dark table-striped align-middle">
        <thead><tr><th>Vendedor</th><th>Código</th><th>Registados</th><th>Ações</th></tr></thead>
        <tbody>
          ${rows.join('')}
        </tbody>
      </table>
    </div>`;
}

async function renderAvals(){
  const { data } = await supabase.from('avaliacoes')
    .select('*, profiles:vendedor_id(nome), c:cliente_id(nome)')
    .order('criado_em', { ascending:false });

  document.getElementById('conteudo').innerHTML = `
    <h5>Avaliações</h5>
    ${(data || []).map(a => `
      <div class="border rounded p-3 mb-2 bg-dark-subtle text-dark">
        <strong>${a.c?.nome || '—'}</strong> → ${a.profiles?.nome || '—'}
        <span class="text-warning">${'★'.repeat(a.estrelas || 0)}</span>
        <p class="mb-2 small">${a.comentario || 'Sem comentário.'}</p>
        <button class="btn btn-sm btn-danger btnDelAvaliacao" data-id="${a.id}">Eliminar comentário</button>
      </div>`).join('') || '<p class="text-muted">Sem avaliações.</p>'}`;

  document.querySelectorAll('.btnDelAvaliacao').forEach(b => b.onclick = async () => {
    if(!confirm('Eliminar esta avaliação?')) return;
    await supabase.from('avaliacoes').delete().eq('id', b.dataset.id);
    renderAvals();
  });
}
