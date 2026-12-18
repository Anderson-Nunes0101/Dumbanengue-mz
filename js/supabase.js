import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export const SUPABASE_URL = 'https://xmvxyxikwspkbzpstdrl.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_S2X6DJBBgFsnWDBCzelxbg_n5loN3az';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export function createIsolatedSupabaseClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}

export const WHATSAPP_ADMIN = '258841905479';
export const PRECO_SUBSCRICAO = '75mt / mês';

export const ASSETS = {
  hero: 'src/assets/images/hero_marketplace_mz_1797281960617.jpg',
  storeBanner: 'src/assets/images/store_banner_default_1797281960869.jpg',
  productFallback: 'src/assets/images/fallback_product_cover_1797281958934.jpg',
  serviceFallback: 'src/assets/images/fallback_service_cover_1797281959214.jpg'
};

export const MAPUTO_CENTER = { lat: -25.9692, lng: 32.5732 };
export const BENFICA_ORIGIN = {
  lat: -25.88795,
  lng: 32.5653,
  endereco: 'Benfica — George Dimitrov, Maputo'
};
export const FREIGHT_RATE_PER_KM = 15;
export const FREIGHT_MIN_PRICE = 75;

export const DEFAULT_SYSTEM_CONFIG = {
  taxa_plataforma_percent: 10,
  taxa_servico_mzn: 30,
  preco_subscricao_mzn: 75,
  preco_loja_mzn: 100,
  auto_aprovar_pedidos: false,
  auto_expirar_subscricoes: true,
  frete_moto_base: 75,
  frete_moto_km: 15,
  frete_txopela_base: 75,
  frete_txopela_km: 15,
  frete_carrinha_base: 75,
  frete_carrinha_km: 15
};

const LOCAL_TRACKING_KEY = 'dumbanengue_tracking_cache_v1';
const LOCAL_CONFIG_KEY = 'dumbanengue_config_cache_v1';
const LOCAL_NOTIF_KEY = 'dumbanengue_notif_cache_v1';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeHref(url) {
  const raw = String(url || '').trim();
  if (!raw || raw.startsWith('//')) return '#';
  if (/^[a-zA-Z0-9_./?=&%-]+$/.test(raw)) return raw;
  try {
    const parsed = new URL(raw, 'https://localhost');
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return raw;
    }
  } catch { /* fallback */ }
  return '#';
}

export function formatMoney(value) {
  return `${Number(value || 0).toLocaleString('pt-AO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  })} mzn`;
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('pt-AO', { dateStyle: 'short', timeStyle: 'short' });
}

export function generateTrackingCode(prefix = 'DMB') {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 6; i++) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${rand}`;
}

export function announceText(text) {
  if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const synth = window.speechSynthesis;

  const speakNow = () => {
    const voices = synth.getVoices() || [];
    let voice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('pt') && /female|woman|feminine/i.test(v.name));
    if (!voice) voice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('pt'));
    if (!voice) voice = voices[0] || null;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice?.lang || 'pt-PT';
    if (voice) utterance.voice = voice;
    utterance.rate = 0.85;
    utterance.pitch = 0.96;
    utterance.volume = 0.75;

    synth.cancel();
    synth.speak(utterance);
  };

  const voices = synth.getVoices();
  if (!voices || voices.length === 0) {
    synth.onvoiceschanged = () => speakNow();
  } else {
    speakNow();
  }
}

export function buildAppUrl(relativePath = '') {
  try {
    const base = `${location.origin}${location.pathname.replace(/\/[^/]*$/, '/')}`;
    return `${base}${String(relativePath || '').replace(/^\//, '')}`;
  } catch {
    return relativePath;
  }
}

export function buildWhatsAppAdminUrl(message) {
  return `https://wa.me/${WHATSAPP_ADMIN}?text=${encodeURIComponent(String(message || ''))}`;
}

export function openAdminWhatsApp(message, { autoOpen = true } = {}) {
  const url = buildWhatsAppAdminUrl(message);
  if (autoOpen && typeof document !== 'undefined') {
    try {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch { /* fallback to clickable toast link */ }
  }
  return url;
}

export function showToast(message, type = 'success', speak = false, action = null) {
  let stack = document.getElementById('globalToastStack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'globalToastStack';
    stack.className = 'toast-stack';
    document.body.appendChild(stack);
  }

  const icons = {
    success: 'bi-check-circle-fill',
    danger: 'bi-exclamation-triangle-fill',
    warning: 'bi-exclamation-circle-fill',
    info: 'bi-info-circle-fill'
  };

  const actionHtml = action?.href
    ? `<div class="mt-2"><a href="${escapeHtml(action.href)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-success"><i class="bi bi-whatsapp me-1"></i>${escapeHtml(action.label || 'Abrir WhatsApp')}</a></div>`
    : '';

  const toast = document.createElement('div');
  toast.className = `toast-modern toast-${type}`;
  toast.innerHTML = `
    <i class="bi ${icons[type] || icons.info} fs-5"></i>
    <div class="flex-grow-1">
      <div>${escapeHtml(message)}</div>
      ${actionHtml}
    </div>
    <button type="button" class="btn-close btn-close-sm ms-2" aria-label="Fechar"></button>
  `;
  toast.querySelector('.btn-close').onclick = () => toast.remove();
  stack.appendChild(toast);

  if (speak) {
    try { announceText(String(message)); } catch { /* ignore */ }
  }

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-6px)';
    setTimeout(() => toast.remove(), 220);
  }, action?.href ? 8500 : 3800);
}

// Resilient query wrapper for Supabase PromiseLike builders (which do not implement .catch())
export async function safeQuery(queryBuilder, fallback = { data: null, count: 0, error: null }) {
  try {
    const res = await queryBuilder;
    if (res?.error) {
      return { ...fallback, error: res.error };
    }
    return res || fallback;
  } catch (err) {
    return { ...fallback, error: err };
  }
}

// Resilient insert: tries full extended schema first, falls back cleanly if SQL migration not yet run
export async function safeInsert(table, primaryPayload, fallbackPayload) {
  try {
    const res = await supabase.from(table).insert(primaryPayload).select().single();
    if (!res.error) return res;
    const msg = String(res.error.message || '').toLowerCase();
    if (fallbackPayload && (msg.includes('column') || msg.includes('schema cache') || res.error.code === 'PGRST204' || res.error.code === '42703')) {
      return await supabase.from(table).insert(fallbackPayload).select().single();
    }
    return res;
  } catch (err) {
    if (fallbackPayload) {
      try {
        return await supabase.from(table).insert(fallbackPayload).select().single();
      } catch (e2) {
        return { data: null, error: e2 };
      }
    }
    return { data: null, error: err };
  }
}

export async function safeUpdate(table, id, primaryPayload, fallbackPayloads) {
  const candidates = [primaryPayload];
  if (Array.isArray(fallbackPayloads)) {
    candidates.push(...fallbackPayloads.filter(Boolean));
  } else if (fallbackPayloads) {
    candidates.push(fallbackPayloads);
  }

  let lastError = null;
  for (const payload of candidates) {
    try {
      const res = await supabase.from(table).update(payload).eq('id', id).select();
      if (!res.error) {
        if (Array.isArray(res.data) && res.data.length === 0) {
          return {
            data: [],
            error: {
              code: 'RLS_ZERO_ROWS',
              message: `Sem permissão para atualizar "${table}" (RLS bloqueou ou registo inexistente). Execute supabase_migration.sql no Supabase.`
            }
          };
        }
        return res;
      }
      lastError = res.error;
    } catch (err) {
      lastError = err;
    }
  }
  return { data: null, error: lastError };
}

