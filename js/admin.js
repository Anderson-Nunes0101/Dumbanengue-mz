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
  assignStaffToFreight,
  getFreightAssignmentsMap,
  getStoreStarsMap,
  getDeliveryReceiptAndRatingsMap,
  orderHasFreight,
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
import {
  ORDER_LIFECYCLE_STAGES,
  canAccessAdminTab,
  getAdminSubRolesMap,
  recordRichAudit,
  listStaffEnterpriseMeta,
  saveStaffEnterpriseMeta,
  listExpenses,
  addCashbookEntry,
  getFinanceSettings,
  getOrderRateSnapshotsMap,
  computeOrderFinancials
} from './financas.js';
import {
  renderEnterpriseOverview,
  renderFinCaixa,
  renderFinReceitas,
  renderFinVendedores,
  renderFinTaxas,
  renderFinDespesas,
  renderFinSaldos,
  renderFinReembolsos,
  renderFinCreditos,
  renderFinRelatorios,
  renderMarketing,
  renderAuditoria
} from './admin_financas.js';

let user = null;
let adminName = 'Admin';
let adminSubRole = 'superadmin';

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
    const [{ count: cCompras }, { count: cSols }, { count: cFretes }, staffReqs, receiptRatings] = await Promise.all([
      safeQuery(supabase.from('compras').select('*', { count: 'exact', head: true }).in('status', ['pendente', 'aguardando_aprovacao']), { count: 0 }),
      safeQuery(supabase.from('solicitacoes').select('*', { count: 'exact', head: true }).in('status', ['pendente', 'aguardando_aprovacao']), { count: 0 }),
      safeQuery(supabase.from('fretes').select('*', { count: 'exact', head: true }).eq('status', 'aguardando_aprovacao'), { count: 0 }),
      listStaffApprovalRequests(),
      getDeliveryReceiptAndRatingsMap([])
    ]);
    const cStaff = (staffReqs || []).filter(r => r.status === 'pendente').length;
    const total = (cCompras || 0) + (cSols || 0) + (cFretes || 0) + cStaff;
    const el = document.getElementById('pendingBadge');
    if (el) el.textContent = String(total);

    const mauCount = Array.from(receiptRatings?.ratingMap?.values() || []).filter(r => r.classificacao === 'mau').length;
    const fbBadge = document.getElementById('feedbacksMauBadge');
    if (fbBadge) fbBadge.textContent = mauCount > 0 ? String(mauCount) : '';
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



function confirmSensitiveAction(title, summary, onConfirm) {
  openModal(title, `
    <form id="formSensitiveConfirm">
      <div class="alert alert-warning small">${escapeHtml(summary)}</div>
      <div class="mb-3">
        <label class="form-label small">Motivo obrigatório da operação</label>
        <textarea class="form-control" name="motivo" rows="2" placeholder="Descreva o motivo para registo de auditoria..." required></textarea>
      </div>
      <div class="d-flex gap-2 justify-content-end">
        <button type="button" class="btn btn-outline-light btn-sm" data-bs-dismiss="modal">Cancelar</button>
        <button type="submit" class="btn btn-danger btn-sm">Confirmar Ação</button>
      </div>
    </form>`, modal => {
    document.getElementById('formSensitiveConfirm').onsubmit = async e => {
      e.preventDefault();
      const motivo = String(new FormData(e.target).get('motivo') || '').trim();
      if (!motivo) return;
      modal.hide();
      await onConfirm(motivo);
    };
  });
}

function getAdminCtx() {
  return {
    user,
    adminName,
    adminSubRole,
    openModal,
    confirmSensitiveAction,
    statusPill,
    refreshPendingBadge,
    runAutomaticSubscriptionSweep
  };
}

function rota(t) {
  refreshPendingBadge();
  refreshAdminNotifBadge();
  if (!canAccessAdminTab(adminSubRole, t)) {
    document.getElementById('conteudo').innerHTML = `
      <div class="admin-surface p-4 text-center">
        <i class="bi bi-shield-lock fs-2 text-warning d-block mb-2"></i>
        <h6>Sem permissão para esta área</h6>
        <p class="text-secondary small mb-0">O seu perfil (${escapeHtml(adminSubRole)}) não tem acesso ao módulo "${escapeHtml(t)}".</p>
      </div>`;
    return;
  }
  const ctx = getAdminCtx();
  if (t === 'overview') return renderEnterpriseOverview(ctx);
  if (t === 'fin_caixa') return renderFinCaixa(ctx);
  if (t === 'fin_receitas') return renderFinReceitas(ctx);
  if (t === 'fin_vendedores') return renderFinVendedores(ctx);
  if (t === 'fin_taxas') return renderFinTaxas(ctx);
  if (t === 'fin_despesas') return renderFinDespesas(ctx);
  if (t === 'fin_saldos') return renderFinSaldos(ctx);
  if (t === 'fin_reembolsos') return renderFinReembolsos(ctx);
  if (t === 'fin_creditos') return renderFinCreditos(ctx);
  if (t === 'fin_relatorios') return renderFinRelatorios(ctx);
  if (t === 'marketing') return renderMarketing(ctx);
  if (t === 'auditoria') return renderAuditoria(ctx);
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
  if (t === 'feedbacks') return renderFeedbacks();
  if (t === 'avaliacoes') return renderAvals();
  if (t === 'config') return renderConfig();
  if (t === 'sql') return renderSqlAndLogs();
}

