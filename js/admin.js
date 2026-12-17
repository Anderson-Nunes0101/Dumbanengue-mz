import {
  supabase,
  ASSETS,
  createIsolatedSupabaseClient,
  formatDate,
  formatMoney,
  escapeHtml,
  safeHref,
  showToast,
  getSystemConfig,
  saveSystemConfig,
  recordTrackingEvent,
  createNotification,
  getUserNotifications,
  getStatusMeta,
  isCanceledStatus,
  safeQuery,
  safeUpdate,
  fetchProductsMapForItems,
  extractProductThumb,
  getOrderStateMaps,
  resolveOrderItemsWithAvailability,
  getEffectiveOrderStatus,
  recalculateOrderTotals,
  registerStaffMarker,
  getStaffDirectoryMap,
  listStaffApprovalRequests,
  resolveStaffApprovalRequest,
  MAPUTO_CENTER
} from './supabase.js';
import {
  ensureLeaflet,
  addBaseTileLayer,
  createLiveTrackerMap,
  startCourierGpsBroadcast,
  stopCourierGpsBroadcast,
  simulateCourierMovement
} from './frete.js';

let user = null;

let adminChartInstance = null;
let stopSimFn = null;
let activeTab = 'overview';



function openModal(title, bodyHtml, onMount) {
  document.getElementById('adminModalTitle').textContent = title;
  const body = document.getElementById('adminModalBody');
  body.innerHTML = bodyHtml;
  const modal = new bootstrap.Modal('#adminModal');
  modal.show();
  if (onMount) onMount(modal, body);
}

async function logAdminAction(acao, detalhes = '') {
  try {
    await supabase.from('admin_logs').insert({
      admin_id: user.id,
      acao,
      detalhes,
      criado_em: new Date().toISOString()
    });
  } catch { /* ignore if table not yet migrated */ }
}

async function refreshPendingBadge() {
  try {
    const [{ count: cCompras }, { count: cSols }, { count: cFretes }, staffReqs] = await Promise.all([
      safeQuery(supabase.from('compras').select('*', { count: 'exact', head: true }).in('status', ['pendente', 'aguardando_aprovacao']), { count: 0 }),
      safeQuery(supabase.from('solicitacoes').select('*', { count: 'exact', head: true }).in('status', ['pendente', 'aguardando_aprovacao']), { count: 0 }),
      safeQuery(supabase.from('fretes').select('*', { count: 'exact', head: true }).eq('status', 'aguardando_aprovacao'), { count: 0 }),
      listStaffApprovalRequests()
    ]);
    const cStaff = (staffReqs || []).filter(r => r.status === 'pendente').length;
    const total = (cCompras || 0) + (cSols || 0) + (cFretes || 0) + cStaff;
    const el = document.getElementById('pendingBadge');
    if (el) el.textContent = String(total);
  } catch { /* ignore */ }
}

async function refreshAdminNotifBadge() {
  try {
    if (!user) return;
    const list = await getUserNotifications(user.id);
    const unread = (list || []).filter(n => !n.lida).length;
    const el = document.getElementById('adminNotifBadge');
    if (el) el.textContent = String(unread);
  } catch { /* ignore */ }
}

function openOrderCartAdminModal(compra, prodMap, availMap, taxaPercent = 10, decisionMap = new Map()) {
  const code = compra.codigo_rastreio || `CMP-${compra.id}`;
  const itemsWithAvail = resolveOrderItemsWithAvailability(compra, availMap, decisionMap);
  const calc = recalculateOrderTotals(compra, itemsWithAvail, taxaPercent);
  const status = getEffectiveOrderStatus(compra, decisionMap);

  const bodyHtml = `
    <div class="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3 pb-2 border-bottom border-secondary border-opacity-25">
      <div>
        <div class="small text-secondary tabular-nums">${escapeHtml(code)} · ${formatDate(compra.criado_em)}</div>
        <div>Cliente: <strong>${escapeHtml(compra.cliente?.nome || 'Cliente')}</strong> ${compra.cliente?.email ? `<small class="text-secondary">(${escapeHtml(compra.cliente.email)})</small>` : ''}</div>
        <div>Vendedor: <strong>${escapeHtml(compra.vendedor?.nome || '—')}</strong> ${compra.vendedor?.email ? `<small class="text-secondary">(${escapeHtml(compra.vendedor.email)})</small>` : ''}</div>
        ${compra.endereco_entrega ? `<div class="small text-secondary mt-1"><i class="bi bi-geo-alt me-1"></i>${escapeHtml(compra.endereco_entrega)}</div>` : ''}
      </div>
      ${statusPill(status)}
    </div>

    ${calc.hasUnavailable ? `
      <div class="alert alert-warning py-2 small mb-3">
        <i class="bi bi-exclamation-triangle-fill me-1"></i>
        Existem produtos marcados como indisponíveis neste pedido. Os preços abaixo refletem o recálculo automático.
      </div>` : ''}

    <div class="d-flex flex-column gap-2 mb-3" style="max-height: 320px; overflow: auto;">
      ${itemsWithAvail.length ? itemsWithAvail.map(item => {
        const prod = item.produto_id ? prodMap.get(Number(item.produto_id)) : null;
        const thumb = extractProductThumb(prod, ASSETS.productFallback);
        const qty = Number(item.quantidade || 1);
        const lineSub = Number(item.preco || 0) * qty;
        const avail = item.disponivel !== false;
        return `
          <div class="d-flex justify-content-between align-items-center gap-3 p-2 rounded-3 border border-secondary border-opacity-25 ${avail ? '' : 'opacity-75'}">
            <div class="d-flex align-items-center gap-2 min-w-0">
              <img src="${escapeHtml(thumb)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${ASSETS.productFallback}'" style="width:52px;height:52px;object-fit:cover;border-radius:8px;flex-shrink:0;">
              <div class="min-w-0">
                <div class="fw-semibold text-truncate ${avail ? '' : 'text-decoration-line-through text-secondary'}">${escapeHtml(item.nome)}</div>
                <div class="small text-secondary tabular-nums">
                  ${prod?.tipo_entrega ? `${escapeHtml(prod.tipo_entrega)} · ` : ''}
                  ${formatMoney(item.preco)} × ${qty} = <strong class="text-light">${formatMoney(lineSub)}</strong>
                </div>
              </div>
            </div>
            <span class="status-label ${avail ? 'success' : 'danger'}">${avail ? 'Disponível' : 'Indisponível'}</span>
          </div>`;
      }).join('') : '<p class="text-secondary small mb-0">Nenhum produto registado neste carrinho.</p>'}
    </div>

    <div class="p-3 rounded-3" style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1);">
      <div class="d-flex justify-content-between small mb-1"><span class="text-secondary">Subtotal disponível:</span><strong class="tabular-nums">${formatMoney(calc.availableSubtotal)}</strong></div>
      <div class="d-flex justify-content-between small mb-1"><span class="text-secondary">Taxa da plataforma (${taxaPercent}%):</span><strong class="tabular-nums">${formatMoney(calc.newTaxa)}</strong></div>
      <div class="d-flex justify-content-between small mb-2"><span class="text-secondary">Frete:</span><strong class="tabular-nums">${formatMoney(calc.freteVal)}</strong></div>
      <div class="d-flex justify-content-between pt-2 border-top border-secondary border-opacity-25 fw-bold text-success">
        <span>Total ${calc.hasUnavailable ? 'Recalculado' : 'do Pedido'}:</span>
        <span class="tabular-nums">${formatMoney(calc.hasUnavailable ? calc.newTotal : Number(compra.valor_total || calc.newTotal))}</span>
      </div>
    </div>
  `;

  openModal(`Carrinho do Pedido ${code}`, bodyHtml);
}

async function runAutomaticSubscriptionSweep() {
  const nowIso = new Date().toISOString();
  let expiredCount = 0;
  try {
    const { data: expUsers } = await supabase
      .from('profiles')
      .select('id, nome, subscricao_ativa, subscricao_expira_em, loja_subscricao_ativa, loja_subscricao_expira_em');

    for (const u of (expUsers || [])) {
      const updates = {};
      if (u.subscricao_ativa && u.subscricao_expira_em && u.subscricao_expira_em < nowIso) {
        updates.subscricao_ativa = false;
      }
      if (u.loja_subscricao_ativa && u.loja_subscricao_expira_em && u.loja_subscricao_expira_em < nowIso) {
        updates.loja_subscricao_ativa = false;
      }
      if (Object.keys(updates).length) {
        await supabase.from('profiles').update(updates).eq('id', u.id);
        await createNotification({
          user_id: u.id,
          titulo: 'Subscrição expirada',
          mensagem: 'Sua subscrição venceu e foi desativada automaticamente.',
          tipo: 'warning',
          link: 'dashboard.html?tab=subscricao'
        });
        expiredCount++;
      }
    }
  } catch (err) {
    console.warn('Sweep error:', err);
  }
  await logAdminAction('Varredura Automática de Subscrições', `${expiredCount} conta(s) expirada(s) atualizadas`);
  return expiredCount;
}



function rota(t) {
  refreshPendingBadge();
  refreshAdminNotifBadge();
  if (t === 'overview') return renderOverview();
  if (t === 'notificacoes') return renderNotificacoes();
  if (t === 'aprovacoes') return renderAprovacoes();
  if (t === 'fretes') return renderFretes();
  if (t === 'servicos') return renderServicos();
  if (t === 'produtos') return renderProdutos();
  if (t === 'lojas') return renderLojas();
  if (t === 'categorias') return renderCategorias();
  if (t === 'compras') return renderCompras();
  if (t === 'funcionarios') return renderFuncionarios();
  if (t === 'utilizadores') return renderUsers();
  if (t === 'pedidos') return renderPedidos();
  if (t === 'pedidos_loja') return renderPedidosLoja();
  if (t === 'solicitacoes') return renderSolicitacoes();
  if (t === 'convites') return renderConvites();
  if (t === 'avaliacoes') return renderAvals();
  if (t === 'config') return renderConfig();
  if (t === 'sql') return renderSqlAndLogs();
}

function statusPill(status) {
  const m = getStatusMeta(status);
  return `<span class="status-label ${m.cls}"><i class="bi ${m.icon}"></i>${escapeHtml(m.label)}</span>`;
}