export async function getSystemConfig() {
  try {
    const { data, error } = await supabase.from('configuracoes_sistema').select('*').eq('id', 1).maybeSingle();
    if (!error && data) {
      const merged = { ...DEFAULT_SYSTEM_CONFIG, ...data };
      localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch { /* fallback to cache */ }
  try {
    const cached = JSON.parse(localStorage.getItem(LOCAL_CONFIG_KEY) || 'null');
    if (cached) return { ...DEFAULT_SYSTEM_CONFIG, ...cached };
  } catch { /* ignore */ }
  return { ...DEFAULT_SYSTEM_CONFIG };
}

export async function saveSystemConfig(updates) {
  const next = { ...DEFAULT_SYSTEM_CONFIG, ...updates, id: 1, atualizado_em: new Date().toISOString() };
  localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(next));
  try {
    const { error } = await supabase.from('configuracoes_sistema').upsert(next);
    return { error };
  } catch (err) {
    return { error: err };
  }
}

// Automation: Auto-expire subscriptions & stores when expiration date passes
export async function checkAndAutoExpireProfile(perfil) {
  if (!perfil) return { perfil, expiredItems: [] };
  const now = Date.now();
  const updates = {};
  const expiredItems = [];

  if (perfil.subscricao_ativa && perfil.subscricao_expira_em) {
    const exp = new Date(perfil.subscricao_expira_em).getTime();
    if (!Number.isNaN(exp) && exp < now) {
      updates.subscricao_ativa = false;
      expiredItems.push('Subscrição de Vendedor');
    }
  }

  if (perfil.loja_subscricao_ativa && perfil.loja_subscricao_expira_em) {
    const exp = new Date(perfil.loja_subscricao_expira_em).getTime();
    if (!Number.isNaN(exp) && exp < now) {
      updates.loja_subscricao_ativa = false;
      expiredItems.push('Subscrição de Loja');
    }
  }

  if (Object.keys(updates).length > 0) {
    await supabase.from('profiles').update(updates).eq('id', perfil.id);
    Object.assign(perfil, updates);
    await createNotification({
      user_id: perfil.id,
      titulo: 'Subscrição expirada automaticamente',
      mensagem: `Expirou: ${expiredItems.join(' e ')}. Renove no seu Dashboard para continuar ativo.`,
      tipo: 'warning',
      link: 'dashboard.html?tab=subscricao'
    });
  }

  return { perfil, expiredItems };
}

function readLocalCache(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}

function writeLocalCache(key, arr) {
  try { localStorage.setItem(key, JSON.stringify(arr.slice(0, 200))); } catch { /* ignore */ }
}

export async function recordTrackingEvent({
  codigo_rastreio,
  tipo_referencia,
  referencia_id = null,
  status,
  titulo,
  descricao = '',
  latitude = null,
  longitude = null,
  ator_id = null
}) {
  if (!codigo_rastreio) return { remoteSaved: false, error: null };
  const safeRefId = referencia_id !== null && referencia_id !== undefined && !Number.isNaN(referencia_id)
    ? String(referencia_id)
    : null;
  const event = {
    codigo_rastreio,
    tipo_referencia,
    referencia_id: safeRefId,
    status,
    titulo,
    descricao,
    latitude,
    longitude,
    ator_id,
    criado_em: new Date().toISOString()
  };

  const cached = readLocalCache(LOCAL_TRACKING_KEY);
  cached.unshift(event);
  writeLocalCache(LOCAL_TRACKING_KEY, cached);

  const validTipo = ['compra', 'servico', 'frete'].includes(tipo_referencia) ? tipo_referencia : 'compra';
  const validStatus = ['pendente', 'aguardando_aprovacao', 'aprovado', 'aprovado_admin', 'em_preparacao', 'em_transito', 'recolhido', 'entregue', 'concluida', 'recusada'].includes(status)
    ? status
    : 'aprovado';

  const attempts = [
    event,
    { ...event, tipo_referencia: validTipo },
    { ...event, tipo_referencia: validTipo, status: validStatus },
    ...(safeRefId !== null ? [
      { ...event, referencia_id: null },
      { ...event, tipo_referencia: validTipo, status: validStatus, referencia_id: null }
    ] : [])
  ];

  // Deduplicate attempts by JSON signature
  const seenSig = new Set();
  let lastError = null;
  for (const payload of attempts) {
    const sig = `${payload.tipo_referencia}|${payload.status}|${payload.referencia_id}`;
    if (seenSig.has(sig)) continue;
    seenSig.add(sig);
    try {
      const { error } = await supabase.from('rastreio_eventos').insert(payload);
      if (!error) return { remoteSaved: true, error: null };
      lastError = error;
    } catch (err) {
      lastError = err;
    }
  }
  return { remoteSaved: false, error: lastError };
}

export async function getTrackingEvents(codigo_rastreio) {
  let remote = [];
  try {
    const { data, error } = await supabase
      .from('rastreio_eventos')
      .select('*')
      .eq('codigo_rastreio', codigo_rastreio)
      .order('criado_em', { ascending: false });
    if (!error && Array.isArray(data)) remote = data;
  } catch { /* ignore */ }

  const local = readLocalCache(LOCAL_TRACKING_KEY).filter(e => e.codigo_rastreio === codigo_rastreio);
  const seen = new Set(remote.map(e => `${e.status}|${e.titulo}|${(e.criado_em || '').slice(0, 16)}`));
  const merged = [...remote];
  local.forEach(e => {
    const sig = `${e.status}|${e.titulo}|${(e.criado_em || '').slice(0, 16)}`;
    if (!seen.has(sig)) merged.push(e);
  });
  merged.sort((a, b) => new Date(b.criado_em) - new Date(a.criado_em));
  return merged;
}

export async function createNotification({ user_id, titulo, mensagem, tipo = 'info', link = null }) {
  if (!user_id) return;
  const payload = {
    user_id,
    titulo,
    mensagem,
    tipo,
    link,
    lida: false,
    criado_em: new Date().toISOString()
  };
  const cache = readLocalCache(LOCAL_NOTIF_KEY);
  cache.unshift({ ...payload, id: `local-${Date.now()}` });
  writeLocalCache(LOCAL_NOTIF_KEY, cache);
  try {
    await supabase.from('notificacoes').insert(payload);
  } catch { /* ignore */ }
}

export async function getUserNotifications(userId) {
  try {
    const { data, error } = await supabase
      .from('notificacoes')
      .select('*')
      .eq('user_id', userId)
      .order('criado_em', { ascending: false })
      .limit(20);
    if (!error && data) return data;
  } catch { /* ignore */ }
  return readLocalCache(LOCAL_NOTIF_KEY).filter(n => n.user_id === userId);
}

// Distance (Haversine) + urban route multiplier (1.28x) + Yango-like dynamic pricing
export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = deg => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function calculateFreightQuote(lat1, lng1, lat2, lng2) {
  const straightKm = haversineKm(Number(lat1), Number(lng1), Number(lat2), Number(lng2));
  const roadKm = Math.max(0.5, Number((straightKm * 1.28).toFixed(2)));
  const calculado = Math.round(roadKm * FREIGHT_RATE_PER_KM);
  const valor = Math.max(FREIGHT_MIN_PRICE, calculado);
  const etaMin = Math.max(8, Math.round((roadKm / 28) * 60) + 5);

  return {
    tipo_veiculo: 'moto',
    label: 'Entrega Padrão',
    desc: `Benfica (George Dimitrov) até ao destino · ${FREIGHT_RATE_PER_KM} mzn/km (mín. ${FREIGHT_MIN_PRICE} mzn)`,
    distancia_km: roadKm,
    tempo_estimado_min: etaMin,
    valor_frete: valor,
    preco_km: FREIGHT_RATE_PER_KM,
    minimo: FREIGHT_MIN_PRICE
  };
}

// Approval gates: Sellers ONLY see orders/requests after Admin approves!
export const APPROVED_PURCHASE_STATUSES = [
  'aprovado', 'aprovada', 'aceita', 'confirmado_vendedor', 'aguardando_pagamento',
  'pagamento_confirmado', 'aguardando_cliente', 'em_preparacao', 'em_entrega',
  'em_transito', 'entregue', 'recebido', 'concluida', 'em_disputa', 'reembolsado'
];
export const APPROVED_SERVICE_STATUSES = ['aprovado_admin', 'aprovado', 'aprovada', 'aceita', 'em_andamento', 'concluida'];

export function isPurchaseVisibleToSeller(compra) {
  if (!compra) return false;
  if (compra.aprovado_admin === true) return true;
  return APPROVED_PURCHASE_STATUSES.includes(String(compra.status || '').toLowerCase());
}

export function isServiceVisibleToSeller(solicitacao) {
  if (!solicitacao) return false;
  if (solicitacao.aprovado_admin === true) return true;
  return APPROVED_SERVICE_STATUSES.includes(String(solicitacao.status || '').toLowerCase());
}

export function getStatusMeta(status) {
  const s = String(status || 'pendente').toLowerCase();
  const map = {
    pendente: { label: 'Aguardando aprovação do Admin', cls: 'warning', icon: 'bi-hourglass-split', step: 0 },
    pedido_recebido: { label: 'Pedido recebido', cls: 'warning', icon: 'bi-receipt', step: 0 },
    aguardando_confirmacao: { label: 'Aguardando confirmação', cls: 'warning', icon: 'bi-hourglass-split', step: 0 },
    aguardando_aprovacao: { label: 'Aguardando aprovação do Admin', cls: 'warning', icon: 'bi-hourglass-split', step: 0 },
    pendente_aprovacao_admin: { label: 'Aguardando aprovação do Admin', cls: 'warning', icon: 'bi-hourglass-split', step: 0 },
    aprovado: { label: 'Aprovado pelo Admin', cls: 'info', icon: 'bi-shield-check', step: 1 },
    aprovado_admin: { label: 'Aprovado pelo Admin', cls: 'info', icon: 'bi-shield-check', step: 1 },
    confirmado_vendedor: { label: 'Confirmado pelo vendedor', cls: 'info', icon: 'bi-check2-circle', step: 1 },
    aguardando_pagamento: { label: 'Aguardando pagamento', cls: 'warning', icon: 'bi-cash-stack', step: 1 },
    pagamento_confirmado: { label: 'Pagamento confirmado', cls: 'success', icon: 'bi-credit-card-2-front', step: 2 },
    aguardando_cliente: { label: 'Aguardando confirmação do cliente', cls: 'warning', icon: 'bi-exclamation-triangle-fill', step: 1 },
    aceita: { label: 'Aceite pelo Vendedor', cls: 'info', icon: 'bi-check2-circle', step: 2 },
    aceite: { label: 'Aceite pelo Vendedor', cls: 'info', icon: 'bi-check2-circle', step: 2 },
    em_preparacao: { label: 'Em preparação', cls: 'info', icon: 'bi-box-seam', step: 2 },
    procurando_entregador: { label: 'Procurando entregador', cls: 'info', icon: 'bi-broadcast', step: 2 },
    a_caminho_recolha: { label: 'Entregador a caminho da loja', cls: 'info', icon: 'bi-bicycle', step: 2 },
    recolhido: { label: 'Recolhido na loja', cls: 'info', icon: 'bi-bag-check', step: 3 },
    em_entrega: { label: 'Em entrega', cls: 'info', icon: 'bi-truck', step: 3 },
    em_transito: { label: 'Em trânsito (ao vivo)', cls: 'info', icon: 'bi-truck', step: 3 },
    em_andamento: { label: 'Em execução / A caminho', cls: 'info', icon: 'bi-tools', step: 3 },
    chegou_destino: { label: 'Chegou ao destino', cls: 'success', icon: 'bi-geo-alt-fill', step: 3 },
    entregue: { label: 'Entregue', cls: 'success', icon: 'bi-check-circle-fill', step: 4 },
    recebido: { label: 'Recebido pelo cliente', cls: 'success', icon: 'bi-patch-check-fill', step: 4 },
    concluida: { label: 'Concluído', cls: 'success', icon: 'bi-check-circle-fill', step: 4 },
    concluido: { label: 'Concluído', cls: 'success', icon: 'bi-check-circle-fill', step: 4 },
    aprovada: { label: 'Aprovada', cls: 'success', icon: 'bi-check-circle-fill', step: 4 },
    em_disputa: { label: 'Em disputa', cls: 'danger', icon: 'bi-shield-exclamation', step: 2 },
    reembolsado: { label: 'Reembolsado', cls: 'danger', icon: 'bi-arrow-counterclockwise', step: -1 },
    recusada: { label: 'Recusada', cls: 'danger', icon: 'bi-x-circle-fill', step: -1 },
    recusado: { label: 'Recusado', cls: 'danger', icon: 'bi-x-circle-fill', step: -1 },
    cancelado: { label: 'Cancelado', cls: 'danger', icon: 'bi-x-circle-fill', step: -1 }
  };
  return map[s] || { label: status || 'Pendente', cls: 'neutral', icon: 'bi-dot', step: 0 };
}

export function isCanceledStatus(status) {
  return ['cancelado', 'cancelada'].includes(String(status || '').toLowerCase());
}

export async function getUserLocation() {
  const tryGeo = options =>
    new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) {
        reject({ code: 0, message: 'Geolocalização não suportada neste navegador.' });
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, options);
    });

  let lastErr = null;
  if ('geolocation' in navigator) {
    try {
      const pos = await tryGeo({ enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 });
      return {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        approximate: false
      };
    } catch (err) {
      lastErr = err;
      // If high-accuracy GPS timed out or failed on desktop/Wi-Fi, retry network accuracy
      if (err && err.code !== 1) {
        try {
          const pos2 = await tryGeo({ enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
          return {
            lat: Number(pos2.coords.latitude.toFixed(6)),
            lng: Number(pos2.coords.longitude.toFixed(6)),
            approximate: false
          };
        } catch (err2) {
          lastErr = err2;
        }
      }
    }
  }

  // Fallback to approximate IP location if user is in Mozambique
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch('https://ipwho.is/', { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data.country_code === 'MZ' && data.latitude && data.longitude) {
        return {
          lat: Number(Number(data.latitude).toFixed(6)),
          lng: Number(Number(data.longitude).toFixed(6)),
          approximate: true,
          label: data.city ? `${data.city} (aprox.)` : 'Localização aproximada'
        };
      }
    }
  } catch { /* ignore IP lookup failures */ }

  const msg = String(lastErr?.message || '');
  if (!('geolocation' in navigator)) {
    throw new Error('Geolocalização não disponível neste navegador. Clique diretamente no mapa.');
  }
  if (/permissions? policy/i.test(msg)) {
    throw new Error('GPS bloqueado pela pré-visualização (iframe). Abra o site numa nova aba ou clique diretamente no mapa.');
  }
  if (lastErr?.code === 1) {
    throw new Error('Permissão de localização bloqueada no navegador. Permita o GPS no cadeado da barra de endereços ou clique no mapa.');
  }
  if (lastErr?.code === 3) {
    throw new Error('Tempo esgotado ao procurar sinal GPS. Tente novamente ou clique no mapa.');
  }
  throw new Error('Sinal GPS indisponível neste dispositivo. Selecione a zona ou clique no mapa.');
}

