import { supabase, MAPUTO_CENTER, BENFICA_ORIGIN, haversineKm, showToast, recordTrackingEvent } from './supabase.js';

export const MOZ_ZONES = [
  { name: 'Maputo — Baixa / Centro', lat: -25.9692, lng: 32.5732 },
  { name: 'Maputo — Polana Cimento', lat: -25.9648, lng: 32.5939 },
  { name: 'Maputo — Sommerschield', lat: -25.9482, lng: 32.6015 },
  { name: 'Maputo — Alto Maé', lat: -25.9598, lng: 32.5675 },
  { name: 'Maputo — Costa do Sol', lat: -25.9211, lng: 32.6285 },
  { name: 'Maputo — Benfica / George Dimitrov', lat: -25.88795, lng: 32.5653 },
  { name: 'Maputo — Zimpeto', lat: -25.8408, lng: 32.5754 },
  { name: 'Matola — Cidade', lat: -25.9622, lng: 32.4589 },
  { name: 'Marracuene — Vila', lat: -25.7366, lng: 32.6746 }
];

let leafletPromise = null;
export function ensureLeaflet() {
  if (typeof window !== 'undefined' && window.L) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;

  leafletPromise = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-leaflet]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      link.dataset.leaflet = '1';
      document.head.appendChild(link);
    }
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => resolve(window.L);
    script.onerror = reject;
    document.head.appendChild(script);
  });
  return leafletPromise;
}

export function addBaseTileLayer(L, map) {
  const primary = L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19
  });
  let fallbackAdded = false;
  let errorCount = 0;

  primary.on('tileerror', () => {
    errorCount += 1;
    if (!fallbackAdded && errorCount >= 3) {
      fallbackAdded = true;
      if (map.hasLayer(primary)) map.removeLayer(primary);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
        attribution: '&copy; Esri &amp; OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(map);
    }
  });

  primary.addTo(map);
  return primary;
}

function makePinIcon(L, color, iconClass, label = '') {
  return L.divIcon({
    className: 'custom-map-pin',
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
        ${label ? `<span style="background:#0f172a;color:#fff;font-size:11px;font-weight:600;padding:2px 7px;border-radius:6px;white-space:nowrap;margin-bottom:3px;box-shadow:0 2px 6px rgba(0,0,0,0.25);">${label}</span>` : ''}
        <div style="width:32px;height:32px;border-radius:50%;background:${color};color:#fff;display:flex;align-items:center;justify-content:center;border:2.5px solid #fff;box-shadow:0 4px 12px rgba(15,23,42,0.3);font-size:14px;">
          <i class="bi ${iconClass}"></i>
        </div>
      </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0]
  });
}

