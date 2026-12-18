import {
  supabase,
  ASSETS,
  formatMoney,
  escapeHtml,
  showToast,
  generateTrackingCode,
  getSystemConfig,
  calculateFreightQuote,
  safeInsert,
  safeQuery,
  recordTrackingEvent,
  createNotification,
  openAdminWhatsApp,
  getUserLocation,
  BENFICA_ORIGIN,
  MAPUTO_CENTER,
  resolveCartTieredFees
} from './supabase.js';
import { MOZ_ZONES, createRoutePickerMap } from './frete.js';
import { getFinanceSettings, resolveEffectiveRates, saveOrderRateSnapshot } from './financas.js';

const CART_KEY = 'dumbanengue_cart_v1';
let systemConfig = await getSystemConfig();
let financeSettings = await getFinanceSettings();
let includeFreight = true;
let pickerInstance = null;
let currentQuote = { distancia_km: 0, tempo_estimado_min: 0, valor_frete: 75 };

function getCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { return []; }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

function updateSummary() {
  const items = getCart();
  const baseBuyerPct = Number(financeSettings?.taxa_comprador_percent ?? systemConfig.taxa_plataforma_percent ?? 10);
  const subtotal = items.reduce((sum, item) => sum + Number(item.preco || 0) * Number(item.quantidade || 1), 0);
  const rawFrete = items.length && includeFreight ? Number(currentQuote.valor_frete || 0) : 0;
  const tiered = resolveCartTieredFees(subtotal, baseBuyerPct, rawFrete);
  const taxa = tiered.buyerFee;
  const freteVal = tiered.effectiveFreight;
  const total = subtotal + taxa + freteVal;

  document.getElementById('subtotal').textContent = formatMoney(subtotal);
  document.getElementById('taxaLabel').textContent = tiered.freeFreight
    ? 'Taxa da plataforma (0% — Isento > 15.000 mzn)'
    : subtotal > 4500
      ? `Taxa da plataforma (${tiered.buyerFeePercent}% — > 4.500 mzn)`
      : `Taxa da plataforma (${tiered.buyerFeePercent}%)`;
  document.getElementById('taxa').textContent = formatMoney(taxa);
  document.getElementById('freteSummaryLabel').textContent = !includeFreight || !items.length
    ? 'Frete (desativado)'
    : tiered.freeFreight
      ? 'Frete Grátis (acima de 15.000 mzn)'
      : `Frete (${currentQuote.distancia_km} km · ~${currentQuote.tempo_estimado_min} min)`;
  document.getElementById('freteTotal').textContent = formatMoney(freteVal);
  document.getElementById('total').textContent = formatMoney(total);

  const hintEl = document.getElementById('freightTrackingHint');
  if (hintEl) {
    hintEl.innerHTML = includeFreight
      ? '<i class="bi bi-truck text-primary me-1"></i>Frete ativo: o pedido poderá ser acompanhado no rastreio.'
      : '<i class="bi bi-slash-circle text-warning me-1"></i>Sem frete selecionado: carrinhos sem frete <strong>não podem ser rastreados</strong>.';
  }
  const btn = document.getElementById('btnFinalizarCompra');
  if (btn && !btn.disabled) {
    btn.innerHTML = includeFreight
      ? '<i class="bi bi-check2-circle me-1"></i>Finalizar Pedido &amp; Gerar Rastreio'
      : '<i class="bi bi-check2-circle me-1"></i>Finalizar Pedido (Sem Rastreio)';
  }

  renderFreightInfo();
}

function renderFreightInfo() {
  const items = getCart();
  const subtotal = items.reduce((sum, item) => sum + Number(item.preco || 0) * Number(item.quantidade || 1), 0);
  const isFreeFreight = subtotal > 15000;
  const metaEl = document.getElementById('checkoutFreteMeta');
  const priceEl = document.getElementById('checkoutFretePrice');
  if (metaEl) {
    metaEl.textContent = isFreeFreight
      ? `${currentQuote.distancia_km} km · ~${currentQuote.tempo_estimado_min} min · Frete grátis (> 15.000 mzn)`
      : `${currentQuote.distancia_km} km · ~${currentQuote.tempo_estimado_min} min · 15 mzn/km (mín. 75 mzn)`;
  }
  if (priceEl) {
    priceEl.textContent = isFreeFreight ? 'Grátis (0 mzn)' : formatMoney(currentQuote.valor_frete);
  }
}