// 1. EXECUTIVE OVERVIEW
async function renderOverview() {
  const [
    { data: compras = [] },
    { data: sols = [] },
    { data: profiles = [] },
    { data: fretes = [] },
    { data: lojas = [] }
  ] = await Promise.all([
    safeQuery(supabase.from('compras').select('id, status, valor_total, criado_em'), { data: [] }),
    safeQuery(supabase.from('solicitacoes').select('id, status, criado_em'), { data: [] }),
    safeQuery(supabase.from('profiles').select('id, role, subscricao_ativa'), { data: [] }),
    safeQuery(supabase.from('fretes').select('id, status, valor_frete'), { data: [] }),
    safeQuery(supabase.from('lojas').select('id, status'), { data: [] })
  ]);

  const receitaCompras = (compras || [])
    .filter(c => !['recusada', 'cancelado'].includes(String(c.status).toLowerCase()))
    .reduce((s, c) => s + Number(c.valor_total || 0), 0);
  const pendentesAprov = (compras || []).filter(c => c.status === 'pendente').length +
    (sols || []).filter(s => s.status === 'pendente').length +
    (fretes || []).filter(f => f.status === 'aguardando_aprovacao').length;
  const fretesAtivos = (fretes || []).filter(f => !['entregue', 'cancelado'].includes(f.status)).length;
  const vendedoresAtivos = (profiles || []).filter(p => p.role === 'vendedor' && p.subscricao_ativa).length;

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
      <div>
        <h3 class="mb-1">Visão Geral da Plataforma</h3>
        <p class="text-secondary small mb-0">Monitorização de aprovações, receitas, fretes ao vivo e automações.</p>
      </div>
      <div class="d-flex gap-2">
        <button class="btn btn-outline-primary btn-sm" id="btnRunSweep"><i class="bi bi-magic me-1"></i>Executar Automação Subscrições</button>
        <button class="btn btn-primary btn-sm" id="btnGoAprovacoes"><i class="bi bi-check2-square me-1"></i>Fila de Aprovações (${pendentesAprov})</button>
      </div>
    </div>

    <div class="row g-3 mb-4 tab-animate">
      <div class="col-md-6 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Volume de Compras</div>
          <div class="fs-4 fw-bold tabular-nums text-success">${formatMoney(receitaCompras)}</div>
          <div class="small text-secondary tabular-nums">${compras?.length || 0} pedido(s) registados</div>
        </div>
      </div>
      <div class="col-md-6 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Aprovações Pendentes</div>
          <div class="fs-4 fw-bold tabular-nums text-warning">${pendentesAprov}</div>
          <div class="small text-secondary">Aguardando liberação ao vendedor</div>
        </div>
      </div>
      <div class="col-md-6 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Fretes Ativos</div>
          <div class="fs-4 fw-bold tabular-nums text-info">${fretesAtivos}</div>
          <div class="small text-secondary tabular-nums">${fretes?.length || 0} total de fretes</div>
        </div>
      </div>
      <div class="col-md-6 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Ecossistema</div>
          <div class="fs-4 fw-bold tabular-nums">${profiles?.length || 0} utilizadores</div>
          <div class="small text-secondary tabular-nums">${vendedoresAtivos} vendedores ativos · ${lojas?.filter(l => l.status === 'aprovada').length || 0} lojas</div>
        </div>
      </div>
    </div>

    <div class="row g-4">
      <div class="col-lg-8">
        <div class="admin-surface p-4 h-100">
          <h6 class="mb-3">Distribuição de Pedidos &amp; Serviços</h6>
          <canvas id="adminChart" style="max-height:280px;"></canvas>
        </div>
      </div>
      <div class="col-lg-4">
        <div class="admin-surface p-4 h-100">
          <h6 class="mb-3">Atalhos Rápidos</h6>
          <div class="d-grid gap-2">
            <button class="btn btn-outline-light btn-sm text-start" data-jump="aprovacoes"><i class="bi bi-shield-check me-2 text-warning"></i>Aprovar Compras &amp; Serviços</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="fretes"><i class="bi bi-geo-alt me-2 text-info"></i>Monitorar Fretes no Mapa</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="utilizadores"><i class="bi bi-person-gear me-2 text-success"></i>Gerir Utilizadores &amp; Planos</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="config"><i class="bi bi-sliders me-2 text-primary"></i>Tarifas de Frete &amp; Automação</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btnGoAprovacoes').onclick = () => {
    document.querySelector('#tabs [data-t="aprovacoes"]').click();
  };

  document.querySelectorAll('[data-jump]').forEach(b => {
    b.onclick = () => document.querySelector(`#tabs [data-t="${b.dataset.jump}"]`)?.click();
  });

  document.getElementById('btnRunSweep').onclick = async () => {
    const count = await runAutomaticSubscriptionSweep();
    showToast(`Automação concluída: ${count} subscrição(ões) expirada(s) atualizadas.`, 'success');
    renderOverview();
  };

  if (window.Chart) {
    if (adminChartInstance) adminChartInstance.destroy();
    const ctx = document.getElementById('adminChart');
    const cPend = (compras || []).filter(c => c.status === 'pendente').length;
    const cAprov = (compras || []).filter(c => ['aprovado', 'em_preparacao', 'em_transito', 'entregue'].includes(c.status)).length;
    const sPend = (sols || []).filter(s => s.status === 'pendente').length;
    const sAprov = (sols || []).filter(s => ['aprovado_admin', 'aceita', 'em_andamento', 'concluida'].includes(s.status)).length;

    adminChartInstance = new window.Chart(ctx, {
      type: 'bar',
      data: {
        labels: ['Compras Pendentes', 'Compras Aprovadas', 'Serviços Pendentes', 'Serviços Aprovados', 'Fretes Ativos'],
        datasets: [{
          label: 'Quantidade',
          data: [cPend, cAprov, sPend, sAprov, fretesAtivos],
          backgroundColor: ['#d97706', '#059669', '#f59e0b', '#0f766e', '#2563eb'],
          borderRadius: 8
        }]
      },
      options: {
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: '#94a3b8' }, grid: { display: false } },
          y: { ticks: { color: '#94a3b8', precision: 0 }, grid: { color: 'rgba(148,163,184,0.12)' } }
        }
      }
    });
  }
}

// 2. CENTRAL DE APROVAÇÕES (Admin aprova antes de liberar ao vendedor + solicitações de funcionários)
async function executeApprovedStaffRequest(reqItem) {
  const payload = reqItem.payload || {};
  const ent = String(reqItem.entidade || '').toLowerCase();
  const acao = String(reqItem.tipo_acao || '').toLowerCase();

  if (acao === 'criar' && ent === 'categoria') {
    const { error } = await supabase.from('categorias').insert({ nome: payload.nome });
    if (error) return { error };
  } else if (acao === 'eliminar' && ent === 'categoria') {
    const { error } = await supabase.from('categorias').delete().eq('id', Number(reqItem.alvo_id));
    if (error) return { error };
  } else if (acao === 'criar' && ent === 'produto') {
    const { error } = await supabase.from('produtos').insert({
      vendedor_id: payload.vendedor_id || user.id,
      nome: payload.nome,
      descricao: payload.descricao || '',
      preco: Number(payload.preco || 0),
      categoria_id: payload.categoria_id ? Number(payload.categoria_id) : null,
      tipo_entrega: payload.tipo_entrega || 'imediata',
      fotos: payload.fotos || [],
      ativo: true
    });
    if (error) return { error };
  } else if (acao === 'eliminar' && ent === 'produto') {
    const { error } = await supabase.from('produtos').delete().eq('id', Number(reqItem.alvo_id));
    if (error) return { error };
  } else if (acao === 'criar' && ent === 'servico') {
    const { error } = await supabase.from('servicos').insert({
      vendedor_id: payload.vendedor_id || user.id,
      titulo: payload.titulo,
      descricao: payload.descricao || '',
      preco: payload.preco ? Number(payload.preco) : null,
      categoria_id: payload.categoria_id ? Number(payload.categoria_id) : null,
      endereco: payload.endereco || '',
      fotos: payload.fotos || [],
      ativo: true
    });
    if (error) return { error };
  } else if (acao === 'eliminar' && ent === 'servico') {
    const { error } = await supabase.from('servicos').delete().eq('id', reqItem.alvo_id);
    if (error) return { error };
  } else if (acao === 'eliminar' && ent === 'avaliacao') {
    const { error } = await supabase.from('avaliacoes').delete().eq('id', reqItem.alvo_id);
    if (error) return { error };
  } else if (acao === 'eliminar' && ent === 'utilizador') {
    const { error } = await safeUpdate('profiles', reqItem.alvo_id, { ativo: false }, { subscricao_ativa: false });
    if (error) return { error };
  }
  return { error: null };
}