function makeCourierIcon(L, vehicle = 'moto') {
  const iconMap = {
    moto: 'bi-bicycle',
    txopela: 'bi-car-front',
    carrinha: 'bi-truck'
  };
  return L.divIcon({
    className: 'courier-gps-wrap',
    html: `
      <div class="courier-gps-marker" style="transform:translate(-50%,-50%);">
        <div class="courier-gps-ring"></div>
        <div class="courier-gps-core"><i class="bi ${iconMap[vehicle] || 'bi-bicycle'}"></i></div>
      </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0]
  });
}

export async function createRoutePickerMap(containerId, {
  origem = { ...BENFICA_ORIGIN },
  destino = { lat: -25.9525, lng: 32.5960, endereco: 'Polana / Destino' },
  activeMode = 'destino',
  lockOrigin = true,
  onChange = () => {}
} = {}) {
  const L = await ensureLeaflet();
  const container = document.getElementById(containerId);
  if (!container) return null;

  const map = L.map(container, { zoomControl: true }).setView([destino.lat || MAPUTO_CENTER.lat, destino.lng || MAPUTO_CENTER.lng], 13);
  addBaseTileLayer(L, map);

  const state = {
    origem: { ...origem },
    destino: { ...destino },
    mode: lockOrigin ? 'destino' : activeMode
  };

  const origemMarker = L.marker([state.origem.lat, state.origem.lng], {
    draggable: !lockOrigin,
    icon: makePinIcon(L, '#2563eb', 'bi-shop', 'Benfica (Partida)')
  }).addTo(map);

  const destinoMarker = L.marker([state.destino.lat, state.destino.lng], {
    draggable: true,
    icon: makePinIcon(L, '#0f766e', 'bi-geo-alt-fill', 'Entrega')
  }).addTo(map);

  const routeLine = L.polyline(
    [[state.origem.lat, state.origem.lng], [state.destino.lat, state.destino.lng]],
    { color: '#0f766e', weight: 4, opacity: 0.85, dashArray: '8, 8' }
  ).addTo(map);

  function syncLine(fit = false) {
    routeLine.setLatLngs([
      [state.origem.lat, state.origem.lng],
      [state.destino.lat, state.destino.lng]
    ]);
    if (fit) {
      map.fitBounds(routeLine.getBounds(), { padding: [45, 45], maxZoom: 15 });
    }
    onChange({ origem: { ...state.origem }, destino: { ...state.destino } });
  }

  if (!lockOrigin) {
    origemMarker.on('dragend', () => {
      const pos = origemMarker.getLatLng();
      state.origem.lat = Number(pos.lat.toFixed(6));
      state.origem.lng = Number(pos.lng.toFixed(6));
      syncLine(false);
    });
  }

  destinoMarker.on('dragend', () => {
    const pos = destinoMarker.getLatLng();
    state.destino.lat = Number(pos.lat.toFixed(6));
    state.destino.lng = Number(pos.lng.toFixed(6));
    syncLine(false);
  });

  map.on('click', e => {
    const { lat, lng } = e.latlng;
    if (!lockOrigin && state.mode === 'origem') {
      state.origem.lat = Number(lat.toFixed(6));
      state.origem.lng = Number(lng.toFixed(6));
      origemMarker.setLatLng([state.origem.lat, state.origem.lng]);
    } else {
      state.destino.lat = Number(lat.toFixed(6));
      state.destino.lng = Number(lng.toFixed(6));
      destinoMarker.setLatLng([state.destino.lat, state.destino.lng]);
    }
    syncLine(false);
  });

  setTimeout(() => {
    map.invalidateSize();
    syncLine(true);
  }, 180);

  return {
    map,
    setMode(m) { state.mode = lockOrigin ? 'destino' : m; },
    setOrigem(lat, lng, endereco) {
      if (lockOrigin) return;
      state.origem = { lat: Number(lat), lng: Number(lng), endereco: endereco || state.origem.endereco };
      origemMarker.setLatLng([state.origem.lat, state.origem.lng]);
      syncLine(true);
    },
    setDestino(lat, lng, endereco) {
      state.destino = { lat: Number(lat), lng: Number(lng), endereco: endereco || state.destino.endereco };
      destinoMarker.setLatLng([state.destino.lat, state.destino.lng]);
      syncLine(true);
    },
    getState() {
      return { origem: { ...state.origem }, destino: { ...state.destino } };
    }
  };
}

export async function createLiveTrackerMap(containerId, freight) {
  const L = await ensureLeaflet();
  const container = document.getElementById(containerId);
  if (!container) return null;

  const oLat = Number(freight.origem_lat || MAPUTO_CENTER.lat);
  const oLng = Number(freight.origem_lng || MAPUTO_CENTER.lng);
  const dLat = Number(freight.destino_lat || MAPUTO_CENTER.lat + 0.015);
  const dLng = Number(freight.destino_lng || MAPUTO_CENTER.lng + 0.015);
  const cLat = Number(freight.entregador_lat || oLat);
  const cLng = Number(freight.entregador_lng || oLng);

  const map = L.map(container, { zoomControl: true }).setView([cLat, cLng], 13);
  addBaseTileLayer(L, map);

  const origemMarker = L.marker([oLat, oLng], {
    icon: makePinIcon(L, '#2563eb', 'bi-shop', 'Origem')
  }).addTo(map);

  const destinoMarker = L.marker([dLat, dLng], {
    icon: makePinIcon(L, '#059669', 'bi-house-door-fill', 'Destino')
  }).addTo(map);

  const courierMarker = L.marker([cLat, cLng], {
    icon: makeCourierIcon(L, freight.tipo_veiculo || 'moto'),
    zIndexOffset: 500
  }).addTo(map);

  const fullRoute = L.polyline([[oLat, oLng], [dLat, dLng]], {
    color: '#94a3b8',
    weight: 4,
    opacity: 0.55,
    dashArray: '6, 8'
  }).addTo(map);

  const activeLeg = L.polyline([[cLat, cLng], [dLat, dLng]], {
    color: '#0f766e',
    weight: 5,
    opacity: 0.9
  }).addTo(map);

  let currentLat = cLat;
  let currentLng = cLng;
  let animFrame = null;

  setTimeout(() => {
    map.invalidateSize();
    map.fitBounds(fullRoute.getBounds(), { padding: [48, 48], maxZoom: 15 });
  }, 150);

  return {
    map,
    origemMarker,
    destinoMarker,
    courierMarker,
    updateCourierPosition(newLat, newLng) {
      const targetLat = Number(newLat);
      const targetLng = Number(newLng);
      if (Number.isNaN(targetLat) || Number.isNaN(targetLng)) return;

      if (animFrame) cancelAnimationFrame(animFrame);
      const startLat = currentLat;
      const startLng = currentLng;
      const startTime = performance.now();
      const duration = 650;

      const step = (now) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const lat = startLat + (targetLat - startLat) * eased;
        const lng = startLng + (targetLng - startLng) * eased;
        courierMarker.setLatLng([lat, lng]);
        activeLeg.setLatLngs([[lat, lng], [dLat, dLng]]);
        currentLat = lat;
        currentLng = lng;
        if (t < 1) {
          animFrame = requestAnimationFrame(step);
        }
      };
      animFrame = requestAnimationFrame(step);
    },
    getRemainingMetrics() {
      const km = haversineKm(currentLat, currentLng, dLat, dLng) * 1.25;
      const eta = Math.max(1, Math.round((km / 28) * 60));
      return { km: Number(km.toFixed(2)), eta };
    }
  };
}

let activeWatchId = null;

export function startCourierGpsBroadcast(freightId, onPosition, onError) {
  if (!('geolocation' in navigator)) {
    showToast('Geolocalização não suportada neste dispositivo.', 'warning');
    return null;
  }
  stopCourierGpsBroadcast();

  activeWatchId = navigator.geolocation.watchPosition(
    async pos => {
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      const heading = pos.coords.heading || 0;
      await supabase
        .from('fretes')
        .update({
          entregador_lat: lat,
          entregador_lng: lng,
          entregador_heading: heading,
          ultima_atualizacao_gps: new Date().toISOString()
        })
        .eq('id', freightId);
      if (onPosition) onPosition({ lat, lng, heading });
    },
    err => {
      if (onError) onError(err);
    },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
  );

  return activeWatchId;
}

export function stopCourierGpsBroadcast() {
  if (activeWatchId !== null && 'geolocation' in navigator) {
    navigator.geolocation.clearWatch(activeWatchId);
    activeWatchId = null;
  }
}

export function simulateCourierMovement(freight, onStep, onComplete) {
  const oLat = Number(freight.entregador_lat || freight.origem_lat);
  const oLng = Number(freight.entregador_lng || freight.origem_lng);
  const dLat = Number(freight.destino_lat);
  const dLng = Number(freight.destino_lng);

  let step = 0;
  const totalSteps = 12;

  const timer = setInterval(async () => {
    step++;
    const progress = step / totalSteps;
    const jitter = step < totalSteps ? (Math.sin(step * 1.6) * 0.0007) : 0;
    const lat = Number((oLat + (dLat - oLat) * progress + jitter).toFixed(6));
    const lng = Number((oLng + (dLng - oLng) * progress - jitter).toFixed(6));

    const nextStatus =
      progress < 0.25 ? 'a_caminho_recolha' :
      progress < 0.4 ? 'recolhido' :
      progress < 0.9 ? 'em_transito' :
      progress < 1 ? 'chegou_destino' : 'entregue';

    await supabase
      .from('fretes')
      .update({
        entregador_lat: lat,
        entregador_lng: lng,
        status: nextStatus,
        ultima_atualizacao_gps: new Date().toISOString()
      })
      .eq('id', freight.id);

    if (step === 4) {
      await recordTrackingEvent({
        codigo_rastreio: freight.codigo_rastreio,
        tipo_referencia: 'frete',
        referencia_id: freight.id,
        status: 'recolhido',
        titulo: 'Encomenda recolhida pelo entregador',
        descricao: 'O motorista recolheu o pedido e iniciou a rota até si.',
        latitude: lat,
        longitude: lng
      });
    }
    if (step === 8) {
      await recordTrackingEvent({
        codigo_rastreio: freight.codigo_rastreio,
        tipo_referencia: 'frete',
        referencia_id: freight.id,
        status: 'em_transito',
        titulo: 'Entregador em trânsito',
        descricao: 'A acompanhar localização em tempo real no mapa.',
        latitude: lat,
        longitude: lng
      });
    }

    if (onStep) onStep({ lat, lng, status: nextStatus, progress });

    if (step >= totalSteps) {
      clearInterval(timer);
      if (freight.compra_id) {
        await supabase.from('compras').update({ status: 'entregue', status_rastreio: 'entregue' }).eq('id', freight.compra_id);
      }
      await recordTrackingEvent({
        codigo_rastreio: freight.codigo_rastreio,
        tipo_referencia: 'frete',
        referencia_id: freight.id,
        status: 'entregue',
        titulo: 'Entrega concluída com sucesso',
        descricao: 'Encomenda entregue no destino confirmado.',
        latitude: dLat,
        longitude: dLng
      });
      if (onComplete) onComplete();
    }
  }, 1500);

  return () => clearInterval(timer);
}
