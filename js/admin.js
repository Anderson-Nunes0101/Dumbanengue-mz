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
  if(t === 'produtos') return renderProdutos();
  if(t === 'lojas') return renderLojas();
  if(t === 'compras') return renderCompras();
  if(t === 'utilizadores') return renderUsers();
  if(t === 'pedidos') return renderPedidos();
  if(t === 'pedidos_loja') return renderPedidosLoja();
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
    await supabase.from('servicos').update({ titulo, descricao, preco: preco ? parseFloat(preco) : null }).eq('id', s.id);
    renderServicos();
  });
}

async function renderProdutos(){
  const { data } = await supabase.from('produtos')
    .select('*, profiles:vendedor_id(nome,email), categorias:categoria_id(nome)')
    .order('criado_em', { ascending:false });

  document.getElementById('conteudo').innerHTML = `
    <h5>Produtos (${data?.length || 0})</h5>
    <div class="table-responsive">
      <table class="table table-dark table-striped align-middle">
        <thead><tr><th>Nome</th><th>Vendedor</th><th>Preço</th><th>Entrega</th><th>Estado</th><th>Ações</th></tr></thead>
        <tbody>${(data || []).map(p => `
          <tr>
            <td>${p.nome}<br><small>${p.categorias?.nome || 'Sem categoria'}</small></td>
            <td>${p.profiles?.nome || '—'}<br><small>${p.profiles?.email || '—'}</small></td>
            <td>${Number(p.preco || 0).toLocaleString('pt-AO')} mzn</td>
            <td>${p.tipo_entrega || 'imediata'}</td>
            <td><span class="badge ${p.ativo ? 'bg-success' : 'bg-secondary'}">${p.ativo ? 'Ativo' : 'Oculto'}</span></td>
            <td>
              <button class="btn btn-sm btn-danger btnDelProduto" data-id="${p.id}">Eliminar</button>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  document.querySelectorAll('.btnDelProduto').forEach(b => b.onclick = async () => {
    if(!confirm('Eliminar produto?')) return;
    await supabase.from('produtos').delete().eq('id', b.dataset.id);
    renderProdutos();
  });
}

async function renderLojas(){
  const { data } = await supabase.from('lojas')
    .select('*, profiles:vendedor_id(nome,email)')
    .order('criado_em', { ascending:false });

  document.getElementById('conteudo').innerHTML = `
    <h5>Lojas (${data?.length || 0})</h5>
    <div class="table-responsive">
      <table class="table table-dark table-striped align-middle">
        <thead><tr><th>Loja</th><th>Tipo</th><th>Vendedor</th><th>Status</th><th>Ações</th></tr></thead>
        <tbody>${(data || []).map(l => `
          <tr>
            <td>${l.nome}</td>
            <td>${l.tipo || '—'}</td>
            <td>${l.profiles?.nome || '—'}<br><small>${l.profiles?.email || '—'}</small></td>
            <td><span class="badge ${l.status === 'aprovada' ? 'bg-success' : l.status === 'pendente' ? 'bg-warning text-dark' : 'bg-secondary'}">${l.status || 'pendente'}</span></td>
            <td>
              ${l.status !== 'aprovada' ? `<button class="btn btn-sm btn-success btnAprovarLoja" data-id="${l.id}">Aprovar</button>` : ''}
              <button class="btn btn-sm btn-danger btnRecusarLoja" data-id="${l.id}">Recusar</button>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  document.querySelectorAll('.btnAprovarLoja').forEach(b => b.onclick = async () => {
    await supabase.from('lojas').update({ status: 'aprovada', aprovado_em: new Date().toISOString() }).eq('id', b.dataset.id);
    const { data: loja } = await supabase.from('lojas').select('vendedor_id').eq('id', b.dataset.id).single();
    if (loja) {
      await supabase.from('profiles').update({ loja_subscricao_ativa: true, loja_subscricao_expira_em: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() }).eq('id', loja.vendedor_id);
    }
    renderLojas();
  });

  document.querySelectorAll('.btnRecusarLoja').forEach(b => b.onclick = async () => {
    await supabase.from('lojas').update({ status: 'recusada' }).eq('id', b.dataset.id);
    renderLojas();
  });
}

