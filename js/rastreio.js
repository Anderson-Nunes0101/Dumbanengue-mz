import {
  supabase,
  ASSETS,
  formatDate,
  formatMoney,
  escapeHtml,
  showToast,
  generateTrackingCode,
  getSystemConfig,
  calculateFreightQuote,
  getTrackingEvents,
  recordTrackingEvent,
  createNotification,
  notifyAllAdmins,
  writeSystemLog,
  getStatusMeta,
  isCanceledStatus,
  safeInsert,
  safeQuery,
  safeUpdate,
  buildWhatsAppAdminUrl,
  openAdminWhatsApp,
  getUserLocation,
  fetchProductsMapForItems,
  extractProductThumb,
  getOrderStateMaps,
  resolveOrderItemsWithAvailability,
  getEffectiveOrderStatus,
  recalculateOrderTotals,
  recordOrderClientDecision,
  parseJsonSafe,
  getFreightAssignmentsMap,
  getDeliveryReceiptAndRatingsMap,
  confirmClientDeliveryReceived,
  submitDeliveryRating,
  renderDeliveryFeedbackFormHtml,
  bindDeliveryFeedbackForm,
  readDeliveryFeedbackForm,
  orderHasFreight,
  BENFICA_ORIGIN,
  MAPUTO_CENTER
} from './supabase.js';
import {
  MOZ_ZONES,
  createRoutePickerMap,
  createLiveTrackerMap
} from './frete.js';

const params = new URLSearchParams(location.search);
let currentUser = null;
let pickerInstance = null;
let liveTrackerInstance = null;
let realtimeChannel = null;
let livePollTimer = null;
let systemConfig = await getSystemConfig();

const { data: { session } } = await supabase.auth.getSession();
currentUser = session?.user || null;

function renderNav() {
  const el = document.getElementById('navAuth');
  if (!el) return;
  if (currentUser) {
    el.innerHTML = `
      <a href="dashboard.html" class="btn btn-outline-primary btn-sm">Dashboard</a>
      <a href="carrinho.html" class="btn btn-primary btn-sm"><i class="bi bi-cart3"></i></a>
    `;
  } else {
    el.innerHTML = `
      <a href="login.html" class="btn btn-outline-primary btn-sm">Entrar</a>
      <a href="cadastro.html" class="btn btn-primary btn-sm d-none d-sm-inline-flex">Criar conta</a>
    `;
  }
}
renderNav();

// Switch between Rastrear and Solicitar Frete
const modeButtons = document.querySelectorAll('#modeTabs [data-mode]');
function switchMode(mode) {
  modeButtons.forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  document.getElementById('secRastrear').classList.toggle('d-none', mode !== 'rastrear');
  document.getElementById('secFrete').classList.toggle('d-none', mode !== 'frete');
  if (mode === 'frete') {
    initFretePicker();
  }
}

modeButtons.forEach(b => {
  b.onclick = () => switchMode(b.dataset.mode);
});