async function initCheckoutMap() {
  const origemDefault = { ...BENFICA_ORIGIN };
  const destinoDefault = {
    lat: MOZ_ZONES[0].lat,
    lng: MOZ_ZONES[0].lng,
    endereco: MOZ_ZONES[0].name
  };

  const selZona = document.getElementById('selEntregaZona');
  selZona.innerHTML = MOZ_ZONES.map((z, idx) => `<option value="${idx}">${z.name}</option>`).join('');
  selZona.selectedIndex = 0;
  document.getElementById('entregaEndereco').value = destinoDefault.endereco;

  pickerInstance = await createRoutePickerMap('checkoutMap', {
    origem: origemDefault,
    destino: destinoDefault,
    lockOrigin: true,
    onChange: state => {
      currentQuote = calculateFreightQuote(BENFICA_ORIGIN.lat, BENFICA_ORIGIN.lng, state.destino.lat, state.destino.lng);
      renderFreightInfo();
      updateSummary();
    }
  });

  selZona.onchange = () => {
    const z = MOZ_ZONES[Number(selZona.value)];
    document.getElementById('entregaEndereco').value = z.name;
    pickerInstance.setDestino(z.lat, z.lng, z.name);
  };

  document.getElementById('btnGpsEntrega').onclick = async () => {
    const btn = document.getElementById('btnGpsEntrega');
    const prevHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>A localizar...';
    try {
      const loc = await getUserLocation();
      const label = loc.label || `GPS Atual (${loc.lat}, ${loc.lng})`;
      document.getElementById('entregaEndereco').value = label;
      pickerInstance.setDestino(loc.lat, loc.lng, label);
      showToast(
        loc.approximate
          ? 'Localização aproximada marcada! Clique no mapa para ajustar o ponto exato.'
          : 'Sua localização GPS foi marcada no mapa!',
        loc.approximate ? 'info' : 'success'
      );
    } catch (err) {
      showToast(err.message || 'Não foi possível obter sua localização.', 'warning', true);
    } finally {
      btn.disabled = false;
      btn.innerHTML = prevHtml;
    }
  };
}

function renderCart() {
  const items = getCart();
  const cartItems = document.getElementById('cartItems');
  const vendorInfo = document.getElementById('cartVendorInfo');

  if (!items.length) {
    cartItems.innerHTML = '<div class="alert alert-info mb-0">Seu carrinho está vazio. <a href="index.html">Explorar catálogo</a></div>';
    if (vendorInfo) vendorInfo.textContent = '';
    document.getElementById('freteSectionCard').classList.add('d-none');
    updateSummary();
    return;
  }

  document.getElementById('freteSectionCard').classList.remove('d-none');
  const uniqueSellers = new Set(items.map(i => i.vendedor_id || 'default'));
  if (vendorInfo) {
    vendorInfo.textContent = uniqueSellers.size > 1
      ? `${uniqueSellers.size} vendedores (divisão automática de pedidos)`
      : '1 vendedor';
  }

  cartItems.innerHTML = items.map((item, index) => `
    <div class="border rounded-3 p-3 mb-3 bg-white">
      <div class="d-flex gap-3 align-items-center flex-wrap">
        <img src="${escapeHtml(item.foto || ASSETS.productFallback)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${ASSETS.productFallback}'" style="width:76px;height:76px;object-fit:cover;border-radius:10px;">
        <div class="flex-grow-1 min-w-0">
          <div class="fw-bold text-truncate">${escapeHtml(item.nome)}</div>
          <div class="meta-line">
            <span>${escapeHtml(item.entrega || 'Entrega imediata')}</span>
            ${item.loja_nome ? `<span class="meta-sep">·</span><span>${escapeHtml(item.loja_nome)}</span>` : ''}
          </div>
          <div class="text-primary fw-semibold tabular-nums mt-1">${formatMoney(item.preco)}</div>
        </div>
        <div class="d-flex align-items-center gap-2">
          <button class="btn btn-sm btn-outline-secondary" data-action="minus" data-index="${index}">-</button>
          <span class="fw-semibold tabular-nums px-1">${item.quantidade || 1}</span>
          <button class="btn btn-sm btn-outline-secondary" data-action="plus" data-index="${index}">+</button>
          <button class="btn btn-sm btn-outline-danger" data-action="remove" data-index="${index}"><i class="bi bi-trash"></i></button>
        </div>
      </div>
    </div>
  `).join('');

  cartItems.querySelectorAll('button[data-action]').forEach(btn => {
    const idx = Number(btn.dataset.index);
    const action = btn.dataset.action;
    btn.onclick = () => {
      const cart = getCart();
      if (action === 'plus') cart[idx].quantidade = (Number(cart[idx].quantidade) || 1) + 1;
      if (action === 'minus') {
        cart[idx].quantidade = (Number(cart[idx].quantidade) || 1) - 1;
        if (cart[idx].quantidade <= 0) cart.splice(idx, 1);
      }
      if (action === 'remove') cart.splice(idx, 1);
      saveCart(cart);
      renderCart();
    };
  });

  updateSummary();
}

