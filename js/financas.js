import {
  supabase,
  formatDate,
  formatMoney,
  escapeHtml,
  getSystemConfig,
  saveSystemConfig,
  recordTrackingEvent,
  getEffectiveOrderStatus,
  isCanceledStatus,
  parseJsonSafe,
  safeQuery,
  safeUpdate,
  createNotification,
  resolveCartTieredFees
} from './supabase.js';

const CODE_CFG = 'FIN-CFG';
const CODE_CAIXA = 'FIN-CAIXA';
const CODE_DESP = 'FIN-DESP';
const CODE_PAYOUT = 'FIN-PAYOUT';
const CODE_REFUND = 'FIN-REFUND';
const CODE_CRED = 'FIN-CRED';
const CODE_STAFF_META = 'STAFF-META';
const CODE_MKT = 'MKT-CAMP';
const CODE_VISITS = 'MKT-VISITS';
const CODE_ROLES = 'FIN-ROLES';
const CODE_AUDIT = 'SEC-AUDIT';
const LOCAL_FIN_KEY = 'dumbanengue_financas_cache_v1';

export const EXPENSE_CATEGORIES = [
  'Marketing e publicidade',
  'Internet e comunicação',
  'Hospedagem e infraestrutura',
  'Transporte e deslocações',
  'Material de escritório',
  'Serviços externos',
  'Manutenção',
  'Comissões bancárias e de pagamento',
  'Outros custos'
];

export const PAYMENT_METHODS = [
  { id: 'numerario', label: 'Numerário (Cash)' },
  { id: 'mpesa', label: 'M-Pesa' },
  { id: 'emola', label: 'e-Mola' },
  { id: 'mkesh', label: 'mKesh' },
  { id: 'transferencia', label: 'Transferência Bancária' },
  { id: 'pos', label: 'POS / Cartão' },
  { id: 'credito_interno', label: 'Crédito Interno' }
];

export const ORDER_LIFECYCLE_STAGES = [
  { id: 'pedido_recebido', label: '1. Pedido recebido' },
  { id: 'aguardando_confirmacao', label: '2. Aguardando confirmação' },
  { id: 'confirmado_vendedor', label: '3. Confirmado pelo vendedor' },
  { id: 'aguardando_pagamento', label: '4. Aguardando pagamento' },
  { id: 'pagamento_confirmado', label: '5. Pagamento confirmado' },
  { id: 'em_preparacao', label: '6. Em preparação' },
  { id: 'em_entrega', label: '7. Em entrega' },
  { id: 'entregue', label: '8. Entregue' },
  { id: 'concluida', label: '9. Concluído' },
  { id: 'cancelado', label: '10. Cancelado' },
  { id: 'em_disputa', label: '11. Em disputa' },
  { id: 'reembolsado', label: '12. Reembolsado' }
];

export const ADMIN_SUB_ROLES = [
  { id: 'superadmin', label: 'Superadministrador', desc: 'Acesso total a finanças, auditoria, equipa e aprovações' },
  { id: 'financeiro', label: 'Administrador financeiro', desc: 'Caixa, receitas, pagamentos a vendedores, despesas, saldos, reembolsos, créditos e relatórios' },
  { id: 'comercial', label: 'Gestor comercial', desc: 'Vendedores, lojas, produtos, serviços, categorias, taxas e subscrições' },
  { id: 'operacional', label: 'Gestor operacional', desc: 'Aprovações, pedidos, solicitações, fretes ao vivo e equipa' },
  { id: 'marketing', label: 'Marketing', desc: 'Campanhas, convites, métricas de aquisição e relatórios' },
  { id: 'suporte', label: 'Suporte', desc: 'Pedidos, solicitações, avaliações, utilizadores e reembolsos' }
];

const ROLE_TAB_ACCESS = {
  superadmin: '*',
  financeiro: ['overview', 'notificacoes', 'fin_caixa', 'fin_receitas', 'fin_vendedores', 'fin_taxas', 'fin_despesas', 'fin_saldos', 'fin_reembolsos', 'fin_creditos', 'fin_relatorios', 'compras', 'auditoria'],
  comercial: ['overview', 'notificacoes', 'aprovacoes', 'servicos', 'produtos', 'lojas', 'categorias', 'pedidos', 'pedidos_loja', 'utilizadores', 'fin_taxas', 'fin_vendedores', 'convites', 'feedbacks'],
  operacional: ['overview', 'notificacoes', 'aprovacoes', 'fretes', 'compras', 'solicitacoes', 'funcionarios', 'fin_reembolsos', 'feedbacks'],
  marketing: ['overview', 'notificacoes', 'marketing', 'convites', 'avaliacoes', 'feedbacks', 'fin_relatorios'],
  suporte: ['overview', 'notificacoes', 'compras', 'solicitacoes', 'fretes', 'utilizadores', 'avaliacoes', 'feedbacks', 'fin_reembolsos', 'fin_creditos']
};

export function canAccessAdminTab(subRole, tab) {
  const role = subRole || 'superadmin';
  const allowed = ROLE_TAB_ACCESS[role] || ROLE_TAB_ACCESS.superadmin;
  if (allowed === '*') return true;
  return allowed.includes(tab);
}

export const DEFAULT_FINANCE_SETTINGS = {
  comissao_vendedor_percent: 15,
  taxa_comprador_percent: 10,
  taxa_servico_mzn: 30,
  comissoes_categoria: {}, // { categoria_id_or_name: percent }
  taxa_promocional_vendedor_percent: '',
  taxa_promocional_comprador_percent: '',
  promo_inicio: '',
  promo_fim: '',
  isencoes_vendedores: [], // array of seller ids or emails
  campanha_nome: '',
  frete_pertence_entregador: true
};