async function renderAprovacoes() {
  const [{ data: comprasPend = [] }, { data: solsPend = [] }, { data: fretesPend = [] }, staffReqs, cfg] = await Promise.all([
    safeQuery(supabase.from('compras').select('*, itens_compra(*), cliente:cliente_id(nome,email), vendedor:vendedor_id(nome,email)').in('status', ['pendente', 'aguardando_aprovacao']).order('criado_em', { ascending: false }), { data: [] }),
    safeQuery(supabase.from('solicitacoes').select('*, servicos(titulo), profiles:cliente_id(nome,email), vendedor:vendedor_id(nome,email)').in('status', ['pendente', 'aguardando_aprovacao']).order('criado_em', { ascending: false }), { data: [] }),
    safeQuery(supabase.from('fretes').select('*, cliente:cliente_id(nome)').eq('status', 'aguardando_aprovacao').order('criado_em', { ascending: false }), { data: [] }),
    listStaffApprovalRequests(),
    getSystemConfig()
  ]);

  const staffPend = (staffReqs || []).filter(r => r.status === 'pendente');
  const allItems = (comprasPend || []).flatMap(c => c.itens_compra || []);
  const allCodes = (comprasPend || []).map(c => c.codigo_rastreio || `CMP-${c.id}`);
  const [prodMap, stateMaps] = await Promise.all([
    fetchProductsMapForItems(allItems),
    getOrderStateMaps(allCodes)
  ]);
  const { availMap, decisionMap } = stateMaps;
  const taxaPercent = Number(cfg.taxa_plataforma_percent ?? 10);

  const total = (comprasPend?.length || 0) + (solsPend?.length || 0) + (fretesPend?.length || 0);

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
      <div>
        <h3 class="mb-1">Central de Aprovações (Pré-Vendedor &amp; Funcionários)</h3>
        <p class="text-secondary small mb-0">Vendedores só visualizam pedidos após sua aprovação. Criações e eliminações de funcionários também exigem aprovação.</p>
      </div>
      ${total > 0 ? `<button class="btn btn-success btn-sm" id="btnApproveAll"><i class="bi bi-check-all me-1"></i>Aprovar Todos Pedidos (${total})</button>` : ''}
    </div>

    <div class="row g-4 tab-animate">
      <div class="col-12">
        <div class="admin-surface p-3 p-md-4">
          <h6 class="mb-3"><i class="bi bi-bag text-warning me-2"></i>Compras de Produtos Pendentes (${comprasPend?.length || 0})</h6>
          ${(comprasPend || []).length ? comprasPend.map(c => {
            const code = c.codigo_rastreio || `CMP-${c.id}`;
            const itemCount = (c.itens_compra || []).length;
            return `
              <div class="border border-secondary border-opacity-25 rounded-3 p-3 mb-2">
                <div class="d-flex justify-content-between align-items-start flex-wrap gap-2">
                  <div>
                    <div class="small text-secondary tabular-nums">${escapeHtml(code)} · ${formatDate(c.criado_em)}</div>
                    <strong>${escapeHtml(c.cliente?.nome || 'Cliente')}</strong> → Vendedor: <strong>${escapeHtml(c.vendedor?.nome || '—')}</strong>
                    <div class="small text-secondary mt-1">${(c.itens_compra || []).map(i => `${escapeHtml(i.nome)} ×${i.quantidade || 1}`).join(', ')}</div>
                  </div>
                  <div class="text-end">
                    <div class="fw-bold tabular-nums text-success mb-2">${formatMoney(c.valor_total)}</div>
                    <div class="d-flex gap-2 flex-wrap justify-content-end">
                      <button class="btn btn-sm btn-outline-info btnVerCarrinhoCompra" data-id="${c.id}"><i class="bi bi-cart3 me-1"></i>Ver Carrinho (${itemCount})</button>
                      <button class="btn btn-sm btn-success btnAprCompra" data-id="${c.id}" data-code="${escapeHtml(code)}" data-cli="${c.cliente_id}" data-vend="${c.vendedor_id || ''}">Aprovar &amp; Liberar</button>
                      <button class="btn btn-sm btn-outline-danger btnRecCompra" data-id="${c.id}" data-code="${escapeHtml(code)}" data-cli="${c.cliente_id}">Recusar</button>
                    </div>
                  </div>
                </div>
              </div>`;
          }).join('') : '<p class="text-secondary small mb-0">Nenhuma compra pendente.</p>'}
        </div>
      </div>

      <div class="col-12">
        <div class="admin-surface p-3 p-md-4">
          <h6 class="mb-3"><i class="bi bi-person-badge text-warning me-2"></i>Solicitações de Funcionários — Criação / Eliminação (${staffPend.length})</h6>
          ${staffPend.length ? staffPend.map(r => `
            <div class="border border-secondary border-opacity-25 rounded-3 p-3 mb-2">
              <div class="d-flex justify-content-between align-items-start flex-wrap gap-2">
                <div>
                  <div class="small text-secondary tabular-nums">${formatDate(r.criado_em)} · Por: <strong>${escapeHtml(r.funcionario_nome || r.funcionario_email || 'Funcionário')}</strong></div>
                  <div class="fw-bold">
                    <span class="badge ${r.tipo_acao === 'eliminar' ? 'bg-danger' : 'bg-primary'} me-1 text-uppercase">${escapeHtml(r.tipo_acao)}</span>
                    ${escapeHtml(r.titulo)}
                  </div>
                  ${r.detalhes ? `<div class="small text-secondary mt-1">${escapeHtml(r.detalhes)}</div>` : ''}
                </div>
                <div class="d-flex gap-2">
                  <button class="btn btn-sm btn-success btnAprStaffReq" data-id="${escapeHtml(String(r.id))}">Aprovar &amp; Executar</button>
                  <button class="btn btn-sm btn-outline-danger btnRecStaffReq" data-id="${escapeHtml(String(r.id))}">Recusar</button>
                </div>
              </div>
            </div>`).join('') : '<p class="text-secondary small mb-0">Nenhuma solicitação pendente de funcionários.</p>'}
        </div>
      </div>

      <div class="col-12">
        <div class="admin-surface p-3 p-md-4">
          <h6 class="mb-3"><i class="bi bi-tools text-info me-2"></i>Solicitações de Serviços Pendentes (${solsPend?.length || 0})</h6>
          ${(solsPend || []).length ? solsPend.map(s => {
            const code = s.codigo_rastreio || `SRV-${s.id}`;
            return `
              <div class="border border-secondary border-opacity-25 rounded-3 p-3 mb-2">
                <div class="d-flex justify-content-between align-items-start flex-wrap gap-2">
                  <div>
                    <div class="small text-secondary tabular-nums">${escapeHtml(code)} · ${formatDate(s.criado_em)}</div>
                    <strong>${escapeHtml(s.servicos?.titulo || 'Serviço')}</strong>
                    <div class="small text-secondary">Cliente: ${escapeHtml(s.profiles?.nome || '—')} → Prestador: ${escapeHtml(s.vendedor?.nome || '—')}</div>
                  </div>
                  <div class="d-flex gap-2">
                    <button class="btn btn-sm btn-success btnAprSol" data-id="${s.id}" data-code="${escapeHtml(code)}" data-cli="${s.cliente_id}" data-vend="${s.vendedor_id || ''}">Aprovar &amp; Liberar</button>
                    <button class="btn btn-sm btn-outline-danger btnRecSol" data-id="${s.id}" data-code="${escapeHtml(code)}" data-cli="${s.cliente_id}">Recusar</button>
                  </div>
                </div>
              </div>`;
          }).join('') : '<p class="text-secondary small mb-0">Nenhuma solicitação de serviço pendente.</p>'}
        </div>
      </div>

      <div class="col-12">
        <div class="admin-surface p-3 p-md-4">
          <h6 class="mb-3"><i class="bi bi-truck text-primary me-2"></i>Fretes Pendentes (${fretesPend?.length || 0})</h6>
          ${(fretesPend || []).length ? fretesPend.map(f => `
            <div class="border border-secondary border-opacity-25 rounded-3 p-3 mb-2">
              <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div>
                  <div class="small text-secondary tabular-nums">${escapeHtml(f.codigo_rastreio)} · ${escapeHtml(f.tipo_veiculo)} · ${f.distancia_km} km</div>
                  <strong>${escapeHtml(f.origem_endereco || 'Origem')} → ${escapeHtml(f.destino_endereco || 'Destino')}</strong>
                </div>
                <div class="d-flex gap-2 align-items-center">
                  <span class="tabular-nums fw-bold text-success">${formatMoney(f.valor_frete)}</span>
                  <button class="btn btn-sm btn-success btnAprFrete" data-id="${f.id}" data-code="${escapeHtml(f.codigo_rastreio)}" data-cli="${f.cliente_id || ''}">Aprovar Frete</button>
                  <button class="btn btn-sm btn-outline-danger btnRecFrete" data-id="${f.id}" data-code="${escapeHtml(f.codigo_rastreio)}" data-cli="${f.cliente_id || ''}">Recusar</button>
                </div>
              </div>
            </div>`).join('') : '<p class="text-secondary small mb-0">Nenhum frete avulso pendente.</p>'}
        </div>
      </div>
    </div>
  `;

  document.querySelectorAll('.btnVerCarrinhoCompra').forEach(b => b.onclick = () => {
    const compra = (comprasPend || []).find(x => String(x.id) === String(b.dataset.id));
    if (compra) openOrderCartAdminModal(compra, prodMap, availMap, taxaPercent, decisionMap);
  });

  document.querySelectorAll('.btnAprStaffReq').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const reqItem = staffPend.find(x => String(x.id) === String(b.dataset.id));
    if (!reqItem) return;
    const execRes = await executeApprovedStaffRequest(reqItem);
    if (execRes.error) {
      showToast('Erro ao executar ação do funcionário: ' + execRes.error.message, 'danger');
      b.disabled = false;
      return;
    }
    await resolveStaffApprovalRequest(reqItem, 'aprovado', user.id);
    await logAdminAction('Solicitação de Funcionário Aprovada', `${reqItem.titulo} (${reqItem.funcionario_nome || ''})`);
    showToast('Ação de funcionário aprovada e executada!', 'success');
    await refreshPendingBadge();
    renderAprovacoes();
  });

  document.querySelectorAll('.btnRecStaffReq').forEach(b => b.onclick = () => {
    const reqItem = staffPend.find(x => String(x.id) === String(b.dataset.id));
    if (!reqItem) return;
    openModal('Recusar Solicitação de Funcionário', `
      <form id="formRecStaff">
        <textarea class="form-control mb-3" name="motivo" rows="3" placeholder="Motivo da recusa..." required></textarea>
        <button class="btn btn-danger w-100" type="submit">Confirmar Recusa</button>
      </form>`, (modal) => {
      document.getElementById('formRecStaff').onsubmit = async e => {
        e.preventDefault();
        const motivo = new FormData(e.target).get('motivo');
        await resolveStaffApprovalRequest(reqItem, 'recusado', user.id, motivo);
        await logAdminAction('Solicitação de Funcionário Recusada', `${reqItem.titulo}: ${motivo}`);
        modal.hide();
        showToast('Solicitação recusada.', 'warning');
        await refreshPendingBadge();
        renderAprovacoes();
      };
    });
  });

  async function approveCompra(id, code, cliId, vendId) {
    const res = await safeUpdate(
      'compras',
      id,
      {
        status: 'aprovado',
        aprovado_admin: true,
        aprovado_admin_em: new Date().toISOString(),
        aprovado_por: user.id,
        status_rastreio: 'aprovado'
      },
      [{ status: 'aprovado' }, { status: 'aprovada' }, { status: 'aceita' }]
    );
    if (res.error) {
      showToast('Erro ao aprovar compra: ' + res.error.message, 'danger');
      return false;
    }

    const updatedStatus = res.data?.[0]?.status || 'aprovado';

    // Also auto-approve linked frete
    await safeQuery(supabase.from('fretes').update({ status: 'procurando_entregador', aprovado_admin: true }).eq('compra_id', id));

    await recordTrackingEvent({
      codigo_rastreio: code,
      tipo_referencia: 'compra',
      referencia_id: id,
      status: updatedStatus,
      titulo: 'Pedido aprovado pelo Admin e liberado ao vendedor',
      ator_id: user.id
    });
    if (cliId) {
      await createNotification({
        user_id: cliId,
        titulo: 'Pedido Aprovado!',
        mensagem: `Seu pedido ${code} foi aprovado pelo Admin e enviado ao vendedor.`,
        tipo: 'success',
        link: `rastreio.html?codigo=${code}`
      });
    }
    if (vendId) {
      await createNotification({
        user_id: vendId,
        titulo: 'Novo Pedido Disponível',
        mensagem: `Pedido ${code} aprovado pelo Admin. Prepare os itens no Dashboard.`,
        tipo: 'info',
        link: 'dashboard.html?tab=compras'
      });
    }
    await logAdminAction('Compra Aprovada', `ID #${id} (${code})`);
    return true;
  }

  async function approveSol(id, code, cliId, vendId) {
    const res = await safeUpdate(
      'solicitacoes',
      id,
      {
        status: 'aprovado_admin',
        aprovado_admin: true,
        aprovado_admin_em: new Date().toISOString(),
        aprovado_por: user.id
      },
      [{ status: 'aprovado_admin' }, { status: 'aprovado' }, { status: 'aceita' }]
    );
    if (res.error) {
      showToast('Erro ao aprovar solicitação: ' + res.error.message, 'danger');
      return false;
    }

    const updatedStatus = res.data?.[0]?.status || 'aprovado_admin';

    await recordTrackingEvent({
      codigo_rastreio: code,
      tipo_referencia: 'servico',
      referencia_id: id,
      status: updatedStatus,
      titulo: 'Solicitação aprovada pelo Admin e liberada ao prestador',
      ator_id: user.id
    });
    if (cliId) {
      await createNotification({
        user_id: cliId,
        titulo: 'Solicitação Aprovada!',
        mensagem: `Sua solicitação ${code} foi aprovada e enviada ao prestador.`,
        tipo: 'success',
        link: `rastreio.html?codigo=${code}`
      });
    }
    if (vendId) {
      await createNotification({
        user_id: vendId,
        titulo: 'Nova Solicitação de Serviço',
        mensagem: `Pedido ${code} aprovado pelo Admin. Responda em Solicitações.`,
        tipo: 'info',
        link: 'dashboard.html?tab=solicitacoes'
      });
    }
    await logAdminAction('Solicitação Aprovada', `ID #${id} (${code})`);
    return true;
  }

  document.querySelectorAll('.btnAprCompra').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const ok = await approveCompra(b.dataset.id, b.dataset.code, b.dataset.cli, b.dataset.vend);
    if (ok) {
      showToast('Compra aprovada e liberada ao vendedor!');
      await refreshPendingBadge();
      renderAprovacoes();
    } else {
      b.disabled = false;
    }
  });

  document.querySelectorAll('.btnAprSol').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const ok = await approveSol(b.dataset.id, b.dataset.code, b.dataset.cli, b.dataset.vend);
    if (ok) {
      showToast('Solicitação aprovada e liberada ao prestador!');
      await refreshPendingBadge();
      renderAprovacoes();
    } else {
      b.disabled = false;
    }
  });

  document.querySelectorAll('.btnAprFrete').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const res = await safeUpdate('fretes', b.dataset.id, { status: 'procurando_entregador', aprovado_admin: true });
    if (res.error) {
      showToast('Erro ao aprovar frete: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    await recordTrackingEvent({
      codigo_rastreio: b.dataset.code,
      tipo_referencia: 'frete',
      referencia_id: b.dataset.id,
      status: 'procurando_entregador',
      titulo: 'Frete aprovado pelo Admin — buscando motorista',
      ator_id: user.id
    });
    showToast('Frete aprovado!');
    await refreshPendingBadge();
    renderAprovacoes();
  });

  document.querySelectorAll('.btnRecFrete').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const res = await safeUpdate('fretes', b.dataset.id, { status: 'cancelado', aprovado_admin: false }, { status: 'cancelado' });
    if (res.error) {
      showToast('Erro ao recusar frete: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    await recordTrackingEvent({
      codigo_rastreio: b.dataset.code,
      tipo_referencia: 'frete',
      referencia_id: b.dataset.id,
      status: 'cancelado',
      titulo: 'Frete recusado pelo Admin',
      ator_id: user.id
    });
    showToast('Frete recusado.', 'warning');
    await refreshPendingBadge();
    renderAprovacoes();
  });

  document.querySelectorAll('.btnRecCompra, .btnRecSol').forEach(b => {
    const isCompra = b.classList.contains('btnRecCompra');
    b.onclick = () => {
      openModal('Motivo da Recusa', `
        <form id="formRecusa">
          <textarea class="form-control mb-3" name="motivo" rows="3" placeholder="Explique o motivo para o cliente..." required></textarea>
          <button class="btn btn-danger w-100" type="submit">Confirmar Recusa</button>
        </form>`, (modal) => {
        document.getElementById('formRecusa').onsubmit = async e => {
          e.preventDefault();
          const submitBtn = e.target.querySelector('button[type="submit"]');
          if (submitBtn) submitBtn.disabled = true;
          const motivo = new FormData(e.target).get('motivo');
          const table = isCompra ? 'compras' : 'solicitacoes';
          const res = await safeUpdate(
            table,
            b.dataset.id,
            {
              status: 'recusada',
              motivo_recusa: motivo,
              aprovado_admin: false,
              ...(isCompra ? { status_rastreio: 'recusada' } : {})
            },
            [
              { status: 'recusada', motivo_recusa: motivo },
              { status: 'recusada' },
              { status: 'recusado' },
              { status: 'cancelado' }
            ]
          );
          if (res.error) {
            showToast('Erro ao recusar pedido: ' + res.error.message, 'danger');
            if (submitBtn) submitBtn.disabled = false;
            return;
          }
          const finalStatus = res.data?.[0]?.status || 'recusada';
          await recordTrackingEvent({
            codigo_rastreio: b.dataset.code,
            tipo_referencia: isCompra ? 'compra' : 'servico',
            referencia_id: b.dataset.id,
            status: finalStatus,
            titulo: 'Pedido recusado pelo Admin',
            descricao: motivo,
            ator_id: user.id
          });
          if (b.dataset.cli) {
            await createNotification({
              user_id: b.dataset.cli,
              titulo: 'Pedido recusado',
              mensagem: `Pedido ${b.dataset.code} recusado: ${motivo}`,
              tipo: 'danger',
              link: `rastreio.html?codigo=${b.dataset.code}`
            });
          }
          await logAdminAction(isCompra ? 'Compra Recusada' : 'Solicitação Recusada', `ID #${b.dataset.id} (${b.dataset.code})`);
          modal.hide();
          showToast('Pedido recusado.', 'warning');
          await refreshPendingBadge();
          renderAprovacoes();
        };
      });
    };
  });

  const btnAll = document.getElementById('btnApproveAll');
  if (btnAll) {
    btnAll.onclick = async () => {
      btnAll.disabled = true;
      let okCount = 0;
      for (const c of (comprasPend || [])) {
        if (await approveCompra(c.id, c.codigo_rastreio || `CMP-${c.id}`, c.cliente_id, c.vendedor_id)) okCount++;
      }
      for (const s of (solsPend || [])) {
        if (await approveSol(s.id, s.codigo_rastreio || `SRV-${s.id}`, s.cliente_id, s.vendedor_id)) okCount++;
      }
      for (const f of (fretesPend || [])) {
        const res = await safeUpdate('fretes', f.id, { status: 'procurando_entregador', aprovado_admin: true });
        if (!res.error) okCount++;
      }
      if (okCount > 0) {
        showToast(`${okCount} pedido(s) pendente(s) aprovado(s) e liberado(s)!`, 'success');
      }
      await refreshPendingBadge();
      renderAprovacoes();
    };
  }
}

