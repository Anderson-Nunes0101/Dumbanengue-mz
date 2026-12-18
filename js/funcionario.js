import {
  supabase,
  ASSETS,
  formatDate,
  formatMoney,
  escapeHtml,
  showToast,
  getSystemConfig,
  getStatusMeta,
  isCanceledStatus,
  getUserNotifications,
  safeQuery,
  safeUpdate,
  recordTrackingEvent,
  createNotification,
  notifyAllAdmins,
  fetchProductsMapForItems,
  extractProductThumb,
  getOrderStateMaps,
  resolveOrderItemsWithAvailability,
  getEffectiveOrderStatus,
  recalculateOrderTotals,
  isStaffUser,
  getStaffDirectoryMap,
  getFreightAssignmentsMap,
  getDeliveryReceiptAndRatingsMap,
  submitStaffApprovalRequest,
  listStaffApprovalRequests,
  orderHasFreight,
  MAPUTO_CENTER
} from './supabase.js';
import {
  ensureLeaflet,
  addBaseTileLayer,
  createLiveTrackerMap,
  startCourierGpsBroadcast,
  stopCourierGpsBroadcast
} from './frete.js';

let user = null;
let perfil = null;
let staffMeta = null;
let activeTab = 'overview';
let staffChartInstance = null;
let broadcastingFreightId = null;

function openModal(title, bodyHtml, onMount) {
  document.getElementById('staffModalTitle').textContent = title;
  const body = document.getElementById('staffModalBody');
  body.innerHTML = bodyHtml;
  const modal = new bootstrap.Modal('#staffModal');
  modal.show();
  if (onMount) onMount(modal, body);
}

function statusPill(status) {
  const m = getStatusMeta(status);
  return `<span class="status-label ${m.cls}"><i class="bi ${m.icon}"></i>${escapeHtml(m.label)}</span>`;
}

async function refreshBadges() {
  try {
    const [notifs, myReqs] = await Promise.all([
      getUserNotifications(user.id),
      listStaffApprovalRequests(user.id)
    ]);
    const unread = (notifs || []).filter(n => !n.lida).length;
    const pendReqs = (myReqs || []).filter(r => r.status === 'pendente').length;
    const nEl = document.getElementById('staffNotifBadge');
    const rEl = document.getElementById('staffReqBadge');
    if (nEl) nEl.textContent = String(unread);
    if (rEl) rEl.textContent = String(pendReqs);
  } catch { /* ignore */ }
}

function rota(t) {
  refreshBadges();
  if (t === 'overview') return renderOverview();
  if (t === 'notificacoes') return renderNotificacoes();
  if (t === 'utilizadores') return renderUtilizadores();
  if (t === 'compras') return renderPedidosCompras();
  if (t === 'solicitacoes') return renderSolicitacoesServicos();
  if (t === 'fretes') return renderFretesAoVivo();
  if (t === 'catalogo') return renderCatalogo();
  if (t === 'avaliacoes') return renderAvaliacoes();
  if (t === 'solicitacoes_admin') return renderMinhasSolicitacoesAdmin();
}

function openOrderCartStaffModal(compra, prodMap, availMap, taxaPercent = 10, decisionMap = new Map()) {
  const code = compra.codigo_rastreio || `CMP-${compra.id}`;
  const itemsWithAvail = resolveOrderItemsWithAvailability(compra, availMap, decisionMap);
  const calc = recalculateOrderTotals(compra, itemsWithAvail, taxaPercent);
  const status = getEffectiveOrderStatus(compra, decisionMap);

  openModal(`Carrinho do Pedido ${code}`, `
    <div class="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3 pb-2 border-bottom border-secondary border-opacity-25">
      <div>
        <div class="small text-secondary tabular-nums">${escapeHtml(code)} · ${formatDate(compra.criado_em)}</div>
        <div>Cliente: <strong>${escapeHtml(compra.cliente?.nome || 'Cliente')}</strong></div>
        <div>Vendedor: <strong>${escapeHtml(compra.vendedor?.nome || '—')}</strong></div>
        ${compra.endereco_entrega ? `<div class="small text-secondary mt-1"><i class="bi bi-geo-alt me-1"></i>${escapeHtml(compra.endereco_entrega)}</div>` : ''}
      </div>
      ${statusPill(status)}
    </div>
    <div class="d-flex flex-column gap-2 mb-3" style="max-height:320px;overflow:auto;">
      ${itemsWithAvail.length ? itemsWithAvail.map(item => {
        const prod = item.produto_id ? prodMap.get(Number(item.produto_id)) : null;
        const thumb = extractProductThumb(prod, ASSETS.productFallback);
        const qty = Number(item.quantidade || 1);
        const avail = item.disponivel !== false;
        return `
          <div class="d-flex justify-content-between align-items-center gap-3 p-2 rounded-3 border border-secondary border-opacity-25 ${avail ? '' : 'opacity-75'}">
            <div class="d-flex align-items-center gap-2 min-w-0">
              <img src="${escapeHtml(thumb)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${ASSETS.productFallback}'" style="width:48px;height:48px;object-fit:cover;border-radius:8px;flex-shrink:0;">
              <div class="min-w-0">
                <div class="fw-semibold text-truncate ${avail ? '' : 'text-decoration-line-through text-secondary'}">${escapeHtml(item.nome)}</div>
                <div class="small text-secondary tabular-nums">${formatMoney(item.preco)} × ${qty} = <strong class="text-light">${formatMoney(Number(item.preco || 0) * qty)}</strong></div>
              </div>
            </div>
            <span class="status-label ${avail ? 'success' : 'danger'}">${avail ? 'Disponível' : 'Indisponível'}</span>
          </div>`;
      }).join('') : '<p class="text-secondary small mb-0">Sem produtos registados.</p>'}
    </div>
    <div class="p-3 rounded-3" style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1);">
      <div class="d-flex justify-content-between small mb-1"><span class="text-secondary">Subtotal disponível:</span><strong class="tabular-nums">${formatMoney(calc.availableSubtotal)}</strong></div>
      <div class="d-flex justify-content-between small mb-1"><span class="text-secondary">Taxa:</span><strong class="tabular-nums">${formatMoney(calc.newTaxa)}</strong></div>
      <div class="d-flex justify-content-between small mb-2"><span class="text-secondary">Frete:</span><strong class="tabular-nums">${formatMoney(calc.freteVal)}</strong></div>
      <div class="d-flex justify-content-between pt-2 border-top border-secondary border-opacity-25 fw-bold text-success">
        <span>Total:</span>
        <span class="tabular-nums">${formatMoney(calc.hasUnavailable ? calc.newTotal : Number(compra.valor_total || calc.newTotal))}</span>
      </div>
    </div>
  `);
}