async function lookupCode(codigo) {
  const clean = String(codigo || '').trim().toUpperCase();
  if (!clean) return;
  document.getElementById('codigoInput').value = clean;

  const container = document.getElementById('resultadoRastreio');
  container.innerHTML = `<div class="card p-4 border-0 shadow-sm"><div class="skeleton-box mb-3" style="height:28px;width:240px;"></div><div class="skeleton-box" style="height:220px;"></div></div>`;

  // Search fretes, compras, solicitacoes
  const [freteRes, compraRes, solRes] = await Promise.all([
    safeQuery(supabase.from('fretes').select('*').eq('codigo_rastreio', clean).maybeSingle(), { data: null }),
    safeQuery(supabase.from('compras').select('*, itens_compra(*), vendedor:vendedor_id(nome,email)').eq('codigo_rastreio', clean).maybeSingle(), { data: null }),
    safeQuery(supabase.from('solicitacoes').select('*, servicos(titulo, endereco)').eq('codigo_rastreio', clean).maybeSingle(), { data: null })
  ]);

  let frete = freteRes?.data || null;
  let compra = compraRes?.data || null;
  if (!compra) {
    const plainCompraRes = await safeQuery(
      supabase.from('compras').select('*').eq('codigo_rastreio', clean).maybeSingle(),
      { data: null }
    );
    compra = plainCompraRes?.data || null;
  }
  const solicitacao = solRes?.data || null;

  if (!frete && compra?.frete_id) {
    const f2 = await safeQuery(supabase.from('fretes').select('*').eq('id', compra.frete_id).maybeSingle(), { data: null });
    frete = f2?.data || null;
  }
  if (!frete && compra) {
    const f3 = await safeQuery(supabase.from('fretes').select('*').eq('compra_id', compra.id).maybeSingle(), { data: null });
    frete = f3?.data || null;
  }

  const events = await getTrackingEvents(clean);

  if (!frete && !compra && !solicitacao && events.length === 0) {
    container.innerHTML = `
      <div class="alert alert-warning d-flex align-items-center gap-2">
        <i class="bi bi-search"></i>
        <div>Nenhum pedido ou frete encontrado com o código <strong class="tabular-nums">${escapeHtml(clean)}</strong>. Verifique o código ou faça login para consultar os seus pedidos abaixo.</div>
      </div>`;
    return;
  }

  let linkedCompra = compra;
  if (!linkedCompra && frete?.compra_id) {
    const c2 = await safeQuery(
      supabase.from('compras').select('id, codigo_rastreio, status, status_rastreio, cliente_decisao, vendedor_id, cliente_id, itens_compra(id, nome, quantidade, preco), vendedor:vendedor_id(nome, email)').eq('id', frete.compra_id).maybeSingle(),
      { data: null }
    );
    linkedCompra = c2?.data || null;
  }

  const compraCodeForState = linkedCompra?.codigo_rastreio || clean;
  const compraStateMaps = linkedCompra ? await getOrderStateMaps([compraCodeForState]) : { availMap: new Map(), decisionMap: new Map() };
  const mainRecord = frete || compra || solicitacao || events[0];
  const effectiveCompraStatus = linkedCompra ? getEffectiveOrderStatus(linkedCompra, compraStateMaps.decisionMap) : null;
  const currentStatus = compra
    ? effectiveCompraStatus
    : (isCanceledStatus(effectiveCompraStatus) ? 'cancelado' : (frete?.status || solicitacao?.status || events[0]?.status || 'pendente'));
  const meta = getStatusMeta(currentStatus);
  const isRejected = ['recusada', 'recusado', 'cancelado'].includes(String(currentStatus).toLowerCase());

  const codesToCheck = [...new Set([clean, frete?.codigo_rastreio, linkedCompra?.codigo_rastreio].filter(Boolean))];
  const [assignMap, receiptRatings] = await Promise.all([
    frete ? getFreightAssignmentsMap([frete]) : Promise.resolve(new Map()),
    getDeliveryReceiptAndRatingsMap(codesToCheck)
  ]);
  const freteAssign = frete ? assignMap.get(String(frete.id)) : null;
  const courierDisplayName = frete?.entregador_nome || freteAssign?.entregador_nome || '';
  const courierDisplayPhone = frete?.entregador_telefone || freteAssign?.entregador_telefone || '';
  const courierId = frete?.entregador_id || freteAssign?.staff_id || null;

  const receiptRec = codesToCheck.map(c => receiptRatings.receiptMap.get(c)).find(Boolean) || null;
  const ratingRec = codesToCheck.map(c => receiptRatings.ratingMap.get(c)).find(Boolean) || null;
  const isReceived = Boolean(
    receiptRec ||
    frete?.cliente_confirmou_recebimento ||
    String(frete?.status || '').toLowerCase() === 'recebido' ||
    ['recebido', 'concluida'].includes(String(currentStatus || '').toLowerCase()) ||
    compra?.recebido_em
  );
  const existingRating = ratingRec
    || (frete?.avaliacao_entrega_estrelas
      ? {
          classificacao: frete.avaliacao_entrega_classificacao || (Number(frete.avaliacao_entrega_estrelas) <= 2 ? 'mau' : 'bom'),
          estrelas: frete.avaliacao_entrega_estrelas,
          comentario: frete.avaliacao_entrega_comentario
        }
      : null)
    || (compra?.avaliacao_entrega_estrelas
      ? {
          classificacao: compra.avaliacao_entrega_classificacao || (Number(compra.avaliacao_entrega_estrelas) <= 2 ? 'mau' : 'bom'),
          estrelas: compra.avaliacao_entrega_estrelas,
          comentario: compra.avaliacao_entrega_comentario
        }
      : null);

  if (isCanceledStatus(currentStatus) || isCanceledStatus(frete?.status) || isCanceledStatus(solicitacao?.status) || isCanceledStatus(effectiveCompraStatus)) {
    if (realtimeChannel) {
      supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
    if (livePollTimer) {
      clearInterval(livePollTimer);
      livePollTimer = null;
    }
    container.innerHTML = `
      <div class="card border-0 shadow-sm mb-4 tab-animate" style="border: 1px solid var(--border-hairline) !important; border-radius: var(--radius-lg);">
        <div class="card-body p-4 text-center">
          <span class="status-label danger mb-2"><i class="bi bi-x-circle-fill"></i>Cancelado</span>
          <h5 class="mb-2">Rastreamento indisponível</h5>
          <p class="text-muted small mb-3">
            O pedido <strong class="tabular-nums">${escapeHtml(clean)}</strong> foi cancelado e já não pode ser rastreado.
          </p>
          <a href="dashboard.html?tab=compras" class="btn btn-outline-primary btn-sm">Voltar às Minhas Compras</a>
        </div>
      </div>`;
    return;
  }

  const orderSnapshotMeta = events
    .map(ev => parseJsonSafe(ev.descricao, null))
    .find(meta => meta && meta._kind === 'order_rate_snapshot') || null;
  const snapIndicatesNoFreight = Boolean(
    orderSnapshotMeta &&
    (orderSnapshotMeta.has_freight === false || (Number(orderSnapshotMeta.frete_valor || 0) <= 0 && orderSnapshotMeta.free_freight !== true))
  );
  const compraWithoutFreight = Boolean(compra && !frete && !solicitacao && !orderHasFreight(compra, frete));
  const snapshotWithoutFreight = Boolean(!compra && !frete && !solicitacao && snapIndicatesNoFreight);

  if (compraWithoutFreight || snapshotWithoutFreight) {
    if (realtimeChannel) {
      supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
    if (livePollTimer) {
      clearInterval(livePollTimer);
      livePollTimer = null;
    }
    container.innerHTML = `
      <div class="card border-0 shadow-sm mb-4 tab-animate" style="border: 1px solid var(--border-hairline) !important; border-radius: var(--radius-lg);">
        <div class="card-body p-4 text-center">
          <span class="status-label warning mb-2"><i class="bi bi-truck-flatbed"></i>Sem Frete</span>
          <h5 class="mb-2">Rastreamento indisponível</h5>
          <p class="text-muted small mb-3">
            O pedido <strong class="tabular-nums">${escapeHtml(clean)}</strong> foi registado sem frete. Carrinhos sem frete não podem ser rastreados.
          </p>
          <a href="dashboard.html?tab=compras" class="btn btn-outline-primary btn-sm">Voltar às Minhas Compras</a>
        </div>
      </div>`;
    return;
  }

  const steps = [
    { label: 'Pedido Criado', icon: 'bi-receipt' },
    { label: 'Aprovado Admin', icon: 'bi-shield-check' },
    { label: compra || frete ? 'Em Preparação' : 'Aceite Vendedor', icon: 'bi-box-seam' },
    { label: 'Em Trânsito', icon: 'bi-truck' },
    { label: 'Concluído', icon: 'bi-check2-all' }
  ];

  const stepperHtml = steps.map((st, idx) => {
    const cls = isRejected ? (idx === 0 ? 'rejected' : '') : (meta.step > idx ? 'done' : meta.step === idx ? 'active' : '');
    return `
      <div class="tracking-step ${cls}">
        <div class="tracking-step-icon"><i class="bi ${st.icon}"></i></div>
        <div class="small fw-semibold">${st.label}</div>
      </div>`;
  }).join('');

  const INTERNAL_EVENT_KINDS = new Set([
    'order_rate_snapshot',
    'finance_settings',
    'cashbook_entry',
    'expense_entry',
    'seller_payout',
    'refund_entry',
    'credit_movement',
    'staff_meta',
    'marketing_campaign',
    'site_visit',
    'admin_subrole',
    'rich_audit'
  ]);

  const visibleEvents = events.filter(ev => {
    const parsed = parseJsonSafe(ev.descricao, null);
    if (parsed && typeof parsed === 'object' && INTERNAL_EVENT_KINDS.has(parsed._kind)) {
      return false;
    }
    return true;
  });

  const formatEventDesc = desc => {
    if (!desc) return '';
    const parsed = parseJsonSafe(desc, null);
    if (parsed && typeof parsed === 'object') {
      if (parsed._kind === 'item_disponibilidade') {
        return `${parsed.nome || 'Produto'}: ${parsed.disponivel ? 'Disponível' : 'Indisponível'}`;
      }
      if (parsed._kind === 'client_decision') {
        return parsed.decision === 'cancelado'
          ? (parsed.removed_names ? `Itens indisponíveis: ${parsed.removed_names}` : 'Pedido cancelado pelo cliente')
          : `Removidos: ${parsed.removed_names || '—'} · Novo total: ${formatMoney(parsed.new_total || 0)}`;
      }
      if (parsed._kind === 'freight_staff_assign') {
        return `Entregador: ${parsed.entregador_nome || 'Equipa'}${parsed.entregador_telefone ? ` (${parsed.entregador_telefone})` : ''}`;
      }
      if (parsed._kind === 'delivery_received') {
        return `Recebimento confirmado por ${parsed.cliente_nome || 'Cliente'}`;
      }
      if (parsed._kind === 'delivery_rating') {
        const clsText = parsed.classificacao === 'mau' ? 'MAU' : 'BOM';
        return `[${clsText}] ${'★'.repeat(parsed.estrelas || 5)} (${parsed.estrelas || 5}/5)${parsed.comentario ? ` — "${parsed.comentario}"` : ''}`;
      }
      return '';
    }
    return String(desc);
  };

  const timelineHtml = visibleEvents.length
    ? visibleEvents.map(ev => {
      const descText = formatEventDesc(ev.descricao);
      return `
      <div class="timeline-item">
        <span class="timeline-dot"></span>
        <div class="d-flex justify-content-between align-items-start gap-2 flex-wrap">
          <strong class="small">${escapeHtml(ev.titulo)}</strong>
          <span class="small text-muted tabular-nums">${formatDate(ev.criado_em)}</span>
        </div>
        ${descText ? `<div class="small text-muted">${escapeHtml(descText)}</div>` : ''}
      </div>`;
    }).join('')
    : '<p class="small text-muted mb-0">Aguardando próximas atualizações do sistema.</p>';

  const hasMap = Boolean(frete || (compra?.entrega_lat && compra?.entrega_lng) || (solicitacao?.cliente_lat && solicitacao?.cliente_lng));

  let compraCartHtml = '';
  let compraItemsWithAvail = [];
  let compraCalc = null;
  if (compra) {
    const prodMap = await fetchProductsMapForItems(compra.itens_compra || []);
    const { availMap, decisionMap } = compraStateMaps;
    compraItemsWithAvail = resolveOrderItemsWithAvailability(compra, availMap, decisionMap);
    compraCalc = recalculateOrderTotals(compra, compraItemsWithAvail, Number(systemConfig.taxa_plataforma_percent ?? 10));
    const isClosed = ['recusada', 'recusado', 'cancelado', 'entregue', 'recebido', 'concluida'].includes(String(currentStatus).toLowerCase());
    const canClientDecide = currentUser && compra.cliente_id === currentUser.id && compraCalc.hasUnavailable && !isClosed;

    compraCartHtml = `
      <div class="mb-4 p-3 rounded-3 border" style="background: var(--surface-alt);">
        <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
          <strong class="small text-uppercase text-muted"><i class="bi bi-cart3 me-1"></i>Produtos do Pedido (${compraItemsWithAvail.length})</strong>
          <strong class="tabular-nums text-primary">Total: ${formatMoney(compraCalc.hasUnavailable ? compraCalc.newTotal : Number(compra.valor_total || compraCalc.newTotal))}</strong>
        </div>
        <div class="d-flex flex-column gap-2">
          ${compraItemsWithAvail.map(item => {
            const prod = item.produto_id ? prodMap.get(Number(item.produto_id)) : null;
            const thumb = extractProductThumb(prod, ASSETS.productFallback);
            const avail = item.disponivel !== false;
            return `
              <div class="d-flex justify-content-between align-items-center gap-2 p-2 rounded-2 bg-white border ${avail ? '' : 'opacity-75'}">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <img src="${escapeHtml(thumb)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${ASSETS.productFallback}'" style="width:40px;height:40px;object-fit:cover;border-radius:6px;">
                  <div class="min-w-0">
                    <div class="small fw-semibold text-truncate ${avail ? '' : 'text-decoration-line-through text-muted'}">${escapeHtml(item.nome)}</div>
                    <div class="small text-muted tabular-nums">${formatMoney(item.preco)} × ${item.quantidade || 1}</div>
                  </div>
                </div>
                <span class="status-label ${avail ? 'success' : 'danger'}">${avail ? 'Disponível' : 'Indisponível'}</span>
              </div>`;
          }).join('')}
        </div>
        ${canClientDecide ? `
          <div class="alert alert-warning mt-3 mb-0">
            <div class="fw-bold small mb-1"><i class="bi bi-exclamation-triangle-fill me-1"></i>Produto(s) marcado(s) como indisponível(is) pelo vendedor</div>
            <div class="small mb-2">
              ${compraCalc.availableItems.length > 0
                ? `Novo total recalculado sem itens indisponíveis: <strong>${formatMoney(compraCalc.newTotal)}</strong>.`
                : 'Todos os itens estão indisponíveis.'}
            </div>
            <div class="d-flex gap-2 flex-wrap">
              ${compraCalc.availableItems.length > 0 ? `<button type="button" id="btnTrackKeepOrder" class="btn btn-sm btn-success">Manter Pedido Atualizado (${formatMoney(compraCalc.newTotal)})</button>` : ''}
              <button type="button" id="btnTrackCancelOrder" class="btn btn-sm btn-danger">Cancelar Pedido</button>
            </div>
          </div>` : ''}
      </div>`;
  }

  container.innerHTML = `
    <div class="card border-0 shadow-sm mb-4 tab-animate" style="border: 1px solid var(--border-hairline) !important; border-radius: var(--radius-lg);">
      <div class="card-body p-3 p-md-4">
        <div class="d-flex justify-content-between align-items-start flex-wrap gap-3 mb-4">
          <div>
            <div class="meta-line mb-1">
              <span>Código de rastreio</span>
              <span class="meta-sep">·</span>
              <span class="tabular-nums fw-semibold text-dark">${escapeHtml(clean)}</span>
            </div>
            <h4 class="mb-1">
              ${frete ? 'Frete &amp; Entrega ao Vivo' : compra ? 'Encomenda de Produtos' : solicitacao ? escapeHtml(solicitacao.servicos?.titulo || 'Solicitação de Serviço') : 'Registo de Rastreio'}
            </h4>
            ${mainRecord?.criado_em ? `<div class="small text-muted">Registado em ${formatDate(mainRecord.criado_em)}</div>` : ''}
          </div>
          <div class="d-flex flex-column align-items-end gap-2">
            <span class="status-label ${meta.cls}"><i class="bi ${meta.icon}"></i>${escapeHtml(meta.label)}</span>
            <a href="${escapeHtml(buildWhatsAppAdminUrl(`Olá Admin! Acompanhamento de pedido no Dumbanengue-mz:\n• Código: ${clean}`))}" target="_blank" rel="noopener noreferrer" class="btn btn-success btn-sm">
              <i class="bi bi-whatsapp me-1"></i>Falar com Admin no WhatsApp
            </a>
          </div>
        </div>

        <div class="tracking-stepper mb-4">${stepperHtml}</div>

        ${(() => {
          const isClientOwner = Boolean(
            currentUser && (
              (frete && frete.cliente_id === currentUser.id) ||
              (compra && compra.cliente_id === currentUser.id) ||
              (linkedCompra && linkedCompra.cliente_id === currentUser.id)
            )
          );
          const isDeliveredStage = String(currentStatus).toLowerCase() === 'entregue' || String(frete?.status || '').toLowerCase() === 'entregue';
          if (!isClientOwner || isRejected) return '';

          if (isDeliveredStage && !isReceived) {
            return `
              <div class="alert alert-success border mb-4">
                <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
                  <div>
                    <div class="fw-bold"><i class="bi bi-box2-check-fill me-1"></i>O entregador marcou este pedido como entregue!</div>
                    <div class="small">Confirme abaixo quando receber em mãos para poder avaliar a entrega.</div>
                  </div>
                  <button type="button" class="btn btn-success btn-sm" id="btnTrackMarkReceived">
                    <i class="bi bi-patch-check-fill me-1"></i>Marcar como Recebido
                  </button>
                </div>
              </div>`;
          }
          if (isReceived && !existingRating) {
            const feedbackProducts = (compraItemsWithAvail.length ? compraItemsWithAvail : (linkedCompra?.itens_compra || [])).map(it => ({
              id: it.id || null,
              nome: it.nome || 'Produto',
              quantidade: Number(it.quantidade || 1),
              preco: Number(it.preco || 0)
            }));
            return `
              <div class="card border-success bg-light mb-4">
                <div class="card-body">
                  <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                    <span class="fw-bold text-success"><i class="bi bi-patch-check-fill me-1"></i>Entrega recebida! Avalie a entrega</span>
                    ${courierDisplayName ? `<span class="small text-muted">Entregador: <strong>${escapeHtml(courierDisplayName)}</strong></span>` : ''}
                  </div>
                  ${renderDeliveryFeedbackFormHtml('track-delivery', { produtos: feedbackProducts })}
                  <button type="button" class="btn btn-primary btn-sm" id="btnTrackSubmitRating">
                    <i class="bi bi-send-check me-1"></i>Enviar Feedback da Entrega
                  </button>
                </div>
              </div>`;
          }
          if (isReceived && existingRating) {
            const isMau = existingRating.classificacao === 'mau';
            return `
              <div class="alert ${isMau ? 'alert-danger' : 'alert-light'} border mb-4">
                <div class="d-flex align-items-center flex-wrap gap-2">
                  <span class="status-label success"><i class="bi bi-patch-check-fill"></i>Recebido pelo cliente</span>
                  <span class="status-label ${isMau ? 'danger' : 'success'}">
                    <i class="bi ${isMau ? 'bi-hand-thumbs-down-fill' : 'bi-hand-thumbs-up-fill'}"></i>
                    ${isMau ? 'Mau' : 'Bom'}
                  </span>
                  <span class="text-warning fw-bold">${'★'.repeat(existingRating.estrelas || 5)}</span>
                  <span class="small text-muted tabular-nums">(${existingRating.estrelas || 5}/5)</span>
                </div>
                ${existingRating.comentario ? `<div class="small mt-1">"${escapeHtml(existingRating.comentario)}"</div>` : ''}
              </div>`;
          }
          return '';
        })()}

        ${compraCartHtml}

        <div class="row g-4">
          ${hasMap ? `
          <div class="col-lg-7">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <strong class="small text-uppercase text-muted">Mapa em Tempo Real</strong>
              <span class="small tabular-nums fw-semibold text-primary" id="liveEtaBadge">
                ${frete ? `${frete.distancia_km || '—'} km · ${frete.tempo_estimado_min || '—'} min` : 'Localização confirmada'}
              </span>
            </div>
            <div id="liveTrackerMap" class="map-frame"></div>
            ${frete ? `
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-2 small text-muted">
              <span>
                <i class="bi bi-person-badge me-1 text-primary"></i>Entregador:
                <strong class="text-dark">${escapeHtml(courierDisplayName || 'Aguardando atribuição')}</strong>
                ${courierDisplayPhone ? ` · <span class="tabular-nums">${escapeHtml(courierDisplayPhone)}</span>` : ''}
                (${escapeHtml(frete.tipo_veiculo || 'moto')})
              </span>
              <span class="tabular-nums">Frete: <strong class="text-dark">${formatMoney(frete.valor_frete)}</strong></span>
            </div>` : ''}
          </div>` : ''}

          <div class="${hasMap ? 'col-lg-5' : 'col-12'}">
            <strong class="small text-uppercase text-muted d-block mb-3">Histórico de Atualizações</strong>
            <div class="timeline-list">${timelineHtml}</div>
          </div>
        </div>
      </div>
    </div>
  `;

  if (compra && compraCalc) {
    const btnKeep = document.getElementById('btnTrackKeepOrder');
    if (btnKeep) {
      btnKeep.onclick = async () => {
        btnKeep.disabled = true;
        const removedNames = compraCalc.unavailableItems.map(i => i.nome).join(', ');
        for (const unItem of compraCalc.unavailableItems) {
          await safeQuery(supabase.from('itens_compra').delete().eq('id', unItem.id));
        }
        await safeUpdate(
          'compras',
          compra.id,
          {
            valor_total: compraCalc.newTotal,
            taxa: compraCalc.newTaxa,
            taxa_comprador_percent: compraCalc.effectiveBuyerFeePercent,
            comissao_vendedor_valor: compraCalc.newSellerComm,
            frete_valor: compraCalc.freteVal,
            status: 'aprovado',
            status_rastreio: 'aprovado',
            cliente_decisao: 'mantido_atualizado',
            cliente_decisao_em: new Date().toISOString()
          },
          [{ valor_total: compraCalc.newTotal, taxa: compraCalc.newTaxa, status: 'aprovado', status_rastreio: 'aprovado' }, { valor_total: compraCalc.newTotal, taxa: compraCalc.newTaxa, status: 'aprovado' }]
        );
        await recordOrderClientDecision({
          compra,
          decision: 'mantido_atualizado',
          removedItems: compraCalc.unavailableItems,
          newTotal: compraCalc.newTotal,
          newTaxa: compraCalc.newTaxa,
          actorId: currentUser.id
        });
        if (compra.vendedor_id) {
          await createNotification({
            user_id: compra.vendedor_id,
            titulo: `Pedido ${clean} mantido pelo cliente`,
            mensagem: `Cliente manteve o pedido atualizado (${formatMoney(compraCalc.newTotal)}). Removido: ${removedNames}.`,
            tipo: 'success',
            link: 'dashboard.html?tab=compras'
          });
        }
        await notifyAllAdmins({
          titulo: `Cliente manteve pedido atualizado (${clean})`,
          mensagem: `Produtos indisponíveis eliminados (${removedNames}). Novo total: ${formatMoney(compraCalc.newTotal)}.`,
          tipo: 'info',
          link: 'admin.html?tab=compras'
        });
        await writeSystemLog(currentUser.id, 'Cliente Manteve Pedido Atualizado', `${clean}: removidos [${removedNames}]`);
        showToast('Pedido atualizado mantido!', 'success', true);
        lookupCode(clean);
      };
    }

    const btnCancel = document.getElementById('btnTrackCancelOrder');
    if (btnCancel) {
      btnCancel.onclick = async () => {
        btnCancel.disabled = true;
        const unNames = compraCalc.unavailableItems.map(i => i.nome).join(', ');
        await safeUpdate(
          'compras',
          compra.id,
          { status: 'cancelado', status_rastreio: 'cancelado', cliente_decisao: 'cancelado', cliente_decisao_em: new Date().toISOString() },
          [{ status: 'cancelado', status_rastreio: 'cancelado' }, { status: 'cancelado' }, { status: 'recusada' }]
        );
        await safeQuery(supabase.from('fretes').update({ status: 'cancelado' }).eq('compra_id', compra.id));
        await recordOrderClientDecision({
          compra,
          decision: 'cancelado',
          removedItems: compraCalc.unavailableItems,
          newTotal: 0,
          newTaxa: 0,
          actorId: currentUser.id
        });
        if (compra.vendedor_id) {
          await createNotification({
            user_id: compra.vendedor_id,
            titulo: `Pedido ${clean} cancelado pelo cliente`,
            mensagem: `Cliente cancelou o pedido devido à indisponibilidade de: ${unNames}.`,
            tipo: 'danger',
            link: 'dashboard.html?tab=compras'
          });
        }
        await notifyAllAdmins({
          titulo: `Pedido cancelado pelo cliente (${clean})`,
          mensagem: `Cliente cancelou após indisponibilidade de: ${unNames}.`,
          tipo: 'danger',
          link: 'admin.html?tab=compras'
        });
        await writeSystemLog(currentUser.id, 'Cliente Cancelou Pedido', `${clean}: cancelado [${unNames}]`);
        showToast('Pedido cancelado.', 'warning', true);
        lookupCode(clean);
      };
    }
  }

  bindDeliveryFeedbackForm(container);

  const btnTrackRec = document.getElementById('btnTrackMarkReceived');
  if (btnTrackRec && currentUser) {
    btnTrackRec.onclick = async () => {
      btnTrackRec.disabled = true;
      await confirmClientDeliveryReceived({
        frete,
        compra: compra || linkedCompra,
        codigo: clean,
        userId: currentUser.id,
        entregadorId: courierId,
        vendedorId: frete?.vendedor_id || compra?.vendedor_id || linkedCompra?.vendedor_id || null,
        actorName: currentUser.email || 'Cliente'
      });
      showToast('Recebimento confirmado! Agora pode avaliar a entrega.', 'success', true);
      lookupCode(clean);
      loadMyOrders();
    };
  }

  const btnTrackRate = document.getElementById('btnTrackSubmitRating');
  if (btnTrackRate && currentUser) {
    btnTrackRate.onclick = async () => {
      const fb = readDeliveryFeedbackForm(container, 'track-delivery');
      if (!fb.valid) {
        showToast(fb.error, 'warning', true);
        return;
      }
      btnTrackRate.disabled = true;
      const targetCompra = compra || linkedCompra;
      const prodList = (compraItemsWithAvail.length ? compraItemsWithAvail : (targetCompra?.itens_compra || [])).map(it => ({
        id: it.id || null,
        nome: it.nome || 'Produto',
        quantidade: Number(it.quantidade || 1),
        preco: Number(it.preco || 0)
      }));
      await submitDeliveryRating({
        frete,
        compra: targetCompra,
        codigo: clean,
        classificacao: fb.classificacao,
        estrelas: fb.estrelas,
        comentario: fb.comentario,
        produtos: prodList,
        userId: currentUser.id,
        userName: currentUser.email || 'Cliente',
        entregadorId: courierId,
        entregadorNome: courierDisplayName,
        vendedorId: frete?.vendedor_id || targetCompra?.vendedor_id || null,
        vendedorNome: targetCompra?.vendedor?.nome || targetCompra?.vendedor?.email || ''
      });
      showToast('Feedback da entrega enviado! Obrigado.', 'success', true);
      lookupCode(clean);
      loadMyOrders();
    };
  }

  if (hasMap) {
    const mapPayload = frete || {
      origem_lat: MAPUTO_CENTER.lat,
      origem_lng: MAPUTO_CENTER.lng,
      destino_lat: compra?.entrega_lat || solicitacao?.cliente_lat || MAPUTO_CENTER.lat + 0.012,
      destino_lng: compra?.entrega_lng || solicitacao?.cliente_lng || MAPUTO_CENTER.lng + 0.012,
      entregador_lat: MAPUTO_CENTER.lat,
      entregador_lng: MAPUTO_CENTER.lng,
      tipo_veiculo: 'moto'
    };
    liveTrackerInstance = await createLiveTrackerMap('liveTrackerMap', mapPayload);
    if (frete) subscribeLiveFreight(frete.id, clean);
  }
}

function subscribeLiveFreight(freteId, codigo) {
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
  if (livePollTimer) {
    clearInterval(livePollTimer);
    livePollTimer = null;
  }

  realtimeChannel = supabase
    .channel(`track-${codigo}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'fretes', filter: `id=eq.${freteId}` }, payload => {
      const updated = payload.new;
      if (liveTrackerInstance && updated.entregador_lat && updated.entregador_lng) {
        liveTrackerInstance.updateCourierPosition(updated.entregador_lat, updated.entregador_lng);
        const m = liveTrackerInstance.getRemainingMetrics();
        const badge = document.getElementById('liveEtaBadge');
        if (badge) badge.textContent = `${m.km} km restantes · ~${m.eta} min`;
      }
      if (updated.status) {
        const meta = getStatusMeta(updated.status);
        showToast(`Atualização ao vivo: ${meta.label}`, 'info');
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'rastreio_eventos', filter: `codigo_rastreio=eq.${codigo}` }, () => {
      lookupCode(codigo);
    })
    .subscribe();

  livePollTimer = setInterval(async () => {
    const { data: latest } = await safeQuery(
      supabase.from('fretes').select('entregador_lat,entregador_lng,status').eq('id', freteId).maybeSingle(),
      { data: null }
    );
    if (latest && liveTrackerInstance && latest.entregador_lat && latest.entregador_lng) {
      liveTrackerInstance.updateCourierPosition(latest.entregador_lat, latest.entregador_lng);
      const m = liveTrackerInstance.getRemainingMetrics();
      const badge = document.getElementById('liveEtaBadge');
      if (badge) badge.textContent = `${m.km} km restantes · ~${m.eta} min`;
    }
  }, 5000);
}

async function loadMyOrders() {
  const el = document.getElementById('meusPedidosRastreio');
  if (!el) return;
  if (!currentUser) {
    el.innerHTML = `
      <div class="card border-0 shadow-sm p-4 text-center" style="border: 1px solid var(--border-hairline) !important;">
        <p class="mb-2 text-muted">Entre na sua conta para ver automaticamente todos os seus pedidos, serviços e fretes.</p>
        <div><a href="login.html" class="btn btn-outline-primary btn-sm">Entrar na conta</a></div>
      </div>`;
    return;
  }

  const [{ data: compras }, { data: sols }, { data: fretes }] = await Promise.all([
    safeQuery(supabase.from('compras').select('*').eq('cliente_id', currentUser.id).order('criado_em', { ascending: false }).limit(10), { data: [] }),
    safeQuery(supabase.from('solicitacoes').select('*, servicos(titulo)').eq('cliente_id', currentUser.id).order('criado_em', { ascending: false }).limit(10), { data: [] }),
    safeQuery(supabase.from('fretes').select('*').eq('cliente_id', currentUser.id).order('criado_em', { ascending: false }).limit(10), { data: [] })
  ]);

  const compraCodes = (compras || []).map(c => c.codigo_rastreio || `CMP-${c.id}`);
  const { decisionMap } = await getOrderStateMaps(compraCodes);
  const freteByCompra = new Map();
  const freteById = new Map();
  (fretes || []).forEach(f => {
    if (f.compra_id) freteByCompra.set(String(f.compra_id), f);
    if (f.id) freteById.set(String(f.id), f);
  });

  const combined = [
    ...(fretes || []).map(f => ({
      codigo: f.codigo_rastreio,
      titulo: `Frete (${f.tipo_veiculo}) · ${f.origem_endereco || 'Origem'} → ${f.destino_endereco || 'Destino'}`,
      status: f.status,
      valor: f.valor_frete,
      data: f.criado_em,
      tipo: 'Frete',
      trackable: true
    })),
    ...(compras || []).map(c => {
      const linkedFrete = freteByCompra.get(String(c.id)) || (c.frete_id ? freteById.get(String(c.frete_id)) : null) || null;
      return {
        codigo: c.codigo_rastreio || `CMP-${c.id}`,
        titulo: `Encomenda de Produtos #${c.id}`,
        status: getEffectiveOrderStatus(c, decisionMap),
        valor: c.valor_total,
        data: c.criado_em,
        tipo: 'Produto',
        trackable: orderHasFreight(c, linkedFrete)
      };
    }),
    ...(sols || []).map(s => ({
      codigo: s.codigo_rastreio || `SRV-${s.id}`,
      titulo: s.servicos?.titulo || `Serviço #${s.id}`,
      status: s.status,
      valor: s.frete_valor || null,
      data: s.criado_em,
      tipo: 'Serviço',
      trackable: true
    }))
  ].sort((a, b) => new Date(b.data) - new Date(a.data));

  el.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h5 class="mb-0">Meus Pedidos &amp; Rastreios</h5>
      <span class="small text-muted tabular-nums">${combined.length} registo(s)</span>
    </div>
    ${combined.length ? `
    <div class="row g-3">
      ${combined.map(item => {
        const meta = getStatusMeta(item.status);
        const canceled = isCanceledStatus(item.status);
        return `
          <div class="col-md-6">
            <div class="card border-0 shadow-sm h-100" style="border: 1px solid var(--border-hairline) !important;">
              <div class="card-body d-flex flex-column justify-content-between gap-2">
                <div>
                  <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
                    <span class="meta-line"><span>${item.tipo}</span><span class="meta-sep">·</span><span class="tabular-nums fw-semibold text-dark">${escapeHtml(item.codigo)}</span></span>
                    <span class="status-label ${meta.cls}"><i class="bi ${meta.icon}"></i>${escapeHtml(meta.label)}</span>
                  </div>
                  <div class="fw-semibold">${escapeHtml(item.titulo)}</div>
                  <div class="small text-muted">${formatDate(item.data)}</div>
                </div>
                <div class="d-flex justify-content-between align-items-center pt-2 border-top">
                  <span class="tabular-nums fw-semibold text-primary">${item.valor ? formatMoney(item.valor) : 'Serviço'}</span>
                  ${canceled
                    ? '<span class="small text-muted">Cancelado — sem rastreio</span>'
                    : (!item.trackable
                      ? '<span class="small text-muted">Sem frete — sem rastreio</span>'
                      : `<button type="button" class="btn btn-sm btn-outline-primary btnTrackItem" data-code="${escapeHtml(item.codigo)}"><i class="bi bi-geo-alt me-1"></i>Rastrear</button>`)}
                </div>
              </div>
            </div>
          </div>`;
      }).join('')}
    </div>` : '<div class="alert alert-info">Ainda não existem encomendas ou solicitações registadas.</div>'}
  `;

  el.querySelectorAll('.btnTrackItem').forEach(btn => {
    btn.onclick = () => {
      lookupCode(btn.dataset.code);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  });
}

// Standalone Freight Booking (Partida fixa: Benfica — George Dimitrov)
async function initFretePicker() {
  if (pickerInstance) {
    setTimeout(() => pickerInstance.map.invalidateSize(), 120);
    return;
  }

  const selDestino = document.getElementById('selDestinoZona');
  const destInput = document.getElementById('destinoEndereco');

  const zoneOpts = MOZ_ZONES.map((z, i) => `<option value="${i}">${z.name}</option>`).join('');
  selDestino.innerHTML = zoneOpts;
  selDestino.selectedIndex = 0;
  destInput.value = MOZ_ZONES[0].name;

  pickerInstance = await createRoutePickerMap('fretePickerMap', {
    origem: { ...BENFICA_ORIGIN },
    destino: { lat: MOZ_ZONES[0].lat, lng: MOZ_ZONES[0].lng, endereco: MOZ_ZONES[0].name },
    lockOrigin: true,
    onChange: updateFreteSummary
  });

  selDestino.onchange = () => {
    const z = MOZ_ZONES[Number(selDestino.value)];
    destInput.value = z.name;
    pickerInstance.setDestino(z.lat, z.lng, z.name);
  };

  document.getElementById('btnMyGps').onclick = async () => {
    const btn = document.getElementById('btnMyGps');
    const prevHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>A localizar...';
    try {
      const loc = await getUserLocation();
      const label = loc.label || `GPS Atual (${loc.lat}, ${loc.lng})`;
      destInput.value = label;
      pickerInstance.setDestino(loc.lat, loc.lng, label);
      showToast(
        loc.approximate
          ? 'Localização aproximada marcada! Clique no mapa para ajustar o destino exato.'
          : 'Localização GPS atualizada no mapa!',
        loc.approximate ? 'info' : 'success'
      );
    } catch (err) {
      showToast(err.message || 'Não foi possível obter a localização GPS.', 'warning', true);
    } finally {
      btn.disabled = false;
      btn.innerHTML = prevHtml;
    }
  };

  updateFreteSummary(pickerInstance.getState());
}

function updateFreteSummary(state) {
  if (!state) return;
  const q = calculateFreightQuote(BENFICA_ORIGIN.lat, BENFICA_ORIGIN.lng, state.destino.lat, state.destino.lng);
  document.getElementById('freteDist').textContent = `${q.distancia_km} km`;
  document.getElementById('freteEta').textContent = `~${q.tempo_estimado_min} min`;
  document.getElementById('freteValor').textContent = formatMoney(q.valor_frete);
}

document.getElementById('btnSolicitarFrete').onclick = async () => {
  if (!currentUser) {
    showToast('Faça login para solicitar um frete.', 'warning');
    setTimeout(() => { location.href = 'login.html'; }, 800);
    return;
  }
  const state = pickerInstance.getState();
  const q = calculateFreightQuote(BENFICA_ORIGIN.lat, BENFICA_ORIGIN.lng, state.destino.lat, state.destino.lng);
  const codigo = generateTrackingCode('FRT');
  const autoApprove = Boolean(systemConfig.auto_aprovar_pedidos);
  const destinoNome = document.getElementById('destinoEndereco').value.trim() || state.destino.endereco;

  const payload = {
    codigo_rastreio: codigo,
    cliente_id: currentUser.id,
    tipo_veiculo: 'moto',
    origem_endereco: BENFICA_ORIGIN.endereco,
    origem_lat: BENFICA_ORIGIN.lat,
    origem_lng: BENFICA_ORIGIN.lng,
    destino_endereco: destinoNome,
    destino_lat: state.destino.lat,
    destino_lng: state.destino.lng,
    entregador_lat: BENFICA_ORIGIN.lat,
    entregador_lng: BENFICA_ORIGIN.lng,
    distancia_km: q.distancia_km,
    tempo_estimado_min: q.tempo_estimado_min,
    valor_frete: q.valor_frete,
    status: autoApprove ? 'procurando_entregador' : 'aguardando_aprovacao',
    aprovado_admin: autoApprove
  };

  const { data, error } = await safeInsert('fretes', payload, payload);
  if (error) {
    showToast('Erro ao registar frete. Verifique se a migração Supabase foi aplicada: ' + error.message, 'danger');
    return;
  }

  await recordTrackingEvent({
    codigo_rastreio: codigo,
    tipo_referencia: 'frete',
    referencia_id: data?.id || null,
    status: payload.status,
    titulo: 'Solicitação de frete registada',
    descricao: `${BENFICA_ORIGIN.endereco} → ${destinoNome} (${q.distancia_km} km · ${formatMoney(q.valor_frete)})`,
    latitude: BENFICA_ORIGIN.lat,
    longitude: BENFICA_ORIGIN.lng,
    ator_id: currentUser.id
  });

  await createNotification({
    user_id: currentUser.id,
    titulo: 'Frete registado',
    mensagem: `Código ${codigo} criado. ${autoApprove ? 'Procurando entregador.' : 'Aguardando aprovação do Admin.'}`,
    tipo: 'info',
    link: `rastreio.html?codigo=${codigo}`
  });

  const waMsg = [
    'Olá Admin! Nova solicitação de frete no Dumbanengue-mz:',
    `• Destino: ${destinoNome}`,
    `• Código: ${codigo}`,
    `• Cliente: ${currentUser.email || currentUser.id}`
  ].join('\n');
  const waUrl = openAdminWhatsApp(waMsg);

  showToast(
    `Frete ${codigo} criado! Abrindo WhatsApp do Admin.`,
    'success',
    true,
    { label: 'Abrir WhatsApp do Admin', href: waUrl }
  );
  switchMode('rastrear');
  lookupCode(codigo);
  loadMyOrders();
};

document.getElementById('formLookup').onsubmit = e => {
  e.preventDefault();
  lookupCode(document.getElementById('codigoInput').value);
};

// Boot state from query params
if (params.get('modo') === 'frete') {
  switchMode('frete');
}
if (params.get('codigo')) {
  lookupCode(params.get('codigo'));
}
loadMyOrders();