function statusPill(status) {
  const m = getStatusMeta(status);
  return `<span class="status-label ${m.cls}"><i class="bi ${m.icon}"></i>${escapeHtml(m.label)}</span>`;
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

// 3. FRETES AO VIVO (YANGO-STYLE DISPATCH, STAFF ASSIGNMENT & LIVE MAP)
async function renderFretes() {
  const [{ data: fretes = [] }, { data: allProfiles = [] }, staffMap] = await Promise.all([
    safeQuery(
      supabase
        .from('fretes')
        .select('*, cliente:cliente_id(nome,numero)')
        .order('criado_em', { ascending: false }),
      { data: [] }
    ),
    safeQuery(supabase.from('profiles').select('id,nome,email,numero,role,ativo'), { data: [] }),
    getStaffDirectoryMap()
  ]);

  const [assignMap, receiptRatings] = await Promise.all([
    getFreightAssignmentsMap(fretes || []),
    getDeliveryReceiptAndRatingsMap((fretes || []).map(f => f.codigo_rastreio).filter(Boolean))
  ]);
  const staffList = (allProfiles || []).filter(p => {
    const marker = staffMap.get(String(p.id));
    return p.role === 'funcionario' || p.role === 'entregador' || (marker && marker.ativo !== false);
  });

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
      <div>
        <h3 class="mb-1">Gestão de Fretes &amp; GPS ao Vivo</h3>
        <p class="text-secondary small mb-0">Atribua um funcionário da equipa para realizar a entrega, atualize etapas e acompanhe rotas em tempo real.</p>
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
              const assign = assignMap.get(String(f.id));
              const courierName = f.entregador_nome || assign?.entregador_nome || '';
              const rec = receiptRatings.receiptMap.get(f.codigo_rastreio);
              const rat = receiptRatings.ratingMap.get(f.codigo_rastreio)
                || (f.avaliacao_entrega_estrelas ? { estrelas: f.avaliacao_entrega_estrelas, comentario: f.avaliacao_entrega_comentario } : null);
              const isReceived = Boolean(rec || f.cliente_confirmou_recebimento || String(f.status || '').toLowerCase() === 'recebido');
              const displayStatus = isReceived ? 'recebido' : f.status;
              return `
              <div class="border border-secondary border-opacity-25 rounded-3 p-3 mb-2">
                <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                  <div>
                    <div class="small text-secondary tabular-nums">${escapeHtml(f.codigo_rastreio)} · ${f.distancia_km} km · ${formatMoney(f.valor_frete)}</div>
                    <strong class="small">${escapeHtml(f.origem_endereco || 'Origem')} → ${escapeHtml(f.destino_endereco || 'Destino')}</strong>
                    <div class="small text-secondary">Cliente: ${escapeHtml(f.cliente?.nome || '—')} · Entregador: <strong class="text-light">${escapeHtml(courierName || 'Não atribuído')}</strong></div>
                    ${rat ? `<div class="small mt-1 text-warning">Avaliação entrega: ${'★'.repeat(rat.estrelas || 5)} (${rat.estrelas || 5}/5)${rat.comentario ? ` — <span class="text-secondary">"${escapeHtml(rat.comentario)}"</span>` : ''}</div>` : ''}
                  </div>
                  ${statusPill(displayStatus)}
                </div>
                ${canceled
                  ? '<div class="small text-secondary mt-2">Frete cancelado — rastreio desativado.</div>'
                  : `<div class="d-flex gap-1 flex-wrap mt-2">
                      <button class="btn btn-sm btn-outline-light btnViewMap" data-id="${f.id}">Ver Mapa</button>
                      <button class="btn btn-sm btn-outline-info btnAssignDriver" data-id="${f.id}">Atribuir Funcionário / Motorista</button>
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
    const assign = assignMap.get(String(f.id));
    const currentStaffId = f.entregador_id || assign?.staff_id || '';
    const currentName = f.entregador_nome || assign?.entregador_nome || '';
    const currentPhone = f.entregador_telefone || assign?.entregador_telefone || '';

    openModal('Atribuir Funcionário / Entregador ao Frete', `
      <form id="formDriver">
        <div class="mb-2">
          <label class="form-label small">Escolher Funcionário da Equipa (Opcional)</label>
          <select class="form-select" name="staff_id" id="selStaffFrete">
            <option value="">Entrada manual / Entregador externo...</option>
            ${staffList.map(st => {
              const cargo = staffMap.get(String(st.id))?.cargo || st.role;
              return `<option value="${st.id}" data-nome="${escapeHtml(st.nome || st.email || '')}" data-tel="${escapeHtml(st.numero || '')}" ${String(currentStaffId) === String(st.id) ? 'selected' : ''}>${escapeHtml(st.nome || st.email)} (${escapeHtml(cargo)})</option>`;
            }).join('')}
          </select>
          <div class="form-text text-secondary">O funcionário selecionado receberá notificação e poderá partilhar GPS ao vivo no Painel de Funcionário.</div>
        </div>
        <div class="mb-2">
          <label class="form-label small">Nome do Entregador (visível ao cliente)</label>
          <input class="form-control" name="entregador_nome" id="inpDriverName" value="${escapeHtml(currentName)}" required>
        </div>
        <div class="mb-2">
          <label class="form-label small">Telefone</label>
          <input class="form-control" name="entregador_telefone" id="inpDriverPhone" value="${escapeHtml(currentPhone)}">
        </div>
        <div class="mb-3">
          <label class="form-label small">Estado do Frete</label>
          <select class="form-select" name="status">
            ${['procurando_entregador', 'a_caminho_recolha', 'recolhido', 'em_transito', 'chegou_destino', 'entregue', 'cancelado']
              .map(st => `<option value="${st}" ${f.status === st ? 'selected' : ''}>${getStatusMeta(st).label}</option>`).join('')}
          </select>
        </div>
        <button class="btn btn-primary w-100" type="submit">Atribuir &amp; Notificar</button>
      </form>`, (modal) => {
      const selStaff = document.getElementById('selStaffFrete');
      selStaff.onchange = () => {
        const opt = selStaff.selectedOptions[0];
        if (opt && opt.value) {
          document.getElementById('inpDriverName').value = opt.dataset.nome || '';
          if (opt.dataset.tel) document.getElementById('inpDriverPhone').value = opt.dataset.tel;
        }
      };

      document.getElementById('formDriver').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const st = fd.get('status');
        const staffId = fd.get('staff_id') || null;
        const nome = fd.get('entregador_nome');
        const telefone = fd.get('entregador_telefone');

        await assignStaffToFreight({
          frete: f,
          staffId,
          entregadorNome: nome,
          entregadorTelefone: telefone,
          status: st,
          adminId: user.id
        });
        if (st === 'entregue' && f.compra_id) {
          await safeUpdate('compras', f.compra_id, { status: 'entregue', status_rastreio: 'entregue' }, { status: 'entregue' });
        }
        await recordRichAudit({
          admin_id: user.id,
          admin_nome: adminName,
          sub_role: adminSubRole,
          acao: 'Entregador Atribuído ao Frete',
          entidade: f.codigo_rastreio,
          valor_anterior: currentName || 'Não atribuído',
          valor_novo: `${nome} (${getStatusMeta(st).label})`,
          motivo: staffId ? 'Atribuição a funcionário da equipa' : 'Atribuição manual'
        });
        modal.hide();
        showToast('Entregador atribuído e notificado!', 'success');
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
  const { data = [] } = await supabase.from('lojas').select('*, profiles:vendedor_id(nome,email)').order('criado_em', { ascending: false });
  const starsMap = await getStoreStarsMap((data || []).map(l => l.id), user.id);
  document.getElementById('conteudo').innerHTML = `
    <h4 class="mb-3">Lojas (${data?.length || 0})</h4>
    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Loja</th><th>Tipo</th><th>Vendedor</th><th>Estrelas</th><th>Estado</th><th class="text-end">Ações</th></tr></thead>
          <tbody>${(data || []).map(l => {
            const sInfo = starsMap.get(String(l.id)) || { count: 0 };
            return `
            <tr>
              <td><strong>${escapeHtml(l.nome)}</strong></td>
              <td>${escapeHtml(l.tipo || '—')}</td>
              <td>${escapeHtml(l.profiles?.nome || '—')}<br><small class="text-secondary">${escapeHtml(l.profiles?.email || '—')}</small></td>
              <td class="tabular-nums text-warning"><i class="bi bi-star-fill me-1"></i>${sInfo.count}</td>
              <td>${statusPill(l.status || 'pendente')}</td>
              <td class="text-end">
                <a href="loja.html?loja=${l.id}" target="_blank" class="btn btn-sm btn-outline-light">Ver</a>
                ${l.status !== 'aprovada' ? `<button class="btn btn-sm btn-success btnAprovarLoja" data-id="${l.id}">Aprovar</button>` : ''}
                <button class="btn btn-sm btn-outline-danger btnRecusarLoja" data-id="${l.id}">Recusar</button>
              </td>
            </tr>`;
          }).join('')}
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

// 8. COMPRAS (Ciclo de vida completo + ligação financeira + Ver Carrinho)
async function renderCompras() {
  const [{ data }, cfg, finCfg] = await Promise.all([
    supabase.from('compras')
      .select('*, itens_compra(*), cliente:cliente_id(nome,email), vendedor:vendedor_id(nome,email)')
      .order('criado_em', { ascending: false }),
    getSystemConfig(),
    getFinanceSettings()
  ]);

  const allItems = (data || []).flatMap(c => c.itens_compra || []);
  const allCodes = (data || []).map(c => c.codigo_rastreio || `CMP-${c.id}`);
  const [prodMap, stateMaps, snapshotMap, freteListRes] = await Promise.all([
    fetchProductsMapForItems(allItems),
    getOrderStateMaps(allCodes),
    getOrderRateSnapshotsMap(allCodes),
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
      <div>
        <h4 class="mb-0">Gestão de Pedidos &amp; Compras (${data?.length || 0})</h4>
        <p class="text-secondary small mb-0">Ciclo de vida completo, taxas fixadas na compra e ligação direta ao Livro de Caixa.</p>
      </div>
      <input type="search" id="searchComprasAdmin" class="form-control form-control-sm" style="width:240px;" placeholder="Pesquisar código, cliente ou vendedor...">
    </div>
    <div id="comprasAdminList"></div>`;

  function drawCompras(q = '') {
    const filtered = (data || []).filter(c => {
      const code = c.codigo_rastreio || `CMP-${c.id}`;
      return `${code} ${c.cliente?.nome || ''} ${c.vendedor?.nome || ''}`.toLowerCase().includes(q.toLowerCase());
    });

    document.getElementById('comprasAdminList').innerHTML = filtered.map(c => {
      const code = c.codigo_rastreio || `CMP-${c.id}`;
      const itemsWithAvail = resolveOrderItemsWithAvailability(c, availMap, decisionMap);
      const calc = recalculateOrderTotals(c, itemsWithAvail, taxaPercent);
      const fin = computeOrderFinancials(c, finCfg, snapshotMap, decisionMap);
      const st = fin.status;
      const clientDec = c.cliente_decisao || decisionMap.get(code)?.decision || null;
      const decMeta = decisionMap.get(code);
      return `
        <div class="admin-surface p-3 mb-3">
          <div class="d-flex justify-content-between align-items-start flex-wrap gap-2">
            <div>
              <div class="small text-secondary tabular-nums">${escapeHtml(code)} · ${formatDate(c.criado_em)} · Pgto: <strong>${escapeHtml(fin.metodo_pagamento)}</strong></div>
              <strong>${escapeHtml(c.cliente?.nome || 'Cliente')}</strong> → Vendedor: <strong>${escapeHtml(c.vendedor?.nome || '—')}</strong>
            </div>
            <div class="d-flex align-items-center gap-2 flex-wrap">
              ${statusPill(st)}
              <button class="btn btn-sm btn-outline-info btnVerCarrinhoCompraList" data-id="${c.id}">
                <i class="bi bi-cart3 me-1"></i>Ver Carrinho (${itemsWithAvail.length})
              </button>
            </div>
          </div>

          <div class="row g-2 mt-2 small text-secondary">
            <div class="col-6 col-md-3">Produtos: <strong class="text-light tabular-nums">${formatMoney(fin.productsSubtotal)}</strong></div>
            <div class="col-6 col-md-3">Taxa Comprador (${fin.buyerPct}%): <strong class="text-primary tabular-nums">${formatMoney(fin.buyerFeeValue)}</strong></div>
            <div class="col-6 col-md-3">Comissão Vend. (${fin.sellerPct}%): <strong class="text-info tabular-nums">${formatMoney(fin.sellerCommValue)}</strong></div>
            <div class="col-6 col-md-3">Frete: <strong class="text-warning tabular-nums">${formatMoney(fin.freteVal)}</strong></div>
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
            <div class="d-flex gap-2 flex-wrap align-items-center">
              <div class="input-group input-group-sm" style="width:auto;">
                <select class="form-select form-select-sm selOrderStage" data-id="${c.id}">
                  ${ORDER_LIFECYCLE_STAGES.map(s => `<option value="${s.id}" ${st === s.id ? 'selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
                </select>
                <button class="btn btn-outline-primary btnApplyOrderStage" data-id="${c.id}" data-code="${escapeHtml(code)}" data-cli="${c.cliente_id || ''}" data-rev="${fin.dumbanengueRevenue}" data-prev="${escapeHtml(st)}">Aplicar</button>
              </div>
              ${['pendente', 'aguardando_aprovacao'].includes(String(st).toLowerCase()) ? `<button class="btn btn-sm btn-success btnAprovarCompra" data-id="${c.id}" data-code="${escapeHtml(code)}" data-cli="${c.cliente_id}" data-vend="${c.vendedor_id || ''}">Aprovar &amp; Liberar</button>` : ''}
              ${(() => {
                const linkedF = freteByCompra.get(String(c.id)) || (c.frete_id ? freteById.get(String(c.frete_id)) : null) || null;
                if (isCanceledStatus(st)) return '';
                return orderHasFreight(c, linkedF)
                  ? `<a href="rastreio.html?codigo=${encodeURIComponent(code)}" target="_blank" class="btn btn-sm btn-outline-light">Rastreio</a>`
                  : '<span class="small text-secondary">Sem frete</span>';
              })()}
              ${!['recusada', 'recusado', 'cancelado', 'entregue', 'concluida', 'reembolsado'].includes(String(st).toLowerCase()) ? `<button class="btn btn-sm btn-outline-danger btnRecusarCompra" data-id="${c.id}" data-code="${escapeHtml(code)}" data-cli="${c.cliente_id || ''}">Recusar</button>` : ''}
            </div>
          </div>
        </div>`;
    }).join('') || '<p class="text-secondary">Sem compras.</p>';

    document.querySelectorAll('.btnVerCarrinhoCompraList').forEach(b => b.onclick = () => {
      const compra = (data || []).find(x => String(x.id) === String(b.dataset.id));
      if (compra) openOrderCartAdminModal(compra, prodMap, availMap, taxaPercent, decisionMap);
    });

    document.querySelectorAll('.btnApplyOrderStage').forEach(b => b.onclick = async () => {
      b.disabled = true;
      const sel = document.querySelector(`.selOrderStage[data-id="${b.dataset.id}"]`);
      const nextStage = sel?.value || 'aprovado';
      const prevStage = b.dataset.prev || '';
      const res = await safeUpdate(
        'compras',
        b.dataset.id,
        { status: nextStage, status_rastreio: nextStage, estado_pagamento: nextStage === 'pagamento_confirmado' || nextStage === 'concluida' ? 'pago' : undefined },
        [{ status: nextStage, status_rastreio: nextStage }, { status: nextStage }]
      );
      if (res.error) {
        showToast('Erro ao atualizar etapa: ' + res.error.message, 'danger');
        b.disabled = false;
        return;
      }
      await recordTrackingEvent({
        codigo_rastreio: b.dataset.code,
        tipo_referencia: 'compra',
        referencia_id: b.dataset.id,
        status: nextStage,
        titulo: `Ciclo do pedido atualizado: ${getStatusMeta(nextStage).label}`,
        ator_id: user.id
      });
      if (nextStage === 'pagamento_confirmado' && Number(b.dataset.rev || 0) > 0) {
        await addCashbookEntry({
          tipo: 'entrada',
          valor: Number(b.dataset.rev),
          descricao: `Receita confirmada pedido ${b.dataset.code}`,
          categoria: 'comissao',
          referencia_pedido: b.dataset.code,
          admin_id: user.id,
          admin_nome: adminName
        });
      }
      await recordRichAudit({
        admin_id: user.id,
        admin_nome: adminName,
        sub_role: adminSubRole,
        acao: 'Estado de Pedido Atualizado',
        entidade: b.dataset.code,
        valor_anterior: prevStage,
        valor_novo: nextStage,
        motivo: 'Gestão de ciclo de vida do pedido'
      });
      if (b.dataset.cli) {
        await createNotification({
          user_id: b.dataset.cli,
          titulo: `Pedido ${b.dataset.code} atualizado`,
          mensagem: `Novo estado: ${getStatusMeta(nextStage).label}.`,
          tipo: 'info',
          link: `rastreio.html?codigo=${b.dataset.code}`
        });
      }
      showToast(`Estado atualizado para ${getStatusMeta(nextStage).label}!`, 'success');
      renderCompras();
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

  document.getElementById('searchComprasAdmin').addEventListener('input', e => drawCompras(e.target.value));
  drawCompras();
}

// 9. VENDEDORES & CLIENTES (Suspensão, verificação, subscrições e histórico)
async function renderUsers() {
  const [{ data = [] }, { data: compras = [] }] = await Promise.all([
    safeQuery(supabase.from('profiles').select('*').order('criado_em', { ascending: false }), { data: [] }),
    safeQuery(supabase.from('compras').select('id, cliente_id, vendedor_id, valor_total, status'), { data: [] })
  ]);

  const userStats = new Map();
  (compras || []).forEach(c => {
    if (c.cliente_id) {
      const s = userStats.get(c.cliente_id) || { compCount: 0, compVal: 0, vendCount: 0, vendVal: 0 };
      s.compCount++;
      if (!isCanceledStatus(c.status)) s.compVal += Number(c.valor_total || 0);
      userStats.set(c.cliente_id, s);
    }
    if (c.vendedor_id) {
      const s = userStats.get(c.vendedor_id) || { compCount: 0, compVal: 0, vendCount: 0, vendVal: 0 };
      s.vendCount++;
      if (!isCanceledStatus(c.status)) s.vendVal += Number(c.valor_total || 0);
      userStats.set(c.vendedor_id, s);
    }
  });

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-0">Vendedores &amp; Clientes (${data?.length || 0})</h4>
        <p class="text-secondary small mb-0">Aprovar, suspender, verificar contas, gerir subscrições e acompanhar compras/vendas.</p>
      </div>
      <div class="d-flex flex-wrap gap-2">
        <select id="filterRole" class="form-select form-select-sm" style="width:160px;">
          <option value="">Todos roles</option>
          <option value="vendedor">Vendedores</option>
          <option value="cliente">Clientes</option>
          <option value="entregador">Entregadores</option>
          <option value="funcionario">Funcionários</option>
          <option value="admin">Admins</option>
        </select>
        <input type="search" id="searchUser" class="form-control form-control-sm" style="width:230px;" placeholder="Pesquisar nome ou email...">
      </div>
    </div>
    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Nome</th><th>Contacto</th><th>Role &amp; Estado</th><th>Atividade</th><th>Subsc.</th><th class="text-end">Ações</th></tr></thead>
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

    document.getElementById('tbodyUsers').innerHTML = filtered.map(u => {
      const st = userStats.get(u.id) || { compCount: 0, compVal: 0, vendCount: 0, vendVal: 0 };
      const suspended = u.suspenso === true || u.ativo === false;
      return `
      <tr>
        <td><strong>${escapeHtml(u.nome || '—')}</strong><br><small class="text-secondary">${escapeHtml(u.email || '—')}</small></td>
        <td class="tabular-nums">${escapeHtml(u.numero || '—')}</td>
        <td>
          <span class="status-label info">${escapeHtml(u.role)}</span>
          ${suspended ? '<span class="status-label danger ms-1">Suspenso</span>' : ''}
        </td>
        <td class="small tabular-nums">
          ${u.role === 'vendedor' ? `${st.vendCount} venda(s) · ${formatMoney(st.vendVal)}` : `${st.compCount} compra(s) · ${formatMoney(st.compVal)}`}
        </td>
        <td>${u.subscricao_ativa ? '<span class="status-label success">Ativa</span>' : '<span class="status-label neutral">Inativa</span>'}</td>
        <td class="text-end">
          <button class="btn btn-sm btn-outline-light btnManageUser" data-id="${u.id}">Gerir</button>
        </td>
      </tr>`;
    }).join('');

    document.querySelectorAll('.btnManageUser').forEach(b => b.onclick = () => {
      const u = data.find(x => x.id === b.dataset.id);
      if (!u) return;
      const suspended = u.suspenso === true || u.ativo === false;
      openModal(`Gerir: ${u.nome || u.email}`, `
        <form id="formManageUser">
          <div class="mb-2">
            <label class="form-label small">Role</label>
            <select class="form-select" name="role">
              ${['cliente', 'vendedor', 'entregador', 'funcionario', 'admin'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
          </div>
          <div class="mb-2">
            <label class="form-label small">Estado da Conta (Suspender / Reativar)</label>
            <select class="form-select" name="suspenso">
              <option value="0" ${!suspended ? 'selected' : ''}>Conta Ativa (Normal)</option>
              <option value="1" ${suspended ? 'selected' : ''}>Conta Suspensa / Bloqueada</option>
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
          const isSusp = fd.get('suspenso') === '1';
          const updates = { role: fd.get('role'), suspenso: isSusp, ativo: !isSusp };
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

          await safeUpdate('profiles', u.id, updates, [{ role: updates.role, subscricao_ativa: updates.subscricao_ativa }]);
          await recordRichAudit({
            admin_id: user.id,
            admin_nome: adminName,
            sub_role: adminSubRole,
            acao: 'Conta de Utilizador Gerida',
            entidade: u.email || u.id,
            valor_anterior: `${u.role} (${suspended ? 'suspenso' : 'ativo'})`,
            valor_novo: `${updates.role} (${isSusp ? 'suspenso' : 'ativo'})`,
            motivo: 'Gestão de vendedores e clientes'
          });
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

// 13B. FEEDBACKS DE ENTREGAS (Bom / Mau com produtos envolvidos, vendedor, cliente e feedback)
async function renderFeedbacks() {
  const [receiptRatings, comprasRes, fretesRes, avalsRes] = await Promise.all([
    getDeliveryReceiptAndRatingsMap([]),
    safeQuery(
      supabase
        .from('compras')
        .select('id, codigo_rastreio, cliente_id, vendedor_id, criado_em, recebido_em, avaliacao_entrega_estrelas, avaliacao_entrega_comentario, itens_compra(id, nome, quantidade, preco), cliente:cliente_id(nome, email), vendedor:vendedor_id(nome, email)')
        .order('criado_em', { ascending: false }),
      { data: [] }
    ),
    safeQuery(
      supabase
        .from('fretes')
        .select('id, codigo_rastreio, compra_id, cliente_id, vendedor_id, entregador_nome, criado_em, recebido_em, avaliado_entrega_em, avaliacao_entrega_estrelas, avaliacao_entrega_comentario, cliente:cliente_id(nome, email), vendedor:vendedor_id(nome, email)')
        .order('criado_em', { ascending: false }),
      { data: [] }
    ),
    safeQuery(
      supabase
        .from('avaliacoes')
        .select('*, profiles:vendedor_id(nome, email), c:cliente_id(nome, email)')
        .order('criado_em', { ascending: false }),
      { data: [] }
    )
  ]);

  const comprasList = comprasRes?.data || [];
  const fretesList = fretesRes?.data || [];
  const avalsList = avalsRes?.data || [];

  const compraById = new Map(comprasList.map(c => [String(c.id), c]));
  const compraByCode = new Map(comprasList.filter(c => c.codigo_rastreio).map(c => [c.codigo_rastreio, c]));
  const freteByCode = new Map(fretesList.filter(f => f.codigo_rastreio).map(f => [f.codigo_rastreio, f]));
  const freteById = new Map(fretesList.map(f => [String(f.id), f]));

  const mergedByKey = new Map();

  const normalizeProducts = arr => (Array.isArray(arr) ? arr : []).map(it => ({
    nome: it?.nome || 'Produto',
    quantidade: Number(it?.quantidade || 1),
    preco: Number(it?.preco || 0)
  }));

  // 1. Tracking/local delivery ratings (richest metadata)
  Array.from(receiptRatings?.ratingMap?.values() || []).forEach(r => {
    const frete = r.frete_id ? freteById.get(String(r.frete_id)) : freteByCode.get(r.codigo_rastreio);
    const compra = (r.compra_id ? compraById.get(String(r.compra_id)) : null)
      || compraByCode.get(r.codigo_rastreio)
      || (frete?.compra_id ? compraById.get(String(frete.compra_id)) : null);

    const produtos = normalizeProducts(r.produtos?.length ? r.produtos : (compra?.itens_compra || []));
    const cls = r.classificacao === 'mau' || (r.classificacao !== 'bom' && Number(r.estrelas || 5) <= 2) ? 'mau' : 'bom';
    const key = r.codigo_rastreio || `event-${r.compra_id || r.frete_id || Math.random()}`;
    mergedByKey.set(key, {
      key,
      codigo_rastreio: r.codigo_rastreio || compra?.codigo_rastreio || frete?.codigo_rastreio || '—',
      classificacao: cls,
      estrelas: Number(r.estrelas || (cls === 'mau' ? 1 : 5)),
      comentario: r.comentario || '',
      produtos,
      cliente_nome: r.cliente_nome || compra?.cliente?.nome || frete?.cliente?.nome || 'Cliente',
      cliente_email: compra?.cliente?.email || frete?.cliente?.email || '',
      vendedor_nome: r.vendedor_nome || compra?.vendedor?.nome || compra?.vendedor?.email || frete?.vendedor?.nome || frete?.vendedor?.email || '—',
      entregador_nome: r.entregador_nome || frete?.entregador_nome || '',
      criado_em: r.criado_em || frete?.avaliado_entrega_em || compra?.recebido_em || compra?.criado_em || ''
    });
  });

  // 2. Database fallback on compras / fretes columns
  comprasList.filter(c => c.avaliacao_entrega_estrelas).forEach(c => {
    const key = c.codigo_rastreio || `CMP-${c.id}`;
    if (mergedByKey.has(key)) return;
    const cls = c.avaliacao_entrega_classificacao === 'mau' || Number(c.avaliacao_entrega_estrelas) <= 2 ? 'mau' : 'bom';
    mergedByKey.set(key, {
      key,
      codigo_rastreio: key,
      classificacao: cls,
      estrelas: Number(c.avaliacao_entrega_estrelas || 5),
      comentario: c.avaliacao_entrega_comentario || '',
      produtos: normalizeProducts(c.itens_compra || []),
      cliente_nome: c.cliente?.nome || c.cliente?.email || 'Cliente',
      cliente_email: c.cliente?.email || '',
      vendedor_nome: c.vendedor?.nome || c.vendedor?.email || '—',
      entregador_nome: '',
      criado_em: c.recebido_em || c.criado_em || ''
    });
  });

  fretesList.filter(f => f.avaliacao_entrega_estrelas).forEach(f => {
    const key = f.codigo_rastreio || `FRT-${f.id}`;
    if (mergedByKey.has(key)) return;
    const compra = f.compra_id ? compraById.get(String(f.compra_id)) : null;
    const cls = f.avaliacao_entrega_classificacao === 'mau' || Number(f.avaliacao_entrega_estrelas) <= 2 ? 'mau' : 'bom';
    mergedByKey.set(key, {
      key,
      codigo_rastreio: key,
      classificacao: cls,
      estrelas: Number(f.avaliacao_entrega_estrelas || 5),
      comentario: f.avaliacao_entrega_comentario || '',
      produtos: normalizeProducts(compra?.itens_compra || []),
      cliente_nome: f.cliente?.nome || compra?.cliente?.nome || 'Cliente',
      cliente_email: f.cliente?.email || compra?.cliente?.email || '',
      vendedor_nome: compra?.vendedor?.nome || compra?.vendedor?.email || f.vendedor?.nome || f.vendedor?.email || '—',
      entregador_nome: f.entregador_nome || '',
      criado_em: f.avaliado_entrega_em || f.recebido_em || f.criado_em || ''
    });
  });

  // 3. Also check avaliacoes rows tagged as entrega
  avalsList.forEach(a => {
    const commentStr = String(a.comentario || '');
    const match = commentStr.match(/^\[(BOM|MAU)\s*·\s*Entrega\s+([^\]]+)\]\s*(.*)$/i);
    const isDeliveryRow = a.tipo === 'entrega' || Boolean(match);
    if (!isDeliveryRow) return;
    const code = match ? match[2].trim() : (`AV-${a.id}`);
    if (mergedByKey.has(code)) return;
    const compra = (a.compra_id ? compraById.get(String(a.compra_id)) : null) || compraByCode.get(code);
    const cls = a.classificacao === 'mau' || (match && match[1].toUpperCase() === 'MAU') || Number(a.estrelas || 5) <= 2 ? 'mau' : 'bom';
    mergedByKey.set(code, {
      key: code,
      codigo_rastreio: code,
      classificacao: cls,
      estrelas: Number(a.estrelas || (cls === 'mau' ? 1 : 5)),
      comentario: match ? match[3].trim() : commentStr,
      produtos: normalizeProducts(a.produtos_envolvidos?.length ? a.produtos_envolvidos : (compra?.itens_compra || [])),
      cliente_nome: a.c?.nome || a.c?.email || compra?.cliente?.nome || 'Cliente',
      cliente_email: a.c?.email || '',
      vendedor_nome: a.profiles?.nome || a.profiles?.email || compra?.vendedor?.nome || '—',
      entregador_nome: '',
      criado_em: a.criado_em || ''
    });
  });

  const feedbacks = Array.from(mergedByKey.values()).sort(
    (a, b) => new Date(b.criado_em || 0) - new Date(a.criado_em || 0)
  );
  const totalBom = feedbacks.filter(f => f.classificacao === 'bom').length;
  const totalMau = feedbacks.filter(f => f.classificacao === 'mau').length;

  const fbBadge = document.getElementById('feedbacksMauBadge');
  if (fbBadge) fbBadge.textContent = totalMau > 0 ? String(totalMau) : '';

  let activeFilter = 'todos';
  let searchTerm = '';

  const renderFeedbackList = () => {
    const q = searchTerm.trim().toLowerCase();
    const visible = feedbacks.filter(f => {
      if (activeFilter !== 'todos' && f.classificacao !== activeFilter) return false;
      if (!q) return true;
      const prodNames = f.produtos.map(p => p.nome).join(' ').toLowerCase();
      return (
        String(f.codigo_rastreio || '').toLowerCase().includes(q)
        || String(f.cliente_nome || '').toLowerCase().includes(q)
        || String(f.vendedor_nome || '').toLowerCase().includes(q)
        || String(f.entregador_nome || '').toLowerCase().includes(q)
        || String(f.comentario || '').toLowerCase().includes(q)
        || prodNames.includes(q)
      );
    });

    const listEl = document.getElementById('feedbacksListContainer');
    if (!listEl) return;
    if (!visible.length) {
      listEl.innerHTML = `<div class="admin-surface p-4 text-center text-secondary">Nenhum feedback encontrado para este filtro.</div>`;
      return;
    }

    listEl.innerHTML = visible.map(f => {
      const isMau = f.classificacao === 'mau';
      return `
        <div class="admin-surface p-3 mb-3 border ${isMau ? 'border-danger border-opacity-50' : 'border-success border-opacity-25'}">
          <div class="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-2">
            <div class="d-flex align-items-center flex-wrap gap-2">
              <span class="status-label ${isMau ? 'danger' : 'success'}">
                <i class="bi ${isMau ? 'bi-hand-thumbs-down-fill' : 'bi-hand-thumbs-up-fill'}"></i>
                ${isMau ? 'Mau — Problema reportado' : 'Bom'}
              </span>
              <span class="text-warning fw-bold">${'★'.repeat(f.estrelas || 5)}</span>
              <span class="small text-secondary tabular-nums">(${f.estrelas || 5}/5)</span>
              <span class="badge bg-dark border border-secondary text-light tabular-nums">${escapeHtml(f.codigo_rastreio)}</span>
            </div>
            <span class="small text-secondary tabular-nums">${formatDate(f.criado_em)}</span>
          </div>

          <div class="row g-3 mb-2">
            <div class="col-md-4">
              <div class="small text-secondary">Cliente</div>
              <div class="fw-semibold">${escapeHtml(f.cliente_nome || 'Cliente')}</div>
              ${f.cliente_email ? `<div class="small text-secondary">${escapeHtml(f.cliente_email)}</div>` : ''}
            </div>
            <div class="col-md-4">
              <div class="small text-secondary">Vendedor</div>
              <div class="fw-semibold">${escapeHtml(f.vendedor_nome || '—')}</div>
              ${f.entregador_nome ? `<div class="small text-secondary">Entregador: ${escapeHtml(f.entregador_nome)}</div>` : ''}
            </div>
            <div class="col-md-4">
              <div class="small text-secondary">Produtos envolvidos (${f.produtos.length})</div>
              ${f.produtos.length
                ? `<ul class="mb-0 ps-3 small">${f.produtos.map(p => `<li><strong>${escapeHtml(p.nome)}</strong> <span class="text-secondary tabular-nums">(${p.quantidade}×${p.preco ? ` · ${formatMoney(p.preco)}` : ''})</span></li>`).join('')}</ul>`
                : '<div class="small text-secondary">Entrega avulsa / frete direto</div>'}
            </div>
          </div>

          <div class="p-2 px-3 rounded-3 mt-2 ${isMau ? 'bg-danger bg-opacity-10 border border-danger border-opacity-25' : 'bg-white bg-opacity-10'}">
            <div class="small text-secondary mb-1">${isMau ? 'Descrição do problema apresentado pelo cliente:' : 'Feedback do cliente:'}</div>
            <div class="small">${escapeHtml(f.comentario || (isMau ? 'Sem descrição detalhada.' : 'Entrega avaliada como boa sem comentário adicional.'))}</div>
          </div>

          <div class="d-flex justify-content-end gap-2 mt-2">
            ${f.codigo_rastreio && f.codigo_rastreio !== '—' && !f.codigo_rastreio.startsWith('AV-')
              ? `<a href="rastreio.html?codigo=${encodeURIComponent(f.codigo_rastreio)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-light"><i class="bi bi-geo-alt me-1"></i>Ver Rastreio</a>`
              : ''}
            ${isMau ? `<button type="button" class="btn btn-sm btn-outline-warning btnGoReembolsosFb"><i class="bi bi-arrow-counterclockwise me-1"></i>Reembolsos</button>` : ''}
          </div>
        </div>`;
    }).join('');

    listEl.querySelectorAll('.btnGoReembolsosFb').forEach(btn => {
      btn.onclick = () => {
        const navBtn = document.querySelector('#tabs .admin-nav-btn[data-t="fin_reembolsos"]');
        if (navBtn) navBtn.click();
      };
    });
  };

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-0">Feedbacks das Entregas</h4>
        <small class="text-secondary">Avaliações dos clientes após confirmação de recebimento (Bom / Mau com relato de problemas).</small>
      </div>
    </div>

    <div class="row g-3 mb-3">
      <div class="col-md-4">
        <div class="admin-surface p-3">
          <div class="small text-secondary">Total de Feedbacks</div>
          <div class="fs-4 fw-bold tabular-nums">${feedbacks.length}</div>
        </div>
      </div>
      <div class="col-md-4">
        <div class="admin-surface p-3 border border-success border-opacity-25">
          <div class="small text-success">Entregas Bom</div>
          <div class="fs-4 fw-bold tabular-nums text-success">${totalBom}</div>
        </div>
      </div>
      <div class="col-md-4">
        <div class="admin-surface p-3 border border-danger border-opacity-50">
          <div class="small text-danger">Problemas Reportados (Mau)</div>
          <div class="fs-4 fw-bold tabular-nums text-danger">${totalMau}</div>
        </div>
      </div>
    </div>

    <div class="admin-surface p-3 mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
      <div class="btn-group btn-group-sm" role="group">
        <button type="button" class="btn btn-light fbFilterBtn" data-f="todos">Todos (${feedbacks.length})</button>
        <button type="button" class="btn btn-outline-danger fbFilterBtn" data-f="mau">Mau / Problemas (${totalMau})</button>
        <button type="button" class="btn btn-outline-success fbFilterBtn" data-f="bom">Bom (${totalBom})</button>
      </div>
      <input type="search" id="fbSearchInput" class="form-control form-control-sm" style="max-width:300px;" placeholder="Pesquisar produto, vendedor, cliente ou código...">
    </div>

    <div id="feedbacksListContainer"></div>`;

  document.querySelectorAll('.fbFilterBtn').forEach(btn => {
    btn.onclick = () => {
      activeFilter = btn.dataset.f || 'todos';
      document.querySelectorAll('.fbFilterBtn').forEach(b => {
        const f = b.dataset.f;
        if (f === 'todos') b.className = `btn btn-sm ${activeFilter === 'todos' ? 'btn-light' : 'btn-outline-light'} fbFilterBtn`;
        if (f === 'mau') b.className = `btn btn-sm ${activeFilter === 'mau' ? 'btn-danger' : 'btn-outline-danger'} fbFilterBtn`;
        if (f === 'bom') b.className = `btn btn-sm ${activeFilter === 'bom' ? 'btn-success' : 'btn-outline-success'} fbFilterBtn`;
      });
      renderFeedbackList();
    };
  });

  const searchInput = document.getElementById('fbSearchInput');
  if (searchInput) {
    searchInput.oninput = () => {
      searchTerm = searchInput.value || '';
      renderFeedbackList();
    };
  }

  renderFeedbackList();
}

// 14. AVALIAÇÕES
async function renderAvals() {
  const [{ data = [] }, receiptRatings] = await Promise.all([
    supabase.from('avaliacoes').select('*, profiles:vendedor_id(nome), c:cliente_id(nome)').order('criado_em', { ascending: false }),
    getDeliveryReceiptAndRatingsMap([])
  ]);
  const deliveryRatings = Array.from(receiptRatings.ratingMap.values()).sort(
    (a, b) => new Date(b.criado_em || 0) - new Date(a.criado_em || 0)
  );

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <h4 class="mb-0">Avaliações (${(data?.length || 0) + deliveryRatings.length})</h4>
      <button type="button" class="btn btn-sm btn-outline-light" id="btnOpenFeedbacksFromAvals">
        <i class="bi bi-chat-left-dots me-1"></i>Ver Secção Feedbacks Completa
      </button>
    </div>
    ${deliveryRatings.length ? `
      <h6 class="text-secondary mb-2">Avaliações de Entregas (${deliveryRatings.length})</h6>
      <div class="mb-4">
        ${deliveryRatings.map(r => {
          const isMau = r.classificacao === 'mau';
          return `
          <div class="admin-surface p-3 mb-2 d-flex justify-content-between align-items-center gap-3 flex-wrap">
            <div>
              <span class="badge ${isMau ? 'bg-danger' : 'bg-success'} me-1">${isMau ? 'MAU' : 'BOM'}</span>
              <span class="badge bg-info text-dark me-1">Entrega ${escapeHtml(r.codigo_rastreio)}</span>
              <strong>${escapeHtml(r.cliente_nome || 'Cliente')}</strong> → ${escapeHtml(r.vendedor_nome || r.entregador_nome || 'Entregador')}
              <span class="text-warning ms-2">${'★'.repeat(r.estrelas || 5)}</span>
              <p class="mb-0 small text-secondary">${escapeHtml(r.comentario || 'Sem comentário.')}</p>
            </div>
            <span class="small text-secondary tabular-nums">${formatDate(r.criado_em)}</span>
          </div>`;
        }).join('')}
      </div>` : ''}
    <h6 class="text-secondary mb-2">Avaliações de Serviços &amp; Vendedores (${data?.length || 0})</h6>
    ${(data || []).map(a => `
      <div class="admin-surface p-3 mb-2 d-flex justify-content-between align-items-center gap-3">
        <div>
          <strong>${escapeHtml(a.c?.nome || '—')}</strong> → ${escapeHtml(a.profiles?.nome || '—')}
          <span class="text-warning ms-2">${'★'.repeat(a.estrelas || 0)}</span>
          <p class="mb-0 small text-secondary">${escapeHtml(a.comentario || 'Sem comentário.')}</p>
        </div>
        <button class="btn btn-sm btn-outline-danger btnDelAvaliacao" data-id="${a.id}">Eliminar</button>
      </div>`).join('') || '<p class="text-secondary">Sem avaliações.</p>'}`;

  const goFbBtn = document.getElementById('btnOpenFeedbacksFromAvals');
  if (goFbBtn) {
    goFbBtn.onclick = () => {
      const navBtn = document.querySelector('#tabs .admin-nav-btn[data-t="feedbacks"]');
      if (navBtn) navBtn.click();
    };
  }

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

// 18. EQUIPA & COLABORADORES (Criar, promover, metas, tarefas, despesas e acordos)
async function renderFuncionarios() {
  const [{ data: allProfiles = [] }, staffMap, metaMap, expenses] = await Promise.all([
    safeQuery(supabase.from('profiles').select('*').order('criado_em', { ascending: false }), { data: [] }),
    getStaffDirectoryMap(),
    listStaffEnterpriseMeta(),
    listExpenses()
  ]);

  const staffList = (allProfiles || []).filter(p => {
    const marker = staffMap.get(String(p.id));
    return p.role === 'funcionario' || (marker && marker.ativo !== false);
  });

  const nonStaffUsers = (allProfiles || []).filter(p => p.role !== 'admin' && p.role !== 'funcionario');

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
      <div>
        <h4 class="mb-1">Equipa &amp; Colaboradores (${staffList.length})</h4>
        <p class="text-secondary small mb-0">Cargos, departamentos, responsabilidades, metas, tarefas, despesas em nome da empresa e acordos formais.</p>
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
                <input class="form-control" name="cargo" placeholder="Cargo (ex: Operador, Entregador, Suporte)" value="Operador">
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
          <p class="small text-secondary">Transforme uma conta já registada em colaborador da equipa sem precisar de criar novo email.</p>
          <form id="formPromoteStaff">
            <div class="mb-2">
              <select class="form-select" name="user_id" required>
                <option value="">Selecionar utilizador...</option>
                ${nonStaffUsers.map(u => `<option value="${u.id}">${escapeHtml(u.nome || u.email)} (${escapeHtml(u.email || '')} · ${escapeHtml(u.role)})</option>`).join('')}
              </select>
            </div>
            <div class="mb-3">
              <input class="form-control" name="cargo" placeholder="Cargo (ex: Monitor de Fretes, Entregador)" value="Operador">
            </div>
            <button type="submit" class="btn btn-outline-info w-100">Promover a Funcionário</button>
          </form>
        </div>
      </div>
    </div>

    <div class="admin-surface p-3">
      <h6 class="mb-3">Colaboradores, Metas &amp; Acordos</h6>
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Colaborador</th><th>Cargo / Departamento</th><th>Meta &amp; Tarefas</th><th>Despesas Registadas</th><th>Estado</th><th class="text-end">Ações</th></tr></thead>
          <tbody>
            ${staffList.length ? staffList.map(s => {
              const marker = staffMap.get(String(s.id));
              const meta = metaMap.get(String(s.id)) || {};
              const cargo = meta.cargo || s.cargo || marker?.cargo || 'Operador';
              const depto = meta.departamento || 'Operações';
              const ativo = s.ativo !== false && marker?.ativo !== false;
              const staffExpTotal = (expenses || []).filter(e => String(e.responsavel_id) === String(s.id)).reduce((sum, e) => sum + Number(e.valor || 0), 0);
              return `
                <tr>
                  <td><strong>${escapeHtml(s.nome || '—')}</strong><br><small class="text-secondary">${escapeHtml(s.email || '—')} · ${escapeHtml(s.numero || '')}</small></td>
                  <td class="small"><strong>${escapeHtml(cargo)}</strong><br><span class="text-secondary">${escapeHtml(depto)}</span></td>
                  <td class="small">
                    ${meta.meta_descricao ? `<div>${escapeHtml(meta.meta_descricao)}</div>` : '<span class="text-secondary">Sem meta definida</span>'}
                    ${meta.tarefas ? `<div class="text-info">${escapeHtml(meta.tarefas)}</div>` : ''}
                  </td>
                  <td class="tabular-nums small">${formatMoney(staffExpTotal)}</td>
                  <td><span class="status-label ${ativo ? 'success' : 'neutral'}">${ativo ? 'Ativo' : 'Inativo'}</span></td>
                  <td class="text-end">
                    <button class="btn btn-sm btn-outline-info btnStaffMeta" data-id="${s.id}" data-nome="${escapeHtml(s.nome || s.email || '')}">Metas &amp; Acordo</button>
                    <button class="btn btn-sm btn-outline-warning btnRevokeStaff" data-id="${s.id}" data-nome="${escapeHtml(s.nome || s.email || '')}">Remover</button>
                  </td>
                </tr>`;
            }).join('') : '<tr><td colspan="6" class="text-secondary text-center py-3">Nenhum colaborador criado ainda.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;

  document.querySelectorAll('.btnStaffMeta').forEach(b => b.onclick = () => {
    const sid = b.dataset.id;
    const meta = metaMap.get(String(sid)) || {};
    openModal(`Gerir Colaborador — ${b.dataset.nome}`, `
      <form id="formStaffMeta">
        <div class="row g-2 mb-2">
          <div class="col-md-6"><label class="form-label small">Cargo</label><input class="form-control" name="cargo" value="${escapeHtml(meta.cargo || 'Operador')}"></div>
          <div class="col-md-6"><label class="form-label small">Departamento</label><input class="form-control" name="departamento" value="${escapeHtml(meta.departamento || 'Operações')}"></div>
        </div>
        <div class="mb-2"><label class="form-label small">Responsabilidades</label><textarea class="form-control" name="responsabilidades" rows="2">${escapeHtml(meta.responsabilidades || '')}</textarea></div>
        <div class="row g-2 mb-2">
          <div class="col-md-8"><label class="form-label small">Meta Individual (Comercial / Operacional / Marketing)</label><input class="form-control" name="meta_descricao" value="${escapeHtml(meta.meta_descricao || '')}" placeholder="Ex: 30 entregas / mês"></div>
          <div class="col-md-4"><label class="form-label small">Valor Meta</label><input type="number" class="form-control" name="meta_valor" value="${Number(meta.meta_valor || 0)}"></div>
        </div>
        <div class="mb-2"><label class="form-label small">Tarefas Atribuídas</label><input class="form-control" name="tarefas" value="${escapeHtml(meta.tarefas || '')}"></div>
        <div class="mb-2"><label class="form-label small">Avaliação de Desempenho</label><input class="form-control" name="desempenho_nota" value="${escapeHtml(meta.desempenho_nota || '')}" placeholder="Ex: Excelente pontualidade"></div>
        <div class="mb-3"><label class="form-label small">Acordo Formal (Participação / Remuneração Futura / Condições)</label><textarea class="form-control" name="acordo_texto" rows="2">${escapeHtml(meta.acordo_texto || '')}</textarea></div>
        <button class="btn btn-primary w-100" type="submit">Guardar Ficha de Colaborador</button>
      </form>`, modal => {
      document.getElementById('formStaffMeta').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await saveStaffEnterpriseMeta(sid, {
          cargo: fd.get('cargo'),
          departamento: fd.get('departamento'),
          responsabilidades: fd.get('responsabilidades'),
          meta_descricao: fd.get('meta_descricao'),
          meta_valor: Number(fd.get('meta_valor')),
          tarefas: fd.get('tarefas'),
          desempenho_nota: fd.get('desempenho_nota'),
          acordo_texto: fd.get('acordo_texto')
        }, user);
        modal.hide();
        showToast('Ficha de colaborador guardada!', 'success');
        renderFuncionarios();
      };
    });
  });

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

  const { data: perfil } = await supabase.from('profiles').select('role,nome,sub_role_admin').eq('id', user.id).maybeSingle();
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

  adminName = perfil.nome || user.email || 'Admin';
  const subRoleMap = await getAdminSubRolesMap();
  adminSubRole = perfil.sub_role_admin || subRoleMap.get(String(user.id)) || 'superadmin';

  document.querySelectorAll('#tabs .admin-nav-btn').forEach(btn => {
    if (!canAccessAdminTab(adminSubRole, btn.dataset.t)) {
      btn.classList.add('d-none');
    }
  });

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