// 1. VISÃO GERAL DO FUNCIONÁRIO
async function renderOverview() {
  const [
    { data: profiles = [] },
    { data: compras = [] },
    { data: sols = [] },
    { data: fretes = [] },
    myReqs
  ] = await Promise.all([
    safeQuery(supabase.from('profiles').select('id, role, subscricao_ativa'), { data: [] }),
    safeQuery(supabase.from('compras').select('id, status, status_rastreio, valor_total, criado_em'), { data: [] }),
    safeQuery(supabase.from('solicitacoes').select('id, status, criado_em'), { data: [] }),
    safeQuery(supabase.from('fretes').select('id, status'), { data: [] }),
    listStaffApprovalRequests(user.id)
  ]);

  const totalUsers = profiles?.length || 0;
  const totalClientes = (profiles || []).filter(p => p.role === 'cliente').length;
  const totalVendedores = (profiles || []).filter(p => p.role === 'vendedor').length;
  const totalCompras = compras?.length || 0;
  const totalSols = sols?.length || 0;
  const fretesAtivos = (fretes || []).filter(f => !['entregue', 'cancelado'].includes(String(f.status || '').toLowerCase())).length;
  const myPendReqs = (myReqs || []).filter(r => r.status === 'pendente').length;

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
      <div>
        <h3 class="mb-1">Painel Operacional do Funcionário</h3>
        <p class="text-secondary small mb-0">Acompanhe utilizadores, pedidos, solicitações de serviço e fretes ao vivo. Criações e eliminações exigem aprovação do Admin.</p>
      </div>
      <span class="status-label info"><i class="bi bi-shield-exclamation"></i>Modo Funcionário (Aprovação Admin para criar/eliminar)</span>
    </div>

    <div class="row g-3 mb-4 tab-animate">
      <div class="col-md-6 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Quantidade de Utilizadores</div>
          <div class="fs-3 fw-bold tabular-nums text-info">${totalUsers}</div>
          <div class="small text-secondary tabular-nums">${totalClientes} clientes · ${totalVendedores} vendedores</div>
        </div>
      </div>
      <div class="col-md-6 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Pedidos Feitos (Compras)</div>
          <div class="fs-3 fw-bold tabular-nums text-success">${totalCompras}</div>
          <div class="small text-secondary tabular-nums">${(compras || []).filter(c => c.status === 'pendente').length} aguardando admin</div>
        </div>
      </div>
      <div class="col-md-6 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Solicitações de Serviços</div>
          <div class="fs-3 fw-bold tabular-nums text-warning">${totalSols}</div>
          <div class="small text-secondary tabular-nums">${(sols || []).filter(s => s.status === 'pendente').length} pendentes</div>
        </div>
      </div>
      <div class="col-md-6 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Fretes ao Vivo</div>
          <div class="fs-3 fw-bold tabular-nums text-primary">${fretesAtivos}</div>
          <div class="small text-secondary tabular-nums">${fretes?.length || 0} total · ${myPendReqs} pedido(s) ao Admin</div>
        </div>
      </div>
    </div>

    <div class="row g-4">
      <div class="col-lg-8">
        <div class="admin-surface p-4 h-100">
          <h6 class="mb-3">Resumo Operacional</h6>
          <canvas id="staffChart" style="max-height:260px;"></canvas>
        </div>
      </div>
      <div class="col-lg-4">
        <div class="admin-surface p-4 h-100">
          <h6 class="mb-3">Acesso Rápido</h6>
          <div class="d-grid gap-2">
            <button class="btn btn-outline-light btn-sm text-start" data-jump="utilizadores"><i class="bi bi-people me-2 text-info"></i>Ver Utilizadores (${totalUsers})</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="compras"><i class="bi bi-bag me-2 text-success"></i>Ver Pedidos Feitos (${totalCompras})</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="solicitacoes"><i class="bi bi-clipboard-check me-2 text-warning"></i>Ver Solicitações de Serviços (${totalSols})</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="fretes"><i class="bi bi-truck me-2 text-primary"></i>Acompanhar Fretes ao Vivo</button>
            <button class="btn btn-outline-info btn-sm text-start" data-jump="catalogo"><i class="bi bi-plus-circle me-2"></i>Solicitar Criação / Eliminação</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.querySelectorAll('[data-jump]').forEach(b => {
    b.onclick = () => document.querySelector(`#staffTabs [data-t="${b.dataset.jump}"]`)?.click();
  });

  if (window.Chart) {
    if (staffChartInstance) staffChartInstance.destroy();
    staffChartInstance = new window.Chart(document.getElementById('staffChart'), {
      type: 'bar',
      data: {
        labels: ['Utilizadores', 'Pedidos Feitos', 'Solicitações Serviços', 'Fretes Ativos', 'Total Fretes'],
        datasets: [{
          label: 'Total',
          data: [totalUsers, totalCompras, totalSols, fretesAtivos, fretes?.length || 0],
          backgroundColor: ['#0ea5e9', '#10b981', '#f59e0b', '#2563eb', '#6366f1'],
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

// 2. UTILIZADORES (Visualização de quantidade e lista + solicitação ao admin)
async function renderUtilizadores() {
  const { data = [] } = await safeQuery(supabase.from('profiles').select('*').order('criado_em', { ascending: false }), { data: [] });

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-0">Utilizadores Registados (${data?.length || 0})</h4>
        <small class="text-secondary">Visualização de utilizadores. Para remover ou desativar uma conta, envie solicitação ao Admin.</small>
      </div>
      <div class="d-flex flex-wrap gap-2">
        <select id="staffFilterRole" class="form-select form-select-sm" style="width:150px;">
          <option value="">Todos roles</option>
          <option value="cliente">Cliente</option>
          <option value="vendedor">Vendedor</option>
          <option value="entregador">Entregador</option>
          <option value="funcionario">Funcionário</option>
          <option value="admin">Admin</option>
        </select>
        <input type="search" id="staffSearchUser" class="form-control form-control-sm" style="width:230px;" placeholder="Pesquisar nome ou email...">
      </div>
    </div>
    <div class="admin-surface p-3 tab-animate">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Nome</th><th>Contacto</th><th>Role</th><th>Subscrição</th><th class="text-end">Ações</th></tr></thead>
          <tbody id="tbodyStaffUsers"></tbody>
        </table>
      </div>
    </div>`;

  function draw() {
    const q = (document.getElementById('staffSearchUser').value || '').toLowerCase();
    const roleF = document.getElementById('staffFilterRole').value;
    const filtered = (data || []).filter(u => {
      if (roleF && u.role !== roleF) return false;
      if (q && !`${u.nome || ''} ${u.email || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    document.getElementById('tbodyStaffUsers').innerHTML = filtered.map(u => `
      <tr>
        <td><strong>${escapeHtml(u.nome || '—')}</strong><br><small class="text-secondary">${escapeHtml(u.email || '—')}</small></td>
        <td class="tabular-nums">${escapeHtml(u.numero || '—')}</td>
        <td><span class="status-label info">${escapeHtml(u.role)}</span></td>
        <td>${u.subscricao_ativa ? '<span class="status-label success">Ativa</span>' : '<span class="status-label neutral">Inativa</span>'}</td>
        <td class="text-end">
          ${u.role !== 'admin' ? `<button class="btn btn-sm btn-outline-danger btnReqDelUser" data-id="${u.id}" data-nome="${escapeHtml(u.nome || u.email || '')}">Solicitar Desativação</button>` : '<span class="small text-secondary">—</span>'}
        </td>
      </tr>`).join('');

    document.querySelectorAll('.btnReqDelUser').forEach(b => b.onclick = async () => {
      b.disabled = true;
      await submitStaffApprovalRequest({
        funcionarioId: user.id,
        funcionarioNome: perfil.nome,
        funcionarioEmail: perfil.email,
        tipoAcao: 'eliminar',
        entidade: 'utilizador',
        alvoId: b.dataset.id,
        titulo: `Desativar conta: ${b.dataset.nome}`,
        detalhes: `Solicitação enviada pelo funcionário ${perfil.nome || perfil.email}`
      });
      showToast('Solicitação enviada para aprovação do Admin!', 'info');
      refreshBadges();
    });
  }

  document.getElementById('staffSearchUser').addEventListener('input', draw);
  document.getElementById('staffFilterRole').onchange = draw;
  draw();
}

// 3. PEDIDOS FEITOS (COMPRAS + VER CARRINHO)
async function renderPedidosCompras() {
  const [{ data = [] }, cfg] = await Promise.all([
    safeQuery(supabase.from('compras').select('*, itens_compra(*), cliente:cliente_id(nome,email), vendedor:vendedor_id(nome,email)').order('criado_em', { ascending: false }), { data: [] }),
    getSystemConfig()
  ]);

  const allItems = (data || []).flatMap(c => c.itens_compra || []);
  const allCodes = (data || []).map(c => c.codigo_rastreio || `CMP-${c.id}`);
  const [prodMap, stateMaps, freteListRes] = await Promise.all([
    fetchProductsMapForItems(allItems),
    getOrderStateMaps(allCodes),
    safeQuery(supabase.from('fretes').select('id, compra_id'), { data: [] })
  ]);
  const { availMap, decisionMap } = stateMaps;
  const freteByCompra = new Map();
  const freteById = new Map();
  (freteListRes?.data || []).forEach(f => {
    if (f.compra_id) freteByCompra.set(String(f.compra_id), f);
    if (f.id) freteById.set(String(f.id), f);
  });
  const taxaPercent = Number(cfg.taxa_plataforma_percent ?? 10);

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <h4 class="mb-0">Pedidos Feitos (${data?.length || 0})</h4>
      <input type="search" id="staffSearchCompra" class="form-control form-control-sm" style="max-width:260px;" placeholder="Pesquisar código ou cliente...">
    </div>
    <div id="staffComprasList" class="tab-animate"></div>`;

  function draw(q = '') {
    const list = (data || []).filter(c => {
      const code = c.codigo_rastreio || `CMP-${c.id}`;
      return `${code} ${c.cliente?.nome || ''} ${c.vendedor?.nome || ''}`.toLowerCase().includes(q.toLowerCase());
    });

    document.getElementById('staffComprasList').innerHTML = list.map(c => {
      const code = c.codigo_rastreio || `CMP-${c.id}`;
      const itemsWithAvail = resolveOrderItemsWithAvailability(c, availMap, decisionMap);
      const calc = recalculateOrderTotals(c, itemsWithAvail, taxaPercent);
      const st = getEffectiveOrderStatus(c, decisionMap);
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
              <button class="btn btn-sm btn-outline-info btnStaffVerCarrinho" data-id="${c.id}">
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
          <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-3 pt-2 border-top border-secondary border-opacity-25">
            <strong class="tabular-nums text-success">Total: ${formatMoney(calc.hasUnavailable ? calc.newTotal : (decMeta?.decision === 'mantido_atualizado' && decMeta?.new_total !== undefined ? decMeta.new_total : c.valor_total))}</strong>
            ${(() => {
              const linkedF = freteByCompra.get(String(c.id)) || (c.frete_id ? freteById.get(String(c.frete_id)) : null) || null;
              if (isCanceledStatus(st)) return '<span class="small text-secondary">Cancelado — sem rastreio</span>';
              return orderHasFreight(c, linkedF)
                ? `<a href="rastreio.html?codigo=${encodeURIComponent(code)}" target="_blank" class="btn btn-sm btn-outline-light">Abrir Rastreio</a>`
                : '<span class="small text-secondary">Sem frete — sem rastreio</span>';
            })()}
          </div>
        </div>`;
    }).join('') || '<p class="text-secondary">Nenhum pedido encontrado.</p>';

    document.querySelectorAll('.btnStaffVerCarrinho').forEach(b => b.onclick = () => {
      const compra = list.find(x => String(x.id) === String(b.dataset.id));
      if (compra) openOrderCartStaffModal(compra, prodMap, availMap, taxaPercent, decisionMap);
    });
  }

  document.getElementById('staffSearchCompra').addEventListener('input', e => draw(e.target.value));
  draw();
}

// 4. SOLICITAÇÕES DE SERVIÇOS
async function renderSolicitacoesServicos() {
  const { data = [] } = await safeQuery(
    supabase.from('solicitacoes').select('*, servicos(titulo), profiles:cliente_id(nome,email), vendedor:vendedor_id(nome,email)').order('criado_em', { ascending: false }),
    { data: [] }
  );

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <h4 class="mb-0">Solicitações de Serviços (${data?.length || 0})</h4>
      <input type="search" id="staffSearchSol" class="form-control form-control-sm" style="max-width:260px;" placeholder="Pesquisar serviço ou cliente...">
    </div>
    <div id="staffSolsList" class="tab-animate"></div>`;

  function draw(q = '') {
    const list = (data || []).filter(s => {
      const code = s.codigo_rastreio || `SRV-${s.id}`;
      return `${code} ${s.servicos?.titulo || ''} ${s.profiles?.nome || ''}`.toLowerCase().includes(q.toLowerCase());
    });

    document.getElementById('staffSolsList').innerHTML = list.map(s => {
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
          <div class="small text-secondary mb-2">
            Cliente: ${escapeHtml(s.profiles?.nome || '—')} → Prestador: ${escapeHtml(s.vendedor?.nome || '—')} · ${formatDate(s.criado_em)}
          </div>
          ${s.observacoes ? `<div class="small text-secondary mb-2">Obs: ${escapeHtml(s.observacoes)}</div>` : ''}
          ${!isCanceledStatus(s.status) ? `<a href="rastreio.html?codigo=${encodeURIComponent(code)}" target="_blank" class="btn btn-sm btn-outline-light">Ver Rastreio</a>` : '<span class="small text-secondary">Cancelado — sem rastreio</span>'}
        </div>`;
    }).join('') || '<p class="text-secondary">Nenhuma solicitação encontrada.</p>';
  }

  document.getElementById('staffSearchSol').addEventListener('input', e => draw(e.target.value));
  draw();
}

// 5. FRETES AO VIVO (COM PARTILHA DE GPS E ATUALIZAÇÃO PARA FRETES ATRIBUÍDOS AO FUNCIONÁRIO)
async function renderFretesAoVivo() {
  const { data: fretes = [] } = await safeQuery(
    supabase.from('fretes').select('*, cliente:cliente_id(nome,numero)').order('criado_em', { ascending: false }),
    { data: [] }
  );

  const [assignMap, receiptRatings] = await Promise.all([
    getFreightAssignmentsMap(fretes || []),
    getDeliveryReceiptAndRatingsMap((fretes || []).map(f => f.codigo_rastreio).filter(Boolean))
  ]);
  const checkMine = f => {
    const assign = assignMap.get(String(f.id));
    if (String(f.entregador_id || '') === String(user.id)) return true;
    if (String(assign?.staff_id || '') === String(user.id)) return true;
    const assignedName = (f.entregador_nome || assign?.entregador_nome || '').trim().toLowerCase();
    const myName = (perfil?.nome || '').trim().toLowerCase();
    return Boolean(assignedName && myName && assignedName === myName);
  };

  const sortedFretes = [...(fretes || [])].sort((a, b) => Number(checkMine(b)) - Number(checkMine(a)));
  const myAssignedCount = sortedFretes.filter(f => checkMine(f) && !isCanceledStatus(f.status) && !['entregue', 'recebido'].includes(String(f.status || '').toLowerCase())).length;

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
      <div>
        <h3 class="mb-1">Acompanhar Fretes ao Vivo</h3>
        <p class="text-secondary small mb-0">Monitorização em tempo real e transmissão GPS ao vivo para entregas atribuídas a si.</p>
      </div>
      ${myAssignedCount > 0 ? `<span class="badge bg-info text-dark fs-6">${myAssignedCount} frete(s) atribuído(s) a si</span>` : ''}
    </div>

    <div class="row g-4 tab-animate">
      <div class="col-lg-6">
        <div class="admin-surface p-3">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <h6 class="mb-0">Mapa ao Vivo</h6>
            <span class="small text-secondary" id="staffMapTitle">Selecione um frete ao lado</span>
          </div>
          <div id="staffFreteMap" class="map-frame"></div>
        </div>
      </div>

      <div class="col-lg-6">
        <div class="admin-surface p-3">
          <h6 class="mb-3">Fretes Registados (${sortedFretes.length})</h6>
          <div style="max-height: 460px; overflow:auto;">
            ${sortedFretes.length ? sortedFretes.map(f => {
              const canceled = isCanceledStatus(f.status);
              const assign = assignMap.get(String(f.id));
              const courierName = f.entregador_nome || assign?.entregador_nome || 'Não atribuído';
              const isMine = checkMine(f);
              const isBroadcasting = broadcastingFreightId === f.id;
              const rec = receiptRatings.receiptMap.get(f.codigo_rastreio);
              const rat = receiptRatings.ratingMap.get(f.codigo_rastreio)
                || (f.avaliacao_entrega_estrelas ? { estrelas: f.avaliacao_entrega_estrelas, comentario: f.avaliacao_entrega_comentario } : null);
              const isReceived = Boolean(rec || f.cliente_confirmou_recebimento || String(f.status || '').toLowerCase() === 'recebido');
              const displayStatus = isReceived ? 'recebido' : f.status;
              return `
              <div class="border ${isMine ? 'border-info' : 'border-secondary border-opacity-25'} rounded-3 p-3 mb-2">
                <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                  <div>
                    <div class="small text-secondary tabular-nums">
                      ${escapeHtml(f.codigo_rastreio)} · ${f.distancia_km} km · ${formatMoney(f.valor_frete)}
                      ${isMine ? '<span class="badge bg-info text-dark ms-1">Atribuído a si</span>' : ''}
                    </div>
                    <strong class="small">${escapeHtml(f.origem_endereco || 'Origem')} → ${escapeHtml(f.destino_endereco || 'Destino')}</strong>
                    <div class="small text-secondary">Cliente: ${escapeHtml(f.cliente?.nome || '—')} · Entregador: <strong class="text-light">${escapeHtml(courierName)}</strong></div>
                    ${rat ? `<div class="small mt-1 text-warning">Avaliação do cliente: ${'★'.repeat(rat.estrelas || 5)} (${rat.estrelas || 5}/5)${rat.comentario ? ` — <span class="text-secondary">"${escapeHtml(rat.comentario)}"</span>` : ''}</div>` : ''}
                  </div>
                  ${statusPill(displayStatus)}
                </div>
                ${canceled
                  ? '<div class="small text-secondary mt-2">Cancelado — sem rastreio</div>'
                  : `<div class="d-flex gap-2 flex-wrap mt-2 align-items-center">
                      <button class="btn btn-sm btn-outline-light btnStaffViewMap" data-id="${f.id}">Ver no Mapa</button>
                      ${(isMine || perfil?.role === 'admin') && !isReceived ? `
                        <button class="btn btn-sm ${isBroadcasting ? 'btn-danger' : 'btn-success'} btnStaffGps" data-id="${f.id}" data-code="${escapeHtml(f.codigo_rastreio)}">
                          <i class="bi bi-broadcast me-1"></i>${isBroadcasting ? 'Parar GPS ao Vivo' : 'Partilhar Localização ao Vivo'}
                        </button>
                        <div class="input-group input-group-sm" style="width:auto;">
                          <select class="form-select form-select-sm selStaffFreteStage" data-id="${f.id}">
                            ${['a_caminho_recolha', 'recolhido', 'em_transito', 'chegou_destino', 'entregue'].map(st => `<option value="${st}" ${f.status === st ? 'selected' : ''}>${escapeHtml(getStatusMeta(st).label)}</option>`).join('')}
                          </select>
                          <button class="btn btn-outline-primary btnStaffFreteStage" data-id="${f.id}" data-code="${escapeHtml(f.codigo_rastreio)}" data-cli="${f.cliente_id || ''}">Atualizar</button>
                        </div>` : ''}
                      <a href="rastreio.html?codigo=${encodeURIComponent(f.codigo_rastreio)}" target="_blank" class="btn btn-sm btn-outline-info">Rastreio ao Vivo</a>
                    </div>`}
              </div>`;
            }).join('') : '<p class="text-secondary small">Sem fretes registados.</p>'}
          </div>
        </div>
      </div>
    </div>`;

  let currentStaffTracker = null;
  const first = sortedFretes.find(f => !isCanceledStatus(f.status));
  if (first) {
    document.getElementById('staffMapTitle').textContent = first.codigo_rastreio;
    currentStaffTracker = await createLiveTrackerMap('staffFreteMap', first);
  } else {
    const L = await ensureLeaflet();
    const m = L.map('staffFreteMap').setView([MAPUTO_CENTER.lat, MAPUTO_CENTER.lng], 12);
    addBaseTileLayer(L, m);
  }

  document.querySelectorAll('.btnStaffViewMap').forEach(b => b.onclick = async () => {
    const f = sortedFretes.find(x => String(x.id) === String(b.dataset.id));
    if (!f) return;
    document.getElementById('staffMapTitle').textContent = f.codigo_rastreio;
    const container = document.getElementById('staffFreteMap');
    container.replaceWith(container.cloneNode(false));
    currentStaffTracker = await createLiveTrackerMap('staffFreteMap', f);
  });

  document.querySelectorAll('.btnStaffGps').forEach(b => b.onclick = () => {
    const fid = Number(b.dataset.id);
    if (broadcastingFreightId === fid) {
      stopCourierGpsBroadcast();
      broadcastingFreightId = null;
      showToast('Partilha de GPS ao vivo encerrada.', 'info');
      renderFretesAoVivo();
      return;
    }
    broadcastingFreightId = fid;
    startCourierGpsBroadcast(
      fid,
      ({ lat, lng }) => {
        if (currentStaffTracker) currentStaffTracker.updateCourierPosition(lat, lng);
      },
      err => {
        const msg = /permissions? policy/i.test(err?.message || '')
          ? 'GPS bloqueado na pré-visualização (iframe). Abra o site numa nova aba para transmitir.'
          : (err?.code === 1 ? 'Permissão GPS bloqueada no navegador.' : 'Sinal GPS indisponível neste dispositivo.');
        showToast(msg, 'warning', true);
      }
    );
    showToast(`GPS ao vivo ativado para o frete ${b.dataset.code}!`, 'success', true);
    renderFretesAoVivo();
  });

  document.querySelectorAll('.btnStaffFreteStage').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const sel = document.querySelector(`.selStaffFreteStage[data-id="${b.dataset.id}"]`);
    const nextStage = sel?.value || 'em_transito';
    const targetFrete = sortedFretes.find(x => String(x.id) === String(b.dataset.id));
    const res = await safeUpdate('fretes', b.dataset.id, { status: nextStage }, { status: nextStage });
    if (res.error) {
      showToast('Erro ao atualizar etapa: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    if (nextStage === 'entregue' && targetFrete?.compra_id) {
      await safeUpdate('compras', targetFrete.compra_id, { status: 'entregue', status_rastreio: 'entregue' }, { status: 'entregue' });
    }
    if (nextStage === 'entregue' && broadcastingFreightId === Number(b.dataset.id)) {
      stopCourierGpsBroadcast();
      broadcastingFreightId = null;
    }
    await recordTrackingEvent({
      codigo_rastreio: b.dataset.code,
      tipo_referencia: 'frete',
      referencia_id: b.dataset.id,
      status: nextStage,
      titulo: `Entrega atualizada: ${getStatusMeta(nextStage).label}`,
      descricao: `Por ${perfil?.nome || 'Funcionário'}`,
      ator_id: user.id
    });
    if (b.dataset.cli) {
      await createNotification({
        user_id: b.dataset.cli,
        titulo: nextStage === 'entregue' ? `Entrega ${b.dataset.code} concluída!` : `Entrega ${b.dataset.code} atualizada`,
        mensagem: nextStage === 'entregue'
          ? `${perfil?.nome || 'O entregador'} marcou como entregue. Marque como recebido e avalie a entrega.`
          : `${perfil?.nome || 'O entregador'}: ${getStatusMeta(nextStage).label}`,
        tipo: nextStage === 'entregue' ? 'success' : 'info',
        link: `rastreio.html?codigo=${b.dataset.code}`
      });
    }
    await notifyAllAdmins({
      titulo: `Frete ${b.dataset.code}: ${getStatusMeta(nextStage).label}`,
      mensagem: `Atualizado pelo funcionário ${perfil?.nome || perfil?.email || ''}.`,
      tipo: 'info',
      link: 'admin.html?tab=fretes'
    });
    showToast(`Etapa atualizada: ${getStatusMeta(nextStage).label}!`, 'success');
    renderFretesAoVivo();
  });
}

// 6. CATÁLOGO & CATEGORIAS (Qualquer criação ou eliminação envia pedido de aprovação ao Admin)
async function renderCatalogo() {
  const [{ data: cats = [] }, { data: prods = [] }, { data: servs = [] }] = await Promise.all([
    safeQuery(supabase.from('categorias').select('*').order('nome'), { data: [] }),
    safeQuery(supabase.from('produtos').select('id, nome, preco, tipo_entrega, ativo, profiles:vendedor_id(nome)').order('criado_em', { ascending: false }).limit(50), { data: [] }),
    safeQuery(supabase.from('servicos').select('id, titulo, preco, ativo, profiles:vendedor_id(nome)').order('criado_em', { ascending: false }).limit(50), { data: [] })
  ]);

  document.getElementById('conteudo').innerHTML = `
    <div class="alert alert-info mb-4">
      <i class="bi bi-shield-check me-2"></i>
      <strong>Regra de Funcionário:</strong> Qualquer ação de <strong>criação</strong> ou <strong>eliminação</strong> (categorias, produtos, serviços) é enviada automaticamente para <strong>aprovação do Admin</strong> antes de entrar em vigor.
    </div>

    <div class="row g-4 tab-animate">
      <div class="col-lg-4">
        <div class="admin-surface p-3 h-100">
          <h6 class="mb-3">Categorias (${cats?.length || 0})</h6>
          <form id="formStaffAddCat" class="d-flex gap-2 mb-3">
            <input class="form-control form-control-sm" name="nome" placeholder="Nova categoria..." required>
            <button class="btn btn-sm btn-primary" type="submit">Solicitar</button>
          </form>
          <div style="max-height: 340px; overflow:auto;">
            ${(cats || []).map(cat => `
              <div class="d-flex justify-content-between align-items-center py-2 border-bottom border-secondary border-opacity-25 small">
                <span>${escapeHtml(cat.nome)}</span>
                <button class="btn btn-sm btn-outline-danger btnStaffDelCat" data-id="${cat.id}" data-nome="${escapeHtml(cat.nome)}">Solicitar Eliminação</button>
              </div>`).join('')}
          </div>
        </div>
      </div>

      <div class="col-lg-8">
        <div class="admin-surface p-3 mb-4">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h6 class="mb-0">Produtos (${prods?.length || 0})</h6>
            <button class="btn btn-sm btn-primary" id="btnStaffNewProd"><i class="bi bi-plus-circle me-1"></i>Solicitar Novo Produto</button>
          </div>
          <div style="max-height: 240px; overflow:auto;">
            ${(prods || []).map(p => `
              <div class="d-flex justify-content-between align-items-center py-2 border-bottom border-secondary border-opacity-25 small">
                <div>
                  <strong>${escapeHtml(p.nome)}</strong>
                  <span class="text-secondary ms-2 tabular-nums">${formatMoney(p.preco)}</span>
                </div>
                <button class="btn btn-sm btn-outline-danger btnStaffDelProd" data-id="${p.id}" data-nome="${escapeHtml(p.nome)}">Solicitar Eliminação</button>
              </div>`).join('')}
          </div>
        </div>

        <div class="admin-surface p-3">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h6 class="mb-0">Serviços (${servs?.length || 0})</h6>
            <button class="btn btn-sm btn-primary" id="btnStaffNewServ"><i class="bi bi-plus-circle me-1"></i>Solicitar Novo Serviço</button>
          </div>
          <div style="max-height: 240px; overflow:auto;">
            ${(servs || []).map(s => `
              <div class="d-flex justify-content-between align-items-center py-2 border-bottom border-secondary border-opacity-25 small">
                <div>
                  <strong>${escapeHtml(s.titulo)}</strong>
                  <span class="text-secondary ms-2 tabular-nums">${s.preco ? formatMoney(s.preco) : 'A combinar'}</span>
                </div>
                <button class="btn btn-sm btn-outline-danger btnStaffDelServ" data-id="${s.id}" data-nome="${escapeHtml(s.titulo)}">Solicitar Eliminação</button>
              </div>`).join('')}
          </div>
        </div>
      </div>
    </div>`;

  document.getElementById('formStaffAddCat').onsubmit = async e => {
    e.preventDefault();
    const nome = String(new FormData(e.target).get('nome') || '').trim();
    if (!nome) return;
    await submitStaffApprovalRequest({
      funcionarioId: user.id,
      funcionarioNome: perfil.nome,
      funcionarioEmail: perfil.email,
      tipoAcao: 'criar',
      entidade: 'categoria',
      titulo: `Criar categoria: ${nome}`,
      detalhes: `Categoria solicitada por ${perfil.nome || perfil.email}`,
      payload: { nome }
    });
    e.target.reset();
    showToast('Solicitação de criação enviada ao Admin!', 'info');
    refreshBadges();
  };

  document.querySelectorAll('.btnStaffDelCat').forEach(b => b.onclick = async () => {
    b.disabled = true;
    await submitStaffApprovalRequest({
      funcionarioId: user.id,
      funcionarioNome: perfil.nome,
      funcionarioEmail: perfil.email,
      tipoAcao: 'eliminar',
      entidade: 'categoria',
      alvoId: b.dataset.id,
      titulo: `Eliminar categoria: ${b.dataset.nome}`,
      detalhes: `ID #${b.dataset.id}`
    });
    showToast('Solicitação de eliminação enviada ao Admin!', 'info');
    refreshBadges();
  });

  document.querySelectorAll('.btnStaffDelProd').forEach(b => b.onclick = async () => {
    b.disabled = true;
    await submitStaffApprovalRequest({
      funcionarioId: user.id,
      funcionarioNome: perfil.nome,
      funcionarioEmail: perfil.email,
      tipoAcao: 'eliminar',
      entidade: 'produto',
      alvoId: b.dataset.id,
      titulo: `Eliminar produto: ${b.dataset.nome}`,
      detalhes: `Produto ID #${b.dataset.id}`
    });
    showToast('Solicitação de eliminação de produto enviada ao Admin!', 'info');
    refreshBadges();
  });

  document.querySelectorAll('.btnStaffDelServ').forEach(b => b.onclick = async () => {
    b.disabled = true;
    await submitStaffApprovalRequest({
      funcionarioId: user.id,
      funcionarioNome: perfil.nome,
      funcionarioEmail: perfil.email,
      tipoAcao: 'eliminar',
      entidade: 'servico',
      alvoId: b.dataset.id,
      titulo: `Eliminar serviço: ${b.dataset.nome}`,
      detalhes: `Serviço ID #${b.dataset.id}`
    });
    showToast('Solicitação de eliminação de serviço enviada ao Admin!', 'info');
    refreshBadges();
  });

  document.getElementById('btnStaffNewProd').onclick = () => {
    openModal('Solicitar Criação de Produto (Aprovação Admin)', `
      <form id="formStaffCreateProd">
        <input class="form-control mb-2" name="nome" placeholder="Nome do produto" required>
        <textarea class="form-control mb-2" name="descricao" rows="2" placeholder="Descrição" required></textarea>
        <div class="row g-2 mb-2">
          <div class="col-6"><input class="form-control" name="preco" type="number" step="0.01" placeholder="Preço (mzn)" required></div>
          <div class="col-6">
            <select class="form-select" name="categoria_id" required>
              <option value="">Categoria...</option>
              ${(cats || []).map(x => `<option value="${x.id}">${escapeHtml(x.nome)}</option>`).join('')}
            </select>
          </div>
        </div>
        <select class="form-select mb-3" name="tipo_entrega">
          <option value="imediata">Entrega imediata</option>
          <option value="encomenda">Encomenda</option>
        </select>
        <button class="btn btn-primary w-100" type="submit">Enviar para Aprovação do Admin</button>
      </form>`, (modal) => {
      document.getElementById('formStaffCreateProd').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          nome: fd.get('nome'),
          descricao: fd.get('descricao'),
          preco: Number(fd.get('preco')),
          categoria_id: Number(fd.get('categoria_id')),
          tipo_entrega: fd.get('tipo_entrega'),
          vendedor_id: user.id
        };
        await submitStaffApprovalRequest({
          funcionarioId: user.id,
          funcionarioNome: perfil.nome,
          funcionarioEmail: perfil.email,
          tipoAcao: 'criar',
          entidade: 'produto',
          titulo: `Criar produto: ${payload.nome}`,
          detalhes: `Preço: ${formatMoney(payload.preco)}`,
          payload
        });
        modal.hide();
        showToast('Pedido de criação de produto enviado ao Admin!', 'info');
        refreshBadges();
      };
    });
  };

  document.getElementById('btnStaffNewServ').onclick = () => {
    openModal('Solicitar Criação de Serviço (Aprovação Admin)', `
      <form id="formStaffCreateServ">
        <input class="form-control mb-2" name="titulo" placeholder="Título do serviço" required>
        <textarea class="form-control mb-2" name="descricao" rows="2" placeholder="Descrição" required></textarea>
        <div class="row g-2 mb-3">
          <div class="col-6"><input class="form-control" name="preco" type="number" step="0.01" placeholder="Preço (mzn)"></div>
          <div class="col-6">
            <select class="form-select" name="categoria_id" required>
              <option value="">Categoria...</option>
              ${(cats || []).map(x => `<option value="${x.id}">${escapeHtml(x.nome)}</option>`).join('')}
            </select>
          </div>
        </div>
        <button class="btn btn-primary w-100" type="submit">Enviar para Aprovação do Admin</button>
      </form>`, (modal) => {
      document.getElementById('formStaffCreateServ').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          titulo: fd.get('titulo'),
          descricao: fd.get('descricao'),
          preco: fd.get('preco') ? Number(fd.get('preco')) : null,
          categoria_id: Number(fd.get('categoria_id')),
          vendedor_id: user.id
        };
        await submitStaffApprovalRequest({
          funcionarioId: user.id,
          funcionarioNome: perfil.nome,
          funcionarioEmail: perfil.email,
          tipoAcao: 'criar',
          entidade: 'servico',
          titulo: `Criar serviço: ${payload.titulo}`,
          detalhes: payload.preco ? `Preço: ${formatMoney(payload.preco)}` : 'Preço a combinar',
          payload
        });
        modal.hide();
        showToast('Pedido de criação de serviço enviado ao Admin!', 'info');
        refreshBadges();
      };
    });
  };
}