function uid(prefix = 'FIN') {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function generateFinanceRef(prefix = 'REF') {
  const cleanPrefix = String(prefix || 'REF').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6) || 'REF';
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 5; i++) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${cleanPrefix}-${ymd}-${rand}`;
}

function readLocalStore() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_FIN_KEY) || '{}');
  } catch {
    return {};
  }
}

function pushLocalStore(bucket, item) {
  try {
    const store = readLocalStore();
    const list = Array.isArray(store[bucket]) ? store[bucket] : [];
    const idx = list.findIndex(x => String(x.id) === String(item.id));
    if (idx >= 0) list[idx] = item;
    else list.unshift(item);
    store[bucket] = list.slice(0, 400);
    localStorage.setItem(LOCAL_FIN_KEY, JSON.stringify(store));
  } catch { /* ignore */ }
}

function getLocalBucket(bucket) {
  const store = readLocalStore();
  return Array.isArray(store[bucket]) ? store[bucket] : [];
}

async function fetchEventsBucket(code, kindFilter = null, localBucket = null) {
  let remote = [];
  try {
    const { data, error } = await supabase
      .from('rastreio_eventos')
      .select('*')
      .eq('codigo_rastreio', code)
      .order('criado_em', { ascending: true });
    if (!error && Array.isArray(data)) remote = data;
  } catch { /* ignore */ }

  const itemsMap = new Map();
  remote.forEach(ev => {
    const meta = parseJsonSafe(ev.descricao, null);
    if (!meta || (kindFilter && meta._kind !== kindFilter)) return;
    const key = String(meta.id || ev.referencia_id || ev.id);
    itemsMap.set(key, { ...meta, id: key, criado_em: meta.criado_em || ev.criado_em });
  });

  if (localBucket) {
    getLocalBucket(localBucket).forEach(item => {
      const key = String(item.id);
      if (!itemsMap.has(key)) itemsMap.set(key, item);
    });
  }

  return Array.from(itemsMap.values()).sort((a, b) => new Date(b.criado_em || 0) - new Date(a.criado_em || 0));
}

function mergeById(tableRows = [], fallbackRows = []) {
  const map = new Map();
  (fallbackRows || []).forEach(item => {
    if (item && item.id !== undefined && item.id !== null) map.set(String(item.id), item);
  });
  (tableRows || []).forEach(item => {
    if (item && item.id !== undefined && item.id !== null) map.set(String(item.id), item);
  });
  return Array.from(map.values()).sort((a, b) => new Date(b.criado_em || 0) - new Date(a.criado_em || 0));
}

async function saveEventRecord({ code, kind, record, titulo, status = 'aprovado', actorId = null, localBucket = null }) {
  const full = { _kind: kind, ...record, criado_em: record.criado_em || new Date().toISOString() };
  if (localBucket) pushLocalStore(localBucket, full);
  await recordTrackingEvent({
    codigo_rastreio: code,
    tipo_referencia: 'compra',
    referencia_id: String(full.id || uid(kind)),
    status,
    titulo: titulo || kind,
    descricao: JSON.stringify(full),
    ator_id: actorId || null
  });
  return full;
}

// ===== 1. Period Filtering =====
export function filterByPeriod(items = [], dateField = 'criado_em', period = '30d', customStart = '', customEnd = '') {
  if (!period || period === 'tudo') return items;
  const now = new Date();
  let start = null;
  let end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (period === 'hoje') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  } else if (period === '7d') {
    start = new Date(now.getTime() - 7 * 86400000);
  } else if (period === '30d') {
    start = new Date(now.getTime() - 30 * 86400000);
  } else if (period === 'mes') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  } else if (period === 'ano') {
    start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
  } else if (period === 'custom') {
    start = customStart ? new Date(`${customStart}T00:00:00`) : null;
    end = customEnd ? new Date(`${customEnd}T23:59:59`) : end;
  }

  return (items || []).filter(item => {
    const raw = item?.[dateField] || item?.criado_em;
    if (!raw) return false;
    const t = new Date(raw).getTime();
    if (Number.isNaN(t)) return false;
    if (start && t < start.getTime()) return false;
    if (end && t > end.getTime()) return false;
    return true;
  });
}

// ===== 2. Finance Settings & Rate Snapshots =====
export async function getFinanceSettings() {
  const sysCfg = await getSystemConfig();
  const events = await fetchEventsBucket(CODE_CFG, 'finance_settings', 'settings');
  const latest = events[0] || {};
  return {
    ...DEFAULT_FINANCE_SETTINGS,
    taxa_comprador_percent: Number(sysCfg.taxa_plataforma_percent ?? DEFAULT_FINANCE_SETTINGS.taxa_comprador_percent),
    taxa_servico_mzn: Number(sysCfg.taxa_servico_mzn ?? DEFAULT_FINANCE_SETTINGS.taxa_servico_mzn),
    ...latest
  };
}

export async function saveFinanceSettings(nextSettings, actorId = null) {
  const merged = { ...DEFAULT_FINANCE_SETTINGS, ...nextSettings, id: 'active', criado_em: new Date().toISOString() };
  await saveSystemConfig({
    taxa_plataforma_percent: Number(merged.taxa_comprador_percent ?? 10),
    taxa_servico_mzn: Number(merged.taxa_servico_mzn ?? 30)
  });
  await saveEventRecord({
    code: CODE_CFG,
    kind: 'finance_settings',
    record: merged,
    titulo: `Taxas atualizadas (Vendedor ${merged.comissao_vendedor_percent}% / Comprador ${merged.taxa_comprador_percent}%)`,
    actorId,
    localBucket: 'settings'
  });
  return merged;
}

export function resolveEffectiveRates(settings, { vendedorId = null, vendedorEmail = '', categoriaNome = '', nowDate = new Date(), subtotal = null } = {}) {
  const cfg = { ...DEFAULT_FINANCE_SETTINGS, ...(settings || {}) };
  let buyerPct = Number(cfg.taxa_comprador_percent ?? 10);
  let sellerPct = Number(cfg.comissao_vendedor_percent ?? 15);
  let promoApplied = false;
  let exempt = false;
  let freeFreight = false;

  // Category commission override
  const catMap = cfg.comissoes_categoria || {};
  if (categoriaNome && catMap[categoriaNome] !== undefined && catMap[categoriaNome] !== '') {
    sellerPct = Number(catMap[categoriaNome]);
  }

  // Promotional date campaign override
  if (cfg.promo_inicio || cfg.promo_fim) {
    const t = new Date(nowDate).getTime();
    const s = cfg.promo_inicio ? new Date(`${cfg.promo_inicio}T00:00:00`).getTime() : -Infinity;
    const e = cfg.promo_fim ? new Date(`${cfg.promo_fim}T23:59:59`).getTime() : Infinity;
    if (t >= s && t <= e) {
      if (cfg.taxa_promocional_vendedor_percent !== '' && cfg.taxa_promocional_vendedor_percent !== null && cfg.taxa_promocional_vendedor_percent !== undefined) {
        sellerPct = Number(cfg.taxa_promocional_vendedor_percent);
        promoApplied = true;
      }
      if (cfg.taxa_promocional_comprador_percent !== '' && cfg.taxa_promocional_comprador_percent !== null && cfg.taxa_promocional_comprador_percent !== undefined) {
        buyerPct = Number(cfg.taxa_promocional_comprador_percent);
        promoApplied = true;
      }
    }
  }

  // Seller exemption check
  const exemptList = Array.isArray(cfg.isencoes_vendedores) ? cfg.isencoes_vendedores.map(String) : [];
  if ((vendedorId && exemptList.includes(String(vendedorId))) || (vendedorEmail && exemptList.includes(String(vendedorEmail).toLowerCase()))) {
    sellerPct = 0;
    exempt = true;
  }

  // Apply tiered client fee & free freight threshold based on subtotal
  if (subtotal !== null && subtotal !== undefined) {
    const tiered = resolveCartTieredFees(subtotal, buyerPct, 0);
    buyerPct = tiered.buyerFeePercent;
    freeFreight = tiered.freeFreight;
  }

  return {
    buyerFeePercent: Math.max(0, Number(buyerPct || 0)),
    sellerCommPercent: Math.max(0, Number(sellerPct || 0)),
    freeFreight,
    promoApplied,
    exempt
  };
}

export async function saveOrderRateSnapshot({
  codigo_rastreio,
  compra_id,
  buyerFeePercent,
  sellerCommPercent,
  productsSubtotal,
  buyerFeeValue,
  sellerCommValue,
  freteValue = 0,
  has_freight = null,
  free_freight = false,
  metodo_pagamento = 'numerario',
  estado_pagamento = 'pendente',
  campanha_codigo = '',
  actorId = null
}) {
  if (!codigo_rastreio) return null;
  const inferredHasFreight = has_freight !== null ? Boolean(has_freight) : (Number(freteValue) > 0 || Boolean(free_freight));
  const payload = {
    _kind: 'order_rate_snapshot',
    id: `SNAP-${codigo_rastreio}`,
    compra_id,
    codigo_rastreio,
    taxa_comprador_percent: Number(buyerFeePercent),
    comissao_vendedor_percent: Number(sellerCommPercent),
    products_subtotal: Number(productsSubtotal),
    buyer_fee_value: Number(buyerFeeValue),
    comissao_vendedor_valor: Number(sellerCommValue),
    frete_valor: Number(freteValue),
    has_freight: inferredHasFreight,
    free_freight: Boolean(free_freight),
    metodo_pagamento,
    estado_pagamento,
    campanha_codigo
  };
  pushLocalStore('order_snapshots', payload);
  await recordTrackingEvent({
    codigo_rastreio,
    tipo_referencia: 'compra',
    referencia_id: String(compra_id || codigo_rastreio),
    status: 'aprovado',
    titulo: `Taxas fixadas no pedido (Vendedor ${sellerCommPercent}% / Comprador ${buyerFeePercent}%)`,
    descricao: JSON.stringify(payload),
    ator_id: actorId
  });
  return payload;
}

export async function getOrderRateSnapshotsMap(codes = []) {
  const map = new Map();
  const cleanCodes = [...new Set((codes || []).filter(Boolean))];
  if (cleanCodes.length) {
    try {
      const { data, error } = await supabase
        .from('rastreio_eventos')
        .select('*')
        .in('codigo_rastreio', cleanCodes)
        .order('criado_em', { ascending: true });
      if (!error && Array.isArray(data)) {
        data.forEach(ev => {
          const meta = parseJsonSafe(ev.descricao, null);
          if (meta && meta._kind === 'order_rate_snapshot') {
            map.set(ev.codigo_rastreio, meta);
          }
        });
      }
    } catch { /* ignore */ }
  }
  getLocalBucket('order_snapshots').forEach(s => {
    if (s?.codigo_rastreio && !map.has(s.codigo_rastreio)) {
      map.set(s.codigo_rastreio, s);
    }
  });
  return map;
}

export function computeOrderFinancials(compra, settings, snapshotMap = new Map(), decisionMap = new Map()) {
  const code = compra.codigo_rastreio || `CMP-${compra.id}`;
  const status = getEffectiveOrderStatus(compra, decisionMap);
  const stLower = String(status || '').toLowerCase();
  const canceled = isCanceledStatus(stLower) || ['recusada', 'recusado'].includes(stLower);
  const refunded = stLower === 'reembolsado';
  const completed = ['entregue', 'recebido', 'concluida', 'concluido', 'aprovada', 'pagamento_confirmado'].includes(stLower);
  const pending = !canceled && !refunded && !completed;

  const snap = snapshotMap.get(code);
  const buyerPct = Number(
    compra.taxa_comprador_percent ??
    snap?.taxa_comprador_percent ??
    settings?.taxa_comprador_percent ??
    10
  );
  const sellerPct = Number(
    compra.comissao_vendedor_percent ??
    snap?.comissao_vendedor_percent ??
    settings?.comissao_vendedor_percent ??
    15
  );

  const freteVal = Number(compra.frete_valor || snap?.frete_valor || 0);
  const items = Array.isArray(compra.itens_compra) ? compra.itens_compra : [];
  const itemsSubtotal = items.reduce((s, i) => s + Number(i.preco || 0) * Number(i.quantidade || 1), 0);

  let productsSubtotal = itemsSubtotal > 0
    ? itemsSubtotal
    : Math.max(0, Number(compra.valor_total || 0) - Number(compra.taxa || 0) - freteVal);

  // If client kept updated order, respect updated total
  const dec = decisionMap.get(code);
  const keptUpdated = dec?.decision === 'mantido_atualizado' && dec.new_total !== undefined;
  if (keptUpdated) {
    const updatedTotal = Number(dec.new_total || 0);
    const updatedTaxa = Number(dec.new_taxa || 0);
    productsSubtotal = Math.max(0, updatedTotal - updatedTaxa - freteVal);
  }

  const tieredFallback = resolveCartTieredFees(productsSubtotal, buyerPct, 0);
  const buyerFeeValue = keptUpdated && dec.new_taxa !== undefined
    ? Number(dec.new_taxa)
    : (compra.taxa !== undefined && compra.taxa !== null
      ? Number(compra.taxa)
      : tieredFallback.buyerFee);

  // Seller commission is strictly sellerPct (default 15%) of that seller's product subtotal (excluding freight and buyer fee)
  const sellerCommValue = keptUpdated
    ? Number((productsSubtotal * (sellerPct / 100)).toFixed(2))
    : (compra.comissao_vendedor_valor !== undefined && compra.comissao_vendedor_valor !== null
      ? Number(compra.comissao_vendedor_valor)
      : (snap?.comissao_vendedor_valor !== undefined
        ? Number(snap.comissao_vendedor_valor)
        : Number((productsSubtotal * (sellerPct / 100)).toFixed(2))));

  const sellerNetValue = Math.max(0, Number((productsSubtotal - sellerCommValue).toFixed(2)));
  const dumbanengueRevenue = Number((buyerFeeValue + sellerCommValue).toFixed(2));
  const orderTotal = Number((productsSubtotal + buyerFeeValue + freteVal).toFixed(2));

  return {
    code,
    status,
    canceled,
    refunded,
    completed,
    pending,
    buyerPct,
    sellerPct,
    productsSubtotal,
    buyerFeeValue,
    sellerCommValue,
    sellerNetValue,
    dumbanengueRevenue,
    freteVal,
    orderTotal,
    metodo_pagamento: compra.metodo_pagamento || snap?.metodo_pagamento || 'numerario',
    estado_pagamento: compra.estado_pagamento || snap?.estado_pagamento || (completed ? 'pago' : 'pendente')
  };
}

// ===== 3. Livro de Caixa (Immutable: Estorno only, no hard delete) =====
export async function listCashbookEntries() {
  let tableRows = [];
  try {
    const { data, error } = await supabase.from('livro_caixa').select('*').order('criado_em', { ascending: false });
    if (!error && Array.isArray(data)) tableRows = data.map(x => ({ ...x, _source: 'table' }));
  } catch { /* fallback */ }
  const fallbackRows = await fetchEventsBucket(CODE_CAIXA, 'cashbook_entry', 'cashbook');
  return mergeById(tableRows, fallbackRows);
}

export async function addCashbookEntry({
  tipo,
  valor,
  descricao,
  metodo_pagamento = 'numerario',
  categoria = 'geral',
  referencia_pedido = '',
  estorna_id = null,
  admin_id = null,
  admin_nome = '',
  comprovativo_url = '',
  observacoes = ''
}) {
  const autoRef = String(referencia_pedido || '').trim() || generateFinanceRef('CX');
  const entry = {
    id: uid('CX'),
    tipo: ['entrada', 'saida', 'estorno'].includes(tipo) ? tipo : 'entrada',
    valor: Math.abs(Number(valor || 0)),
    descricao: String(descricao || '').trim(),
    metodo_pagamento,
    categoria,
    referencia_pedido: autoRef,
    estorna_id: estorna_id || null,
    admin_id,
    admin_nome,
    comprovativo_url: comprovativo_url || null,
    observacoes: observacoes || null,
    criado_em: new Date().toISOString()
  };

  try {
    const { data, error } = await supabase.from('livro_caixa').insert(entry).select().single();
    if (!error && data) return data;
  } catch { /* fallback */ }

  return await saveEventRecord({
    code: CODE_CAIXA,
    kind: 'cashbook_entry',
    record: entry,
    titulo: `${entry.tipo.toUpperCase()}: ${entry.descricao} (${formatMoney(entry.valor)})`,
    status: entry.tipo === 'estorno' ? 'recusada' : 'aprovado',
    actorId: admin_id,
    localBucket: 'cashbook'
  });
}

export async function reverseCashbookEntry(original, motivo, adminUser, adminNome = '') {
  if (!original) return null;
  const reverseTipo = original.tipo === 'saida' ? 'entrada' : 'saida';
  return await addCashbookEntry({
    tipo: 'estorno',
    valor: original.valor,
    descricao: `ESTORNO de ${original.id} (${reverseTipo}): ${original.descricao}`,
    metodo_pagamento: original.metodo_pagamento || 'numerario',
    categoria: original.categoria || 'estorno',
    referencia_pedido: original.referencia_pedido || original.id,
    estorna_id: original.id,
    admin_id: adminUser?.id || null,
    admin_nome: adminNome || adminUser?.email || 'Admin',
    observacoes: `Motivo estorno: ${motivo} | Movimento original: ${original.tipo} ${formatMoney(original.valor)}`,
  });
}

// ===== 4. Despesas Operacionais =====
export async function listExpenses() {
  let tableRows = [];
  try {
    const { data, error } = await supabase.from('despesas').select('*').order('criado_em', { ascending: false });
    if (!error && Array.isArray(data)) tableRows = data;
  } catch { /* fallback */ }
  const fallbackRows = await fetchEventsBucket(CODE_DESP, 'expense', 'expenses');
  return mergeById(tableRows, fallbackRows);
}

export async function addExpense({
  descricao,
  categoria,
  valor,
  data_despesa,
  responsavel_id = null,
  responsavel_nome = '',
  metodo_pagamento = 'numerario',
  comprovativo_url = '',
  observacoes = '',
  admin_id = null
}) {
  const item = {
    id: uid('DSP'),
    descricao: String(descricao || '').trim(),
    categoria: categoria || 'Outros custos',
    valor: Math.abs(Number(valor || 0)),
    data_despesa: data_despesa || new Date().toISOString().slice(0, 10),
    responsavel_id,
    responsavel_nome,
    metodo_pagamento,
    comprovativo_url: comprovativo_url || null,
    observacoes: observacoes || null,
    criado_em: new Date().toISOString()
  };

  let saved = null;
  try {
    const { data, error } = await supabase.from('despesas').insert(item).select().single();
    if (!error && data) saved = data;
  } catch { /* fallback */ }

  if (!saved) {
    saved = await saveEventRecord({
      code: CODE_DESP,
      kind: 'expense',
      record: item,
      titulo: `Despesa: ${item.descricao} (${formatMoney(item.valor)})`,
      actorId: admin_id || responsavel_id,
      localBucket: 'expenses'
    });
  }

  // Mirror automatically into immutable Cashbook
  await addCashbookEntry({
    tipo: 'saida',
    valor: item.valor,
    descricao: `Despesa [${item.categoria}]: ${item.descricao}`,
    metodo_pagamento,
    categoria: item.categoria,
    referencia_pedido: item.id,
    admin_id: admin_id || responsavel_id,
    admin_nome: responsavel_nome,
    comprovativo_url,
    observacoes
  });

  return saved;
}

// ===== 5. Pagamentos a Vendedores =====
export async function listSellerPayouts() {
  let tableRows = [];
  try {
    const { data, error } = await supabase.from('pagamentos_vendedores').select('*').order('criado_em', { ascending: false });
    if (!error && Array.isArray(data)) tableRows = data;
  } catch { /* fallback */ }
  const fallbackRows = await fetchEventsBucket(CODE_PAYOUT, 'seller_payout', 'payouts');
  return mergeById(tableRows, fallbackRows);
}

export async function createSellerPayout({
  vendedor_id,
  vendedor_nome,
  valor,
  metodo_pagamento = 'mpesa',
  comprovativo_url = '',
  referencia = '',
  confirmado_transferencia = false,
  observacoes = '',
  admin_id = null,
  admin_nome = ''
}) {
  const isPaid = Boolean(confirmado_transferencia);
  const autoRef = String(referencia || '').trim() || generateFinanceRef('PAY');
  const item = {
    id: uid('PAY'),
    vendedor_id,
    vendedor_nome: vendedor_nome || 'Vendedor',
    valor: Math.abs(Number(valor || 0)),
    metodo_pagamento,
    comprovativo_url: comprovativo_url || null,
    referencia: autoRef,
    status: isPaid ? 'pago' : 'pendente',
    confirmado_transferencia: isPaid,
    admin_id,
    observacoes: observacoes || null,
    criado_em: new Date().toISOString(),
    pago_em: isPaid ? new Date().toISOString() : null
  };

  try {
    const { data, error } = await supabase.from('pagamentos_vendedores').insert(item).select().single();
    if (!error && data) {
      if (isPaid) {
        await addCashbookEntry({
          tipo: 'saida',
          valor: item.valor,
          descricao: `Pagamento ao vendedor ${item.vendedor_nome}`,
          metodo_pagamento,
          categoria: 'pagamento_vendedor',
          referencia_pedido: item.id,
          admin_id,
          admin_nome,
          comprovativo_url,
          observacoes: `Ref: ${referencia}`
        });
      }
      return data;
    }
  } catch { /* fallback */ }

  await saveEventRecord({
    code: CODE_PAYOUT,
    kind: 'seller_payout',
    record: item,
    titulo: `Pagamento ${item.status}: ${item.vendedor_nome} (${formatMoney(item.valor)})`,
    status: isPaid ? 'aprovado' : 'pendente',
    actorId: admin_id,
    localBucket: 'payouts'
  });

  if (isPaid) {
    await addCashbookEntry({
      tipo: 'saida',
      valor: item.valor,
      descricao: `Pagamento ao vendedor ${item.vendedor_nome}`,
      metodo_pagamento,
      categoria: 'pagamento_vendedor',
      referencia_pedido: item.id,
      admin_id,
      admin_nome,
      comprovativo_url,
      observacoes: `Ref: ${referencia}`
    });
    if (vendedor_id) {
      await createNotification({
        user_id: vendedor_id,
        titulo: `Transferência Recebida (${formatMoney(item.valor)})`,
        mensagem: `O Admin confirmou o pagamento de ${formatMoney(item.valor)} via ${metodo_pagamento}.`,
        tipo: 'success',
        link: 'dashboard.html'
      });
    }
  }
  return item;
}

export async function confirmSellerPayout(payout, { comprovativo_url = '', referencia = '', admin_id = null, admin_nome = '' }) {
  const autoRef = String(referencia || payout.referencia || '').trim() || generateFinanceRef('PAY');
  const updated = {
    ...payout,
    status: 'pago',
    confirmado_transferencia: true,
    comprovativo_url: comprovativo_url || payout.comprovativo_url || null,
    referencia: autoRef,
    pago_em: new Date().toISOString()
  };

  try {
    await supabase.from('pagamentos_vendedores').update({
      status: 'pago',
      confirmado_transferencia: true,
      comprovativo_url: updated.comprovativo_url,
      referencia: updated.referencia,
      pago_em: updated.pago_em
    }).eq('id', payout.id);
  } catch { /* fallback */ }

  await saveEventRecord({
    code: CODE_PAYOUT,
    kind: 'seller_payout',
    record: updated,
    titulo: `Pagamento confirmado ao vendedor ${updated.vendedor_nome}`,
    status: 'aprovado',
    actorId: admin_id,
    localBucket: 'payouts'
  });

  await addCashbookEntry({
    tipo: 'saida',
    valor: updated.valor,
    descricao: `Pagamento confirmado ao vendedor ${updated.vendedor_nome}`,
    metodo_pagamento: updated.metodo_pagamento || 'mpesa',
    categoria: 'pagamento_vendedor',
    referencia_pedido: updated.id,
    admin_id,
    admin_nome,
    comprovativo_url: updated.comprovativo_url,
    observacoes: `Ref: ${updated.referencia || '—'}`
  });

  if (updated.vendedor_id) {
    await createNotification({
      user_id: updated.vendedor_id,
      titulo: `Pagamento Confirmado (${formatMoney(updated.valor)})`,
      mensagem: `Transferência confirmada pelo Admin (${updated.metodo_pagamento}).`,
      tipo: 'success',
      link: 'dashboard.html'
    });
  }
  return updated;
}

// ===== 6. Reembolsos e Cancelamentos =====
export async function listRefunds() {
  let tableRows = [];
  try {
    const { data, error } = await supabase.from('reembolsos').select('*').order('criado_em', { ascending: false });
    if (!error && Array.isArray(data)) tableRows = data;
  } catch { /* fallback */ }
  const fallbackRows = await fetchEventsBucket(CODE_REFUND, 'refund', 'refunds');
  return mergeById(tableRows, fallbackRows);
}

export async function createRefundRequest({
  pedido_codigo,
  compra_id = null,
  cliente_id = null,
  cliente_nome = '',
  valor,
  motivo,
  comprovativo_url = '',
  admin_id = null
}) {
  const item = {
    id: uid('RMD'),
    pedido_codigo: String(pedido_codigo || '').trim() || generateFinanceRef('RMD'),
    compra_id,
    cliente_id,
    cliente_nome: cliente_nome || 'Cliente',
    valor: Math.abs(Number(valor || 0)),
    motivo: String(motivo || '').trim(),
    status: 'solicitado',
    comprovativo_url: comprovativo_url || null,
    admin_id,
    criado_em: new Date().toISOString()
  };

  try {
    const { data, error } = await supabase.from('reembolsos').insert(item).select().single();
    if (!error && data) return data;
  } catch { /* fallback */ }

  return await saveEventRecord({
    code: CODE_REFUND,
    kind: 'refund',
    record: item,
    titulo: `Reembolso solicitado: ${item.pedido_codigo} (${formatMoney(item.valor)})`,
    status: 'pendente',
    actorId: admin_id,
    localBucket: 'refunds'
  });
}

export async function resolveRefund(refund, decision, { comprovativo_url = '', motivo = '', admin_id = null, admin_nome = '' }) {
  const finalStatus = decision === 'rejeitado' ? 'rejeitado' : (decision === 'pago' ? 'pago' : 'aprovado');
  const updated = {
    ...refund,
    status: finalStatus,
    comprovativo_url: comprovativo_url || refund.comprovativo_url || null,
    motivo: motivo || refund.motivo,
    admin_id,
    resolvido_em: new Date().toISOString()
  };

  try {
    await supabase.from('reembolsos').update({
      status: finalStatus,
      comprovativo_url: updated.comprovativo_url,
      resolvido_em: updated.resolvido_em
    }).eq('id', refund.id);
  } catch { /* fallback */ }

  await saveEventRecord({
    code: CODE_REFUND,
    kind: 'refund',
    record: updated,
    titulo: `Reembolso ${finalStatus}: ${updated.pedido_codigo} (${formatMoney(updated.valor)})`,
    status: finalStatus === 'rejeitado' ? 'recusada' : 'aprovado',
    actorId: admin_id,
    localBucket: 'refunds'
  });

  if ((finalStatus === 'pago' || finalStatus === 'aprovado') && updated.compra_id) {
    await safeUpdate('compras', updated.compra_id, { status: 'reembolsado', status_rastreio: 'reembolsado' }, [
      { status: 'reembolsado' },
      { status: 'cancelado' }
    ]);
    if (updated.pedido_codigo) {
      await recordTrackingEvent({
        codigo_rastreio: updated.pedido_codigo,
        tipo_referencia: 'compra',
        referencia_id: String(updated.compra_id),
        status: 'recusada',
        titulo: `Pedido reembolsado (${formatMoney(updated.valor)})`,
        descricao: updated.motivo,
        ator_id: admin_id
      });
    }
  }

  if (finalStatus === 'pago') {
    await addCashbookEntry({
      tipo: 'saida',
      valor: updated.valor,
      descricao: `Reembolso ao cliente ${updated.cliente_nome} (${updated.pedido_codigo})`,
      metodo_pagamento: 'numerario',
      categoria: 'reembolso',
      referencia_pedido: updated.pedido_codigo,
      admin_id,
      admin_nome,
      comprovativo_url: updated.comprovativo_url,
      observacoes: updated.motivo
    });
  }

  if (updated.cliente_id) {
    await createNotification({
      user_id: updated.cliente_id,
      titulo: `Reembolso ${finalStatus} (${updated.pedido_codigo})`,
      mensagem: `Valor: ${formatMoney(updated.valor)}. ${updated.motivo}`,
      tipo: finalStatus === 'rejeitado' ? 'danger' : 'success',
      link: `rastreio.html?codigo=${updated.pedido_codigo}`
    });
  }

  return updated;
}

// ===== 7. Créditos Internos =====
export async function listCreditMovements() {
  let tableRows = [];
  try {
    const { data, error } = await supabase.from('creditos_internos').select('*').order('criado_em', { ascending: false });
    if (!error && Array.isArray(data)) tableRows = data;
  } catch { /* fallback */ }
  const fallbackRows = await fetchEventsBucket(CODE_CRED, 'internal_credit', 'credits');
  return mergeById(tableRows, fallbackRows);
}

export async function getBlockedCreditUsers() {
  const events = await fetchEventsBucket(CODE_CRED, 'credit_lock', 'credit_locks');
  const map = new Map();
  // oldest to newest
  [...events].reverse().forEach(e => {
    if (e.user_id) map.set(String(e.user_id), Boolean(e.bloqueado));
  });
  return map;
}

export async function toggleUserCreditBlock(userId, bloqueado, motivo, adminUser) {
  return await saveEventRecord({
    code: CODE_CRED,
    kind: 'credit_lock',
    record: {
      id: `CLK-${userId}-${Date.now()}`,
      user_id: userId,
      bloqueado: Boolean(bloqueado),
      motivo,
      admin_id: adminUser?.id || null
    },
    titulo: `Créditos ${bloqueado ? 'BLOQUEADOS' : 'DESBLOQUEADOS'} para utilizador`,
    actorId: adminUser?.id || null,
    localBucket: 'credit_locks'
  });
}

export async function addCreditMovement({
  user_id,
  user_nome = '',
  tipo,
  valor,
  referencia,
  motivo,
  estorna_id = null,
  admin_id = null
}) {
  if (!String(motivo || '').trim()) {
    throw new Error('O motivo é obrigatório para movimentar créditos internos.');
  }
  const autoRef = String(referencia || '').trim() || generateFinanceRef('CRD');
  const blockedMap = await getBlockedCreditUsers();
  if (blockedMap.get(String(user_id)) && tipo !== 'estorno') {
    throw new Error('As movimentações de créditos deste utilizador estão bloqueadas.');
  }

  const item = {
    id: uid('CRD'),
    user_id,
    user_nome,
    tipo, // 'credito' | 'debito' | 'estorno' | 'indicacao' | 'resgate'
    valor: Math.abs(Number(valor || 0)),
    referencia: autoRef,
    motivo: String(motivo).trim(),
    estorna_id: estorna_id || null,
    admin_id,
    criado_em: new Date().toISOString()
  };

  try {
    const { data, error } = await supabase.from('creditos_internos').insert(item).select().single();
    if (!error && data) return data;
  } catch { /* fallback */ }

  await saveEventRecord({
    code: CODE_CRED,
    kind: 'internal_credit',
    record: item,
    titulo: `Crédito [${tipo}]: ${user_nome} (${formatMoney(item.valor)})`,
    actorId: admin_id,
    localBucket: 'credits'
  });

  if (user_id) {
    await createNotification({
      user_id,
      titulo: `Créditos Internos (${tipo === 'debito' || tipo === 'resgate' ? '-' : '+'}${formatMoney(item.valor)})`,
      mensagem: `Ref: ${item.referencia} · Motivo: ${item.motivo}`,
      tipo: 'info',
      link: 'dashboard.html'
    });
  }
  return item;
}

export function computeCreditSummary(movements = [], profiles = []) {
  const balances = new Map();
  let totalIssued = 0;
  let totalUsed = 0;
  let totalReferral = 0;
  let totalRedeemed = 0;
  let totalReversed = 0;

  // chronological
  const sorted = [...(movements || [])].sort((a, b) => new Date(a.criado_em || 0) - new Date(b.criado_em || 0));
  const byId = new Map(sorted.map(m => [String(m.id), m]));

  sorted.forEach(m => {
    const uidKey = String(m.user_id || '');
    const cur = balances.get(uidKey) || 0;
    const val = Number(m.valor || 0);
    if (m.tipo === 'credito' || m.tipo === 'indicacao') {
      balances.set(uidKey, cur + val);
      totalIssued += val;
      if (m.tipo === 'indicacao') totalReferral += val;
    } else if (m.tipo === 'debito' || m.tipo === 'resgate') {
      balances.set(uidKey, Math.max(0, cur - val));
      totalUsed += val;
      if (m.tipo === 'resgate') totalRedeemed += val;
    } else if (m.tipo === 'estorno') {
      const orig = m.estorna_id ? byId.get(String(m.estorna_id)) : null;
      if (orig && (orig.tipo === 'debito' || orig.tipo === 'resgate')) {
        balances.set(uidKey, cur + val);
      } else {
        balances.set(uidKey, Math.max(0, cur - val));
      }
      totalReversed += val;
    }
  });

  const totalCirculating = Array.from(balances.values()).reduce((s, v) => s + v, 0);
  const profileMap = new Map((profiles || []).map(p => [String(p.id), p]));
  const userBalances = Array.from(balances.entries()).map(([user_id, saldo]) => ({
    user_id,
    saldo,
    profile: profileMap.get(user_id) || null
  })).sort((a, b) => b.saldo - a.saldo);

  return {
    balances,
    userBalances,
    totalCirculating,
    totalIssued,
    totalUsed,
    totalReferral,
    totalRedeemed,
    totalReversed
  };
}

// ===== 8. Equipa & Colaboradores Meta =====
export async function listStaffEnterpriseMeta() {
  const list = await fetchEventsBucket(CODE_STAFF_META, 'staff_meta', 'staff_meta');
  const map = new Map();
  list.forEach(item => {
    if (item.user_id && !map.has(String(item.user_id))) {
      map.set(String(item.user_id), item);
    }
  });
  return map;
}

export async function saveStaffEnterpriseMeta(userId, data, adminUser) {
  const item = {
    id: `STFM-${userId}`,
    user_id: String(userId),
    cargo: data.cargo || 'Operador',
    departamento: data.departamento || 'Operações',
    responsabilidades: data.responsabilidades || '',
    meta_descricao: data.meta_descricao || '',
    meta_valor: Number(data.meta_valor || 0),
    tarefas: data.tarefas || '',
    desempenho_nota: data.desempenho_nota || '',
    acordo_texto: data.acordo_texto || '',
    atualizado_por: adminUser?.id || null
  };
  return await saveEventRecord({
    code: CODE_STAFF_META,
    kind: 'staff_meta',
    record: item,
    titulo: `Equipa atualizada: ${item.cargo} (${item.departamento})`,
    actorId: adminUser?.id || null,
    localBucket: 'staff_meta'
  });
}

// ===== 9. Marketing, Campanhas & Visitas =====
export async function listMarketingCampaigns() {
  let tableRows = [];
  try {
    const { data, error } = await supabase.from('campanhas_marketing').select('*').order('criado_em', { ascending: false });
    if (!error && Array.isArray(data)) tableRows = data;
  } catch { /* fallback */ }
  const fallbackRows = await fetchEventsBucket(CODE_MKT, 'campaign', 'campaigns');
  return mergeById(tableRows, fallbackRows);
}

export async function saveMarketingCampaign(campaign, adminUser) {
  const item = {
    id: campaign.id || uid('MKT'),
    nome: String(campaign.nome || '').trim(),
    codigo: String(campaign.codigo || '').trim().toUpperCase() || generateFinanceRef('MKT'),
    canal: campaign.canal || 'Redes Sociais',
    custo: Number(campaign.custo || 0),
    desconto_percent: Number(campaign.desconto_percent || 0),
    data_inicio: campaign.data_inicio || new Date().toISOString().slice(0, 10),
    data_fim: campaign.data_fim || '',
    ativa: campaign.ativa !== false,
    criado_em: campaign.criado_em || new Date().toISOString()
  };

  try {
    const { data, error } = await supabase.from('campanhas_marketing').upsert(item).select().single();
    if (!error && data) return data;
  } catch { /* fallback */ }

  return await saveEventRecord({
    code: CODE_MKT,
    kind: 'campaign',
    record: item,
    titulo: `Campanha: ${item.nome} (${item.codigo})`,
    actorId: adminUser?.id || null,
    localBucket: 'campaigns'
  });
}

export async function trackSiteVisit() {
  try {
    const key = 'dumbanengue_visit_session_v1';
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    const visit = {
      id: uid('VST'),
      page: location.pathname || '/',
      criado_em: new Date().toISOString()
    };
    pushLocalStore('visits', visit);
    await recordTrackingEvent({
      codigo_rastreio: CODE_VISITS,
      tipo_referencia: 'compra',
      referencia_id: visit.id,
      status: 'aprovado',
      titulo: 'Visita marketplace',
      descricao: JSON.stringify({ _kind: 'site_visit', ...visit })
    });
  } catch { /* ignore */ }
}

export async function getSiteVisits() {
  return await fetchEventsBucket(CODE_VISITS, 'site_visit', 'visits');
}

// ===== 10. Sub-Roles & Rich Security Audit =====
export async function getAdminSubRolesMap() {
  const events = await fetchEventsBucket(CODE_ROLES, 'admin_subrole', 'admin_subroles');
  const map = new Map();
  events.forEach(e => {
    if (e.user_id && !map.has(String(e.user_id))) {
      map.set(String(e.user_id), e.sub_role || 'superadmin');
    }
  });
  return map;
}

export async function setAdminSubRole(targetUserId, subRole, adminUser) {
  const item = {
    id: `SRL-${targetUserId}`,
    user_id: String(targetUserId),
    sub_role: subRole,
    atualizado_por: adminUser?.id || null
  };
  await safeQuery(supabase.from('profiles').update({ sub_role_admin: subRole }).eq('id', targetUserId));
  return await saveEventRecord({
    code: CODE_ROLES,
    kind: 'admin_subrole',
    record: item,
    titulo: `Sub-função admin alterada para ${subRole}`,
    actorId: adminUser?.id || null,
    localBucket: 'admin_subroles'
  });
}

export async function recordRichAudit({
  admin_id,
  admin_nome,
  sub_role = 'superadmin',
  acao,
  entidade = '',
  valor_anterior = '',
  valor_novo = '',
  motivo = ''
}) {
  const tech = typeof navigator !== 'undefined'
    ? `${navigator.platform || ''} | ${navigator.userAgent?.slice(0, 120) || ''}`
    : 'server';

  const entry = {
    id: uid('AUD'),
    admin_id: admin_id || null,
    admin_nome: admin_nome || 'Admin',
    sub_role,
    acao: String(acao || ''),
    entidade: String(entidade || ''),
    valor_anterior: String(valor_anterior ?? ''),
    valor_novo: String(valor_novo ?? ''),
    motivo: String(motivo || ''),
    info_tecnica: tech,
    criado_em: new Date().toISOString()
  };

  try {
    await supabase.from('auditoria_admin').insert(entry);
  } catch { /* fallback */ }

  await saveEventRecord({
    code: CODE_AUDIT,
    kind: 'audit_entry',
    record: entry,
    titulo: `[${entry.sub_role}] ${entry.acao}`,
    actorId: admin_id,
    localBucket: 'audit'
  });

  return entry;
}

export async function listRichAudit() {
  let tableRows = [];
  try {
    const { data, error } = await supabase.from('auditoria_admin').select('*').order('criado_em', { ascending: false }).limit(150);
    if (!error && Array.isArray(data)) tableRows = data;
  } catch { /* fallback */ }
  const fallbackRows = await fetchEventsBucket(CODE_AUDIT, 'audit_entry', 'audit');
  return mergeById(tableRows, fallbackRows);
}

// ===== 11. Master Financial Aggregator (Period-Aware) =====
export function buildEnterpriseMetrics({
  compras = [],
  sols = [],
  fretes = [],
  profiles = [],
  cashbook = [],
  expenses = [],
  payouts = [],
  refunds = [],
  credits = [],
  settings = DEFAULT_FINANCE_SETTINGS,
  snapshotMap = new Map(),
  decisionMap = new Map(),
  period = '30d',
  customStart = '',
  customEnd = ''
}) {
  const pCompras = filterByPeriod(compras, 'criado_em', period, customStart, customEnd);
  const pSols = filterByPeriod(sols, 'criado_em', period, customStart, customEnd);
  const pFretes = filterByPeriod(fretes, 'criado_em', period, customStart, customEnd);
  const pCash = filterByPeriod(cashbook, 'criado_em', period, customStart, customEnd);
  const pExpenses = filterByPeriod(expenses, 'data_despesa', period, customStart, customEnd);
  const pPayouts = filterByPeriod(payouts, 'criado_em', period, customStart, customEnd);
  const pRefunds = filterByPeriod(refunds, 'criado_em', period, customStart, customEnd);

  // Compute financials per purchase
  const orderFinList = pCompras.map(c => ({ compra: c, fin: computeOrderFinancials(c, settings, snapshotMap, decisionMap) }));
  const allOrderFinList = compras.map(c => ({ compra: c, fin: computeOrderFinancials(c, settings, snapshotMap, decisionMap) }));

  // Volume de vendas = valor total dos produtos vendidos (excluding canceled & refunded!)
  let volumeVendas = 0;
  let comissoesVendedores = 0;
  let taxasCompradores = 0;
  let valoresVendedoresPeriodo = 0;
  let pedidosPendentes = 0;
  let pedidosConcluidos = 0;
  let valoresACobrarClientes = 0;

  orderFinList.forEach(({ fin }) => {
    if (fin.canceled || fin.refunded) return;
    volumeVendas += fin.productsSubtotal;
    comissoesVendedores += fin.sellerCommValue;
    taxasCompradores += fin.buyerFeeValue;
    valoresVendedoresPeriodo += fin.sellerNetValue;
    if (fin.completed) pedidosConcluidos++;
    else pedidosPendentes++;
    if (fin.estado_pagamento !== 'pago' && !fin.completed) {
      valoresACobrarClientes += fin.orderTotal;
    }
  });

  // Service platform fees
  let taxasServicos = 0;
  const serviceFeeUnit = Number(settings.taxa_servico_mzn ?? 30);
  pSols.forEach(s => {
    const st = String(s.status || '').toLowerCase();
    if (!isCanceledStatus(st) && !['recusada', 'recusado'].includes(st)) {
      taxasServicos += serviceFeeUnit;
      if (st === 'concluida') pedidosConcluidos++;
      else pedidosPendentes++;
    }
  });

  // Freight totals (separated from Dumbanengue revenue)
  let totalFretesEntregadores = 0;
  pFretes.forEach(f => {
    if (!isCanceledStatus(f.status)) {
      totalFretesEntregadores += Number(f.valor_frete || 0);
    }
  });

  // Manual cashbook revenues (e.g., publicidade/destaque, outros)
  let receitaPublicidade = 0;
  let receitaOutrosServicos = 0;
  let manualEntradas = 0;
  let manualSaidas = 0;
  pCash.forEach(cx => {
    const val = Number(cx.valor || 0);
    if (cx.tipo === 'entrada') {
      manualEntradas += val;
      if (cx.categoria === 'publicidade') receitaPublicidade += val;
      if (cx.categoria === 'servicos_futuros') receitaOutrosServicos += val;
    } else if (cx.tipo === 'saida') {
      manualSaidas += val;
    }
  });

  const receitaDumbanengue = Number((comissoesVendedores + taxasCompradores + taxasServicos + receitaPublicidade + receitaOutrosServicos).toFixed(2));
  const totalDespesas = pExpenses.reduce((s, e) => s + Number(e.valor || 0), 0);
  const lucroLiquido = Number((receitaDumbanengue - totalDespesas).toFixed(2));

  // Refund totals
  const totalReembolsos = pRefunds
    .filter(r => ['aprovado', 'pago'].includes(String(r.status || '').toLowerCase()))
    .reduce((s, r) => s + Number(r.valor || 0), 0);
  const reembolsosReservados = refunds
    .filter(r => String(r.status || '').toLowerCase() === 'solicitado')
    .reduce((s, r) => s + Number(r.valor || 0), 0);

  // Per-seller all-time statement so seller payable balances are never understated
  const sellerMap = new Map();
  allOrderFinList.forEach(({ compra, fin }) => {
    const vid = compra.vendedor_id;
    if (!vid || fin.canceled || fin.refunded) return;
    if (!sellerMap.has(vid)) {
      const prof = (profiles || []).find(p => String(p.id) === String(vid));
      sellerMap.set(vid, {
        vendedor_id: vid,
        nome: prof?.nome || compra.vendedor?.nome || 'Vendedor',
        email: prof?.email || compra.vendedor?.email || '',
        totalVendido: 0,
        vendasConcluidas: 0,
        comissoesCobradas: 0,
        totalLiquidoVendedor: 0,
        totalTransferido: 0,
        totalPendente: 0,
        historicoPagamentos: []
      });
    }
    const row = sellerMap.get(vid);
    row.totalVendido += fin.productsSubtotal;
    row.comissoesCobradas += fin.sellerCommValue;
    row.totalLiquidoVendedor += fin.sellerNetValue;
    if (fin.completed) row.vendasConcluidas += fin.productsSubtotal;
  });

  (payouts || []).forEach(p => {
    if (!p.vendedor_id) return;
    if (!sellerMap.has(p.vendedor_id)) {
      const prof = (profiles || []).find(x => String(x.id) === String(p.vendedor_id));
      sellerMap.set(p.vendedor_id, {
        vendedor_id: p.vendedor_id,
        nome: p.vendedor_nome || prof?.nome || 'Vendedor',
        email: prof?.email || '',
        totalVendido: 0,
        vendasConcluidas: 0,
        comissoesCobradas: 0,
        totalLiquidoVendedor: 0,
        totalTransferido: 0,
        totalPendente: 0,
        historicoPagamentos: []
      });
    }
    const row = sellerMap.get(p.vendedor_id);
    row.historicoPagamentos.push(p);
    if (p.status === 'pago' && p.confirmado_transferencia) {
      row.totalTransferido += Number(p.valor || 0);
    }
  });

  sellerMap.forEach(row => {
    row.totalPendente = Math.max(0, Number((row.totalLiquidoVendedor - row.totalTransferido).toFixed(2)));
  });

  const sellerStatements = Array.from(sellerMap.values()).sort((a, b) => b.totalPendente - a.totalPendente);
  const valoresDevidosVendedoresTotal = sellerStatements.reduce((s, r) => s + r.totalPendente, 0);

  // Separated Balances (5 types of money — never mixed!)
  const totalAllExpenses = (expenses || []).reduce((s, e) => s + Number(e.valor || 0), 0);
  const totalAllRefundsPaid = (refunds || []).filter(r => r.status === 'pago').reduce((s, r) => s + Number(r.valor || 0), 0);
  const totalAllDumbanengueRev = allOrderFinList
    .filter(({ fin }) => !fin.canceled && !fin.refunded)
    .reduce((s, { fin }) => s + fin.dumbanengueRevenue, 0) + manualEntradas;
  const saldoDisponivelEmpresa = Number((totalAllDumbanengueRev - totalAllExpenses - totalAllRefundsPaid - reembolsosReservados).toFixed(2));

  const creditSummary = computeCreditSummary(credits, profiles);

  return {
    volumeVendas,
    receitaDumbanengue,
    comissoesVendedores,
    taxasCompradores,
    taxasServicos,
    receitaPublicidade,
    receitaOutrosServicos,
    totalFretesEntregadores,
    totalDespesas,
    lucroLiquido,
    valoresVendedoresPeriodo,
    valoresDevidosVendedoresTotal,
    pedidosPendentes,
    pedidosConcluidos,
    totalReembolsos,
    reembolsosReservados,
    valoresACobrarClientes,
    saldoDisponivelEmpresa,
    creditSummary,
    sellerStatements,
    orderFinList,
    pCash,
    pExpenses,
    pPayouts,
    pRefunds,
    manualEntradas,
    manualSaidas
  };
}

// ===== 12. Exports: CSV, Excel (.xls), PDF (Printable Report) =====
function downloadBlob(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportRowsToCsv(filename, headers = [], rows = []) {
  const csvEscape = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.map(csvEscape).join(',')];
  rows.forEach(r => lines.push(r.map(csvEscape).join(',')));
  downloadBlob(filename.endsWith('.csv') ? filename : `${filename}.csv`, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8;');
}

export function exportRowsToExcel(filename, title, headers = [], rows = []) {
  const th = headers.map(h => `<th style="background:#0f172a;color:#fff;padding:6px 10px;border:1px solid #cbd5e1;">${escapeHtml(h)}</th>`).join('');
  const trs = rows.map(r => `<tr>${r.map(c => `<td style="padding:6px 10px;border:1px solid #cbd5e1;">${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="UTF-8"></head>
      <body>
        <h3>${escapeHtml(title)}</h3>
        <p>Gerado em: ${escapeHtml(formatDate(new Date().toISOString()))}</p>
        <table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table>
      </body>
    </html>`;
  downloadBlob(filename.endsWith('.xls') ? filename : `${filename}.xls`, '\uFEFF' + html, 'application/vnd.ms-excel;charset=utf-8;');
}

export function exportReportToPdf(title, subtitle, headers = [], rows = []) {
  const th = headers.map(h => `<th>${escapeHtml(h)}</th>`).join('');
  const trs = rows.map(r => `<tr>${r.map(c => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  const html = `<!DOCTYPE html><html lang="pt"><head><meta charset="UTF-8"><title>${escapeHtml(title)}</title>
    <style>
      body{font-family:system-ui,-apple-system,sans-serif;padding:28px;color:#0f172a;}
      h1{font-size:20px;margin:0 0 4px;} .sub{color:#475569;font-size:12px;margin-bottom:18px;}
      table{width:100%;border-collapse:collapse;font-size:12px;}
      th,td{border:1px solid #cbd5e1;padding:7px 9px;text-align:left;}
      th{background:#0f172a;color:#fff;}
      tr:nth-child(even) td{background:#f8fafc;}
      @media print{button{display:none;}}
    </style>
  </head><body>
    <button onclick="window.print()" style="margin-bottom:14px;padding:6px 14px;">Imprimir / Guardar PDF</button>
    <h1>Dumbanengue-mz — ${escapeHtml(title)}</h1>
    <div class="sub">${escapeHtml(subtitle)} · Emitido em ${escapeHtml(formatDate(new Date().toISOString()))}</div>
    <table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table>
    <script>setTimeout(()=>window.print(), 250);</script>
  </body></html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  iframe.contentDocument.open();
  iframe.contentDocument.write(html);
  iframe.contentDocument.close();
  setTimeout(() => iframe.remove(), 60000);
}