document.getElementById('toggleFrete').onchange = e => {
  includeFreight = e.target.checked;
  document.getElementById('freteControlsWrap').classList.toggle('d-none', !includeFreight);
  updateSummary();
};

async function finalizarCompra() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    showToast('Faça login para finalizar o pedido.', 'warning');
    setTimeout(() => { location.href = 'login.html'; }, 800);
    return;
  }

  const items = getCart();
  if (!items.length) {
    showToast('Seu carrinho está vazio.', 'warning');
    return;
  }

  const btn = document.getElementById('btnFinalizarCompra');
  btn.disabled = true;
  btn.innerHTML = '<span class="loading-spinner me-2"></span>Processando pedido...';

  // Automatic split by seller (vendedor_id)
  const grouped = new Map();
  items.forEach(item => {
    const key = item.vendedor_id || 'sem-vendedor';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(item);
  });

  const autoApprove = Boolean(systemConfig.auto_aprovar_pedidos);
  const initialStatus = autoApprove ? 'aprovado' : 'pendente';
  const mapState = pickerInstance ? pickerInstance.getState() : {
    origem: { lat: MAPUTO_CENTER.lat, lng: MAPUTO_CENTER.lng, endereco: 'Maputo' },
    destino: { lat: MAPUTO_CENTER.lat + 0.01, lng: MAPUTO_CENTER.lng + 0.01, endereco: 'Destino' }
  };
  const deliveryAddr = document.getElementById('entregaEndereco').value.trim() || mapState.destino.endereco;

  const cartSubtotal = items.reduce((s, i) => s + Number(i.preco || 0) * Number(i.quantidade || 1), 0);
  const createdCodes = [];
  let sellerGroupIndex = 0;

  for (const [sellerKey, sellerItems] of grouped.entries()) {
    const vendedorId = sellerKey === 'sem-vendedor' ? null : sellerKey;
    const subtotal = sellerItems.reduce((s, i) => s + Number(i.preco || 0) * Number(i.quantidade || 1), 0);
    const effRates = resolveEffectiveRates(financeSettings, { vendedorId, subtotal: cartSubtotal });
    const buyerFeePercent = effRates.buyerFeePercent;
    const sellerCommPercent = effRates.sellerCommPercent;
    const taxa = Number((subtotal * (buyerFeePercent / 100)).toFixed(2));
    // Seller commission applies strictly to this seller's product subtotal (excluding freight & buyer fee)
    const comissaoVendedorValor = Number((subtotal * (sellerCommPercent / 100)).toFixed(2));
    const freteValorGrupo = (includeFreight && sellerGroupIndex === 0 && !effRates.freeFreight)
      ? Number(currentQuote.valor_frete || 0)
      : 0;
    const totalGrupo = Number((subtotal + taxa + freteValorGrupo).toFixed(2));
    const codigoPedido = generateTrackingCode('DMB');

    const primaryCompra = {
      cliente_id: session.user.id,
      vendedor_id: vendedorId,
      status: initialStatus,
      status_rastreio: autoApprove ? 'aprovado' : 'aguardando_aprovacao',
      aprovado_admin: autoApprove,
      aprovado_admin_em: autoApprove ? new Date().toISOString() : null,
      codigo_rastreio: codigoPedido,
      valor_total: totalGrupo,
      taxa,
      taxa_comprador_percent: buyerFeePercent,
      comissao_vendedor_percent: sellerCommPercent,
      comissao_vendedor_valor: comissaoVendedorValor,
      frete_valor: freteValorGrupo,
      endereco_entrega: includeFreight ? deliveryAddr : null,
      entrega_lat: includeFreight ? mapState.destino.lat : null,
      entrega_lng: includeFreight ? mapState.destino.lng : null,
      link_carrinho: includeFreight
        ? `${location.origin}/rastreio.html?codigo=${codigoPedido}`
        : `${location.origin}/dashboard.html?tab=compras`
    };

    const fallbackCompra = {
      cliente_id: session.user.id,
      vendedor_id: vendedorId,
      status: initialStatus,
      valor_total: totalGrupo,
      taxa,
      link_carrinho: includeFreight
        ? `${location.origin}/rastreio.html?codigo=${codigoPedido}`
        : `${location.origin}/dashboard.html?tab=compras`
    };

    const { data: compra, error: compraError } = await safeInsert('compras', primaryCompra, fallbackCompra);
    if (compraError || !compra) {
      showToast('Erro ao registrar compra: ' + (compraError?.message || 'erro'), 'danger');
      btn.disabled = false;
      btn.innerHTML = includeFreight
        ? '<i class="bi bi-check2-circle me-1"></i>Finalizar Pedido &amp; Gerar Rastreio'
        : '<i class="bi bi-check2-circle me-1"></i>Finalizar Pedido (Sem Rastreio)';
      return;
    }

    const itensInsert = sellerItems.map(item => ({
      compra_id: compra.id,
      nome: item.nome,
      preco: Number(item.preco || 0),
      quantidade: Number(item.quantidade || 1),
      produto_id: item.tipo === 'produto' ? Number(item.id) : null,
      servico_id: item.tipo === 'servico' ? item.id : null
    }));
    await supabase.from('itens_compra').insert(itensInsert);

    if (includeFreight && sellerGroupIndex === 0) {
      const freteCode = generateTrackingCode('FRT');
      const fretePayload = {
        codigo_rastreio: freteCode,
        compra_id: compra.id,
        cliente_id: session.user.id,
        vendedor_id: vendedorId,
        tipo_veiculo: 'moto',
        origem_endereco: BENFICA_ORIGIN.endereco,
        origem_lat: BENFICA_ORIGIN.lat,
        origem_lng: BENFICA_ORIGIN.lng,
        destino_endereco: deliveryAddr,
        destino_lat: mapState.destino.lat,
        destino_lng: mapState.destino.lng,
        entregador_lat: BENFICA_ORIGIN.lat,
        entregador_lng: BENFICA_ORIGIN.lng,
        distancia_km: currentQuote.distancia_km,
        tempo_estimado_min: currentQuote.tempo_estimado_min,
        valor_frete: freteValorGrupo,
        status: autoApprove ? 'procurando_entregador' : 'aguardando_aprovacao',
        aprovado_admin: autoApprove
      };
      const { data: freteRec } = await safeInsert('fretes', fretePayload, fretePayload);
      if (freteRec?.id) {
        await safeQuery(supabase.from('compras').update({ frete_id: freteRec.id }).eq('id', compra.id));
      }
      await recordTrackingEvent({
        codigo_rastreio: freteCode,
        tipo_referencia: 'frete',
        referencia_id: freteRec?.id || null,
        status: fretePayload.status,
        titulo: autoApprove ? 'Frete aprovado automaticamente' : 'Frete registado — aguardando Admin',
        descricao: `${currentQuote.distancia_km} km · ${formatMoney(freteValorGrupo)}`,
        latitude: fretePayload.origem_lat,
        longitude: fretePayload.origem_lng,
        ator_id: session.user.id
      });
    }

    if (includeFreight) {
      await recordTrackingEvent({
        codigo_rastreio: codigoPedido,
        tipo_referencia: 'compra',
        referencia_id: compra.id,
        status: autoApprove ? 'aprovado' : 'aguardando_aprovacao',
        titulo: autoApprove ? 'Pedido aprovado automaticamente' : 'Pedido recebido — aguardando aprovação do Admin',
        descricao: `${sellerItems.length} item(ns) · Total ${formatMoney(totalGrupo)}`,
        ator_id: session.user.id
      });
    }

    await saveOrderRateSnapshot({
      codigo_rastreio: codigoPedido,
      compra_id: compra.id,
      buyerFeePercent,
      sellerCommPercent,
      productsSubtotal: subtotal,
      buyerFeeValue: taxa,
      sellerCommValue: comissaoVendedorValor,
      freteValue: freteValorGrupo,
      has_freight: includeFreight,
      free_freight: Boolean(effRates.freeFreight),
      actorId: session.user.id
    });

    await createNotification({
      user_id: session.user.id,
      titulo: 'Pedido criado com sucesso',
      mensagem: includeFreight
        ? `Código ${codigoPedido}. ${autoApprove ? 'Liberado para o vendedor.' : 'Aguardando aprovação do Admin.'}`
        : `Pedido ${codigoPedido} registado sem frete (rastreamento indisponível).`,
      tipo: 'success',
      link: includeFreight ? `rastreio.html?codigo=${codigoPedido}` : 'dashboard.html?tab=compras'
    });

    if (autoApprove && vendedorId) {
      await createNotification({
        user_id: vendedorId,
        titulo: 'Novo pedido aprovado',
        mensagem: `Pedido ${codigoPedido} aprovado e pronto para preparação.`,
        tipo: 'info',
        link: 'dashboard.html?tab=compras'
      });
    }

    createdCodes.push(codigoPedido);
    sellerGroupIndex++;
  }

  const itemSummary = items.map(it => `${it.nome} ×${it.quantidade || 1}`).join(', ');
  const waMsg = [
    'Olá Admin! Nova compra no Dumbanengue-mz:',
    `• Itens: ${itemSummary}`,
    `• Código: ${createdCodes.join(', ')}`,
    `• Cliente: ${session.user.email || session.user.id}`
  ].join('\n');

  const waUrl = openAdminWhatsApp(waMsg);

  localStorage.removeItem(CART_KEY);
  renderCart();
  showToast(
    'Pedido registado! Enviando detalhes para o WhatsApp do Admin.',
    'success',
    true,
    { label: 'Abrir WhatsApp do Admin', href: waUrl }
  );

  document.getElementById('checkoutLayout').classList.add('d-none');
  const successEl = document.getElementById('checkoutSuccess');
  successEl.classList.remove('d-none');
  successEl.innerHTML = `
    <div class="card border-0 shadow-sm p-4 p-md-5 text-center" style="border: 1px solid var(--border-hairline) !important; border-radius: var(--radius-lg);">
      <div class="mb-3 text-success fs-1"><i class="bi bi-check-circle-fill"></i></div>
      <h3 class="mb-2">Pedido Registado com Sucesso!</h3>
      <p class="text-muted mx-auto mb-4" style="max-width:52ch;">
        ${includeFreight
          ? 'Seu pedido com frete foi registado e pode ser acompanhado no rastreio em tempo real.'
          : 'Seu pedido foi registado sem frete. Pedidos sem frete não possuem código de rastreamento e ficam disponíveis em Minhas Compras.'}
      </p>
      <div class="d-flex justify-content-center flex-wrap gap-2 mb-4">
        <a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-success">
          <i class="bi bi-whatsapp me-1"></i>Enviar no WhatsApp do Admin
        </a>
        ${includeFreight ? createdCodes.map(c => `
          <a href="rastreio.html?codigo=${encodeURIComponent(c)}" class="btn btn-primary">
            <i class="bi bi-geo-alt me-1"></i>Rastrear ${escapeHtml(c)}
          </a>`).join('') : ''}
      </div>
      <div>
        <a href="dashboard.html?tab=compras" class="btn btn-outline-secondary btn-sm me-2">Ver no Dashboard</a>
        <a href="index.html" class="btn btn-link btn-sm">Continuar comprando</a>
      </div>
    </div>
  `;
}

document.getElementById('btnFinalizarCompra').onclick = finalizarCompra;
renderCart();
if (getCart().length) {
  initCheckoutMap();
}