// 3. FRETES AO VIVO (YANGO-STYLE DISPATCH & LIVE MAP)
async function renderFretes() {
  const { data: fretes = [] } = await safeQuery(
    supabase
      .from('fretes')
      .select('*, cliente:cliente_id(nome,numero)')
      .order('criado_em', { ascending: false }),
    { data: [] }
  );

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
      <div>
        <h3 class="mb-1">Gestão de Fretes &amp; GPS ao Vivo</h3>
        <p class="text-secondary small mb-0">Atribua motoristas, atualize etapas e acompanhe rotas em tempo real.</p>
      </div>
    </div>

    <div class="row g-4 tab-animate">
      <div class="col-lg-6">
        <div class="admin-surface p-3">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <h6 class="mb-0">Mapa ao Vivo</h6>
            <span class="small text-secondary" id="adminMapTitle">Selecione um frete ao lado</span>
          </div>
          <div id="adminFreteMap" class="map-frame"></div>
        </div>
      </div>

      <div class="col-lg-6">
        <div class="admin-surface p-3">
          <h6 class="mb-3">Fretes Registados (${fretes?.length || 0})</h6>
          <div style="max-height: 430px; overflow:auto;">
            ${(fretes || []).length ? fretes.map(f => {
              const canceled = isCanceledStatus(f.status);
              return `
              <div class="border border-secondary border-opacity-25 rounded-3 p-3 mb-2">
                <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                  <div>
                    <div class="small text-secondary tabular-nums">${escapeHtml(f.codigo_rastreio)} · ${f.distancia_km} km · ${formatMoney(f.valor_frete)}</div>
                    <strong class="small">${escapeHtml(f.origem_endereco || 'Origem')} → ${escapeHtml(f.destino_endereco || 'Destino')}</strong>
                    <div class="small text-secondary">Cliente: ${escapeHtml(f.cliente?.nome || '—')} · Motorista: ${escapeHtml(f.entregador_nome || 'Não atribuído')}</div>
                  </div>
                  ${statusPill(f.status)}
                </div>
                ${canceled
                  ? '<div class="small text-secondary mt-2">Frete cancelado — rastreio desativado.</div>'
                  : `<div class="d-flex gap-1 flex-wrap mt-2">
                      <button class="btn btn-sm btn-outline-light btnViewMap" data-id="${f.id}">Ver Mapa</button>
                      <button class="btn btn-sm btn-outline-info btnAssignDriver" data-id="${f.id}">Motorista</button>
                      <button class="btn btn-sm btn-primary btnSimRoute" data-id="${f.id}">Simular Rota </button>
                      <button class="btn btn-sm btn-outline-success btnBroadcastGps" data-id="${f.id}">Meu GPS</button>
                      <a href="rastreio.html?codigo=${encodeURIComponent(f.codigo_rastreio)}" target="_blank" class="btn btn-sm btn-outline-secondary">Link Cliente</a>
                    </div>`}
              </div>`;
            }).join('') : '<p class="text-secondary small">Sem fretes registados ainda. Execute supabase_migration.sql se ainda não criou a tabela fretes.</p>'}
          </div>
        </div>
      </div>
    </div>
  `;

  let currentTracker = null;
  const first = (fretes || []).find(f => !isCanceledStatus(f.status));
  if (first) {
    document.getElementById('adminMapTitle').textContent = first.codigo_rastreio;
    currentTracker = await createLiveTrackerMap('adminFreteMap', first);
  } else {
    const L = await ensureLeaflet();
    const m = L.map('adminFreteMap').setView([MAPUTO_CENTER.lat, MAPUTO_CENTER.lng], 12);
    addBaseTileLayer(L, m);
  }

  document.querySelectorAll('.btnViewMap').forEach(b => b.onclick = async () => {
    const f = fretes.find(x => String(x.id) === String(b.dataset.id));
    if (!f) return;
    document.getElementById('adminMapTitle').textContent = f.codigo_rastreio;
    const container = document.getElementById('adminFreteMap');
    container.replaceWith(container.cloneNode(false));
    currentTracker = await createLiveTrackerMap('adminFreteMap', f);
  });

  document.querySelectorAll('.btnAssignDriver').forEach(b => b.onclick = () => {
    const f = fretes.find(x => String(x.id) === String(b.dataset.id));
    if (!f) return;
    openModal('Atribuir Entregador & Status', `
      <form id="formDriver">
        <div class="mb-2">
          <label class="form-label small">Nome do Entregador</label>
          <input class="form-control" name="entregador_nome" value="${escapeHtml(f.entregador_nome || '')}" required>
        </div>
        <div class="mb-2">
          <label class="form-label small">Telefone</label>
          <input class="form-control" name="entregador_telefone" value="${escapeHtml(f.entregador_telefone || '')}">
        </div>
        <div class="mb-3">
          <label class="form-label small">Estado do Frete</label>
          <select class="form-select" name="status">
            ${['procurando_entregador', 'a_caminho_recolha', 'recolhido', 'em_transito', 'chegou_destino', 'entregue', 'cancelado']
              .map(st => `<option value="${st}" ${f.status === st ? 'selected' : ''}>${getStatusMeta(st).label}</option>`).join('')}
          </select>
        </div>
        <button class="btn btn-primary w-100" type="submit">Guardar</button>
      </form>`, (modal) => {
      document.getElementById('formDriver').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const st = fd.get('status');
        await supabase.from('fretes').update({
          entregador_nome: fd.get('entregador_nome'),
          entregador_telefone: fd.get('entregador_telefone'),
          status: st,
          aprovado_admin: true
        }).eq('id', f.id);
        await recordTrackingEvent({
          codigo_rastreio: f.codigo_rastreio,
          tipo_referencia: 'frete',
          referencia_id: f.id,
          status: st,
          titulo: `Frete atualizado: ${getStatusMeta(st).label}`,
          descricao: `Motorista: ${fd.get('entregador_nome')}`,
          ator_id: user.id
        });
        modal.hide();
        showToast('Frete atualizado!');
        renderFretes();
      };
    });
  });

  document.querySelectorAll('.btnSimRoute').forEach(b => b.onclick = async () => {
    const f = fretes.find(x => String(x.id) === String(b.dataset.id));
    if (!f) return;
    if (stopSimFn) stopSimFn();
    const container = document.getElementById('adminFreteMap');
    container.replaceWith(container.cloneNode(false));
    currentTracker = await createLiveTrackerMap('adminFreteMap', f);
    document.getElementById('adminMapTitle').textContent = `${f.codigo_rastreio} (Em movimento ao vivo)`;
    showToast('Movimento ao vivo iniciado no mapa!', 'info');

    stopSimFn = simulateCourierMovement(
      f,
      ({ lat, lng }) => {
        if (currentTracker) currentTracker.updateCourierPosition(lat, lng);
      },
      () => {
        showToast(`Frete ${f.codigo_rastreio} entregue no destino!`, 'success');
        renderFretes();
      }
    );
  });

  document.querySelectorAll('.btnBroadcastGps').forEach(b => b.onclick = () => {
    startCourierGpsBroadcast(Number(b.dataset.id), ({ lat, lng }) => {
      if (currentTracker) currentTracker.updateCourierPosition(lat, lng);
    });
    showToast('Transmitindo GPS real deste dispositivo para o frete.', 'success');
  });
}

// 4. SERVIÇOS (Search + Modal Edit)
async function renderServicos() {
  const { data } = await supabase.from('servicos').select('*, profiles:vendedor_id(nome,email)').order('criado_em', { ascending: false });

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <h4 class="mb-0">Serviços (${data?.length || 0})</h4>
      <input type="search" id="searchServ" class="form-control form-control-sm" style="max-width:260px;" placeholder="Pesquisar serviço...">
    </div>
    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Título</th><th>Vendedor</th><th>Preço</th><th>Estado</th><th class="text-end">Ações</th></tr></thead>
          <tbody id="tbodyServ"></tbody>
        </table>
      </div>
    </div>`;

  function drawRows(q = '') {
    const list = (data || []).filter(s => `${s.titulo} ${s.profiles?.nome || ''}`.toLowerCase().includes(q.toLowerCase()));
    document.getElementById('tbodyServ').innerHTML = list.map(s => `
      <tr>
        <td><strong>${escapeHtml(s.titulo)}</strong></td>
        <td>${escapeHtml(s.profiles?.nome || '—')}<br><small class="text-secondary">${escapeHtml(s.profiles?.email || '—')}</small></td>
        <td class="tabular-nums">${s.preco ? formatMoney(s.preco) : 'A combinar'}</td>
        <td><span class="status-label ${s.ativo ? 'success' : 'neutral'}">${s.ativo ? 'Ativo' : 'Oculto'}</span></td>
        <td class="text-end">
          <button class="btn btn-sm btn-outline-warning btnEdit" data-id="${s.id}">Editar</button>
          <button class="btn btn-sm btn-outline-light btnToggle" data-id="${s.id}" data-ativo="${s.ativo ? 1 : 0}">${s.ativo ? 'Ocultar' : 'Ativar'}</button>
          <button class="btn btn-sm btn-outline-danger btnDel" data-id="${s.id}">Eliminar</button>
        </td>
      </tr>`).join('');

    document.querySelectorAll('.btnDel').forEach(b => b.onclick = async () => {
      await supabase.from('servicos').delete().eq('id', b.dataset.id);
      showToast('Serviço eliminado.');
      renderServicos();
    });
    document.querySelectorAll('.btnToggle').forEach(b => b.onclick = async () => {
      await supabase.from('servicos').update({ ativo: !(b.dataset.ativo === '1') }).eq('id', b.dataset.id);
      renderServicos();
    });
    document.querySelectorAll('.btnEdit').forEach(b => b.onclick = () => {
      const s = list.find(x => String(x.id) === String(b.dataset.id));
      if (!s) return;
      openModal('Editar Serviço', `
        <form id="formEditServ">
          <input class="form-control mb-2" name="titulo" value="${escapeHtml(s.titulo)}" required>
          <textarea class="form-control mb-2" name="descricao" rows="3" required>${escapeHtml(s.descricao || '')}</textarea>
          <input class="form-control mb-3" name="preco" type="number" step="0.01" value="${s.preco || ''}" placeholder="Preço (mzn)">
          <button class="btn btn-primary w-100" type="submit">Guardar</button>
        </form>`, (modal) => {
        document.getElementById('formEditServ').onsubmit = async e => {
          e.preventDefault();
          const fd = new FormData(e.target);
          await supabase.from('servicos').update({
            titulo: fd.get('titulo'),
            descricao: fd.get('descricao'),
            preco: fd.get('preco') ? Number(fd.get('preco')) : null
          }).eq('id', s.id);
          modal.hide();
          showToast('Serviço atualizado!');
          renderServicos();
        };
      });
    });
  }

  document.getElementById('searchServ').addEventListener('input', e => drawRows(e.target.value));
  drawRows();
}