// 7. AVALIAÇÕES
async function renderAvaliacoes() {
  const [{ data = [] }, receiptRatings] = await Promise.all([
    safeQuery(
      supabase.from('avaliacoes').select('*, profiles:vendedor_id(nome), c:cliente_id(nome)').order('criado_em', { ascending: false }),
      { data: [] }
    ),
    getDeliveryReceiptAndRatingsMap([])
  ]);
  const deliveryRatings = Array.from(receiptRatings.ratingMap.values()).sort(
    (a, b) => new Date(b.criado_em || 0) - new Date(a.criado_em || 0)
  );

  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Avaliações (${(data?.length || 0) + deliveryRatings.length})</h4>
    <div class="tab-animate">
      ${deliveryRatings.length ? `
        <h6 class="text-secondary mb-2">Avaliações de Entregas (${deliveryRatings.length})</h6>
        <div class="mb-4">
          ${deliveryRatings.map(r => `
            <div class="admin-surface p-3 mb-2 d-flex justify-content-between align-items-center gap-3 flex-wrap">
              <div>
                <span class="badge bg-info text-dark me-1">Entrega ${escapeHtml(r.codigo_rastreio)}</span>
                <strong>${escapeHtml(r.cliente_nome || 'Cliente')}</strong> → ${escapeHtml(r.entregador_nome || 'Entregador')}
                <span class="text-warning ms-2">${'★'.repeat(r.estrelas || 5)}</span>
                <p class="mb-0 small text-secondary">${escapeHtml(r.comentario || 'Sem comentário.')}</p>
              </div>
              <span class="small text-secondary tabular-nums">${formatDate(r.criado_em)}</span>
            </div>`).join('')}
        </div>` : ''}
      <h6 class="text-secondary mb-2">Avaliações de Serviços &amp; Vendedores (${data?.length || 0})</h6>
      ${(data || []).map(a => `
        <div class="admin-surface p-3 mb-2 d-flex justify-content-between align-items-center gap-3">
          <div>
            <strong>${escapeHtml(a.c?.nome || '—')}</strong> → ${escapeHtml(a.profiles?.nome || '—')}
            <span class="text-warning ms-2">${'★'.repeat(a.estrelas || 0)}</span>
            <p class="mb-0 small text-secondary">${escapeHtml(a.comentario || 'Sem comentário.')}</p>
          </div>
          <button class="btn btn-sm btn-outline-danger btnStaffDelAval" data-id="${a.id}" data-desc="${escapeHtml((a.comentario || '').slice(0, 40))}">Solicitar Eliminação</button>
        </div>`).join('') || '<p class="text-secondary">Sem avaliações.</p>'}
    </div>`;

  document.querySelectorAll('.btnStaffDelAval').forEach(b => b.onclick = async () => {
    b.disabled = true;
    await submitStaffApprovalRequest({
      funcionarioId: user.id,
      funcionarioNome: perfil.nome,
      funcionarioEmail: perfil.email,
      tipoAcao: 'eliminar',
      entidade: 'avaliacao',
      alvoId: b.dataset.id,
      titulo: `Eliminar avaliação #${b.dataset.id}`,
      detalhes: b.dataset.desc || 'Avaliação de cliente'
    });
    showToast('Solicitação enviada para aprovação do Admin!', 'info');
    refreshBadges();
  });
}

