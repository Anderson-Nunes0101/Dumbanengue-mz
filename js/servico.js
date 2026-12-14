import {
  supabase,
  ASSETS,
  formatMoney,
  escapeHtml,
  showToast,
  generateTrackingCode,
  safeInsert,
  recordTrackingEvent,
  createNotification,
  getSystemConfig,
  openAdminWhatsApp,
  getUserLocation
} from './supabase.js';

async function carregar() {
  const params = new URLSearchParams(location.search);
  const id = params.get('servico');
  const root = document.getElementById('conteudoServico');
  if (!id) {
    root.innerHTML = '<div class="alert alert-warning">Nenhum serviço especificado.</div>';
    return;
  }

  const { data: s, error } = await supabase
    .from('servicos')
    .select('*, profiles:vendedor_id (id,nome)')
    .eq('id', id)
    .single();

  if (error || !s) {
    root.innerHTML = '<div class="alert alert-danger">Serviço não encontrado.</div>';
    return;
  }

  let fotos = [];
  if (Array.isArray(s.fotos)) fotos = s.fotos;
  else if (typeof s.fotos === 'string') {
    try { fotos = JSON.parse(s.fotos || '[]') || []; } catch { fotos = []; }
  }
  const main = fotos[0] || ASSETS.serviceFallback;
  const systemConfig = await getSystemConfig();

  root.innerHTML = `
    <div class="row g-4 align-items-start tab-animate">
      <div class="col-lg-7">
        <div class="card border-0 shadow-sm overflow-hidden" style="border: 1px solid var(--border-hairline) !important; border-radius: var(--radius-lg);">
          <div style="aspect-ratio:4/3;background:var(--surface-alt);overflow:hidden;">
            <img id="imgMain" src="${escapeHtml(main)}" alt="${escapeHtml(s.titulo)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${ASSETS.serviceFallback}'" style="width:100%;height:100%;object-fit:cover;" />
          </div>
        </div>
        <div id="thumbs" class="d-flex gap-2 mt-3 flex-wrap"></div>
      </div>

      <div class="col-lg-5">
        <div class="card border-0 shadow-sm p-4" style="border: 1px solid var(--border-hairline) !important; border-radius: var(--radius-lg);">
          <div class="meta-line mb-2">
            <span>Serviço</span>
            <span class="meta-sep">·</span>
            <span>${escapeHtml(s.endereco || 'Moçambique')}</span>
          </div>
          <h2 class="h3 fw-bold mb-2">${escapeHtml(s.titulo)}</h2>
          <div class="meta-line mb-3">
            <span>Profissional: <strong class="text-dark">${escapeHtml(s.profiles?.nome || 'Vendedor')}</strong></span>
          </div>

          <div class="fs-3 fw-bold text-primary tabular-nums mb-3">${s.preco ? formatMoney(s.preco) : 'A combinar'}</div>
          <p class="text-muted mb-3" style="line-height:1.65;">${escapeHtml(s.descricao || '')}</p>

          <hr class="my-3">
          <div class="mb-2">
            <label class="form-label small fw-semibold">Seu Endereço / Localização</label>
            <div class="input-group input-group-sm">
              <input id="clienteEndereco" class="form-control" placeholder="Ex: Maputo, Polana, Rua...">
              <button type="button" class="btn btn-outline-primary" id="btnGpsCliente" title="Usar GPS"><i class="bi bi-crosshair"></i></button>
            </div>
            <input type="hidden" id="clienteLat">
            <input type="hidden" id="clienteLng">
          </div>

          <div class="mb-3">
            <label class="form-label small fw-semibold">Observações do Pedido</label>
            <textarea id="obsServico" class="form-control form-control-sm" rows="2" placeholder="Data desejada, detalhes do serviço..."></textarea>
          </div>

          <div class="p-3 rounded-3 mb-3 small" style="background: var(--surface-alt); border: 1px solid var(--border-hairline);">
            <i class="bi bi-shield-check text-primary me-1"></i>
            O pedido é analisado pelo Admin antes de ser enviado ao prestador. Você acompanha tudo com código de rastreio.
          </div>

          <button id="btnSolicitar" class="btn btn-primary w-100 py-2">
            <i class="bi bi-send me-1"></i>Solicitar Serviço com Rastreio
          </button>
        </div>
      </div>
    </div>
  `;

  const thumbs = document.getElementById('thumbs');
  fotos.forEach(u => {
    const d = document.createElement('div');
    d.style.width = '76px';
    d.style.height = '76px';
    d.className = 'rounded-3 overflow-hidden border';
    d.innerHTML = `<img src="${escapeHtml(u)}" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;cursor:pointer">`;
    const img = d.querySelector('img');
    if (img) img.onclick = () => { document.getElementById('imgMain').src = u; };
    thumbs.appendChild(d);
  });

  document.getElementById('btnGpsCliente').onclick = async () => {
    const btn = document.getElementById('btnGpsCliente');
    const prevHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>A localizar...';
    try {
      const loc = await getUserLocation();
      document.getElementById('clienteLat').value = loc.lat;
      document.getElementById('clienteLng').value = loc.lng;
      document.getElementById('clienteEndereco').value = loc.label || `GPS (${loc.lat}, ${loc.lng})`;
      showToast(loc.approximate ? 'Localização aproximada capturada!' : 'Localização capturada!');
    } catch (err) {
      showToast(err.message || 'Não foi possível obter GPS.', 'warning', true);
    } finally {
      btn.disabled = false;
      btn.innerHTML = prevHtml;
    }
  };

  document.getElementById('btnSolicitar').onclick = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user || null;
    if (!user) {
      showToast('Faça login para solicitar este serviço.', 'warning');
      setTimeout(() => { location.href = 'login.html'; }, 800);
      return;
    }

    const { data: existing } = await supabase
      .from('solicitacoes')
      .select('id, codigo_rastreio')
      .eq('cliente_id', user.id)
      .eq('servico_id', id)
      .in('status', ['pendente', 'aguardando_aprovacao', 'aprovado_admin', 'aceita', 'em_andamento'])
      .limit(1)
      .maybeSingle();

    if (existing) {
      showToast('Já possui uma solicitação ativa para este serviço.', 'info');
      return;
    }

    const codigo = generateTrackingCode('SRV');
    const autoApprove = Boolean(systemConfig.auto_aprovar_pedidos);
    const statusInicial = autoApprove ? 'aprovado_admin' : 'pendente';
    const lat = Number(document.getElementById('clienteLat').value) || null;
    const lng = Number(document.getElementById('clienteLng').value) || null;
    const enderecoCli = document.getElementById('clienteEndereco').value.trim();
    const obs = document.getElementById('obsServico').value.trim();

    const primaryPayload = {
      cliente_id: user.id,
      servico_id: id,
      vendedor_id: s.vendedor_id,
      status: statusInicial,
      codigo_rastreio: codigo,
      aprovado_admin: autoApprove,
      aprovado_admin_em: autoApprove ? new Date().toISOString() : null,
      endereco_cliente: enderecoCli || null,
      cliente_lat: lat,
      cliente_lng: lng,
      observacoes: obs || null
    };

    const fallbackPayload = {
      cliente_id: user.id,
      servico_id: id,
      vendedor_id: s.vendedor_id,
      status: statusInicial
    };

    const { data: created, error: insertError } = await safeInsert('solicitacoes', primaryPayload, fallbackPayload);
    if (insertError) {
      showToast('Erro ao registrar solicitação: ' + insertError.message, 'danger');
      return;
    }

    await recordTrackingEvent({
      codigo_rastreio: codigo,
      tipo_referencia: 'servico',
      referencia_id: created?.id || null,
      status: statusInicial,
      titulo: autoApprove ? 'Serviço aprovado automaticamente' : 'Solicitação enviada para aprovação do Admin',
      descricao: `${s.titulo}${enderecoCli ? ' · ' + enderecoCli : ''}`,
      latitude: lat,
      longitude: lng,
      ator_id: user.id
    });

    await createNotification({
      user_id: user.id,
      titulo: 'Solicitação de serviço criada',
      mensagem: `Código ${codigo} (${s.titulo}). Acompanhe o estado em Rastreio.`,
      tipo: 'success',
      link: `rastreio.html?codigo=${codigo}`
    });

    const waMsg = [
      'Olá Admin! Nova solicitação de serviço no Dumbanengue-mz:',
      `• Serviço: ${s.titulo}`,
      `• Código: ${codigo}`,
      `• Cliente: ${user.email || user.id}`
    ].join('\n');
    const waUrl = openAdminWhatsApp(waMsg);

    showToast(
      `Solicitação ${codigo} registada! A abrir WhatsApp do Admin.`,
      'success',
      true,
      { label: 'Abrir WhatsApp do Admin', href: waUrl }
    );
    setTimeout(() => {
      location.href = `rastreio.html?codigo=${encodeURIComponent(codigo)}`;
    }, 1500);
  };
}

carregar();