// 5. PRODUTOS
async function renderProdutos() {
  const { data } = await supabase.from('produtos').select('*, profiles:vendedor_id(nome,email), categorias:categoria_id(nome)').order('criado_em', { ascending: false });

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <h4 class="mb-0">Produtos (${data?.length || 0})</h4>
      <input type="search" id="searchProd" class="form-control form-control-sm" style="max-width:260px;" placeholder="Pesquisar produto...">
    </div>
    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Nome</th><th>Vendedor</th><th>Preço</th><th>Entrega</th><th>Estado</th><th class="text-end">Ações</th></tr></thead>
          <tbody id="tbodyProd"></tbody>
        </table>
      </div>
    </div>`;

  function drawRows(q = '') {
    const list = (data || []).filter(p => `${p.nome} ${p.profiles?.nome || ''}`.toLowerCase().includes(q.toLowerCase()));
    document.getElementById('tbodyProd').innerHTML = list.map(p => `
      <tr>
        <td><strong>${escapeHtml(p.nome)}</strong><br><small class="text-secondary">${escapeHtml(p.categorias?.nome || 'Sem categoria')}</small></td>
        <td>${escapeHtml(p.profiles?.nome || '—')}</td>
        <td class="tabular-nums">${formatMoney(p.preco)}</td>
        <td>${escapeHtml(p.tipo_entrega || 'imediata')}</td>
        <td><span class="status-label ${p.ativo ? 'success' : 'neutral'}">${p.ativo ? 'Ativo' : 'Oculto'}</span></td>
        <td class="text-end">
          <button class="btn btn-sm btn-outline-light btnToggleProd" data-id="${p.id}" data-ativo="${p.ativo ? 1 : 0}">${p.ativo ? 'Ocultar' : 'Ativar'}</button>
          <button class="btn btn-sm btn-outline-danger btnDelProduto" data-id="${p.id}">Eliminar</button>
        </td>
      </tr>`).join('');

    document.querySelectorAll('.btnToggleProd').forEach(b => b.onclick = async () => {
      await supabase.from('produtos').update({ ativo: !(b.dataset.ativo === '1') }).eq('id', b.dataset.id);
      renderProdutos();
    });
    document.querySelectorAll('.btnDelProduto').forEach(b => b.onclick = async () => {
      await supabase.from('produtos').delete().eq('id', b.dataset.id);
      showToast('Produto eliminado.');
      renderProdutos();
    });
  }

  document.getElementById('searchProd').addEventListener('input', e => drawRows(e.target.value));
  drawRows();
}

// 6. LOJAS
async function renderLojas() {
  const { data } = await supabase.from('lojas').select('*, profiles:vendedor_id(nome,email)').order('criado_em', { ascending: false });
  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Lojas (${data?.length || 0})</h4>
    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Loja</th><th>Tipo</th><th>Vendedor</th><th>Estado</th><th class="text-end">Ações</th></tr></thead>
          <tbody>${(data || []).map(l => `
            <tr>
              <td><strong>${escapeHtml(l.nome)}</strong></td>
              <td>${escapeHtml(l.tipo || '—')}</td>
              <td>${escapeHtml(l.profiles?.nome || '—')}<br><small class="text-secondary">${escapeHtml(l.profiles?.email || '—')}</small></td>
              <td>${statusPill(l.status || 'pendente')}</td>
              <td class="text-end">
                <a href="loja.html?loja=${l.id}" target="_blank" class="btn btn-sm btn-outline-light">Ver</a>
                ${l.status !== 'aprovada' ? `<button class="btn btn-sm btn-success btnAprovarLoja" data-id="${l.id}">Aprovar</button>` : ''}
                <button class="btn btn-sm btn-outline-danger btnRecusarLoja" data-id="${l.id}">Recusar</button>
              </td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;

  document.querySelectorAll('.btnAprovarLoja').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const res = await safeUpdate('lojas', b.dataset.id, { status: 'aprovada', aprovado_em: new Date().toISOString() }, { status: 'aprovada' });
    if (res.error) {
      showToast('Erro ao aprovar loja: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    const { data: loja } = await supabase.from('lojas').select('vendedor_id,nome').eq('id', b.dataset.id).maybeSingle();
    if (loja) {
      await safeQuery(supabase.from('profiles').update({ loja_subscricao_ativa: true, loja_subscricao_expira_em: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() }).eq('id', loja.vendedor_id));
      await createNotification({ user_id: loja.vendedor_id, titulo: 'Loja Aprovada!', mensagem: `Sua loja "${loja.nome}" já está visível no Marketplace.`, tipo: 'success', link: `loja.html?loja=${b.dataset.id}` });
    }
    showToast('Loja aprovada!');
    renderLojas();
  });

  document.querySelectorAll('.btnRecusarLoja').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const res = await safeUpdate('lojas', b.dataset.id, { status: 'recusada' }, { status: 'recusado' });
    if (res.error) {
      showToast('Erro ao recusar loja: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    showToast('Loja recusada.', 'warning');
    renderLojas();
  });
}

