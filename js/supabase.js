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
export const APPROVED_PURCHASE_STATUSES = ['aprovado', 'aprovada', 'aceita', 'aguardando_cliente', 'em_preparacao', 'em_transito', 'entregue', 'concluida'];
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
    aguardando_aprovacao: { label: 'Aguardando aprovação do Admin', cls: 'warning', icon: 'bi-hourglass-split', step: 0 },
    pendente_aprovacao_admin: { label: 'Aguardando aprovação do Admin', cls: 'warning', icon: 'bi-hourglass-split', step: 0 },
    aprovado: { label: 'Aprovado pelo Admin', cls: 'info', icon: 'bi-shield-check', step: 1 },
    aprovado_admin: { label: 'Aprovado pelo Admin', cls: 'info', icon: 'bi-shield-check', step: 1 },
    aguardando_cliente: { label: 'Aguardando confirmação do cliente', cls: 'warning', icon: 'bi-exclamation-triangle-fill', step: 1 },
    aceita: { label: 'Aceite pelo Vendedor', cls: 'info', icon: 'bi-check2-circle', step: 2 },
    aceite: { label: 'Aceite pelo Vendedor', cls: 'info', icon: 'bi-check2-circle', step: 2 },
    em_preparacao: { label: 'Em preparação', cls: 'info', icon: 'bi-box-seam', step: 2 },
    procurando_entregador: { label: 'Procurando entregador', cls: 'info', icon: 'bi-broadcast', step: 2 },
    a_caminho_recolha: { label: 'Entregador a caminho da loja', cls: 'info', icon: 'bi-bicycle', step: 2 },
    recolhido: { label: 'Recolhido na loja', cls: 'info', icon: 'bi-bag-check', step: 3 },
    em_transito: { label: 'Em trânsito (ao vivo)', cls: 'info', icon: 'bi-truck', step: 3 },
    em_andamento: { label: 'Em execução / A caminho', cls: 'info', icon: 'bi-tools', step: 3 },
    chegou_destino: { label: 'Chegou ao destino', cls: 'success', icon: 'bi-geo-alt-fill', step: 3 },
    entregue: { label: 'Entregue', cls: 'success', icon: 'bi-check-circle-fill', step: 4 },
    concluida: { label: 'Concluído', cls: 'success', icon: 'bi-check-circle-fill', step: 4 },
    aprovada: { label: 'Aprovada', cls: 'success', icon: 'bi-check-circle-fill', step: 4 },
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
  if (['recusada', 'recusado', 'cancelado', 'entregue', 'concluida'].includes(raw)) return raw;
  const code = compra?.codigo_rastreio || `CMP-${compra?.id}`;
  const dec = decisionMap?.get(code);
  if (dec?.decision === 'cancelado') return 'cancelado';
  if (raw === 'aguardando_cliente' && dec?.decision === 'mantido_atualizado') return 'aprovado';
  return raw;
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

export function recalculateOrderTotals(compra, itemsWithAvail = [], taxaPercent = 10) {
  const taxaRate = Number(taxaPercent ?? 10) / 100;
  const availableItems = itemsWithAvail.filter(i => i.disponivel !== false);
  const unavailableItems = itemsWithAvail.filter(i => i.disponivel === false);

  const originalSubtotal = itemsWithAvail.reduce((s, i) => s + Number(i.preco || 0) * Number(i.quantidade || 1), 0);
  const availableSubtotal = availableItems.reduce((s, i) => s + Number(i.preco || 0) * Number(i.quantidade || 1), 0);

  const newTaxa = Number((availableSubtotal * taxaRate).toFixed(2));
  const freteVal = availableItems.length > 0 ? Number(compra?.frete_valor || 0) : 0;
  const newTotal = availableItems.length > 0 ? Number((availableSubtotal + newTaxa + freteVal).toFixed(2)) : 0;

  return {
    availableItems,
    unavailableItems,
    originalSubtotal,
    availableSubtotal,
    newTaxa,
    freteVal,
    newTotal,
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