async function renderCompras(){
  const { data } = await supabase.from('compras')
    .select('*, itens_compra(*), cliente:cliente_id(nome,email), vendedor:vendedor_id(nome,email)')
    .order('criado_em', { ascending:false });

  document.getElementById('conteudo').innerHTML = `
    <h5>Compras (${data?.length || 0})</h5>
    ${(data || []).map(c => `
      <div class="border rounded p-3 mb-3 bg-dark-subtle text-dark">
        <div class="d-flex justify-content-between"><strong>${c.cliente?.nome || 'Cliente'}</strong><span class="badge bg-${c.status === 'aprovado' ? 'success' : c.status === 'pendente' ? 'warning text-dark' : 'secondary'}">${c.status || 'pendente'}</span></div>
        <div class="small text-muted">Vendedor: ${c.vendedor?.nome || '—'} • ${formatDate(c.criado_em)}</div>
        ${(c.itens_compra || []).map(item => `<div class="small mt-2">• ${item.nome} x ${item.quantidade || 1} • ${Number(item.preco || 0).toLocaleString('pt-AO')} mzn</div>`).join('')}
        <div class="mt-2 fw-bold text-end">Total: ${Number(c.valor_total || 0).toLocaleString('pt-AO')} mzn</div>
        <div class="mt-2 d-flex gap-2">
          ${c.status !== 'aprovado' ? `<button class="btn btn-sm btn-success btnAprovarCompra" data-id="${c.id}">Aprovar</button>` : ''}
          <button class="btn btn-sm btn-outline-danger btnRecusarCompra" data-id="${c.id}">Recusar</button>
        </div>
      </div>
    `).join('') || '<p class="text-muted">Sem compras.</p>'}`;

  document.querySelectorAll('.btnAprovarCompra').forEach(b => b.onclick = async () => {
    await supabase.from('compras').update({ status: 'aprovado' }).eq('id', b.dataset.id);
    renderCompras();
  });

  document.querySelectorAll('.btnRecusarCompra').forEach(b => b.onclick = async () => {
    await supabase.from('compras').update({ status: 'recusada' }).eq('id', b.dataset.id);
    renderCompras();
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
    await supabase.from('profiles').update({ subscricao_ativa: true, subscricao_expira_em: expira.toISOString() }).eq('id', uid);
    renderPedidos();
  });

  document.querySelectorAll('.btnRec').forEach(b => b.onclick = async () => {
    const uid = b.dataset.u;
    await supabase.from('pedidos_subscricao').update({ status:'recusado' }).eq('id', b.dataset.id);
    await supabase.from('profiles').update({ subscricao_ativa: false, subscricao_expira_em: null }).eq('id', uid);
    renderPedidos();
  });
}

async function renderPedidosLoja(){
  const { data } = await supabase.from('pedidos_loja')
    .select('*, profiles:vendedor_id(nome,email,numero)')
    .order('criado_em', { ascending:false });

  document.getElementById('conteudo').innerHTML = `
    <h5>Pedidos de Criação de Loja</h5>
    <div class="table-responsive">
      <table class="table table-dark table-striped align-middle">
        <thead><tr><th>Vendedor</th><th>Contacto</th><th>Valor</th><th>Data</th><th>Estado</th><th>Ações</th></tr></thead>
        <tbody>${(data || []).map(p => `
          <tr>
            <td>${p.profiles?.nome || '—'}<br><small>${p.profiles?.email || '—'}</small></td>
            <td>${p.profiles?.numero || '-'}</td>
            <td>${Number(p.valor || 0).toLocaleString('pt-AO')} mzn</td>
            <td>${formatDate(p.criado_em)}</td>
            <td><span class="badge bg-secondary">${p.status || 'pendente'}</span></td>
            <td>
              <button class="btn btn-sm btn-success btnAprovLojaReq" data-id="${p.id}" data-u="${p.vendedor_id}">Aprovar</button>
              <button class="btn btn-sm btn-danger btnRecLojaReq" data-id="${p.id}" data-u="${p.vendedor_id}">Recusar</button>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  document.querySelectorAll('.btnAprovLojaReq').forEach(b => b.onclick = async () => {
    const uid = b.dataset.u;
    await supabase.from('pedidos_loja').update({ status:'aprovado' }).eq('id', b.dataset.id);
    const expira = new Date();
    expira.setMonth(expira.getMonth() + 1);
    await supabase.from('profiles').update({ loja_subscricao_ativa: true, loja_subscricao_expira_em: expira.toISOString() }).eq('id', uid);

    const { data: pedido } = await supabase.from('pedidos_loja').select('vendedor_id').eq('id', b.dataset.id).single();
    if (pedido) {
      const { data: lojaAtual } = await supabase.from('lojas').select('id').eq('vendedor_id', pedido.vendedor_id).maybeSingle();
      if (lojaAtual) {
        await supabase.from('lojas').update({ status: 'aprovada', aprovado_em: new Date().toISOString() }).eq('id', lojaAtual.id);
      } else {
        const { data: perfilVendedor } = await supabase.from('profiles').select('nome').eq('id', pedido.vendedor_id).maybeSingle();
        await supabase.from('lojas').insert({
          vendedor_id: pedido.vendedor_id,
          tipo: 'loja',
          nome: `${perfilVendedor?.nome || 'Loja'} Oficial`,
          descricao: 'Loja aprovada após solicitação.',
          status: 'aprovada',
          aprovado_em: new Date().toISOString()
        });
      }
    }

    renderPedidosLoja();
  });

  document.querySelectorAll('.btnRecLojaReq').forEach(b => b.onclick = async () => {
    const uid = b.dataset.u;
    await supabase.from('pedidos_loja').update({ status:'recusado' }).eq('id', b.dataset.id);
    await supabase.from('profiles').update({ loja_subscricao_ativa: false, loja_subscricao_expira_em: null }).eq('id', uid);
    const { data: lojaAtual } = await supabase.from('lojas').select('id').eq('vendedor_id', uid).maybeSingle();
    if (lojaAtual) {
      await supabase.from('lojas').update({ status: 'recusada' }).eq('id', lojaAtual.id);
    }
    renderPedidosLoja();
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

  const rows = await Promise.all((data || []).map(async u => {
    let usados = '—';
    if (u.role === 'vendedor' && u.convite_codigo) {
      try {
        const { count } = await supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('convite_codigo_usado', u.convite_codigo);
        usados = String(count || 0);
      } catch (err) {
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
        <tbody>${rows.join('')}</tbody>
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