// Keep native alert spoken politely for any legacy paths
try {
  const _nativeAlert = window.alert.bind(window);
  window.alert = function (msg) {
    try { announceText(String(msg)); } catch { /* ignore */ }
    return _nativeAlert(msg);
  };
} catch { /* ignore */ }

// ===== Admin Notifications & Audit Helpers =====
export async function getAdminUserIds() {
  try {
    const { data, error } = await supabase.from('profiles').select('id').eq('role', 'admin');
    if (!error && Array.isArray(data)) return data.map(r => r.id).filter(Boolean);
  } catch { /* ignore */ }
  return [];
}

export async function notifyAllAdmins({ titulo, mensagem, tipo = 'info', link = 'admin.html' }) {
  const ids = await getAdminUserIds();
  await Promise.all(ids.map(adminId => createNotification({ user_id: adminId, titulo, mensagem, tipo, link })));
}

export async function writeSystemLog(actorId, acao, detalhes = '') {
  try {
    await supabase.from('admin_logs').insert({
      admin_id: actorId || null,
      acao,
      detalhes,
      criado_em: new Date().toISOString()
    });
  } catch { /* ignore if table unavailable */ }
}

// ===== Order Item Availability & Price Recalculation Helpers =====
export function parseJsonSafe(str, fallback = null) {
  try {
    return typeof str === 'string' ? JSON.parse(str) : (str ?? fallback);
  } catch {
    return fallback;
  }
}

export async function fetchProductsMapForItems(items = []) {
  const prodIds = [...new Set((items || []).map(i => Number(i.produto_id)).filter(n => Number.isFinite(n) && n > 0))];
  const map = new Map();
  if (!prodIds.length) return map;
  const { data } = await safeQuery(
    supabase.from('produtos').select('id, nome, descricao, preco, fotos, tipo_entrega, loja:loja_id(id, nome)').in('id', prodIds),
    { data: [] }
  );
  (data || []).forEach(p => map.set(Number(p.id), p));
  return map;
}

export function extractProductThumb(prod, fallback = ASSETS.productFallback) {
  if (!prod) return fallback;
  const f = prod.fotos;
  if (Array.isArray(f) && f.length) {
    if (typeof f[0] === 'string' && f[0].trim()) return f[0];
    if (f[0]?.publicUrl || f[0]?.url) return f[0].publicUrl || f[0].url;
  } else if (typeof f === 'string' && f.trim()) {
    const parsed = parseJsonSafe(f, null);
    if (Array.isArray(parsed) && parsed[0]) return parsed[0];
    if (f.startsWith('http')) return f;
  }
  return fallback;
}