// 8. MINHAS SOLICITAÇÕES AO ADMIN
async function renderMinhasSolicitacoesAdmin() {
  const list = await listStaffApprovalRequests(user.id);
  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-1">Minhas Solicitações ao Admin (${list.length})</h4>
        <p class="text-secondary small mb-0">Todas as criações e eliminações solicitadas aguardam confirmação do Admin.</p>
      </div>
    </div>
    <div class="tab-animate">
      ${list.length ? list.map(r => `
        <div class="admin-surface p-3 mb-2 d-flex justify-content-between align-items-start flex-wrap gap-2">
          <div>
            <div class="small text-secondary tabular-nums">${formatDate(r.criado_em)}</div>
            <div class="fw-bold">
              <span class="badge ${r.tipo_acao === 'eliminar' ? 'bg-danger' : 'bg-primary'} me-1 text-uppercase">${escapeHtml(r.tipo_acao)}</span>
              ${escapeHtml(r.titulo)}
            </div>
            ${r.detalhes ? `<div class="small text-secondary mt-1">${escapeHtml(r.detalhes)}</div>` : ''}
            ${r.motivo_recusa ? `<div class="small text-danger mt-1">Motivo da recusa: ${escapeHtml(r.motivo_recusa)}</div>` : ''}
          </div>
          ${statusPill(r.status === 'aprovado' ? 'aprovado' : r.status === 'recusado' ? 'recusado' : 'pendente_aprovacao_admin')}
        </div>`).join('') : '<div class="admin-surface p-4 text-secondary">Ainda não enviou nenhuma solicitação de criação ou eliminação.</div>'}
    </div>`;
}

// 9. NOTIFICAÇÕES
async function renderNotificacoes() {
  const list = await getUserNotifications(user.id);
  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <h4 class="mb-0">Notificações</h4>
      ${list.some(n => !n.lida) ? '<button class="btn btn-sm btn-outline-info" id="btnStaffReadAll">Marcar todas como lidas</button>' : ''}
    </div>
    <div class="tab-animate">
      ${list.length ? list.map(n => `
        <div class="admin-surface p-3 mb-2 d-flex justify-content-between align-items-start gap-3">
          <div>
            <div class="fw-semibold">${escapeHtml(n.titulo)} ${!n.lida ? '<span class="badge bg-info text-dark ms-1">Nova</span>' : ''}</div>
            <div class="small text-secondary mt-1">${escapeHtml(n.mensagem)}</div>
            <div class="small text-secondary tabular-nums mt-1" style="font-size:0.75rem;">${formatDate(n.criado_em)}</div>
          </div>
        </div>`).join('') : '<div class="admin-surface p-4 text-secondary">Sem notificações.</div>'}
    </div>`;

  const btnRead = document.getElementById('btnStaffReadAll');
  if (btnRead) {
    btnRead.onclick = async () => {
      await safeQuery(supabase.from('notificacoes').update({ lida: true }).eq('user_id', user.id));
      await refreshBadges();
      renderNotificacoes();
    };
  }
}