// 7. CATEGORIAS (CRUD completo)
async function renderCategorias() {
  const { data = [] } = await supabase.from('categorias').select('*').order('nome');
  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Gestão de Categorias (${data?.length || 0})</h4>
    <div class="admin-surface p-3 mb-4">
      <form id="formAddCat" class="d-flex gap-2">
        <input class="form-control" name="nome" placeholder="Nova categoria (ex: Eletrónica, Construção...)" required>
        <button class="btn btn-primary" type="submit">Adicionar</button>
      </form>
    </div>
    <div class="admin-surface p-3">
      <table class="table table-admin table-striped align-middle mb-0">
        <thead><tr><th>ID</th><th>Nome</th><th class="text-end">Ações</th></tr></thead>
        <tbody>${(data || []).map(cat => `
          <tr>
            <td class="tabular-nums">${cat.id}</td>
            <td><strong>${escapeHtml(cat.nome)}</strong></td>
            <td class="text-end">
              <button class="btn btn-sm btn-outline-danger btnDelCat" data-id="${cat.id}">Eliminar</button>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  document.getElementById('formAddCat').onsubmit = async e => {
    e.preventDefault();
    const nome = new FormData(e.target).get('nome').trim();
    const { error } = await supabase.from('categorias').insert({ nome });
    if (error) { showToast(error.message, 'danger'); return; }
    showToast('Categoria adicionada!');
    renderCategorias();
  };

  document.querySelectorAll('.btnDelCat').forEach(b => b.onclick = async () => {
    await supabase.from('categorias').delete().eq('id', Number(b.dataset.id));
    showToast('Categoria removida.');
    renderCategorias();
  });
}

// 8. COMPRAS (All purchases + stage management + Cart viewer + unavailability tracking)
async function renderCompras() {
  const [{ data }, cfg] = await Promise.all([
    supabase.from('compras')
      .select('*, itens_compra(*), cliente:cliente_id(nome,email), vendedor:vendedor_id(nome,email)')
      .order('criado_em', { ascending: false }),
    getSystemConfig()
  ]);

  const allItems = (data || []).flatMap(c => c.itens_compra || []);
  const allCodes = (data || []).map(c => c.codigo_rastreio || `CMP-${c.id}`);
  const [prodMap, stateMaps] = await Promise.all([
    fetchProductsMapForItems(allItems),
    getOrderStateMaps(allCodes)
  ]);
  const { availMap, decisionMap } = stateMaps;
  const taxaPercent = Number(cfg.taxa_plataforma_percent ?? 10);

  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Compras (${data?.length || 0})</h4>
    ${(data || []).map(c => {
      const code = c.codigo_rastreio || `CMP-${c.id}`;
      const itemsWithAvail = resolveOrderItemsWithAvailability(c, availMap, decisionMap);
      const calc = recalculateOrderTotals(c, itemsWithAvail, taxaPercent);
      const st = getEffectiveOrderStatus(c, decisionMap);
      const clientDec = c.cliente_decisao || decisionMap.get(code)?.decision || null;
      const decMeta = decisionMap.get(code);
      return `
        <div class="admin-surface p-3 mb-3">
          <div class="d-flex justify-content-between align-items-start flex-wrap gap-2">
            <div>
              <div class="small text-secondary tabular-nums">${escapeHtml(code)} · ${formatDate(c.criado_em)}</div>
              <strong>${escapeHtml(c.cliente?.nome || 'Cliente')}</strong> → Vendedor: <strong>${escapeHtml(c.vendedor?.nome || '—')}</strong>
            </div>
            <div class="d-flex align-items-center gap-2 flex-wrap">
              ${statusPill(st)}
              <button class="btn btn-sm btn-outline-info btnVerCarrinhoCompraList" data-id="${c.id}">
                <i class="bi bi-cart3 me-1"></i>Ver Carrinho (${itemsWithAvail.length})
              </button>
            </div>
          </div>
          <div class="small text-secondary mt-2">
            ${itemsWithAvail.map(item => `
              <span class="${item.disponivel === false ? 'text-danger text-decoration-line-through' : ''}">
                ${escapeHtml(item.nome)} ×${item.quantidade || 1} (${formatMoney(item.preco)})${item.disponivel === false ? ' [INDISPONÍVEL]' : ''}
              </span>`).join(' · ')}
          </div>
          ${calc.hasUnavailable ? `
            <div class="small text-warning mt-2">
              <i class="bi bi-exclamation-triangle me-1"></i>Itens indisponíveis detetados · Total recalculado: <strong>${formatMoney(calc.newTotal)}</strong>
              ${clientDec ? ` · Decisão do cliente: <strong>${escapeHtml(clientDec)}</strong>` : ' · Aguardando decisão do cliente'}
            </div>` : clientDec ? `
            <div class="small text-info mt-2">
              <i class="bi bi-info-circle me-1"></i>Decisão do cliente: <strong>${escapeHtml(clientDec)}</strong>${decMeta?.removed_names ? ` (Removidos: ${escapeHtml(decMeta.removed_names)})` : ''}
            </div>` : ''}
          <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-3 pt-2 border-top border-secondary border-opacity-25">
            <strong class="tabular-nums text-success">Total: ${formatMoney(calc.hasUnavailable ? calc.newTotal : (clientDec === 'mantido_atualizado' && decMeta?.new_total !== undefined ? decMeta.new_total : c.valor_total))}</strong>
            <div class="d-flex gap-2 flex-wrap">
              ${['pendente', 'aguardando_aprovacao'].includes(String(st).toLowerCase()) ? `<button class="btn btn-sm btn-success btnAprovarCompra" data-id="${c.id}" data-code="${escapeHtml(code)}" data-cli="${c.cliente_id}" data-vend="${c.vendedor_id || ''}">Aprovar &amp; Liberar</button>` : ''}
              ${!isCanceledStatus(st) ? `<a href="rastreio.html?codigo=${encodeURIComponent(code)}" target="_blank" class="btn btn-sm btn-outline-light">Rastreio</a>` : ''}
              ${!['recusada', 'recusado', 'cancelado', 'entregue', 'concluida'].includes(String(st).toLowerCase()) ? `<button class="btn btn-sm btn-outline-danger btnRecusarCompra" data-id="${c.id}" data-code="${escapeHtml(code)}" data-cli="${c.cliente_id || ''}">Recusar</button>` : ''}
            </div>
          </div>
        </div>`;
    }).join('') || '<p class="text-secondary">Sem compras.</p>'}`;

  document.querySelectorAll('.btnVerCarrinhoCompraList').forEach(b => b.onclick = () => {
    const compra = (data || []).find(x => String(x.id) === String(b.dataset.id));
    if (compra) openOrderCartAdminModal(compra, prodMap, availMap, taxaPercent, decisionMap);
  });

  document.querySelectorAll('.btnAprovarCompra').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const res = await safeUpdate(
      'compras',
      b.dataset.id,
      { status: 'aprovado', aprovado_admin: true, aprovado_admin_em: new Date().toISOString(), status_rastreio: 'aprovado' },
      [{ status: 'aprovado' }, { status: 'aprovada' }, { status: 'aceita' }]
    );
    if (res.error) {
      showToast('Erro ao aprovar compra: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    await safeQuery(supabase.from('fretes').update({ status: 'procurando_entregador', aprovado_admin: true }).eq('compra_id', b.dataset.id));
    await recordTrackingEvent({ codigo_rastreio: b.dataset.code, tipo_referencia: 'compra', referencia_id: b.dataset.id, status: res.data?.[0]?.status || 'aprovado', titulo: 'Compra aprovada pelo Admin', ator_id: user.id });
    if (b.dataset.cli) await createNotification({ user_id: b.dataset.cli, titulo: 'Pedido Aprovado!', mensagem: `Seu pedido ${b.dataset.code} foi aprovado pelo Admin.`, tipo: 'success', link: `rastreio.html?codigo=${b.dataset.code}` });
    if (b.dataset.vend) await createNotification({ user_id: b.dataset.vend, titulo: 'Novo pedido liberado', mensagem: `Pedido ${b.dataset.code} aprovado pelo Admin.`, tipo: 'info', link: 'dashboard.html?tab=compras' });
    showToast('Compra aprovada!');
    await refreshPendingBadge();
    renderCompras();
  });

  document.querySelectorAll('.btnRecusarCompra').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const res = await safeUpdate(
      'compras',
      b.dataset.id,
      { status: 'recusada', aprovado_admin: false, status_rastreio: 'recusada' },
      [{ status: 'recusada' }, { status: 'recusado' }, { status: 'cancelado' }]
    );
    if (res.error) {
      showToast('Erro ao recusar compra: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    await recordTrackingEvent({ codigo_rastreio: b.dataset.code, tipo_referencia: 'compra', referencia_id: b.dataset.id, status: res.data?.[0]?.status || 'recusada', titulo: 'Compra recusada pelo Admin', ator_id: user.id });
    if (b.dataset.cli) await createNotification({ user_id: b.dataset.cli, titulo: 'Pedido recusado', mensagem: `Pedido ${b.dataset.code} recusado pelo Admin.`, tipo: 'danger', link: `rastreio.html?codigo=${b.dataset.code}` });
    showToast('Compra recusada.', 'warning');
    await refreshPendingBadge();
    renderCompras();
  });
}

// 9. UTILIZADORES (Live search, zero prompt(), role & subscription management)
async function renderUsers() {
  const { data = [] } = await supabase.from('profiles').select('*').order('criado_em', { ascending: false });

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <h4 class="mb-0">Utilizadores (${data?.length || 0})</h4>
      <div class="d-flex flex-wrap gap-2">
        <select id="filterRole" class="form-select form-select-sm" style="width:140px;">
          <option value="">Todos roles</option>
          <option value="cliente">Cliente</option>
          <option value="vendedor">Vendedor</option>
          <option value="entregador">Entregador</option>
          <option value="funcionario">Funcionário</option>
          <option value="admin">Admin</option>
        </select>
        <input type="search" id="searchUser" class="form-control form-control-sm" style="width:230px;" placeholder="Pesquisar nome ou email...">
      </div>
    </div>
    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Nome</th><th>Contacto</th><th>Role</th><th>Subsc.</th><th>Expira</th><th class="text-end">Ações</th></tr></thead>
          <tbody id="tbodyUsers"></tbody>
        </table>
      </div>
    </div>`;

  function draw() {
    const q = (document.getElementById('searchUser').value || '').toLowerCase();
    const roleF = document.getElementById('filterRole').value;
    const filtered = (data || []).filter(u => {
      if (roleF && u.role !== roleF) return false;
      if (q && !`${u.nome || ''} ${u.email || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    document.getElementById('tbodyUsers').innerHTML = filtered.map(u => `
      <tr>
        <td><strong>${escapeHtml(u.nome || '—')}</strong><br><small class="text-secondary">${escapeHtml(u.email || '—')}</small></td>
        <td class="tabular-nums">${escapeHtml(u.numero || '—')}</td>
        <td><span class="status-label info">${escapeHtml(u.role)}</span></td>
        <td>${u.subscricao_ativa ? '<span class="status-label success">Ativa</span>' : '<span class="status-label neutral">Inativa</span>'}</td>
        <td class="tabular-nums small">${u.subscricao_expira_em ? formatDate(u.subscricao_expira_em) : '—'}</td>
        <td class="text-end">
          <button class="btn btn-sm btn-outline-light btnManageUser" data-id="${u.id}">Gerir</button>
        </td>
      </tr>`).join('');

    document.querySelectorAll('.btnManageUser').forEach(b => b.onclick = () => {
      const u = data.find(x => x.id === b.dataset.id);
      if (!u) return;
      openModal(`Gerir: ${u.nome || u.email}`, `
        <form id="formManageUser">
          <div class="mb-2">
            <label class="form-label small">Role</label>
            <select class="form-select" name="role">
              ${['cliente', 'vendedor', 'entregador', 'funcionario', 'admin'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
          </div>
          <div class="mb-2">
            <label class="form-label small">Subscrição Vendedor</label>
            <select class="form-select" name="sub_action">
              <option value="keep">Manter atual (${u.subscricao_ativa ? 'Ativa' : 'Inativa'})</option>
              <option value="1m">Ativar +1 mês</option>
              <option value="3m">Ativar +3 meses</option>
              <option value="off">Desativar</option>
            </select>
          </div>
          <div class="mb-3">
            <label class="form-label small">Subscrição Loja</label>
            <select class="form-select" name="loja_action">
              <option value="keep">Manter atual (${u.loja_subscricao_ativa ? 'Ativa' : 'Inativa'})</option>
              <option value="1m">Ativar +1 mês</option>
              <option value="off">Desativar</option>
            </select>
          </div>
          <button class="btn btn-primary w-100" type="submit">Aplicar Alterações</button>
        </form>`, (modal) => {
        document.getElementById('formManageUser').onsubmit = async e => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const updates = { role: fd.get('role') };
          const subA = fd.get('sub_action');
          if (subA === '1m' || subA === '3m') {
            const d = new Date();
            d.setMonth(d.getMonth() + (subA === '3m' ? 3 : 1));
            updates.subscricao_ativa = true;
            updates.subscricao_expira_em = d.toISOString();
          } else if (subA === 'off') {
            updates.subscricao_ativa = false;
          }
          const lojaA = fd.get('loja_action');
          if (lojaA === '1m') {
            const d = new Date();
            d.setMonth(d.getMonth() + 1);
            updates.loja_subscricao_ativa = true;
            updates.loja_subscricao_expira_em = d.toISOString();
          } else if (lojaA === 'off') {
            updates.loja_subscricao_ativa = false;
          }

          await supabase.from('profiles').update(updates).eq('id', u.id);
          await logAdminAction('Utilizador Atualizado', `${u.email} (${updates.role})`);
          modal.hide();
          showToast('Utilizador atualizado!');
          renderUsers();
        };
      });
    });
  }

  document.getElementById('searchUser').addEventListener('input', draw);
  document.getElementById('filterRole').onchange = draw;
  draw();
}

// 10. PEDIDOS SUBSCRIÇÃO
async function renderPedidos() {
  const { data } = await supabase.from('pedidos_subscricao').select('*, profiles:vendedor_id(nome,email,numero)').order('criado_em', { ascending: false });
  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Pedidos de Subscrição</h4>
    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Vendedor</th><th>Contacto</th><th>Data</th><th>Estado</th><th class="text-end">Ações</th></tr></thead>
          <tbody>${(data || []).map(p => `
            <tr>
              <td>${escapeHtml(p.profiles?.nome || '—')}<br><small class="text-secondary">${escapeHtml(p.profiles?.email || '—')}</small></td>
              <td class="tabular-nums">${escapeHtml(p.profiles?.numero || '—')}</td>
              <td class="tabular-nums">${formatDate(p.criado_em)}</td>
              <td>${statusPill(p.status || 'pendente')}</td>
              <td class="text-end">
                <button class="btn btn-sm btn-success btnAprov" data-id="${p.id}" data-u="${p.vendedor_id}">Aprovar 1 mês</button>
                <button class="btn btn-sm btn-outline-danger btnRec" data-id="${p.id}" data-u="${p.vendedor_id}">Recusar</button>
              </td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;

  document.querySelectorAll('.btnAprov').forEach(b => b.onclick = async () => {
    const uid = b.dataset.u;
    await supabase.from('pedidos_subscricao').update({ status: 'aprovado' }).eq('id', b.dataset.id);
    const expira = new Date();
    expira.setMonth(expira.getMonth() + 1);
    await supabase.from('profiles').update({ subscricao_ativa: true, subscricao_expira_em: expira.toISOString() }).eq('id', uid);
    await createNotification({ user_id: uid, titulo: 'Subscrição Ativada!', mensagem: 'Sua subscrição mensal foi aprovada.', tipo: 'success', link: 'dashboard.html' });
    showToast('Subscrição aprovada!');
    renderPedidos();
  });

  document.querySelectorAll('.btnRec').forEach(b => b.onclick = async () => {
    const uid = b.dataset.u;
    await supabase.from('pedidos_subscricao').update({ status: 'recusado' }).eq('id', b.dataset.id);
    await supabase.from('profiles').update({ subscricao_ativa: false, subscricao_expira_em: null }).eq('id', uid);
    showToast('Subscrição recusada.', 'warning');
    renderPedidos();
  });
}

// 11. PEDIDOS LOJAS
async function renderPedidosLoja() {
  const { data } = await supabase.from('pedidos_loja').select('*, profiles:vendedor_id(nome,email,numero)').order('criado_em', { ascending: false });
  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Pedidos de Criação de Loja</h4>
    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Vendedor</th><th>Contacto</th><th>Valor</th><th>Data</th><th>Estado</th><th class="text-end">Ações</th></tr></thead>
          <tbody>${(data || []).map(p => `
            <tr>
              <td>${escapeHtml(p.profiles?.nome || '—')}<br><small class="text-secondary">${escapeHtml(p.profiles?.email || '—')}</small></td>
              <td class="tabular-nums">${escapeHtml(p.profiles?.numero || '—')}</td>
              <td class="tabular-nums">${formatMoney(p.valor)}</td>
              <td class="tabular-nums">${formatDate(p.criado_em)}</td>
              <td>${statusPill(p.status || 'pendente')}</td>
              <td class="text-end">
                <button class="btn btn-sm btn-success btnAprovLojaReq" data-id="${p.id}" data-u="${p.vendedor_id}">Aprovar</button>
                <button class="btn btn-sm btn-outline-danger btnRecLojaReq" data-id="${p.id}" data-u="${p.vendedor_id}">Recusar</button>
              </td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;

  document.querySelectorAll('.btnAprovLojaReq').forEach(b => b.onclick = async () => {
    const uid = b.dataset.u;
    await supabase.from('pedidos_loja').update({ status: 'aprovado' }).eq('id', b.dataset.id);
    const expira = new Date();
    expira.setMonth(expira.getMonth() + 1);
    await supabase.from('profiles').update({ loja_subscricao_ativa: true, loja_subscricao_expira_em: expira.toISOString() }).eq('id', uid);

    const { data: lojaAtual } = await supabase.from('lojas').select('id').eq('vendedor_id', uid).maybeSingle();
    if (lojaAtual) {
      await supabase.from('lojas').update({ status: 'aprovada', aprovado_em: new Date().toISOString() }).eq('id', lojaAtual.id);
    } else {
      const { data: perfilVendedor } = await supabase.from('profiles').select('nome').eq('id', uid).maybeSingle();
      await supabase.from('lojas').insert({
        vendedor_id: uid,
        tipo: 'loja',
        nome: `${perfilVendedor?.nome || 'Loja'} Oficial`,
        descricao: 'Loja aprovada após solicitação.',
        status: 'aprovada',
        aprovado_em: new Date().toISOString()
      });
    }
    showToast('Pedido de loja aprovado!');
    renderPedidosLoja();
  });

  document.querySelectorAll('.btnRecLojaReq').forEach(b => b.onclick = async () => {
    const uid = b.dataset.u;
    await supabase.from('pedidos_loja').update({ status: 'recusado' }).eq('id', b.dataset.id);
    await supabase.from('profiles').update({ loja_subscricao_ativa: false, loja_subscricao_expira_em: null }).eq('id', uid);
    showToast('Pedido de loja recusado.', 'warning');
    renderPedidosLoja();
  });
}

// 12. SOLICITAÇÕES DE SERVIÇO
async function renderSolicitacoes() {
  const { data } = await supabase.from('solicitacoes')
    .select('*, servicos(titulo), profiles:cliente_id(nome,email), vendedor:vendedor_id(nome,email)')
    .order('criado_em', { ascending: false });

  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Solicitações de Serviços (${data?.length || 0})</h4>
    ${(data || []).map(s => {
      const code = s.codigo_rastreio || `SRV-${s.id}`;
      return `
        <div class="admin-surface p-3 mb-3">
          <div class="d-flex justify-content-between align-items-center mb-1 flex-wrap gap-2">
            <div>
              <span class="small text-secondary tabular-nums me-2">${escapeHtml(code)}</span>
              <strong>${escapeHtml(s.servicos?.titulo || 'Serviço')}</strong>
            </div>
            ${statusPill(s.status || 'pendente')}
          </div>
          <div class="small text-secondary mb-2">Cliente: ${escapeHtml(s.profiles?.nome || '—')} → Vendedor: ${escapeHtml(s.vendedor?.nome || '—')} · ${formatDate(s.criado_em)}</div>
          <div class="d-flex gap-2 flex-wrap">
            ${['pendente', 'aguardando_aprovacao'].includes(String(s.status || '').toLowerCase()) ? `<button class="btn btn-sm btn-success btnSolAprov" data-id="${s.id}" data-code="${escapeHtml(code)}" data-cli="${s.cliente_id || ''}" data-vend="${s.vendedor_id || ''}">Aprovar &amp; Liberar ao Vendedor</button>` : ''}
            ${!['recusada', 'recusado', 'cancelado', 'concluida'].includes(String(s.status || '').toLowerCase()) ? `<button class="btn btn-sm btn-outline-danger btnSolRecusar" data-id="${s.id}" data-code="${escapeHtml(code)}" data-cli="${s.cliente_id || ''}">Recusar</button>` : ''}
            ${!['recusada', 'recusado', 'cancelado', 'concluida'].includes(String(s.status || '').toLowerCase()) ? `<button class="btn btn-sm btn-primary btnSolConcluir" data-id="${s.id}" data-code="${escapeHtml(code)}">Concluir</button>` : ''}
            ${!isCanceledStatus(s.status) ? `<a href="rastreio.html?codigo=${encodeURIComponent(code)}" target="_blank" class="btn btn-sm btn-outline-light">Rastreio</a>` : ''}
          </div>
        </div>`;
    }).join('') || '<p class="text-secondary">Sem solicitações.</p>'}`;

  document.querySelectorAll('.btnSolAprov').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const res = await safeUpdate(
      'solicitacoes',
      b.dataset.id,
      { status: 'aprovado_admin', aprovado_admin: true, aprovado_admin_em: new Date().toISOString() },
      [{ status: 'aprovado_admin' }, { status: 'aprovado' }, { status: 'aceita' }]
    );
    if (res.error) {
      showToast('Erro ao aprovar solicitação: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    await recordTrackingEvent({ codigo_rastreio: b.dataset.code, tipo_referencia: 'servico', referencia_id: b.dataset.id, status: res.data?.[0]?.status || 'aprovado_admin', titulo: 'Solicitação aprovada pelo Admin', ator_id: user.id });
    if (b.dataset.cli) await createNotification({ user_id: b.dataset.cli, titulo: 'Solicitação aprovada', mensagem: `Serviço ${b.dataset.code} aprovado pelo Admin.`, tipo: 'success', link: `rastreio.html?codigo=${b.dataset.code}` });
    if (b.dataset.vend) await createNotification({ user_id: b.dataset.vend, titulo: 'Solicitação aprovada', mensagem: `Serviço ${b.dataset.code} aprovado pelo Admin.`, tipo: 'info', link: 'dashboard.html?tab=solicitacoes' });
    showToast('Solicitação aprovada!');
    await refreshPendingBadge();
    renderSolicitacoes();
  });

  document.querySelectorAll('.btnSolRecusar').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const res = await safeUpdate(
      'solicitacoes',
      b.dataset.id,
      { status: 'recusada', aprovado_admin: false },
      [{ status: 'recusada' }, { status: 'recusado' }, { status: 'cancelado' }]
    );
    if (res.error) {
      showToast('Erro ao recusar solicitação: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    await recordTrackingEvent({ codigo_rastreio: b.dataset.code, tipo_referencia: 'servico', referencia_id: b.dataset.id, status: res.data?.[0]?.status || 'recusada', titulo: 'Solicitação recusada pelo Admin', ator_id: user.id });
    if (b.dataset.cli) await createNotification({ user_id: b.dataset.cli, titulo: 'Solicitação recusada', mensagem: `Pedido ${b.dataset.code} recusado pelo Admin.`, tipo: 'danger', link: `rastreio.html?codigo=${b.dataset.code}` });
    showToast('Solicitação recusada.', 'warning');
    await refreshPendingBadge();
    renderSolicitacoes();
  });

  document.querySelectorAll('.btnSolConcluir').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const res = await safeUpdate('solicitacoes', b.dataset.id, { status: 'concluida', concluida_em: new Date().toISOString() }, { status: 'concluida' });
    if (res.error) {
      showToast('Erro ao concluir solicitação: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    await recordTrackingEvent({ codigo_rastreio: b.dataset.code, tipo_referencia: 'servico', referencia_id: b.dataset.id, status: 'concluida', titulo: 'Serviço concluído pelo Admin', ator_id: user.id });
    showToast('Solicitação concluída!');
    await refreshPendingBadge();
    renderSolicitacoes();
  });
}

// 13. CONVITES
async function renderConvites() {
  const { data = [] } = await supabase.from('profiles').select('*').order('criado_em', { ascending: false });
  const rows = await Promise.all((data || []).filter(u => u.role === 'vendedor').map(async u => {
    let usados = 0;
    if (u.convite_codigo) {
      const { count } = await supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('convite_codigo_usado', u.convite_codigo);
      usados = count || 0;
    }
    return `
      <tr>
        <td>${escapeHtml(u.nome || '—')}<br><small class="text-secondary">${escapeHtml(u.email || '—')}</small></td>
        <td><code class="tabular-nums">${escapeHtml(u.convite_codigo || '—')}</code></td>
        <td class="tabular-nums">${usados}</td>
        <td class="text-end"><button class="btn btn-sm btn-outline-light btnCopyCode" data-code="${escapeHtml(u.convite_codigo || '')}">Copiar</button></td>
      </tr>`;
  }));

  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Convites de Vendedores</h4>
    <div class="admin-surface p-3">
      <table class="table table-admin table-striped align-middle mb-0">
        <thead><tr><th>Vendedor</th><th>Código</th><th>Registados</th><th class="text-end">Ações</th></tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
    </div>`;

  document.querySelectorAll('.btnCopyCode').forEach(b => b.onclick = async () => {
    if (!b.dataset.code) return;
    await navigator.clipboard.writeText(b.dataset.code);
    showToast('Código copiado!');
  });
}

// 14. AVALIAÇÕES
async function renderAvals() {
  const { data = [] } = await supabase.from('avaliacoes').select('*, profiles:vendedor_id(nome), c:cliente_id(nome)').order('criado_em', { ascending: false });
  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Avaliações (${data?.length || 0})</h4>
    ${(data || []).map(a => `
      <div class="admin-surface p-3 mb-2 d-flex justify-content-between align-items-center gap-3">
        <div>
          <strong>${escapeHtml(a.c?.nome || '—')}</strong> → ${escapeHtml(a.profiles?.nome || '—')}
          <span class="text-warning ms-2">${'★'.repeat(a.estrelas || 0)}</span>
          <p class="mb-0 small text-secondary">${escapeHtml(a.comentario || 'Sem comentário.')}</p>
        </div>
        <button class="btn btn-sm btn-outline-danger btnDelAvaliacao" data-id="${a.id}">Eliminar</button>
      </div>`).join('') || '<p class="text-secondary">Sem avaliações.</p>'}`;

  document.querySelectorAll('.btnDelAvaliacao').forEach(b => b.onclick = async () => {
    await supabase.from('avaliacoes').delete().eq('id', b.dataset.id);
    showToast('Avaliação eliminada.');
    renderAvals();
  });
}

// 15. AUTOMAÇÃO & TARIFAS
async function renderConfig() {
  const cfg = await getSystemConfig();
  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Automação &amp; Tarifas do Sistema</h4>
    <div class="admin-surface p-4 tab-animate">
      <form id="formSysConfig">
        <div class="row g-3 mb-4">
          <div class="col-md-3">
            <label class="form-label small">Taxa Plataforma (%)</label>
            <input type="number" step="0.1" class="form-control tabular-nums" name="taxa_plataforma_percent" value="${cfg.taxa_plataforma_percent}">
          </div>
          <div class="col-md-3">
            <label class="form-label small">Taxa Serviço (mzn)</label>
            <input type="number" class="form-control tabular-nums" name="taxa_servico_mzn" value="${cfg.taxa_servico_mzn}">
          </div>
          <div class="col-md-3">
            <label class="form-label small">Subscrição Vendedor (mzn)</label>
            <input type="number" class="form-control tabular-nums" name="preco_subscricao_mzn" value="${cfg.preco_subscricao_mzn}">
          </div>
          <div class="col-md-3">
            <label class="form-label small">Subscrição Loja (mzn)</label>
            <input type="number" class="form-control tabular-nums" name="preco_loja_mzn" value="${cfg.preco_loja_mzn}">
          </div>
        </div>

        <h6 class="mb-2">Tarifa Única de Frete (Partida: Benfica — George Dimitrov)</h6>
        <div class="p-3 rounded-3 mb-4 small text-secondary" style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08);">
          <strong class="text-light">15 mzn / km</strong> com valor mínimo de <strong class="text-light">75 mzn</strong> (sem escolha de transporte).
        </div>

        <h6 class="mb-3">Regras Automáticas</h6>
        <div class="form-check form-switch mb-2">
          <input class="form-check-input" type="checkbox" id="chkAutoExpire" name="auto_expirar_subscricoes" ${cfg.auto_expirar_subscricoes ? 'checked' : ''}>
          <label class="form-check-label" for="chkAutoExpire">Expirar automaticamente subscrições e lojas vencidas</label>
        </div>
        <div class="form-check form-switch mb-4">
          <input class="form-check-input" type="checkbox" id="chkAutoApprove" name="auto_aprovar_pedidos" ${cfg.auto_aprovar_pedidos ? 'checked' : ''}>
          <label class="form-check-label" for="chkAutoApprove">Aprovar pedidos automaticamente (desativar para exigir revisão manual do Admin antes do vendedor ver)</label>
        </div>

        <button class="btn btn-primary" type="submit">Guardar Configurações</button>
      </form>
    </div>`;

  document.getElementById('formSysConfig').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const updates = {
      taxa_plataforma_percent: Number(fd.get('taxa_plataforma_percent')),
      taxa_servico_mzn: Number(fd.get('taxa_servico_mzn')),
      preco_subscricao_mzn: Number(fd.get('preco_subscricao_mzn')),
      preco_loja_mzn: Number(fd.get('preco_loja_mzn')),
      frete_moto_base: 75,
      frete_moto_km: 15,
      frete_txopela_base: 75,
      frete_txopela_km: 15,
      frete_carrinha_base: 75,
      frete_carrinha_km: 15,
      auto_expirar_subscricoes: document.getElementById('chkAutoExpire').checked,
      auto_aprovar_pedidos: document.getElementById('chkAutoApprove').checked
    };
    await saveSystemConfig(updates);
    await logAdminAction('Configurações Atualizadas', `Auto-aprovar: ${updates.auto_aprovar_pedidos}`);
    showToast('Configurações guardadas com sucesso!');
  };
}

// 16. LOGS & SQL MIGRATION VIEWER
async function renderSqlAndLogs() {
  let logs = [];
  try {
    const { data } = await supabase.from('admin_logs').select('*').order('criado_em', { ascending: false }).limit(20);
    logs = data || [];
  } catch { /* ignore */ }

  let sqlText = '';
  try {
    const resp = await fetch('supabase_migration.sql');
    if (resp.ok) sqlText = await resp.text();
  } catch { /* ignore */ }

  document.getElementById('conteudo').innerHTML = `
    <div class="row g-4 tab-animate">
      <div class="col-lg-5">
        <div class="admin-surface p-4 h-100">
          <h5 class="mb-3">Logs Administrativos</h5>
          ${logs.length ? logs.map(l => `
            <div class="border-bottom border-secondary border-opacity-25 py-2 small">
              <strong>${escapeHtml(l.acao)}</strong>
              <div class="text-secondary">${escapeHtml(l.detalhes || '')}</div>
              <div class="text-secondary tabular-nums" style="font-size:0.75rem;">${formatDate(l.criado_em)}</div>
            </div>`).join('') : '<p class="text-secondary small">Nenhum log registado ainda.</p>'}
        </div>
      </div>
      <div class="col-lg-7">
        <div class="admin-surface p-4 h-100">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h5 class="mb-0">SQL Supabase (supabase_migration.sql)</h5>
            <button class="btn btn-sm btn-primary" id="btnCopySql"><i class="bi bi-clipboard me-1"></i>Copiar SQL</button>
          </div>
          <pre class="p-3 rounded small bg-black text-success tabular-nums" style="max-height:420px;overflow:auto;">${escapeHtml(sqlText || 'Ficheiro supabase_migration.sql disponível na raiz do projeto.')}</pre>
        </div>
      </div>
    </div>`;

  document.getElementById('btnCopySql').onclick = async () => {
    if (!sqlText) return;
    await navigator.clipboard.writeText(sqlText);
    showToast('Código SQL copiado para a área de transferência!');
  };
}

// 17. NOTIFICAÇÕES & ALERTAS DO ADMIN
async function renderNotificacoes() {
  const list = await getUserNotifications(user.id);
  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-1">Notificações &amp; Alertas do Sistema</h4>
        <p class="text-secondary small mb-0">Todas as alterações de disponibilidade, recálculos, cancelamentos e pedidos de funcionários aparecem aqui.</p>
      </div>
      ${list.some(n => !n.lida) ? '<button class="btn btn-sm btn-outline-info" id="btnAdminReadAll">Marcar todas como lidas</button>' : ''}
    </div>
    <div class="tab-animate">
      ${list.length ? list.map(n => `
        <div class="admin-surface p-3 mb-2 d-flex justify-content-between align-items-start gap-3">
          <div>
            <div class="fw-semibold">${escapeHtml(n.titulo)} ${!n.lida ? '<span class="badge bg-info text-dark ms-1">Nova</span>' : ''}</div>
            <div class="small text-secondary mt-1">${escapeHtml(n.mensagem)}</div>
            <div class="small text-secondary tabular-nums mt-1" style="font-size:0.75rem;">${formatDate(n.criado_em)}</div>
          </div>
          ${n.link ? `<a href="${escapeHtml(safeHref(n.link))}" class="btn btn-sm btn-outline-light">Abrir</a>` : ''}
        </div>`).join('') : '<div class="admin-surface p-4 text-secondary">Nenhuma notificação no momento.</div>'}
    </div>`;

  const btnRead = document.getElementById('btnAdminReadAll');
  if (btnRead) {
    btnRead.onclick = async () => {
      await safeQuery(supabase.from('notificacoes').update({ lida: true }).eq('user_id', user.id));
      await refreshAdminNotifBadge();
      renderNotificacoes();
    };
  }
}

// 18. FUNCIONÁRIOS (Criar funcionário + Promover utilizador + Gerir equipa)
async function renderFuncionarios() {
  const [{ data: allProfiles = [] }, staffMap] = await Promise.all([
    safeQuery(supabase.from('profiles').select('*').order('criado_em', { ascending: false }), { data: [] }),
    getStaffDirectoryMap()
  ]);

  const staffList = (allProfiles || []).filter(p => {
    const marker = staffMap.get(String(p.id));
    return p.role === 'funcionario' || (marker && marker.ativo !== false);
  });

  const nonStaffUsers = (allProfiles || []).filter(p => p.role !== 'admin' && p.role !== 'funcionario');

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
      <div>
        <h4 class="mb-1">Gestão de Funcionários (${staffList.length})</h4>
        <p class="text-secondary small mb-0">Crie contas para funcionários acederem ao painel auxiliar. Criações e eliminações feitas por eles requerem sua aprovação.</p>
      </div>
      <a href="funcionario.html" target="_blank" class="btn btn-sm btn-outline-info"><i class="bi bi-box-arrow-up-right me-1"></i>Abrir Painel Funcionário</a>
    </div>

    <div class="row g-4 mb-4 tab-animate">
      <div class="col-lg-6">
        <div class="admin-surface p-4 h-100">
          <h6 class="mb-3"><i class="bi bi-person-plus text-primary me-2"></i>Criar Novo Funcionário</h6>
          <form id="formCreateStaff">
            <div class="mb-2">
              <input class="form-control" name="nome" placeholder="Nome completo" required>
            </div>
            <div class="row g-2 mb-2">
              <div class="col-md-6">
                <input type="email" class="form-control" name="email" placeholder="Email de acesso" required>
              </div>
              <div class="col-md-6">
                <input class="form-control" name="numero" placeholder="Telefone" required>
              </div>
            </div>
            <div class="row g-2 mb-3">
              <div class="col-md-6">
                <input class="form-control" name="cargo" placeholder="Cargo (ex: Operador, Suporte)" value="Operador">
              </div>
              <div class="col-md-6">
                <input type="password" class="form-control" name="senha" placeholder="Senha inicial (mín. 6)" minlength="6" required>
              </div>
            </div>
            <button type="submit" class="btn btn-primary w-100" id="btnCreateStaff">Criar Conta de Funcionário</button>
          </form>
        </div>
      </div>

      <div class="col-lg-6">
        <div class="admin-surface p-4 h-100">
          <h6 class="mb-3"><i class="bi bi-person-check text-info me-2"></i>Promover Utilizador Existente</h6>
          <p class="small text-secondary">Transforme uma conta já registada em funcionário sem precisar de criar novo email.</p>
          <form id="formPromoteStaff">
            <div class="mb-2">
              <select class="form-select" name="user_id" required>
                <option value="">Selecionar utilizador...</option>
                ${nonStaffUsers.map(u => `<option value="${u.id}">${escapeHtml(u.nome || u.email)} (${escapeHtml(u.email || '')} · ${escapeHtml(u.role)})</option>`).join('')}
              </select>
            </div>
            <div class="mb-3">
              <input class="form-control" name="cargo" placeholder="Cargo (ex: Monitor de Fretes)" value="Operador">
            </div>
            <button type="submit" class="btn btn-outline-info w-100">Promover a Funcionário</button>
          </form>
        </div>
      </div>
    </div>

    <div class="admin-surface p-3">
      <h6 class="mb-3">Equipa de Funcionários</h6>
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Funcionário</th><th>Telefone</th><th>Cargo</th><th>Estado</th><th class="text-end">Ações</th></tr></thead>
          <tbody>
            ${staffList.length ? staffList.map(s => {
              const marker = staffMap.get(String(s.id));
              const cargo = s.cargo || marker?.cargo || 'Operador';
              const ativo = s.ativo !== false && marker?.ativo !== false;
              return `
                <tr>
                  <td><strong>${escapeHtml(s.nome || '—')}</strong><br><small class="text-secondary">${escapeHtml(s.email || '—')}</small></td>
                  <td class="tabular-nums">${escapeHtml(s.numero || '—')}</td>
                  <td>${escapeHtml(cargo)}</td>
                  <td><span class="status-label ${ativo ? 'success' : 'neutral'}">${ativo ? 'Ativo' : 'Inativo'}</span></td>
                  <td class="text-end">
                    <button class="btn btn-sm btn-outline-warning btnRevokeStaff" data-id="${s.id}" data-nome="${escapeHtml(s.nome || s.email || '')}">Remover Cargo</button>
                  </td>
                </tr>`;
            }).join('') : '<tr><td colspan="5" class="text-secondary text-center py-3">Nenhum funcionário criado ainda.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;

  document.getElementById('formCreateStaff').onsubmit = async e => {
    e.preventDefault();
    const btn = document.getElementById('btnCreateStaff');
    btn.disabled = true;
    btn.innerHTML = '<span class="loading-spinner me-2"></span>Criando...';
    const fd = new FormData(e.target);
    const nome = String(fd.get('nome') || '').trim();
    const email = String(fd.get('email') || '').trim();
    const numero = String(fd.get('numero') || '').trim();
    const cargo = String(fd.get('cargo') || 'Operador').trim();
    const senha = String(fd.get('senha') || '');

    const isolated = createIsolatedSupabaseClient();
    const { data: signUpData, error: signUpErr } = await isolated.auth.signUp({
      email,
      password: senha,
      options: {
        data: { nome, numero, genero: 'outro', role: 'funcionario', cargo }
      }
    });

    if (signUpErr || !signUpData?.user) {
      showToast('Erro ao criar funcionário: ' + (signUpErr?.message || 'erro desconhecido'), 'danger');
      btn.disabled = false;
      btn.textContent = 'Criar Conta de Funcionário';
      return;
    }

    const newUid = signUpData.user.id;
    // Try setting role='funcionario' in profiles (fall back gracefully if check constraint exists)
    const { error: profErr } = await supabase.from('profiles').upsert({
      id: newUid,
      nome,
      email,
      numero,
      role: 'funcionario'
    });
    if (profErr) {
      await safeQuery(supabase.from('profiles').upsert({ id: newUid, nome, email, numero, role: 'cliente' }));
    }

    await registerStaffMarker({ userId: newUid, nome, email, numero, cargo, ativo: true, adminId: user.id });
    await logAdminAction('Funcionário Criado', `${nome} (${email}) · Cargo: ${cargo}`);
    showToast(`Funcionário ${nome} criado com sucesso!`, 'success');
    renderFuncionarios();
  };

  document.getElementById('formPromoteStaff').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const uid = fd.get('user_id');
    const cargo = String(fd.get('cargo') || 'Operador').trim();
    const target = (allProfiles || []).find(u => String(u.id) === String(uid));
    if (!target) return;

    await safeQuery(supabase.from('profiles').update({ role: 'funcionario' }).eq('id', uid));
    await registerStaffMarker({
      userId: uid,
      nome: target.nome,
      email: target.email,
      numero: target.numero || '',
      cargo,
      ativo: true,
      adminId: user.id
    });
    await createNotification({
      user_id: uid,
      titulo: 'Promovido a Funcionário',
      mensagem: `O Admin atribuiu-lhe o cargo "${cargo}". Já pode aceder ao Painel de Funcionário.`,
      tipo: 'success',
      link: 'funcionario.html'
    });
    await logAdminAction('Utilizador Promovido a Funcionário', `${target.email} (${cargo})`);
    showToast(`${target.nome || target.email} promovido a Funcionário!`);
    renderFuncionarios();
  };

  document.querySelectorAll('.btnRevokeStaff').forEach(b => b.onclick = async () => {
    const uid = b.dataset.id;
    await safeQuery(supabase.from('profiles').update({ role: 'cliente' }).eq('id', uid));
    await registerStaffMarker({ userId: uid, nome: b.dataset.nome, email: '', ativo: false, adminId: user.id });
    await logAdminAction('Cargo de Funcionário Removido', b.dataset.nome);
    showToast('Cargo de funcionário removido.', 'warning');
    renderFuncionarios();
  });
}

async function initAdmin() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    location.replace('login.html');
    return;
  }
  user = session.user;

  const { data: perfil } = await supabase.from('profiles').select('role,nome').eq('id', user.id).maybeSingle();
  if (!perfil || perfil.role !== 'admin') {
    const conteudo = document.getElementById('conteudo');
    if (conteudo) {
      conteudo.innerHTML = `
        <div class="admin-surface p-4 text-center my-4">
          <i class="bi bi-shield-lock fs-1 text-danger d-block mb-2"></i>
          <h5 class="mb-1">Acesso restrito a administradores</h5>
          <p class="text-secondary small mb-3">A sua conta não tem permissão para aceder ao painel administrativo.</p>
          <a href="index.html" class="btn btn-primary btn-sm">Voltar ao Marketplace</a>
        </div>`;
    }
    showToast('Acesso negado.', 'danger');
    setTimeout(() => { location.replace('index.html'); }, 1200);
    return;
  }

  const btnSair = document.getElementById('sair');
  if (btnSair) {
    btnSair.onclick = async () => {
      stopCourierGpsBroadcast();
      await supabase.auth.signOut();
      location.href = 'login.html';
    };
  }

  document.querySelectorAll('#tabs .admin-nav-btn').forEach(a => {
    a.onclick = () => {
      document.querySelectorAll('#tabs .admin-nav-btn').forEach(x => x.classList.remove('active'));
      a.classList.add('active');
      activeTab = a.dataset.t;
      rota(activeTab);
    };
  });

  const urlTab = new URLSearchParams(location.search).get('tab');
  const hasTab = urlTab && Array.from(document.querySelectorAll('#tabs .admin-nav-btn')).some(x => x.dataset.t === urlTab);
  const initialTab = hasTab ? urlTab : 'overview';
  document.querySelectorAll('#tabs .admin-nav-btn').forEach(x => x.classList.toggle('active', x.dataset.t === initialTab));
  activeTab = initialTab;
  rota(initialTab);
}

initAdmin();