export async function getOrderStateMaps(codigoRastreioList = []) {
  const codes = [...new Set((codigoRastreioList || []).filter(Boolean))];
  const availMap = new Map();
  const availTsMap = new Map();
  const decisionMap = new Map();
  if (!codes.length) return { availMap, availTsMap, decisionMap };

  let events = [];
  try {
    const { data, error } = await supabase
      .from('rastreio_eventos')
      .select('*')
      .in('codigo_rastreio', codes)
      .in('tipo_referencia', ['compra', 'item_disponibilidade'])
      .order('criado_em', { ascending: true });
    if (!error && Array.isArray(data)) events = data;
  } catch { /* ignore */ }

  const local = readLocalCache(LOCAL_TRACKING_KEY)
    .filter(e => codes.includes(e.codigo_rastreio) && ['compra', 'item_disponibilidade'].includes(e.tipo_referencia));

  const seen = new Set();
  const combined = [...events, ...local].filter(ev => {
    const key = `${ev.codigo_rastreio}|${ev.titulo}|${ev.descricao}|${String(ev.criado_em || '').slice(0, 19)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  combined.sort((a, b) => new Date(a.criado_em || 0) - new Date(b.criado_em || 0));

  combined.forEach(ev => {
    const meta = parseJsonSafe(ev.descricao, null);
    const ts = new Date(ev.criado_em || 0).getTime() || 0;

    if (meta && (meta._kind === 'item_disponibilidade' || (meta.item_id !== undefined && meta.disponivel !== undefined))) {
      const k = String(meta.item_id);
      availMap.set(k, meta.disponivel !== false);
      availTsMap.set(k, ts);
    } else if (ev.tipo_referencia === 'item_disponibilidade' && ev.referencia_id) {
      const k = String(ev.referencia_id);
      availMap.set(k, ev.status !== 'indisponivel');
      availTsMap.set(k, ts);
    } else if (meta && meta._kind === 'client_decision') {
      decisionMap.set(ev.codigo_rastreio, { ...meta, criado_em: ev.criado_em, ts });
    }
  });

  return { availMap, availTsMap, decisionMap };
}

export async function getOrderAvailabilityMap(codigoRastreioList = []) {
  const { availMap } = await getOrderStateMaps(codigoRastreioList);
  return availMap;
}

export function getEffectiveOrderStatus(compra, decisionMap = new Map()) {
  const raw = String(compra?.status_rastreio || compra?.status || 'pendente').toLowerCase();
  if (['recusada', 'recusado', 'cancelado', 'entregue', 'recebido', 'concluida'].includes(raw)) return raw;
  const code = compra?.codigo_rastreio || `CMP-${compra?.id}`;
  const dec = decisionMap?.get(code);
  if (dec?.decision === 'cancelado') return 'cancelado';
  if (raw === 'aguardando_cliente' && dec?.decision === 'mantido_atualizado') return 'aprovado';
  return raw;
}

export function orderHasFreight(compra, linkedFrete = null) {
  if (linkedFrete) return true;
  if (!compra) return false;
  return Boolean(
    compra.frete_id ||
    Number(compra.frete_valor || 0) > 0 ||
    compra.endereco_entrega ||
    (compra.entrega_lat !== null && compra.entrega_lat !== undefined && compra.entrega_lng !== null && compra.entrega_lng !== undefined)
  );
}

export function resolveOrderItemsWithAvailability(compra, availabilityMap = new Map(), decisionMap = new Map()) {
  const items = Array.isArray(compra?.itens_compra) ? compra.itens_compra : [];
  const code = compra?.codigo_rastreio || `CMP-${compra?.id}`;
  const dec = decisionMap?.get(code);
  const removedIds = dec?.decision === 'mantido_atualizado' && Array.isArray(dec.removed_item_ids)
    ? new Set(dec.removed_item_ids.map(String))
    : null;

  return items
    .filter(item => !(removedIds && removedIds.has(String(item.id))))
    .map(item => {
      let disponivel = true;
      if (typeof item.disponivel === 'boolean') {
        disponivel = item.disponivel;
      }
      if (availabilityMap.has(String(item.id))) {
        disponivel = availabilityMap.get(String(item.id));
      }
      return { ...item, disponivel };
    });
}

export function resolveCartTieredFees(subtotal, baseBuyerPercent = 10, baseFreight = 0) {
  const sub = Math.max(0, Number(subtotal || 0));
  const basePct = Math.max(0, Number(baseBuyerPercent ?? 10));
  const rawFreight = Math.max(0, Number(baseFreight || 0));
  if (sub <= 0) {
    return { buyerFeePercent: basePct, freeFreight: false, buyerFee: 0, effectiveFreight: 0 };
  }
  if (sub > 15000) {
    return { buyerFeePercent: 0, freeFreight: true, buyerFee: 0, effectiveFreight: 0 };
  }
  if (sub > 4500) {
    const pct = Math.min(basePct, 5);
    return {
      buyerFeePercent: pct,
      freeFreight: false,
      buyerFee: Number((sub * (pct / 100)).toFixed(2)),
      effectiveFreight: rawFreight
    };
  }
  return {
    buyerFeePercent: basePct,
    freeFreight: false,
    buyerFee: Number((sub * (basePct / 100)).toFixed(2)),
    effectiveFreight: rawFreight
  };
}

export function recalculateOrderTotals(compra, itemsWithAvail = [], taxaPercent = 10) {
  const availableItems = itemsWithAvail.filter(i => i.disponivel !== false);
  const unavailableItems = itemsWithAvail.filter(i => i.disponivel === false);

  const originalSubtotal = itemsWithAvail.reduce((s, i) => s + Number(i.preco || 0) * Number(i.quantidade || 1), 0);
  const availableSubtotal = availableItems.reduce((s, i) => s + Number(i.preco || 0) * Number(i.quantidade || 1), 0);

  const baseFreight = availableItems.length > 0 ? Number(compra?.frete_valor || 0) : 0;
  const tiered = resolveCartTieredFees(availableSubtotal, taxaPercent, baseFreight);
  const newTaxa = tiered.buyerFee;
  const freteVal = tiered.effectiveFreight;
  const newTotal = availableItems.length > 0 ? Number((availableSubtotal + newTaxa + freteVal).toFixed(2)) : 0;
  const sellerCommPercent = Number(compra?.comissao_vendedor_percent ?? 15);
  const newSellerComm = availableItems.length > 0
    ? Number((availableSubtotal * (sellerCommPercent / 100)).toFixed(2))
    : 0;

  return {
    availableItems,
    unavailableItems,
    originalSubtotal,
    availableSubtotal,
    effectiveBuyerFeePercent: tiered.buyerFeePercent,
    freeFreight: tiered.freeFreight,
    newTaxa,
    freteVal,
    newTotal,
    sellerCommPercent,
    newSellerComm,
    hasUnavailable: unavailableItems.length > 0,
    allUnavailable: availableItems.length === 0 && itemsWithAvail.length > 0
  };
}

export async function setOrderItemAvailability({ compra, item, disponivel, actorId }) {
  const code = compra.codigo_rastreio || `CMP-${compra.id}`;
  // 1. Try native column update if present
  await safeQuery(
    supabase
      .from('itens_compra')
      .update({
        disponivel,
        indisponivel_em: disponivel ? null : new Date().toISOString(),
        atualizado_por: actorId || null
      })
      .eq('id', item.id)
  );

  // 2. Always persist using valid tipo_referencia='compra' and standard status='aprovado'
  return await recordTrackingEvent({
    codigo_rastreio: code,
    tipo_referencia: 'compra',
    referencia_id: String(compra.id || item.id),
    status: 'aprovado',
    titulo: disponivel
      ? `Produto marcado como disponível: ${item.nome}`
      : `Produto marcado como indisponível: ${item.nome}`,
    descricao: JSON.stringify({
      _kind: 'item_disponibilidade',
      compra_id: compra.id,
      item_id: item.id,
      nome: item.nome,
      disponivel
    }),
    ator_id: actorId || null
  });
}

export async function recordOrderClientDecision({ compra, decision, removedItems = [], newTotal = 0, newTaxa = 0, actorId = null }) {
  const code = compra.codigo_rastreio || `CMP-${compra.id}`;
  const removedNames = removedItems.map(i => i.nome).join(', ');
  return await recordTrackingEvent({
    codigo_rastreio: code,
    tipo_referencia: 'compra',
    referencia_id: String(compra.id),
    status: decision === 'cancelado' ? 'recusada' : 'aprovado',
    titulo: decision === 'cancelado'
      ? 'Pedido cancelado pelo cliente após indisponibilidade'
      : 'Cliente manteve pedido atualizado com produtos disponíveis',
    descricao: JSON.stringify({
      _kind: 'client_decision',
      compra_id: compra.id,
      decision,
      removed_item_ids: removedItems.map(i => i.id),
      removed_names: removedNames,
      new_total: newTotal,
      new_taxa: newTaxa
    }),
    ator_id: actorId || null
  });
}

// ===== Staff ("Funcionário") & Admin Approval Queue Helpers =====
const STAFF_EVENT_CODE = 'STAFF-APPROVAL';
const STAFF_ROLE_EVENT_CODE = 'STAFF-ROLES';
const LOCAL_STAFF_REQ_KEY = 'dumbanengue_staff_reqs_v1';

export function isStaffUser(perfil, authUser) {
  const role = String(perfil?.role || authUser?.user_metadata?.role || '').toLowerCase();
  if (role === 'funcionario') return true;
  if (perfil?.cargo && role !== 'admin' && perfil?.is_funcionario) return true;
  return false;
}

export async function registerStaffMarker({ userId, nome, email, numero = '', cargo = 'Operador', ativo = true, adminId = null }) {
  const payload = { _kind: 'staff_profile', user_id: userId, nome, email, numero, cargo, ativo, criado_por: adminId };
  await recordTrackingEvent({
    codigo_rastreio: STAFF_ROLE_EVENT_CODE,
    tipo_referencia: 'compra',
    referencia_id: String(userId),
    status: ativo ? 'aprovado' : 'recusada',
    titulo: `Funcionário: ${nome || email}`,
    descricao: JSON.stringify(payload),
    ator_id: adminId || userId
  });
}

export async function getStaffDirectoryMap() {
  const map = new Map();
  try {
    const { data, error } = await supabase
      .from('rastreio_eventos')
      .select('*')
      .eq('codigo_rastreio', STAFF_ROLE_EVENT_CODE)
      .in('tipo_referencia', ['compra', 'staff_profile'])
      .order('criado_em', { ascending: true });
    if (!error && Array.isArray(data)) {
      data.forEach(ev => {
        const meta = parseJsonSafe(ev.descricao, null);
        if (meta?.user_id && (meta._kind === 'staff_profile' || ev.tipo_referencia === 'staff_profile' || !meta._kind)) {
          map.set(String(meta.user_id), { ...meta, atualizado_em: ev.criado_em });
        }
      });
    }
  } catch { /* ignore */ }
  return map;
}

export async function submitStaffApprovalRequest({
  funcionarioId,
  funcionarioNome,
  funcionarioEmail,
  tipoAcao,
  entidade,
  alvoId = null,
  titulo,
  detalhes = '',
  payload = {}
}) {
  const reqObj = {
    funcionario_id: funcionarioId,
    funcionario_nome: funcionarioNome || 'Funcionário',
    funcionario_email: funcionarioEmail || '',
    tipo_acao: tipoAcao, // 'criar' | 'eliminar'
    entidade, // 'categoria' | 'produto' | 'servico' | 'avaliacao' | 'utilizador'
    alvo_id: alvoId !== null && alvoId !== undefined ? String(alvoId) : null,
    titulo,
    detalhes,
    payload,
    status: 'pendente'
  };

  // Try dedicated table first
  try {
    const { data, error } = await supabase.from('solicitacoes_funcionarios').insert(reqObj).select().single();
    if (!error && data) {
      await notifyAllAdmins({
        titulo: `Solicitação de Funcionário: ${titulo}`,
        mensagem: `${funcionarioNome || funcionarioEmail} solicitou (${tipoAcao} ${entidade}). Requer aprovação do Admin.`,
        tipo: 'warning',
        link: 'admin.html?tab=aprovacoes'
      });
      await writeSystemLog(funcionarioId, `Solicitação de Funcionário (${tipoAcao})`, `${titulo} — ${detalhes}`);
      return { data, error: null, source: 'table' };
    }
  } catch { /* fallback to event log */ }

  // Resilient fallback via rastreio_eventos with valid tipo_referencia='compra'
  const reqId = `STF-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const fullRecord = { _kind: 'staff_request', ...reqObj, id: reqId, criado_em: new Date().toISOString() };
  const cached = readLocalCache(LOCAL_STAFF_REQ_KEY);
  cached.unshift(fullRecord);
  writeLocalCache(LOCAL_STAFF_REQ_KEY, cached);

  await recordTrackingEvent({
    codigo_rastreio: STAFF_EVENT_CODE,
    tipo_referencia: 'compra',
    referencia_id: reqId,
    status: 'pendente',
    titulo,
    descricao: JSON.stringify(fullRecord),
    ator_id: funcionarioId
  });

  await notifyAllAdmins({
    titulo: `Solicitação de Funcionário: ${titulo}`,
    mensagem: `${funcionarioNome || funcionarioEmail} solicitou (${tipoAcao} ${entidade}). Requer aprovação do Admin.`,
    tipo: 'warning',
    link: 'admin.html?tab=aprovacoes'
  });
  await writeSystemLog(funcionarioId, `Solicitação de Funcionário (${tipoAcao})`, `${titulo} — ${detalhes}`);

  return { data: fullRecord, error: null, source: 'events' };
}

export async function listStaffApprovalRequests(funcionarioId = null) {
  // Try dedicated table first
  try {
    let q = supabase.from('solicitacoes_funcionarios').select('*').order('criado_em', { ascending: false });
    if (funcionarioId) q = q.eq('funcionario_id', funcionarioId);
    const { data, error } = await q;
    if (!error && Array.isArray(data)) {
      return data.map(r => ({ ...r, _source: 'table' }));
    }
  } catch { /* fallback to event log */ }

  // Merge remote rastreio_eventos + local cache
  let remoteEvents = [];
  try {
    const { data, error } = await supabase
      .from('rastreio_eventos')
      .select('*')
      .eq('codigo_rastreio', STAFF_EVENT_CODE)
      .in('tipo_referencia', ['compra', 'staff_request', 'staff_request_resolution'])
      .order('criado_em', { ascending: true });
    if (!error && Array.isArray(data)) remoteEvents = data;
  } catch { /* ignore */ }

  const reqMap = new Map();
  const resMap = new Map();

  remoteEvents.forEach(ev => {
    const meta = parseJsonSafe(ev.descricao, null);
    if (!meta) return;
    if (meta._kind === 'staff_request' || ev.tipo_referencia === 'staff_request') {
      const id = String(meta.id || ev.referencia_id || ev.id);
      reqMap.set(id, { ...meta, id, criado_em: meta.criado_em || ev.criado_em, _source: 'events' });
    } else if (meta._kind === 'staff_request_resolution' || ev.tipo_referencia === 'staff_request_resolution') {
      const id = String(meta.id || ev.referencia_id);
      resMap.set(id, meta);
    }
  });

  readLocalCache(LOCAL_STAFF_REQ_KEY).forEach(localItem => {
    const id = String(localItem.id);
    if (!reqMap.has(id)) reqMap.set(id, { ...localItem, _source: 'events' });
  });

  const merged = Array.from(reqMap.values()).map(item => {
    const res = resMap.get(String(item.id));
    return res ? { ...item, ...res } : item;
  });

  const filtered = funcionarioId ? merged.filter(r => r.funcionario_id === funcionarioId) : merged;
  filtered.sort((a, b) => new Date(b.criado_em || 0) - new Date(a.criado_em || 0));
  return filtered;
}

export async function resolveStaffApprovalRequest(reqItem, decision, adminId, motivo = '') {
  const newStatus = decision === 'aprovado' ? 'aprovado' : 'recusado';
  const resolvidoEm = new Date().toISOString();

  if (reqItem._source === 'table') {
    await safeQuery(
      supabase
        .from('solicitacoes_funcionarios')
        .update({
          status: newStatus,
          aprovado_por: adminId,
          motivo_recusa: motivo || null,
          resolvido_em: resolvidoEm
        })
        .eq('id', reqItem.id)
    );
  } else {
    await recordTrackingEvent({
      codigo_rastreio: STAFF_EVENT_CODE,
      tipo_referencia: 'compra',
      referencia_id: String(reqItem.id),
      status: decision === 'aprovado' ? 'aprovado' : 'recusada',
      titulo: `Solicitação ${newStatus}: ${reqItem.titulo}`,
      descricao: JSON.stringify({
        _kind: 'staff_request_resolution',
        id: reqItem.id,
        status: newStatus,
        aprovado_por: adminId,
        motivo_recusa: motivo || null,
        resolvido_em: resolvidoEm
      }),
      ator_id: adminId
    });
    const cached = readLocalCache(LOCAL_STAFF_REQ_KEY).map(item =>
      String(item.id) === String(reqItem.id)
        ? { ...item, status: newStatus, aprovado_por: adminId, motivo_recusa: motivo || null, resolvido_em: resolvidoEm }
        : item
    );
    writeLocalCache(LOCAL_STAFF_REQ_KEY, cached);
  }

  if (reqItem.funcionario_id) {
    await createNotification({
      user_id: reqItem.funcionario_id,
      titulo: `Solicitação ${newStatus === 'aprovado' ? 'Aprovada' : 'Recusada'} pelo Admin`,
      mensagem: `${reqItem.titulo}${motivo ? ` · Motivo: ${motivo}` : ''}`,
      tipo: newStatus === 'aprovado' ? 'success' : 'danger',
      link: 'funcionario.html?tab=solicitacoes_admin'
    });
  }
}

// ===== Freight Staff Assignment Helpers (resilient with or without SQL column entregador_id) =====
const FREIGHT_ASSIGN_CODE = 'FREIGHT-STAFF-ASSIGN';

export async function assignStaffToFreight({
  frete,
  staffId = null,
  entregadorNome,
  entregadorTelefone = '',
  status,
  adminId
}) {
  const cleanName = String(entregadorNome || '').trim();
  const cleanPhone = String(entregadorTelefone || '').trim();

  const updateRes = await safeUpdate(
    'fretes',
    frete.id,
    {
      entregador_id: staffId || null,
      entregador_nome: cleanName,
      entregador_telefone: cleanPhone,
      status,
      aprovado_admin: true
    },
    [
      {
        entregador_nome: cleanName,
        entregador_telefone: cleanPhone,
        status,
        aprovado_admin: true
      }
    ]
  );

  const assignMeta = {
    _kind: 'freight_staff_assign',
    frete_id: String(frete.id),
    codigo_rastreio: frete.codigo_rastreio,
    staff_id: staffId ? String(staffId) : null,
    entregador_nome: cleanName,
    entregador_telefone: cleanPhone,
    status,
    atribuido_por: adminId
  };

  await recordTrackingEvent({
    codigo_rastreio: frete.codigo_rastreio,
    tipo_referencia: 'frete',
    referencia_id: frete.id,
    status,
    titulo: `Entregador atribuído: ${cleanName || 'Equipa'}`,
    descricao: JSON.stringify(assignMeta),
    ator_id: adminId
  });

  await recordTrackingEvent({
    codigo_rastreio: FREIGHT_ASSIGN_CODE,
    tipo_referencia: 'compra',
    referencia_id: String(frete.id),
    status: 'aprovado',
    titulo: `Frete ${frete.codigo_rastreio} -> ${cleanName}`,
    descricao: JSON.stringify(assignMeta),
    ator_id: adminId
  });

  if (staffId) {
    await createNotification({
      user_id: staffId,
      titulo: `Novo Frete Atribuído (${frete.codigo_rastreio})`,
      mensagem: `Entrega de ${frete.origem_endereco || 'Origem'} para ${frete.destino_endereco || 'Destino'}. Aceda a Fretes ao Vivo para partilhar GPS.`,
      tipo: 'info',
      link: 'funcionario.html?tab=fretes'
    });
  }

  if (frete.cliente_id) {
    await createNotification({
      user_id: frete.cliente_id,
      titulo: `Entregador atribuído ao frete ${frete.codigo_rastreio}`,
      mensagem: `${cleanName || 'Um colaborador'} irá realizar a sua entrega (${getStatusMeta(status).label}).`,
      tipo: 'success',
      link: `rastreio.html?codigo=${frete.codigo_rastreio}`
    });
  }

  return updateRes;
}

export async function getFreightAssignmentsMap(freteList = []) {
  const map = new Map();
  const codes = [...new Set((freteList || []).map(f => f.codigo_rastreio).filter(Boolean))];
  let remoteEvents = [];
  try {
    const { data, error } = await supabase
      .from('rastreio_eventos')
      .select('*')
      .in('codigo_rastreio', [FREIGHT_ASSIGN_CODE, ...codes])
      .order('criado_em', { ascending: true });
    if (!error && Array.isArray(data)) remoteEvents = data;
  } catch { /* ignore */ }

  const local = readLocalCache(LOCAL_TRACKING_KEY).filter(
    e => e.codigo_rastreio === FREIGHT_ASSIGN_CODE || codes.includes(e.codigo_rastreio)
  );
  const combined = [...remoteEvents, ...local].sort(
    (a, b) => new Date(a.criado_em || 0) - new Date(b.criado_em || 0)
  );

  combined.forEach(ev => {
    const meta = parseJsonSafe(ev.descricao, null);
    if (meta && meta._kind === 'freight_staff_assign' && meta.frete_id) {
      map.set(String(meta.frete_id), { ...meta, criado_em: ev.criado_em });
    }
  });
  return map;
}

// ===== Store Stars (Real-Time Toggle: Click adds, Click again removes) =====
const STORE_STARS_CODE = 'STORE-STARS';
const LOCAL_STORE_STARS_KEY = 'dumbanengue_store_stars_v1';
const LOCAL_VISITOR_ID_KEY = 'dumbanengue_visitor_id_v1';

export function getStoreStarActorId(userId = null) {
  if (userId) return `user:${userId}`;
  try {
    let vid = localStorage.getItem(LOCAL_VISITOR_ID_KEY);
    if (!vid) {
      vid = `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(LOCAL_VISITOR_ID_KEY, vid);
    }
    return vid;
  } catch {
    return 'guest-session';
  }
}

export async function getStoreStarsMap(lojaIds = null, userId = null) {
  const actorId = getStoreStarActorId(userId);
  const targetIds = Array.isArray(lojaIds) && lojaIds.length ? new Set(lojaIds.map(String)) : null;
  // Map<lojaIdStr, Map<actorIdStr, boolean>>
  const actorStateByStore = new Map();

  const applyEntry = (lid, aid, active) => {
    const k = String(lid);
    if (targetIds && !targetIds.has(k)) return;
    if (!actorStateByStore.has(k)) actorStateByStore.set(k, new Map());
    actorStateByStore.get(k).set(String(aid), active !== false);
  };

  // 1. Try native table loja_estrelas first
  let nativeTableOk = false;
  try {
    let q = supabase.from('loja_estrelas').select('loja_id, actor_id, user_id');
    if (targetIds) q = q.in('loja_id', [...targetIds].map(Number).filter(Number.isFinite));
    const { data, error } = await q;
    if (!error && Array.isArray(data)) {
      nativeTableOk = true;
      data.forEach(row => applyEntry(row.loja_id, row.actor_id || (row.user_id ? `user:${row.user_id}` : ''), true));
    }
  } catch { /* fallback to events */ }

  // 2. Also read STORE-STARS events in rastreio_eventos (if native table not yet created)
  if (!nativeTableOk) {
    let remoteEvents = [];
    try {
      const { data, error } = await supabase
        .from('rastreio_eventos')
        .select('*')
        .eq('codigo_rastreio', STORE_STARS_CODE)
        .order('criado_em', { ascending: true });
      if (!error && Array.isArray(data)) remoteEvents = data;
    } catch { /* ignore */ }

    const localEvents = readLocalCache(LOCAL_STORE_STARS_KEY);
    const merged = [...remoteEvents, ...localEvents].sort(
      (a, b) => new Date(a.criado_em || 0) - new Date(b.criado_em || 0)
    );
    merged.forEach(ev => {
      const meta = parseJsonSafe(ev.descricao, null);
      if (meta && meta._kind === 'store_star' && meta.loja_id && meta.actor_id) {
        applyEntry(meta.loja_id, meta.actor_id, meta.active !== false);
      }
    });
  } else {
    // Include any offline/local optimistic toggles not yet synced
    readLocalCache(LOCAL_STORE_STARS_KEY).forEach(ev => {
      const meta = parseJsonSafe(ev.descricao, null);
      if (meta && meta._kind === 'store_star' && meta.loja_id && meta.actor_id && meta._localOnly) {
        applyEntry(meta.loja_id, meta.actor_id, meta.active !== false);
      }
    });
  }

  const result = new Map();
  if (targetIds) {
    targetIds.forEach(id => result.set(id, { count: 0, starredByMe: false }));
  }
  actorStateByStore.forEach((actorsMap, lid) => {
    let count = 0;
    let starredByMe = false;
    actorsMap.forEach((isActive, aid) => {
      if (isActive) {
        count += 1;
        if (aid === actorId) starredByMe = true;
      }
    });
    result.set(lid, { count, starredByMe });
  });

  return result;
}

export async function toggleStoreStar({ lojaId, lojaNome = '', vendedorId = null, userId = null }) {
  const actorId = getStoreStarActorId(userId);
  const currentMap = await getStoreStarsMap([lojaId], userId);
  const current = currentMap.get(String(lojaId)) || { count: 0, starredByMe: false };
  const nextActive = !current.starredByMe;
  const nextCount = Math.max(0, current.count + (nextActive ? 1 : -1));

  let nativeSaved = false;
  try {
    if (nextActive) {
      const { error } = await supabase
        .from('loja_estrelas')
        .upsert({ loja_id: Number(lojaId), actor_id: actorId, user_id: userId || null }, { onConflict: 'loja_id,actor_id' });
      if (!error) nativeSaved = true;
    } else {
      const { error } = await supabase
        .from('loja_estrelas')
        .delete()
        .eq('loja_id', Number(lojaId))
        .eq('actor_id', actorId);
      if (!error) nativeSaved = true;
    }
  } catch { /* fallback below */ }

  const evMeta = {
    _kind: 'store_star',
    loja_id: Number(lojaId),
    actor_id: actorId,
    active: nextActive,
    _localOnly: !nativeSaved
  };
  const localEv = {
    codigo_rastreio: STORE_STARS_CODE,
    tipo_referencia: 'compra',
    referencia_id: String(lojaId),
    status: nextActive ? 'aprovado' : 'recusada',
    titulo: nextActive ? `Estrela adicionada à loja ${lojaNome || lojaId}` : `Estrela removida da loja ${lojaNome || lojaId}`,
    descricao: JSON.stringify(evMeta),
    ator_id: userId || null,
    criado_em: new Date().toISOString()
  };

  const cached = readLocalCache(LOCAL_STORE_STARS_KEY);
  cached.push(localEv);
  writeLocalCache(LOCAL_STORE_STARS_KEY, cached.slice(-300));

  if (!nativeSaved) {
    await recordTrackingEvent({
      codigo_rastreio: STORE_STARS_CODE,
      tipo_referencia: 'compra',
      referencia_id: String(lojaId),
      status: nextActive ? 'aprovado' : 'recusada',
      titulo: localEv.titulo,
      descricao: JSON.stringify({ _kind: 'store_star', loja_id: Number(lojaId), actor_id: actorId, active: nextActive }),
      ator_id: userId || null
    });
  }

  if (nextActive && vendedorId && userId && vendedorId !== userId) {
    await createNotification({
      user_id: vendedorId,
      titulo: `Nova estrela na sua loja (${lojaNome || 'Loja'})`,
      mensagem: `A sua loja agora tem ${nextCount} estrela(s)!`,
      tipo: 'success',
      link: `loja.html?loja=${lojaId}`
    });
  }

  return { count: nextCount, starredByMe: nextActive };
}

export function subscribeStoreStars(onChange) {
  if (typeof onChange !== 'function') return () => {};
  const ch = supabase
    .channel(`store-stars-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'loja_estrelas' }, () => onChange())
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'rastreio_eventos', filter: `codigo_rastreio=eq.${STORE_STARS_CODE}` }, () => onChange())
    .subscribe();

  const onStorage = e => {
    if (e.key === LOCAL_STORE_STARS_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  const poll = setInterval(() => onChange(), 6000);

  return () => {
    supabase.removeChannel(ch);
    window.removeEventListener('storage', onStorage);
    clearInterval(poll);
  };
}

// ===== Client Delivery Receipt ("Recebido") & Delivery Evaluation Helpers =====
const DELIVERY_RATINGS_CODE = 'DELIVERY-RECEIPT-RATINGS';
const LOCAL_DELIVERY_RATINGS_KEY = 'dumbanengue_delivery_ratings_v1';

export async function getDeliveryReceiptAndRatingsMap(codes = []) {
  const cleanCodes = [...new Set((codes || []).filter(Boolean))];
  const receiptMap = new Map();
  const ratingMap = new Map();

  let remoteEvents = [];
  try {
    const queryCodes = [DELIVERY_RATINGS_CODE, ...cleanCodes];
    const { data, error } = await supabase
      .from('rastreio_eventos')
      .select('*')
      .in('codigo_rastreio', queryCodes)
      .order('criado_em', { ascending: true });
    if (!error && Array.isArray(data)) remoteEvents = data;
  } catch { /* ignore */ }

  const localEvents = readLocalCache(LOCAL_DELIVERY_RATINGS_KEY);
  const combined = [...remoteEvents, ...localEvents].sort(
    (a, b) => new Date(a.criado_em || 0) - new Date(b.criado_em || 0)
  );

  combined.forEach(ev => {
    const meta = parseJsonSafe(ev.descricao, null);
    if (!meta || typeof meta !== 'object') return;
    const codeKey = meta.codigo_rastreio || ev.codigo_rastreio;
    if (!codeKey || codeKey === DELIVERY_RATINGS_CODE) return;

    if (meta._kind === 'delivery_received') {
      receiptMap.set(codeKey, { ...meta, confirmado: true, criado_em: meta.recebido_em || ev.criado_em });
    } else if (meta._kind === 'delivery_rating') {
      ratingMap.set(codeKey, { ...meta, criado_em: meta.criado_em || ev.criado_em });
    }
  });

  return { receiptMap, ratingMap };
}

export async function confirmClientDeliveryReceived({
  frete = null,
  compra = null,
  codigo,
  userId,
  entregadorId = null,
  vendedorId = null,
  actorName = 'Cliente'
}) {
  const nowIso = new Date().toISOString();
  const cleanCode = String(codigo || frete?.codigo_rastreio || compra?.codigo_rastreio || '').trim();

  if (frete?.id) {
    await safeUpdate(
      'fretes',
      frete.id,
      { status: 'recebido', cliente_confirmou_recebimento: true, recebido_em: nowIso },
      [
        { cliente_confirmou_recebimento: true, recebido_em: nowIso },
        { status: 'recebido' },
        { status: 'entregue' }
      ]
    );
  }

  const targetCompraId = compra?.id || frete?.compra_id || null;
  if (targetCompraId) {
    await safeUpdate(
      'compras',
      targetCompraId,
      { status: 'concluida', status_rastreio: 'concluida', recebido_em: nowIso },
      [
        { status: 'concluida', status_rastreio: 'concluida' },
        { status: 'concluida' },
        { status: 'entregue' }
      ]
    );
  }

  const meta = {
    _kind: 'delivery_received',
    codigo_rastreio: cleanCode,
    frete_id: frete?.id || null,
    compra_id: targetCompraId,
    recebido_em: nowIso,
    cliente_id: userId,
    cliente_nome: actorName
  };

  const cached = readLocalCache(LOCAL_DELIVERY_RATINGS_KEY);
  cached.push({
    codigo_rastreio: cleanCode,
    descricao: JSON.stringify(meta),
    criado_em: nowIso
  });
  writeLocalCache(LOCAL_DELIVERY_RATINGS_KEY, cached.slice(-300));

  await recordTrackingEvent({
    codigo_rastreio: cleanCode,
    tipo_referencia: frete?.id ? 'frete' : 'compra',
    referencia_id: String(frete?.id || targetCompraId || cleanCode),
    status: 'concluida',
    titulo: 'Recebido pelo cliente',
    descricao: JSON.stringify(meta),
    ator_id: userId
  });

  await recordTrackingEvent({
    codigo_rastreio: DELIVERY_RATINGS_CODE,
    tipo_referencia: 'compra',
    referencia_id: String(frete?.id || targetCompraId || cleanCode),
    status: 'concluida',
    titulo: `Recebido: ${cleanCode}`,
    descricao: JSON.stringify(meta),
    ator_id: userId
  });

  if (entregadorId && entregadorId !== userId) {
    await createNotification({
      user_id: entregadorId,
      titulo: `Entrega ${cleanCode} marcada como recebida`,
      mensagem: `${actorName} confirmou o recebimento da entrega.`,
      tipo: 'success',
      link: 'funcionario.html?tab=fretes'
    });
  }
  if (vendedorId && vendedorId !== userId) {
    await createNotification({
      user_id: vendedorId,
      titulo: `Encomenda ${cleanCode} recebida pelo cliente`,
      mensagem: `${actorName} marcou o pedido como recebido.`,
      tipo: 'success',
      link: 'dashboard.html?tab=compras'
    });
  }
  await notifyAllAdmins({
    titulo: `Recebimento confirmado (${cleanCode})`,
    mensagem: `${actorName} marcou a entrega ${cleanCode} como recebida.`,
    tipo: 'success',
    link: frete?.id ? 'admin.html?tab=fretes' : 'admin.html?tab=compras'
  });

  return meta;
}

export async function submitDeliveryRating({
  frete = null,
  compra = null,
  codigo,
  classificacao = 'bom',
  estrelas,
  comentario = '',
  produtos = null,
  userId,
  userName = 'Cliente',
  entregadorId = null,
  entregadorNome = '',
  vendedorId = null,
  vendedorNome = ''
}) {
  const cls = String(classificacao || 'bom').toLowerCase() === 'mau' ? 'mau' : 'bom';
  const defaultStars = cls === 'mau' ? 1 : 5;
  const stars = Math.min(5, Math.max(1, Math.round(Number(estrelas || defaultStars))));
  const cleanComment = String(comentario || '').trim().slice(0, 600);
  const nowIso = new Date().toISOString();
  const cleanCode = String(codigo || frete?.codigo_rastreio || compra?.codigo_rastreio || '').trim();
  const targetCompraId = compra?.id || frete?.compra_id || null;

  let resolvedProducts = Array.isArray(produtos) ? produtos : [];
  let resolvedSellerId = vendedorId || compra?.vendedor_id || frete?.vendedor_id || null;
  let resolvedSellerName = vendedorNome || compra?.vendedor?.nome || compra?.vendedor?.email || '';
  let resolvedClientName = userName || compra?.cliente?.nome || 'Cliente';

  if (targetCompraId && (!resolvedProducts.length || !resolvedSellerName || !resolvedSellerId)) {
    const { data: compDetail } = await safeQuery(
      supabase
        .from('compras')
        .select('id, vendedor_id, itens_compra(id, nome, quantidade, preco), cliente:cliente_id(nome,email), vendedor:vendedor_id(nome,email)')
        .eq('id', targetCompraId)
        .maybeSingle(),
      { data: null }
    );
    if (compDetail) {
      if (!resolvedProducts.length && Array.isArray(compDetail.itens_compra)) {
        resolvedProducts = compDetail.itens_compra.map(it => ({
          id: it.id || null,
          nome: it.nome || 'Produto',
          quantidade: Number(it.quantidade || 1),
          preco: Number(it.preco || 0)
        }));
      }
      if (!resolvedSellerId) resolvedSellerId = compDetail.vendedor_id || null;
      if (!resolvedSellerName) resolvedSellerName = compDetail.vendedor?.nome || compDetail.vendedor?.email || '';
      if (compDetail.cliente?.nome) resolvedClientName = compDetail.cliente.nome;
    }
  } else if (!resolvedProducts.length && Array.isArray(compra?.itens_compra)) {
    resolvedProducts = compra.itens_compra.map(it => ({
      id: it.id || null,
      nome: it.nome || 'Produto',
      quantidade: Number(it.quantidade || 1),
      preco: Number(it.preco || 0)
    }));
  }

  if (resolvedSellerId && !resolvedSellerName) {
    const { data: vendProf } = await safeQuery(
      supabase.from('profiles').select('nome, email').eq('id', resolvedSellerId).maybeSingle(),
      { data: null }
    );
    if (vendProf) resolvedSellerName = vendProf.nome || vendProf.email || '';
  }

  if (userId && (!resolvedClientName || resolvedClientName.includes('@'))) {
    const { data: cliProf } = await safeQuery(
      supabase.from('profiles').select('nome').eq('id', userId).maybeSingle(),
      { data: null }
    );
    if (cliProf?.nome) resolvedClientName = cliProf.nome;
  }

  if (frete?.id) {
    await safeUpdate(
      'fretes',
      frete.id,
      {
        avaliacao_entrega_classificacao: cls,
        avaliacao_entrega_estrelas: stars,
        avaliacao_entrega_comentario: cleanComment,
        avaliado_entrega_em: nowIso
      },
      [
        {
          avaliacao_entrega_estrelas: stars,
          avaliacao_entrega_comentario: cleanComment,
          avaliado_entrega_em: nowIso
        }
      ]
    );
  }

  if (targetCompraId) {
    await safeUpdate(
      'compras',
      targetCompraId,
      {
        avaliacao_entrega_classificacao: cls,
        avaliacao_entrega_estrelas: stars,
        avaliacao_entrega_comentario: cleanComment
      },
      [
        {
          avaliacao_entrega_estrelas: stars,
          avaliacao_entrega_comentario: cleanComment
        }
      ]
    );
  }

  const targetVendedor = resolvedSellerId || entregadorId || null;
  const clsLabel = cls === 'mau' ? 'MAU' : 'BOM';
  if (targetVendedor) {
    await safeInsert(
      'avaliacoes',
      {
        vendedor_id: targetVendedor,
        cliente_id: userId,
        frete_id: frete?.id || null,
        compra_id: targetCompraId || null,
        tipo: 'entrega',
        classificacao: cls,
        produtos_envolvidos: resolvedProducts,
        estrelas: stars,
        comentario: `[${clsLabel} · Entrega ${cleanCode}] ${cleanComment || (cls === 'mau' ? 'Problema reportado.' : 'Entrega avaliada como boa.')}`
      },
      {
        vendedor_id: targetVendedor,
        cliente_id: userId,
        estrelas: stars,
        comentario: `[${clsLabel} · Entrega ${cleanCode}] ${cleanComment || (cls === 'mau' ? 'Problema reportado.' : 'Entrega avaliada como boa.')}`
      }
    );
  }

  const meta = {
    _kind: 'delivery_rating',
    codigo_rastreio: cleanCode,
    frete_id: frete?.id || null,
    compra_id: targetCompraId,
    classificacao: cls,
    estrelas: stars,
    comentario: cleanComment,
    produtos: resolvedProducts,
    vendedor_id: resolvedSellerId || null,
    vendedor_nome: resolvedSellerName || '',
    entregador_id: entregadorId || null,
    entregador_nome: entregadorNome || '',
    cliente_id: userId,
    cliente_nome: resolvedClientName,
    criado_em: nowIso
  };

  const cached = readLocalCache(LOCAL_DELIVERY_RATINGS_KEY);
  cached.push({
    codigo_rastreio: cleanCode,
    descricao: JSON.stringify(meta),
    criado_em: nowIso
  });
  writeLocalCache(LOCAL_DELIVERY_RATINGS_KEY, cached.slice(-300));

  await recordTrackingEvent({
    codigo_rastreio: cleanCode,
    tipo_referencia: frete?.id ? 'frete' : 'compra',
    referencia_id: String(frete?.id || targetCompraId || cleanCode),
    status: 'concluida',
    titulo: `Feedback da entrega (${clsLabel}): ${'★'.repeat(stars)} (${stars}/5)`,
    descricao: JSON.stringify(meta),
    ator_id: userId
  });

  await recordTrackingEvent({
    codigo_rastreio: DELIVERY_RATINGS_CODE,
    tipo_referencia: 'compra',
    referencia_id: String(frete?.id || targetCompraId || cleanCode),
    status: 'concluida',
    titulo: `Feedback ${clsLabel} · ${cleanCode}`,
    descricao: JSON.stringify(meta),
    ator_id: userId
  });

  if (entregadorId && entregadorId !== userId) {
    await createNotification({
      user_id: entregadorId,
      titulo: `Feedback na entrega ${cleanCode}: ${clsLabel} (${stars}★)`,
      mensagem: cleanComment || `O cliente avaliou a entrega como ${clsLabel}.`,
      tipo: cls === 'mau' ? 'warning' : 'success',
      link: 'funcionario.html?tab=avaliacoes'
    });
  }
  if (resolvedSellerId && resolvedSellerId !== userId) {
    await createNotification({
      user_id: resolvedSellerId,
      titulo: `Feedback da entrega ${cleanCode}: ${clsLabel}`,
      mensagem: cleanComment || `O cliente avaliou a entrega como ${clsLabel}.`,
      tipo: cls === 'mau' ? 'warning' : 'success',
      link: 'dashboard.html?tab=compras'
    });
  }
  await notifyAllAdmins({
    titulo: `Novo Feedback ${clsLabel} (${cleanCode})`,
    mensagem: `${resolvedClientName}${resolvedSellerName ? ` · Vendedor: ${resolvedSellerName}` : ''}: ${cleanComment || (cls === 'mau' ? 'Problema reportado com o produto/entrega.' : 'Entrega positiva.')}`,
    tipo: cls === 'mau' ? 'danger' : 'info',
    link: 'admin.html?tab=feedbacks'
  });

  return meta;
}

export function renderStarPickerHtml(key, initialStars = 5) {
  const safeKey = escapeHtml(key);
  return `
    <div class="d-inline-flex align-items-center gap-1 delivery-star-picker" data-picker="${safeKey}">
      ${[1, 2, 3, 4, 5].map(n => `
        <button type="button" class="btn btn-sm p-1 border-0 bg-transparent delivery-star-opt" data-picker="${safeKey}" data-val="${n}" title="${n} estrela${n > 1 ? 's' : ''}">
          <i class="bi ${n <= initialStars ? 'bi-star-fill text-warning' : 'bi-star text-muted'} fs-5"></i>
        </button>`).join('')}
      <input type="hidden" class="delivery-star-value" data-picker="${safeKey}" value="${initialStars}">
    </div>`;
}

export function bindStarPickers(rootEl = document) {
  rootEl.querySelectorAll('.delivery-star-opt').forEach(btn => {
    btn.onclick = () => {
      const pickerKey = btn.dataset.picker;
      const val = Number(btn.dataset.val || 5);
      const hidden = rootEl.querySelector(`.delivery-star-value[data-picker="${pickerKey}"]`);
      if (hidden) hidden.value = String(val);
      rootEl.querySelectorAll(`.delivery-star-opt[data-picker="${pickerKey}"]`).forEach(opt => {
        const icon = opt.querySelector('i');
        const optVal = Number(opt.dataset.val || 0);
        if (icon) {
          icon.className = `bi ${optVal <= val ? 'bi-star-fill text-warning' : 'bi-star text-muted'} fs-5`;
        }
      });
    };
  });
}

export function renderDeliveryFeedbackFormHtml(key, { produtos = [], initialClass = 'bom' } = {}) {
  const safeKey = escapeHtml(key);
  const isMau = initialClass === 'mau';
  const prodList = Array.isArray(produtos) ? produtos : [];
  return `
    <div class="delivery-feedback-box" data-picker="${safeKey}">
      ${prodList.length ? `
        <div class="small text-muted mb-2">
          <i class="bi bi-box-seam me-1"></i>Produtos envolvidos:
          <strong class="text-dark">${prodList.map(p => `${escapeHtml(p.nome)} (${Number(p.quantidade || 1)}×)`).join(', ')}</strong>
        </div>` : ''}
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
        <div class="btn-group btn-group-sm" role="group" aria-label="Avaliação Bom ou Mau">
          <button type="button" class="btn ${!isMau ? 'btn-success' : 'btn-outline-success'} delivery-cls-btn" data-picker="${safeKey}" data-cls="bom">
            <i class="bi bi-hand-thumbs-up-fill me-1"></i>Bom
          </button>
          <button type="button" class="btn ${isMau ? 'btn-danger' : 'btn-outline-danger'} delivery-cls-btn" data-picker="${safeKey}" data-cls="mau">
            <i class="bi bi-hand-thumbs-down-fill me-1"></i>Mau (Reportar problema)
          </button>
        </div>
        ${renderStarPickerHtml(key, isMau ? 1 : 5)}
      </div>
      <input type="hidden" class="delivery-cls-value" data-picker="${safeKey}" value="${isMau ? 'mau' : 'bom'}">
      <div class="small fw-semibold mb-1 ${isMau ? 'text-danger' : 'text-muted'} delivery-feedback-label" data-picker="${safeKey}">
        ${isMau
          ? '<i class="bi bi-exclamation-triangle-fill me-1"></i>Descreva o problema com o produto ou entrega (obrigatório):'
          : 'Comentário sobre a entrega (opcional):'}
      </div>
      <textarea
        class="form-control form-control-sm mb-2 delivery-feedback-comment"
        data-picker="${safeKey}"
        rows="2"
        placeholder="${isMau ? 'Ex: Produto chegou danificado, faltou 1 unidade, veio trocado...' : 'Conte como foi a entrega, pontualidade e cuidado...'}"></textarea>
    </div>`;
}

export function bindDeliveryFeedbackForm(rootEl = document) {
  bindStarPickers(rootEl);
  rootEl.querySelectorAll('.delivery-cls-btn').forEach(btn => {
    btn.onclick = () => {
      const key = btn.dataset.picker;
      const cls = btn.dataset.cls === 'mau' ? 'mau' : 'bom';
      const hiddenCls = rootEl.querySelector(`.delivery-cls-value[data-picker="${key}"]`);
      if (hiddenCls) hiddenCls.value = cls;

      rootEl.querySelectorAll(`.delivery-cls-btn[data-picker="${key}"]`).forEach(b => {
        const bCls = b.dataset.cls;
        if (bCls === 'bom') {
          b.className = `btn ${cls === 'bom' ? 'btn-success' : 'btn-outline-success'} delivery-cls-btn`;
        } else {
          b.className = `btn ${cls === 'mau' ? 'btn-danger' : 'btn-outline-danger'} delivery-cls-btn`;
        }
      });

      const defaultStars = cls === 'mau' ? 1 : 5;
      const starHidden = rootEl.querySelector(`.delivery-star-value[data-picker="${key}"]`);
      if (starHidden) starHidden.value = String(defaultStars);
      rootEl.querySelectorAll(`.delivery-star-opt[data-picker="${key}"]`).forEach(opt => {
        const icon = opt.querySelector('i');
        const optVal = Number(opt.dataset.val || 0);
        if (icon) icon.className = `bi ${optVal <= defaultStars ? 'bi-star-fill text-warning' : 'bi-star text-muted'} fs-5`;
      });

      const labelEl = rootEl.querySelector(`.delivery-feedback-label[data-picker="${key}"]`);
      const textEl = rootEl.querySelector(`.delivery-feedback-comment[data-picker="${key}"]`);
      if (labelEl) {
        labelEl.className = `small fw-semibold mb-1 ${cls === 'mau' ? 'text-danger' : 'text-muted'} delivery-feedback-label`;
        labelEl.innerHTML = cls === 'mau'
          ? '<i class="bi bi-exclamation-triangle-fill me-1"></i>Descreva o problema com o produto ou entrega (obrigatório):'
          : 'Comentário sobre a entrega (opcional):';
      }
      if (textEl) {
        textEl.placeholder = cls === 'mau'
          ? 'Ex: Produto chegou danificado, faltou 1 unidade, veio trocado...'
          : 'Conte como foi a entrega, pontualidade e cuidado...';
        if (cls === 'mau') textEl.focus();
      }
    };
  });
}

export function readDeliveryFeedbackForm(rootEl, key) {
  const classificacao = rootEl.querySelector(`.delivery-cls-value[data-picker="${key}"]`)?.value === 'mau' ? 'mau' : 'bom';
  const estrelas = Number(rootEl.querySelector(`.delivery-star-value[data-picker="${key}"]`)?.value || (classificacao === 'mau' ? 1 : 5));
  const textEl = rootEl.querySelector(`.delivery-feedback-comment[data-picker="${key}"]`);
  const comentario = String(textEl?.value || '').trim();
  if (classificacao === 'mau' && comentario.length < 3) {
    if (textEl) textEl.focus();
    return { valid: false, error: 'Descreva o problema com o produto ou entrega antes de enviar.', classificacao, estrelas, comentario };
  }
  return { valid: true, classificacao, estrelas, comentario };
}