async function initStaffPanel() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    location.replace('login.html');
    return;
  }
  user = session.user;

  const [{ data: p }, staffMap] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    getStaffDirectoryMap()
  ]);

  perfil = p || { id: user.id, nome: user.user_metadata?.nome || user.email, email: user.email, role: user.user_metadata?.role };
  staffMeta = staffMap.get(String(user.id)) || null;

  const isAdmin = perfil?.role === 'admin';
  const allowed = isAdmin || isStaffUser(perfil, user) || (staffMeta && staffMeta.ativo !== false);

  if (!allowed) {
    document.getElementById('conteudo').innerHTML = `
      <div class="admin-surface p-4 text-center my-4">
        <i class="bi bi-shield-lock fs-1 text-danger d-block mb-2"></i>
        <h5 class="mb-1">Acesso restrito a funcionários</h5>
        <p class="text-secondary small mb-3">A sua conta não foi autorizada pelo Admin como funcionário.</p>
        <a href="index.html" class="btn btn-primary btn-sm">Voltar ao Marketplace</a>
      </div>`;
    showToast('Acesso negado.', 'danger');
    setTimeout(() => { location.replace('index.html'); }, 1200);
    return;
  }

  if (isAdmin) {
    document.getElementById('btnGoAdminTop')?.classList.remove('d-none');
  }
  const cargo = perfil?.cargo || staffMeta?.cargo || user.user_metadata?.cargo || (isAdmin ? 'Admin (Pré-visualização)' : 'Operador');
  const cargoEl = document.getElementById('staffCargoBadge');
  if (cargoEl) cargoEl.textContent = cargo;

  document.getElementById('sair').onclick = async () => {
    stopCourierGpsBroadcast();
    await supabase.auth.signOut();
    location.href = 'login.html';
  };

  document.querySelectorAll('#staffTabs .admin-nav-btn').forEach(a => {
    a.onclick = () => {
      document.querySelectorAll('#staffTabs .admin-nav-btn').forEach(x => x.classList.remove('active'));
      a.classList.add('active');
      activeTab = a.dataset.t;
      rota(activeTab);
    };
  });

  const urlTab = new URLSearchParams(location.search).get('tab');
  const hasTab = urlTab && Array.from(document.querySelectorAll('#staffTabs .admin-nav-btn')).some(x => x.dataset.t === urlTab);
  const initialTab = hasTab ? urlTab : 'overview';
  document.querySelectorAll('#staffTabs .admin-nav-btn').forEach(x => x.classList.toggle('active', x.dataset.t === initialTab));
  activeTab = initialTab;
  rota(initialTab);
}

initStaffPanel();
