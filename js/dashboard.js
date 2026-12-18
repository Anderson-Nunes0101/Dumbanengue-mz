import {
  supabase,
  ASSETS,
  WHATSAPP_ADMIN,
  PRECO_SUBSCRICAO,
  announceText,
  showToast,
  formatMoney,
  formatDate,
  escapeHtml,
  safeHref,
  checkAndAutoExpireProfile,
  getUserNotifications,
  createNotification,
  notifyAllAdmins,
  writeSystemLog,
  recordTrackingEvent,
  isPurchaseVisibleToSeller,
  isServiceVisibleToSeller,
  getStatusMeta,
  isCanceledStatus,
  getSystemConfig,
  safeQuery,
  safeUpdate,
  openAdminWhatsApp,
  getUserLocation,
  fetchProductsMapForItems,
  extractProductThumb,
  getOrderStateMaps,
  resolveOrderItemsWithAvailability,
  getEffectiveOrderStatus,
  recalculateOrderTotals,
  setOrderItemAvailability,
  recordOrderClientDecision,
  isStaffUser,
  getFreightAssignmentsMap,
  getStoreStarsMap,
  getDeliveryReceiptAndRatingsMap,
  confirmClientDeliveryReceived,
  submitDeliveryRating,
  renderDeliveryFeedbackFormHtml,
  bindDeliveryFeedbackForm,
  readDeliveryFeedbackForm,
  orderHasFreight
} from './supabase.js';
import { startCourierGpsBroadcast, stopCourierGpsBroadcast } from './frete.js';

let user = null;
let perfil = null;
let systemConfig = await getSystemConfig();
let broadcastingFreightId = null;

async function carregarPerfil() {
  const { data: p, error } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (error || !p) {
    showToast('Não foi possível carregar o perfil.', 'danger');
    await supabase.auth.signOut();
    location.replace('login.html');
    return false;
  }
  perfil = p;

  if (perfil.role === 'admin') {
    // Allow admin quick link if they visit dashboard
    const nav = document.querySelector('.site-nav-links');
    if (nav && !nav.querySelector('[href="admin.html"]')) {
      nav.insertAdjacentHTML('beforeend', '<a href="admin.html" class="site-nav-link fw-bold text-primary">Painel Admin</a>');
    }
  } else if (isStaffUser(perfil, user)) {
    const nav = document.querySelector('.site-nav-links');
    if (nav && !nav.querySelector('[href="funcionario.html"]')) {
      nav.insertAdjacentHTML('beforeend', '<a href="funcionario.html" class="site-nav-link fw-bold text-primary">Painel Funcionário</a>');
    }
  }

  // Automatic invite code generation
  if (!perfil.convite_codigo) {
    const code = `DUM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    await supabase.from('profiles').update({ convite_codigo: code }).eq('id', user.id);
    perfil.convite_codigo = code;
  }

  // Automatic expiration check
  if (systemConfig.auto_expirar_subscricoes !== false) {
    const { expiredItems } = await checkAndAutoExpireProfile(perfil);
    if (expiredItems.length) {
      showToast(`Atenção: ${expiredItems.join(' e ')} expirou automaticamente.`, 'warning');
    }
  }

  await refreshNotifBadge();
  return true;
}

async function refreshNotifBadge() {
  const list = await getUserNotifications(user.id);
  const unread = list.filter(n => !n.lida).length;
  const el = document.getElementById('notifCount');
  if (el) el.textContent = unread > 0 ? String(unread) : '0';
}

function statusBadge(status = 'pendente') {
  const meta = getStatusMeta(status);
  return `<span class="status-label ${meta.cls}"><i class="bi ${meta.icon}"></i>${escapeHtml(meta.label)}</span>`;
}

function render(tab) {
  const c = document.getElementById('conteudo');
  document.querySelectorAll('#menu .dash-nav-btn').forEach(x => x.classList.toggle('active', x.dataset.tab === tab));
  if (tab === 'perfil') return tabPerfil(c);
  if (tab === 'notificacoes') return tabNotificacoes(c);
  if (tab === 'publicar') return tabPublicar(c);
  if (tab === 'publicarProduto') return tabPublicarProduto(c);
  if (tab === 'meus') return tabMeus(c);
  if (tab === 'meusProdutos') return tabMeusProdutos(c);
  if (tab === 'lojas') return tabLojas(c);
  if (tab === 'solicitacoes') return tabSolicitacoes(c);
  if (tab === 'compras') return tabCompras(c);
  if (tab === 'fretes') return tabFretes(c);
  if (tab === 'subscricao') return tabSubscricao(c);
  if (tab === 'estatisticas') return tabEstatisticas(c);
}



function tabPerfil(c) {
  const expiracao = perfil.subscricao_expira_em ? formatDate(perfil.subscricao_expira_em) : 'Sem prazo';
  const lojaExp = perfil.loja_subscricao_expira_em ? formatDate(perfil.loja_subscricao_expira_em) : 'Sem prazo';
  c.innerHTML = `
    <div class="card border-0 shadow-sm tab-animate" style="border: 1px solid var(--border-hairline) !important;">
      <div class="card-body p-4">
        <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
          <h5 class="mb-0">Meu Perfil</h5>
          <span class="status-label info">${escapeHtml(perfil.role)}</span>
        </div>
        <div class="row g-4">
          <div class="col-md-6">
            <div class="mb-2"><small class="text-muted d-block">Nome</small><strong>${escapeHtml(perfil.nome || '—')}</strong></div>
            <div class="mb-2"><small class="text-muted d-block">Email</small><strong>${escapeHtml(perfil.email || '—')}</strong></div>
            <div class="mb-2"><small class="text-muted d-block">Telefone</small><strong class="tabular-nums">${escapeHtml(perfil.numero || '—')}</strong></div>
          </div>
          <div class="col-md-6">
            <div class="mb-2">
              <small class="text-muted d-block">Subscrição de Vendedor</small>
              ${perfil.subscricao_ativa ? '<span class="status-label success">Ativa</span>' : '<span class="status-label neutral">Inativa</span>'}
              <span class="small text-muted ms-2 tabular-nums">Expira: ${expiracao}</span>
            </div>
            <div class="mb-2">
              <small class="text-muted d-block">Subscrição de Loja</small>
              ${perfil.loja_subscricao_ativa ? '<span class="status-label success">Ativa</span>' : '<span class="status-label neutral">Inativa</span>'}
              <span class="small text-muted ms-2 tabular-nums">Expira: ${lojaExp}</span>
            </div>
            <div class="mt-3">
              <small class="text-muted d-block mb-1">Código de convite</small>
              <div class="d-flex gap-2 align-items-center flex-wrap">
                <code class="px-2 py-1 rounded bg-light border tabular-nums">${escapeHtml(perfil.convite_codigo || '—')}</code>
                ${perfil.role === 'vendedor' ? `
                  <button class="btn btn-outline-primary btn-sm" id="btnCopiarCodigo">Copiar código</button>
                  <button class="btn btn-outline-secondary btn-sm" id="btnCopiarLink">Copiar link</button>
                ` : ''}
              </div>
              ${perfil.role === 'vendedor' ? `<div class="small text-muted mt-1">Registados via seu convite: <strong class="tabular-nums" id="convitesCount">0</strong></div>` : ''}
            </div>
          </div>
        </div>
      </div>
    </div>`;

  const btnCopiar = document.getElementById('btnCopiarCodigo');
  if (btnCopiar) {
    btnCopiar.onclick = async () => {
      await navigator.clipboard.writeText(perfil.convite_codigo);
      showToast('Código copiado!', 'success', true);
    };
  }

  const btnCopiarLink = document.getElementById('btnCopiarLink');
  if (btnCopiarLink) {
    const base = location.origin + location.pathname.replace(/\/[^/]*$/, '/');
    const inviteUrl = `${base}cadastro.html?ref=${perfil.convite_codigo}`;
    btnCopiarLink.onclick = async () => {
      await navigator.clipboard.writeText(inviteUrl);
      showToast('Link de convite copiado!', 'success', true);
    };
    supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('convite_codigo_usado', perfil.convite_codigo)
      .then(({ count }) => {
        const el = document.getElementById('convitesCount');
        if (el) el.textContent = String(count || 0);
      });
  }
}

async function tabNotificacoes(c) {
  const list = await getUserNotifications(user.id);
  c.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h5 class="mb-0">Notificações</h5>
      ${list.some(n => !n.lida) ? '<button class="btn btn-sm btn-outline-primary" id="btnMarcarLidas">Marcar todas como lidas</button>' : ''}
    </div>
    <div class="tab-animate">
      ${list.length ? list.map(n => `
        <div class="card border-0 shadow-sm mb-2" style="border: 1px solid var(--border-hairline) !important;">
          <div class="card-body d-flex justify-content-between align-items-start gap-3">
            <div>
              <div class="fw-semibold">${escapeHtml(n.titulo)} ${!n.lida ? '<span class="text-primary small fw-bold">· Nova</span>' : ''}</div>
              <div class="small text-muted">${escapeHtml(n.mensagem)}</div>
              <div class="small text-muted tabular-nums mt-1">${formatDate(n.criado_em)}</div>
            </div>
            ${n.link ? `<a href="${escapeHtml(safeHref(n.link))}" class="btn btn-sm btn-outline-primary">Abrir</a>` : ''}
          </div>
        </div>`).join('') : '<div class="alert alert-info">Nenhuma notificação no momento.</div>'}
    </div>
  `;

  const btn = document.getElementById('btnMarcarLidas');
  if (btn) {
    btn.onclick = async () => {
      await safeQuery(supabase.from('notificacoes').update({ lida: true }).eq('user_id', user.id));
      await refreshNotifBadge();
      tabNotificacoes(c);
    };
  }
}

async function tabPublicar(c) {
  if (perfil.role === 'cliente') {
    c.innerHTML = '<div class="alert alert-warning">Apenas vendedores podem publicar serviços.</div>';
    return;
  }
  if (!perfil.subscricao_ativa) {
    c.innerHTML = '<div class="alert alert-warning">Precisa de subscrição ativa. Vá a "Subscrição" para ativar.</div>';
    return;
  }

  const { data: cats } = await supabase.from('categorias').select('*');
  c.innerHTML = `
    <div class="card border-0 shadow-sm tab-animate" style="border: 1px solid var(--border-hairline) !important;">
      <div class="card-body p-4">
        <h5 class="mb-3">Publicar Serviço</h5>
        <form id="formServico">
          <input class="form-control mb-2" name="titulo" placeholder="Título do serviço" required>
          <textarea class="form-control mb-2" name="descricao" placeholder="Descrição detalhada, condições, horários..." rows="3" required></textarea>
          <div class="row g-2 mb-2">
            <div class="col-md-6"><input class="form-control" name="preco" type="number" step="0.01" placeholder="Preço (mzn)"></div>
            <div class="col-md-6">
              <select class="form-select" name="categoria_id" required>
                <option value="">Categoria...</option>
                ${(cats || []).map(x => `<option value="${x.id}">${escapeHtml(x.nome)}</option>`).join('')}
              </select>
            </div>
          </div>
          <label class="form-label small fw-semibold">Fotos (máx 5)</label>
          <input type="file" class="form-control mb-2" id="fotos" accept="image/*" multiple>
          <div id="previewContainer" class="mb-2 d-flex gap-2 flex-wrap"></div>
          <div class="progress mb-2" style="height: 8px; display: none" id="uploadProgress">
            <div class="progress-bar" role="progressbar" style="width: 0%"></div>
          </div>
          <label class="form-label small fw-semibold">Localização</label>
          <div class="input-group mb-2">
            <input class="form-control" id="endereco" placeholder="Ex: Maputo, Marracuene">
            <button type="button" class="btn btn-outline-primary" id="btnGeo"><i class="bi bi-crosshair me-1"></i>GPS Atual</button>
          </div>
          <input type="hidden" id="lat"><input type="hidden" id="lng">
          <div id="mapaPreview" class="mb-3 small text-muted"></div>
          <button type="submit" id="btnPublicar" class="btn btn-primary w-100">Publicar Serviço</button>
        </form>
        <div id="msgPub" class="mt-2"></div>
      </div>
    </div>`;

  document.getElementById('btnGeo').onclick = async () => {
    try {
      const loc = await getUserLocation();
      document.getElementById('lat').value = loc.lat;
      document.getElementById('lng').value = loc.lng;
      document.getElementById('mapaPreview').textContent = `GPS definido: ${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`;
      showToast('Localização capturada!');
    } catch (err) {
      showToast(err.message || 'Não foi possível obter GPS.', 'warning', true);
    }
  };

  let filesSelected = [];
  const fotosInput = document.getElementById('fotos');
  const previewContainer = document.getElementById('previewContainer');

  function renderPreviews() {
    previewContainer.innerHTML = '';
    filesSelected.forEach((file, idx) => {
      const reader = new FileReader();
      const box = document.createElement('div');
      box.className = 'border rounded p-1';
      reader.onload = ev => {
        box.innerHTML = `
          <img src="${ev.target.result}" style="width:100%;height:76px;object-fit:cover;border-radius:6px;">
          <button class="btn btn-sm btn-outline-danger w-100 mt-1 btn-remove" type="button">Remover</button>
        `;
        box.querySelector('.btn-remove').onclick = () => {
          filesSelected.splice(idx, 1);
          renderPreviews();
          fotosInput.value = '';
        };
      };
      reader.readAsDataURL(file);
      previewContainer.appendChild(box);
    });
  }

  fotosInput.onchange = () => {
    const files = Array.from(fotosInput.files);
    if (files.length > 5) {
      showToast('Máximo de 5 fotos permitidas.', 'warning');
      fotosInput.value = '';
      return;
    }
    filesSelected = files;
    renderPreviews();
  };

  document.getElementById('formServico').onsubmit = async e => {
    e.preventDefault();
    const submitBtn = document.getElementById('btnPublicar');
    const form = new FormData(e.target);

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="loading-spinner me-2"></span>Publicando...';

    const urls = [];
    const progressEl = document.getElementById('uploadProgress');
    const progressBar = progressEl.querySelector('.progress-bar');
    if (filesSelected.length) {
      progressEl.style.display = 'block';
    }

    for (let i = 0; i < filesSelected.length; i++) {
      const file = filesSelected[i];
      const safeName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_');
      const path = `${user.id}/${Date.now()}_${safeName}`;
      const { data, error } = await supabase.storage.from('servicos').upload(path, file);
      if (!error && data) {
        const { data: urlData } = supabase.storage.from('servicos').getPublicUrl(path);
        if (urlData?.publicUrl) urls.push(urlData.publicUrl);
      }
      progressBar.style.width = `${Math.round(((i + 1) / filesSelected.length) * 100)}%`;
    }

    const { data: createdServ, error: insertError } = await supabase.from('servicos').insert({
      vendedor_id: user.id,
      titulo: form.get('titulo'),
      descricao: form.get('descricao'),
      preco: form.get('preco') ? Number(form.get('preco')) : null,
      categoria_id: Number(form.get('categoria_id')),
      fotos: urls,
      endereco: document.getElementById('endereco').value,
      latitude: Number(document.getElementById('lat').value) || null,
      longitude: Number(document.getElementById('lng').value) || null,
      ativo: true
    }).select().single();

    if (insertError) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Publicar Serviço';
      showToast(insertError.message, 'danger');
      return;
    }

    showToast('Serviço publicado com sucesso!', 'success', true);
    render('meus');
  };
}

async function tabMeus(c) {
  const { data } = await supabase.from('servicos').select('*').eq('vendedor_id', user.id).order('criado_em', { ascending: false });
  c.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h5 class="mb-0">Meus Serviços</h5>
      <span class="small text-muted tabular-nums">${data?.length || 0} publicado(s)</span>
    </div>
    <div class="tab-animate">
      ${(data || []).length ? (data || []).map(s => `
        <div class="card border-0 shadow-sm mb-2" style="border: 1px solid var(--border-hairline) !important;">
          <div class="card-body d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div>
              <strong>${escapeHtml(s.titulo)}</strong>
              <div class="small text-muted">${escapeHtml((s.descricao || '').slice(0, 80))}</div>
              <div class="mt-2 d-flex align-items-center gap-2">
                <span class="status-label ${s.ativo ? 'success' : 'neutral'}">${s.ativo ? 'Ativo' : 'Oculto'}</span>
                <span class="tabular-nums small fw-semibold text-primary">${s.preco ? formatMoney(s.preco) : 'A combinar'}</span>
              </div>
            </div>
            <div class="d-flex gap-2">
              <a href="servico.html?servico=${s.id}" class="btn btn-sm btn-outline-primary">Abrir</a>
              <button class="btn btn-sm btn-outline-danger btnDel" data-id="${s.id}">Eliminar</button>
            </div>
          </div>
        </div>`).join('') : '<div class="alert alert-info">Nada publicado ainda.</div>'}
    </div>`;

  document.querySelectorAll('.btnDel').forEach(b => b.onclick = async () => {
    await supabase.from('servicos').delete().eq('id', b.dataset.id);
    showToast('Serviço eliminado.');
    tabMeus(c);
  });
}

async function tabPublicarProduto(c) {
  if (perfil.role === 'cliente') {
    c.innerHTML = '<div class="alert alert-warning">Apenas vendedores podem publicar produtos.</div>';
    return;
  }
  if (!perfil.subscricao_ativa) {
    c.innerHTML = '<div class="alert alert-warning">Precisa de subscrição ativa para publicar produtos.</div>';
    return;
  }

  const [{ data: cats }, { data: lojas }] = await Promise.all([
    supabase.from('categorias').select('*'),
    supabase.from('lojas').select('id,nome,status').eq('vendedor_id', user.id).eq('status', 'aprovada')
  ]);

  c.innerHTML = `
    <div class="card border-0 shadow-sm tab-animate" style="border: 1px solid var(--border-hairline) !important;">
      <div class="card-body p-4">
        <h5 class="mb-3">Publicar Produto</h5>
        <form id="formProduto">
          <input class="form-control mb-2" name="nome" placeholder="Nome do produto" required>
          <textarea class="form-control mb-2" name="descricao" rows="3" placeholder="Descrição detalhada" required></textarea>
          <div class="row g-2 mb-2">
            <div class="col-md-6"><input class="form-control" name="preco" type="number" step="0.01" placeholder="Preço (mzn)" required></div>
            <div class="col-md-6">
              <select class="form-select" name="tipo_entrega" required>
                <option value="imediata">Entrega imediata</option>
                <option value="encomenda">Encomenda (15+ dias)</option>
              </select>
            </div>
          </div>
          <div class="row g-2 mb-2">
            <div class="col-md-6">
              <select class="form-select" name="categoria_id" required>
                <option value="">Categoria...</option>
                ${(cats || []).map(x => `<option value="${x.id}">${escapeHtml(x.nome)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-6">
              <select class="form-select" name="loja_id">
                <option value="">Sem loja específica</option>
                ${(lojas || []).map(x => `<option value="${x.id}">${escapeHtml(x.nome)}</option>`).join('')}
              </select>
            </div>
          </div>
          <label class="form-label small fw-semibold">Fotos</label>
          <input type="file" class="form-control mb-2" id="fotosProduto" accept="image/*" multiple>
          <div id="previewProduto" class="mb-2 d-flex gap-2 flex-wrap"></div>
          <div class="progress mb-2" style="height: 8px; display: none" id="uploadProgressProduto">
            <div class="progress-bar" role="progressbar" style="width: 0%"></div>
          </div>
          <button type="submit" class="btn btn-primary w-100" id="btnPublicarProduto">Publicar Produto</button>
        </form>
      </div>
    </div>`;

  let filesSelected = [];
  const fotosInput = document.getElementById('fotosProduto');
  const previewContainer = document.getElementById('previewProduto');

  function renderPreviews() {
    previewContainer.innerHTML = '';
    filesSelected.forEach((file, idx) => {
      const reader = new FileReader();
      const box = document.createElement('div');
      box.className = 'border rounded p-1';
      reader.onload = ev => {
        box.innerHTML = `
          <img src="${ev.target.result}" style="width:100%;height:76px;object-fit:cover;border-radius:6px;">
          <button class="btn btn-sm btn-outline-danger w-100 mt-1 btn-remove" type="button">Remover</button>
        `;
        box.querySelector('.btn-remove').onclick = () => {
          filesSelected.splice(idx, 1);
          renderPreviews();
          fotosInput.value = '';
        };
      };
      reader.readAsDataURL(file);
      previewContainer.appendChild(box);
    });
  }

  fotosInput.onchange = () => {
    filesSelected = Array.from(fotosInput.files || []);
    renderPreviews();
  };

  document.getElementById('formProduto').onsubmit = async e => {
    e.preventDefault();
    const form = new FormData(e.target);
    const btn = document.getElementById('btnPublicarProduto');
    btn.disabled = true;
    btn.innerHTML = '<span class="loading-spinner me-2"></span>Publicando...';

    const urls = [];
    const progressEl = document.getElementById('uploadProgressProduto');
    const progressBar = progressEl.querySelector('.progress-bar');
    if (filesSelected.length) progressEl.style.display = 'block';

    for (let i = 0; i < filesSelected.length; i++) {
      const file = filesSelected[i];
      const path = `${user.id}/prod_${Date.now()}_${i}_${file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;
      const { data, error } = await supabase.storage.from('servicos').upload(path, file);
      if (!error && data) {
        const { data: urlData } = supabase.storage.from('servicos').getPublicUrl(path);
        if (urlData?.publicUrl) urls.push(urlData.publicUrl);
      }
      progressBar.style.width = `${Math.round(((i + 1) / filesSelected.length) * 100)}%`;
    }

    const { data: createdProd, error } = await supabase.from('produtos').insert({
      vendedor_id: user.id,
      loja_id: form.get('loja_id') ? Number(form.get('loja_id')) : null,
      nome: form.get('nome'),
      descricao: form.get('descricao'),
      preco: Number(form.get('preco')),
      categoria_id: Number(form.get('categoria_id')),
      tipo_entrega: form.get('tipo_entrega'),
      fotos: urls,
      ativo: true
    }).select().single();

    if (error) {
      btn.disabled = false;
      btn.textContent = 'Publicar Produto';
      showToast(error.message, 'danger');
      return;
    }

    showToast('Produto publicado com sucesso!', 'success', true);
    render('meusProdutos');
  };
}

async function tabMeusProdutos(c) {
  const { data } = await supabase.from('produtos').select('*').eq('vendedor_id', user.id).order('criado_em', { ascending: false });
  c.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h5 class="mb-0">Meus Produtos</h5>
      <span class="small text-muted tabular-nums">${data?.length || 0} produto(s)</span>
    </div>
    <div class="tab-animate">
      ${(data || []).length ? (data || []).map(p => `
        <div class="card border-0 shadow-sm mb-2" style="border: 1px solid var(--border-hairline) !important;">
          <div class="card-body d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div>
              <strong>${escapeHtml(p.nome)}</strong>
              <div class="small text-muted">${escapeHtml((p.descricao || '').slice(0, 75))}</div>
              <div class="mt-2 d-flex gap-2 align-items-center">
                <span class="tabular-nums fw-bold text-primary">${formatMoney(p.preco)}</span>
                <span class="status-label neutral">${escapeHtml(p.tipo_entrega || 'imediata')}</span>
              </div>
            </div>
            <div class="d-flex gap-2">
              <a href="produto.html?produto=${p.id}" class="btn btn-sm btn-outline-primary">Abrir</a>
              <button class="btn btn-sm btn-outline-danger btnDelProduto" data-id="${p.id}">Eliminar</button>
            </div>
          </div>
        </div>`).join('') : '<div class="alert alert-info">Nenhum produto publicado.</div>'}
    </div>`;

  document.querySelectorAll('.btnDelProduto').forEach(b => b.onclick = async () => {
    await supabase.from('produtos').delete().eq('id', Number(b.dataset.id));
    showToast('Produto eliminado.');
    tabMeusProdutos(c);
  });
}

async function tabLojas(c) {
  if (perfil.role !== 'vendedor') {
    c.innerHTML = '<div class="alert alert-warning">Apenas vendedores podem gerir lojas.</div>';
    return;
  }

  const { data: lojas } = await supabase.from('lojas').select('*').eq('vendedor_id', user.id).order('criado_em', { ascending: false });
  const lojaStarsMap = await getStoreStarsMap((lojas || []).map(l => l.id), user.id);
  const existingStore = (lojas || [])[0] || null;

  c.innerHTML = `
    <div class="card border-0 shadow-sm mb-4 tab-animate" style="border: 1px solid var(--border-hairline) !important;">
      <div class="card-body p-4">
        <h5 class="mb-2"><i class="bi bi-shop-window text-primary me-2"></i>${existingStore ? 'Personalizar &amp; Gerir Loja' : 'Criar Nova Loja'}</h5>
        <p class="small text-muted mb-3">Configure identidade visual, horário e localização GPS para cálculo automático de fretes.</p>

        <form id="formLoja">
          <div class="row g-2 mb-2">
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Tipo</label>
              <select class="form-select" name="tipo" required>
                <option value="loja" ${existingStore?.tipo === 'loja' ? 'selected' : ''}>Loja</option>
                <option value="restaurante" ${existingStore?.tipo === 'restaurante' ? 'selected' : ''}>Restaurante</option>
                <option value="salao" ${existingStore?.tipo === 'salao' ? 'selected' : ''}>Salão</option>
                <option value="servicos" ${existingStore?.tipo === 'servicos' ? 'selected' : ''}>Serviços</option>
                <option value="outros" ${existingStore?.tipo === 'outros' ? 'selected' : ''}>Outros</option>
              </select>
            </div>
            <div class="col-md-5">
              <label class="form-label small fw-semibold">Nome da Loja</label>
              <input class="form-control" name="nome" value="${escapeHtml(existingStore?.nome || '')}" placeholder="Nome da loja" required>
            </div>
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Cor Tema</label>
              <input type="color" class="form-control form-control-color w-100" name="cor_tema" value="${escapeHtml(existingStore?.cor_tema || '#0f766e')}">
            </div>
          </div>

          <div class="mb-2">
            <label class="form-label small fw-semibold">Descrição</label>
            <textarea class="form-control" name="descricao" rows="2" placeholder="Descrição da loja" required>${escapeHtml(existingStore?.descricao || '')}</textarea>
          </div>

          <div class="row g-2 mb-3">
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Horário</label>
              <input class="form-control" name="horario" value="${escapeHtml(existingStore?.horario || '08:00 - 18:00')}">
            </div>
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Telefone / WhatsApp</label>
              <input class="form-control" name="telefone" value="${escapeHtml(existingStore?.telefone || perfil.numero || '')}">
            </div>
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Endereço / Bairro</label>
              <div class="input-group">
                <input class="form-control" name="endereco" id="lojaEndereco" value="${escapeHtml(existingStore?.endereco || '')}" placeholder="Maputo, Polana...">
                <button type="button" class="btn btn-outline-primary" id="btnGpsLoja" title="GPS da Loja"><i class="bi bi-crosshair"></i></button>
              </div>
              <input type="hidden" name="latitude" id="lojaLat" value="${existingStore?.latitude || ''}">
              <input type="hidden" name="longitude" id="lojaLng" value="${existingStore?.longitude || ''}">
            </div>
          </div>

          <button class="btn btn-primary" type="submit">
            ${existingStore ? 'Guardar Alterações da Loja' : 'Solicitar Aprovação da Loja'}
          </button>
        </form>
      </div>
    </div>

    ${(lojas || []).map(loja => {
      const sInfo = lojaStarsMap.get(String(loja.id)) || { count: 0 };
      return `
      <div class="card border-0 shadow-sm mb-3" style="border: 1px solid var(--border-hairline) !important;">
        <div class="card-body d-flex justify-content-between align-items-center flex-wrap gap-2">
          <div class="d-flex align-items-center gap-3">
            <div class="store-monogram" style="background:${escapeHtml(loja.cor_tema || '#0f766e')};width:48px;height:48px;font-size:1.1rem;border-radius:12px;">
              ${escapeHtml((loja.nome || 'L').charAt(0).toUpperCase())}
            </div>
            <div>
              <strong>${escapeHtml(loja.nome)}</strong>
              <div class="small text-muted">${escapeHtml(loja.tipo || 'Loja')} · ${escapeHtml(loja.endereco || 'Moçambique')}</div>
              <div class="mt-1 d-flex flex-wrap gap-2 align-items-center">
                ${statusBadge(loja.status || 'pendente')}
                <span class="status-label warning text-dark"><i class="bi bi-star-fill text-warning"></i><span class="tabular-nums">${sInfo.count}</span> estrela(s)</span>
              </div>
            </div>
          </div>
          <div class="d-flex gap-2">
            <button class="btn btn-sm btn-outline-primary btnCopyLoja" data-id="${loja.id}">Copiar link</button>
            <a href="loja.html?loja=${loja.id}" class="btn btn-sm btn-primary">Abrir Vitrine</a>
          </div>
        </div>
      </div>`;
    }).join('')}`;

  document.getElementById('btnGpsLoja').onclick = async () => {
    try {
      const loc = await getUserLocation();
      document.getElementById('lojaLat').value = loc.lat;
      document.getElementById('lojaLng').value = loc.lng;
      showToast('Coordenadas GPS da loja capturadas!');
    } catch (err) {
      showToast(err.message || 'Não foi possível obter GPS.', 'warning', true);
    }
  };

  document.getElementById('formLoja').onsubmit = async e => {
    e.preventDefault();
    const form = new FormData(e.target);

    if (existingStore) {
      const fullUpdate = {
        tipo: form.get('tipo'),
        nome: form.get('nome'),
        descricao: form.get('descricao'),
        cor_tema: form.get('cor_tema'),
        horario: form.get('horario'),
        telefone: form.get('telefone'),
        endereco: form.get('endereco'),
        latitude: form.get('latitude') ? Number(form.get('latitude')) : null,
        longitude: form.get('longitude') ? Number(form.get('longitude')) : null
      };
      const { error } = await supabase.from('lojas').update(fullUpdate).eq('id', existingStore.id);
      if (error) {
        // Fallback to core columns if SQL migration not run yet
        await supabase.from('lojas').update({
          tipo: form.get('tipo'),
          nome: form.get('nome'),
          descricao: form.get('descricao')
        }).eq('id', existingStore.id);
      }
      showToast('Loja atualizada!', 'success', true);
      tabLojas(c);
      return;
    }

    if (!perfil.loja_subscricao_ativa) {
      showToast('Precisa de subscrição de loja ativa (vá a Subscrição).', 'warning');
      return;
    }

    const { data: createdLoja, error } = await supabase.from('lojas').insert({
      vendedor_id: user.id,
      tipo: form.get('tipo'),
      nome: form.get('nome'),
      descricao: form.get('descricao'),
      status: 'pendente'
    }).select().single();
    if (error) {
      showToast(error.message, 'danger');
      return;
    }
    const waUrl = openAdminWhatsApp([
      'Olá Admin! Nova solicitação de loja no Dumbanengue-mz:',
      `• Loja: ${form.get('nome')}`,
      `• Vendedor: ${perfil.email || perfil.nome}`
    ].join('\n'));
    showToast('Loja enviada para aprovação do Admin!', 'success', true, { label: 'Abrir WhatsApp do Admin', href: waUrl });
    tabLojas(c);
  };

  document.querySelectorAll('.btnCopyLoja').forEach(btn => {
    btn.onclick = async () => {
      const link = `${location.origin}${location.pathname.replace(/\/[^/]*$/, '/')}loja.html?loja=${btn.dataset.id}`;
      await navigator.clipboard.writeText(link);
      showToast('Link da loja copiado!');
    };
  });
}

// CRITICAL APPROVAL GATE: Sellers ONLY see service requests AFTER Admin approves!
async function tabSolicitacoes(c) {
  if (perfil.role === 'vendedor') {
    const { data } = await supabase
      .from('solicitacoes')
      .select('*, servicos(titulo), profiles:cliente_id(nome,numero)')
      .eq('vendedor_id', user.id)
      .order('criado_em', { ascending: false });

    const aprovadas = (data || []).filter(isServiceVisibleToSeller);

    c.innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
        <div>
          <h5 class="mb-0">Solicitações Aprovadas pelo Admin</h5>
          <small class="text-muted">Novos pedidos só aparecem aqui após revisão e aprovação do Admin.</small>
        </div>
        <span class="small text-muted tabular-nums">${aprovadas.length} visível(is)</span>
      </div>
      <div class="tab-animate">
        ${aprovadas.length ? aprovadas.map(s => {
          const st = String(s.status || '').toLowerCase();
          const code = s.codigo_rastreio || `SRV-${s.id}`;
          return `
            <div class="card border-0 shadow-sm mb-3" style="border: 1px solid var(--border-hairline) !important;">
              <div class="card-body">
                <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                  <div>
                    <div class="meta-line mb-1">
                      <span class="tabular-nums fw-semibold text-dark">${escapeHtml(code)}</span>
                      <span class="meta-sep">·</span>
                      <span>${formatDate(s.criado_em)}</span>
                    </div>
                    <strong>${escapeHtml(s.servicos?.titulo || 'Serviço')}</strong>
                  </div>
                  ${statusBadge(s.status)}
                </div>
                <div class="small text-muted mb-2">
                  Cliente: <strong>${escapeHtml(s.profiles?.nome || '—')}</strong> · ${escapeHtml(s.profiles?.numero || '—')}
                  ${s.endereco_cliente ? ` · ${escapeHtml(s.endereco_cliente)}` : ''}
                </div>
                ${s.observacoes ? `<div class="small bg-light p-2 rounded mb-3">Obs: ${escapeHtml(s.observacoes)}</div>` : ''}
                <div class="d-flex gap-2 flex-wrap">
                  ${st === 'aprovado_admin' ? `<button class="btn btn-sm btn-primary btnAccept" data-id="${s.id}" data-code="${escapeHtml(code)}" data-cli="${s.cliente_id}">Aceitar Serviço</button>` : ''}
                  ${st === 'aceita' ? `<button class="btn btn-sm btn-primary btnStart" data-id="${s.id}" data-code="${escapeHtml(code)}" data-cli="${s.cliente_id}">Iniciar / A Caminho</button>` : ''}
                  ${['aceita', 'em_andamento'].includes(st) ? `<button class="btn btn-sm btn-success btnComplete" data-id="${s.id}" data-code="${escapeHtml(code)}" data-cli="${s.cliente_id}">Concluir Serviço</button>` : ''}
                  ${st === 'aprovado_admin' ? `<button class="btn btn-sm btn-outline-danger btnReject" data-id="${s.id}" data-code="${escapeHtml(code)}" data-cli="${s.cliente_id}">Recusar</button>` : ''}
                  ${!isCanceledStatus(st) ? `<a href="rastreio.html?codigo=${encodeURIComponent(code)}" class="btn btn-sm btn-outline-secondary ms-auto"><i class="bi bi-geo-alt me-1"></i>Rastreio</a>` : ''}
                </div>
              </div>
            </div>`;
        }).join('') : '<div class="alert alert-info">Nenhuma solicitação aprovada pelo Admin ainda.</div>'}
      </div>`;

    async function updateSolStatus(btn, newStatus, tituloEv) {
      btn.disabled = true;
      const id = btn.dataset.id;
      const code = btn.dataset.code;
      const cliId = btn.dataset.cli;
      const primary = newStatus === 'concluida'
        ? { status: newStatus, concluida_em: new Date().toISOString() }
        : { status: newStatus };
      const fallbacks = newStatus === 'recusada'
        ? [{ status: 'recusada' }, { status: 'recusado' }, { status: 'cancelado' }]
        : [{ status: newStatus }];

      const res = await safeUpdate('solicitacoes', id, primary, fallbacks);
      if (res.error) {
        showToast('Erro ao atualizar solicitação: ' + res.error.message, 'danger');
        btn.disabled = false;
        return;
      }
      await recordTrackingEvent({
        codigo_rastreio: code,
        tipo_referencia: 'servico',
        referencia_id: id,
        status: res.data?.[0]?.status || newStatus,
        titulo: tituloEv,
        ator_id: user.id
      });
      await createNotification({
        user_id: cliId,
        titulo: tituloEv,
        mensagem: `Seu pedido de serviço ${code} foi atualizado para: ${getStatusMeta(newStatus).label}.`,
        tipo: 'info',
        link: `rastreio.html?codigo=${code}`
      });
      showToast(tituloEv, 'success', true);
      tabSolicitacoes(c);
    }

    document.querySelectorAll('.btnAccept').forEach(b => b.onclick = () => updateSolStatus(b, 'aceita', 'Serviço aceite pelo prestador'));
    document.querySelectorAll('.btnStart').forEach(b => b.onclick = () => updateSolStatus(b, 'em_andamento', 'Prestador em execução / a caminho'));
    document.querySelectorAll('.btnComplete').forEach(b => b.onclick = () => updateSolStatus(b, 'concluida', 'Serviço concluído'));
    document.querySelectorAll('.btnReject').forEach(b => b.onclick = () => updateSolStatus(b, 'recusada', 'Serviço recusado pelo prestador'));
    return;
  }

  // CLIENT VIEW: sees ALL statuses immediately (pending admin -> approved -> accepted -> in progress -> completed)
  const { data } = await supabase
    .from('solicitacoes')
    .select('*, servicos(titulo, vendedor_id), profiles:vendedor_id(nome,numero)')
    .eq('cliente_id', user.id)
    .order('criado_em', { ascending: false });

  const rows = await Promise.all((data || []).map(async solicitacao => {
    const code = solicitacao.codigo_rastreio || `SRV-${solicitacao.id}`;
    const { data: reviewData } = await supabase.from('avaliacoes').select('id').eq('cliente_id', user.id).eq('servico_id', solicitacao.servico_id).maybeSingle();
    const jaAvaliou = !!reviewData;

    const avaliacaoHtml = jaAvaliou
      ? '<div class="small text-success mt-2"><i class="bi bi-check-circle me-1"></i>Já avaliou este serviço.</div>'
      : (solicitacao.status === 'concluida' ? `
        <div class="mt-3 p-3 rounded-3 bg-light border">
          <label class="form-label small fw-semibold">Avaliar serviço concluído</label>
          <select class="form-select form-select-sm mb-2 estrelas-${solicitacao.id}">
            <option value="5">5 estrelas — Excelente</option>
            <option value="4">4 estrelas — Muito bom</option>
            <option value="3">3 estrelas — Bom</option>
            <option value="2">2 estrelas — Regular</option>
            <option value="1">1 estrela — Fraco</option>
          </select>
          <textarea class="form-control form-control-sm mb-2 comentario-${solicitacao.id}" rows="2" placeholder="Conte sua experiência..."></textarea>
          <button class="btn btn-sm btn-primary btnAvaliar" data-id="${solicitacao.id}" data-vendedor="${solicitacao.servicos?.vendedor_id || ''}" data-servico="${solicitacao.servico_id}">Enviar Avaliação</button>
        </div>` : '');

    return `
      <div class="card border-0 shadow-sm mb-3" style="border: 1px solid var(--border-hairline) !important;">
        <div class="card-body">
          <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
            <div>
              <div class="meta-line mb-1">
                <span class="tabular-nums fw-semibold text-dark">${escapeHtml(code)}</span>
                <span class="meta-sep">·</span>
                <span>${formatDate(solicitacao.criado_em)}</span>
              </div>
              <strong>${escapeHtml(solicitacao.servicos?.titulo || 'Serviço')}</strong>
            </div>
            ${statusBadge(solicitacao.status)}
          </div>
          <div class="small text-muted mb-3">Prestador: ${escapeHtml(solicitacao.profiles?.nome || '—')}</div>
          <div class="d-flex gap-2 flex-wrap">
            ${!isCanceledStatus(solicitacao.status) ? `<a href="rastreio.html?codigo=${encodeURIComponent(code)}" class="btn btn-sm btn-outline-primary"><i class="bi bi-geo-alt me-1"></i>Acompanhar Status &amp; Rastreio</a>` : '<span class="small text-muted">Solicitação cancelada — sem rastreio</span>'}
            ${['aceita', 'em_andamento'].includes(solicitacao.status) ? `<button class="btn btn-sm btn-success btnConcluir" data-id="${solicitacao.id}" data-code="${escapeHtml(code)}">Confirmar Conclusão</button>` : ''}
          </div>
          ${avaliacaoHtml}
        </div>
      </div>`;
  }));

  c.innerHTML = `<h5 class="mb-3">Minhas Solicitações de Serviço</h5><div class="tab-animate">${rows.length ? rows.join('') : '<div class="alert alert-info">Você ainda não solicitou nenhum serviço.</div>'}</div>`;

  document.querySelectorAll('.btnConcluir').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const res = await safeUpdate('solicitacoes', b.dataset.id, { status: 'concluida', concluida_em: new Date().toISOString() }, { status: 'concluida' });
    if (res.error) {
      showToast('Erro ao concluir solicitação: ' + res.error.message, 'danger');
      b.disabled = false;
      return;
    }
    await recordTrackingEvent({
      codigo_rastreio: b.dataset.code,
      tipo_referencia: 'servico',
      referencia_id: b.dataset.id,
      status: 'concluida',
      titulo: 'Serviço confirmado como concluído pelo cliente',
      ator_id: user.id
    });
    showToast('Solicitação concluída!', 'success', true);
    tabSolicitacoes(c);
  });

  document.querySelectorAll('.btnAvaliar').forEach(b => {
    b.onclick = async () => {
      const estrelas = Number(document.querySelector(`.estrelas-${b.dataset.id}`)?.value || 5);
      const comentario = document.querySelector(`.comentario-${b.dataset.id}`)?.value || '';
      const { error } = await supabase.from('avaliacoes').insert({
        vendedor_id: b.dataset.vendedor,
        cliente_id: user.id,
        servico_id: b.dataset.servico || null,
        estrelas,
        comentario
      });
      if (error) {
        showToast('Erro ao avaliar: ' + error.message, 'danger');
        return;
      }
      showToast('Avaliação enviada!', 'success', true);
      tabSolicitacoes(c);
    };
  });
}

function openOrderCartModal(compra, itemsWithAvail, prodMap, calc, isSellerOrder) {
  const titleEl = document.getElementById('dashModalTitle');
  const bodyEl = document.getElementById('dashModalBody');
  if (!titleEl || !bodyEl) return;

  const code = compra.codigo_rastreio || `CMP-${compra.id}`;
  titleEl.textContent = `Carrinho do Pedido ${code}`;

  bodyEl.innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3 pb-2 border-bottom">
      <div>
        <div class="small text-muted">${isSellerOrder ? 'Cliente' : 'Vendedor'}: <strong>${escapeHtml(isSellerOrder ? (compra.cliente?.nome || 'Cliente') : (compra.vendedor?.nome || 'Vendedor'))}</strong></div>
        ${compra.endereco_entrega ? `<div class="small text-muted"><i class="bi bi-geo-alt me-1"></i>${escapeHtml(compra.endereco_entrega)}</div>` : ''}
      </div>
      ${statusBadge(compra.status_rastreio || compra.status || 'pendente')}
    </div>
    <div class="d-flex flex-column gap-2 mb-3">
      ${itemsWithAvail.map(item => {
        const prod = item.produto_id ? prodMap.get(Number(item.produto_id)) : null;
        const thumb = extractProductThumb(prod, ASSETS.productFallback);
        const qty = Number(item.quantidade || 1);
        const lineTotal = Number(item.preco || 0) * qty;
        const avail = item.disponivel !== false;
        return `
          <div class="d-flex align-items-center gap-3 p-2 rounded-3 border ${avail ? 'bg-white' : 'bg-light opacity-75'}">
            <img src="${escapeHtml(thumb)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${ASSETS.productFallback}'" style="width:56px;height:56px;object-fit:cover;border-radius:8px;flex-shrink:0;">
            <div class="flex-grow-1 min-w-0">
              <div class="fw-semibold text-truncate ${avail ? '' : 'text-decoration-line-through text-muted'}">${escapeHtml(item.nome)}</div>
              <div class="small text-muted">
                ${prod?.tipo_entrega ? `${escapeHtml(prod.tipo_entrega)} · ` : ''}
                ${formatMoney(item.preco)} × ${qty} = <strong class="tabular-nums">${formatMoney(lineTotal)}</strong>
              </div>
            </div>
            <span class="status-label ${avail ? 'success' : 'danger'}">${avail ? 'Disponível' : 'Indisponível'}</span>
          </div>`;
      }).join('')}
    </div>
    <div class="p-3 rounded-3" style="background: var(--surface-alt);">
      <div class="d-flex justify-content-between small mb-1"><span>Subtotal disponível:</span><strong class="tabular-nums">${formatMoney(calc.availableSubtotal)}</strong></div>
      <div class="d-flex justify-content-between small mb-1"><span>Taxa da plataforma:</span><strong class="tabular-nums">${formatMoney(calc.newTaxa)}</strong></div>
      <div class="d-flex justify-content-between small mb-2"><span>Frete:</span><strong class="tabular-nums">${formatMoney(calc.freteVal)}</strong></div>
      <div class="d-flex justify-content-between pt-2 border-top fw-bold text-primary">
        <span>Total ${calc.hasUnavailable ? 'Recalculado' : 'do Pedido'}:</span>
        <span class="tabular-nums">${formatMoney(calc.hasUnavailable ? calc.newTotal : Number(compra.valor_total || calc.newTotal))}</span>
      </div>
    </div>
  `;

  new bootstrap.Modal('#dashModal').show();
}

// CRITICAL APPROVAL GATE: Seller ONLY sees purchases AFTER Admin approves!
async function tabCompras(c) {
  const { data } = await supabase
    .from('compras')
    .select('*, itens_compra(*), cliente:cliente_id(nome,email,numero), vendedor:vendedor_id(nome,email)')
    .or(`cliente_id.eq.${user.id},vendedor_id.eq.${user.id}`)
    .order('criado_em', { ascending: false });

  const filtered = (data || []).filter(compra => {
    if (compra.cliente_id === user.id) return true; // Client ALWAYS sees their orders & status
    if (compra.vendedor_id === user.id) return isPurchaseVisibleToSeller(compra); // Seller ONLY after Admin approval
    return false;
  });

  const allItems = filtered.flatMap(cm => cm.itens_compra || []);
  const allCodes = filtered.map(cm => cm.codigo_rastreio || `CMP-${cm.id}`);
  const compraIds = filtered.map(cm => cm.id).filter(Boolean);
  const [prodMap, stateMaps, linkedFretesRes] = await Promise.all([
    fetchProductsMapForItems(allItems),
    getOrderStateMaps(allCodes),
    compraIds.length
      ? safeQuery(supabase.from('fretes').select('*').in('compra_id', compraIds), { data: [] })
      : Promise.resolve({ data: [] })
  ]);
  const { availMap, decisionMap } = stateMaps;
  const linkedFreteByCompra = new Map((linkedFretesRes.data || []).map(f => [String(f.compra_id), f]));
  const freteCodes = (linkedFretesRes.data || []).map(f => f.codigo_rastreio).filter(Boolean);
  const [receiptRatings, freteAssignMap] = await Promise.all([
    getDeliveryReceiptAndRatingsMap([...allCodes, ...freteCodes]),
    getFreightAssignmentsMap(linkedFretesRes.data || [])
  ]);

  const taxaPercent = Number(systemConfig.taxa_plataforma_percent ?? 10);
  const orderCtxMap = new Map();

  const rows = filtered.map(compra => {
    const isSellerOrder = compra.vendedor_id === user.id && compra.cliente_id !== user.id;
    const status = getEffectiveOrderStatus(compra, decisionMap);
    const code = compra.codigo_rastreio || `CMP-${compra.id}`;
    const linkedFrete = linkedFreteByCompra.get(String(compra.id)) || null;
    const fAssign = linkedFrete ? freteAssignMap.get(String(linkedFrete.id)) : null;
    const checkCodes = [code, linkedFrete?.codigo_rastreio].filter(Boolean);
    const receiptRec = checkCodes.map(k => receiptRatings.receiptMap.get(k)).find(Boolean) || null;
    const ratingRec = checkCodes.map(k => receiptRatings.ratingMap.get(k)).find(Boolean) || null;
    const isReceived = Boolean(receiptRec || compra.recebido_em || status === 'recebido' || status === 'concluida' || linkedFrete?.cliente_confirmou_recebimento);
    const existingRating = ratingRec
      || (compra.avaliacao_entrega_estrelas
        ? {
            classificacao: compra.avaliacao_entrega_classificacao || (Number(compra.avaliacao_entrega_estrelas) <= 2 ? 'mau' : 'bom'),
            estrelas: compra.avaliacao_entrega_estrelas,
            comentario: compra.avaliacao_entrega_comentario
          }
        : null)
      || (linkedFrete?.avaliacao_entrega_estrelas
        ? {
            classificacao: linkedFrete.avaliacao_entrega_classificacao || (Number(linkedFrete.avaliacao_entrega_estrelas) <= 2 ? 'mau' : 'bom'),
            estrelas: linkedFrete.avaliacao_entrega_estrelas,
            comentario: linkedFrete.avaliacao_entrega_comentario
          }
        : null);

    const itemsWithAvail = resolveOrderItemsWithAvailability(compra, availMap, decisionMap);
    const calc = recalculateOrderTotals(compra, itemsWithAvail, taxaPercent);
    const clientDecision = compra.cliente_decisao || decisionMap.get(code)?.decision || null;
    orderCtxMap.set(String(compra.id), { compra, linkedFrete, fAssign, itemsWithAvail, calc, isSellerOrder, clientDecision });

    const displayTotal = calc.hasUnavailable
      ? calc.newTotal
      : (clientDecision === 'mantido_atualizado' && decisionMap.get(code)?.new_total !== undefined
        ? Number(decisionMap.get(code).new_total)
        : Number(compra.valor_total || calc.newTotal));
    const partner = isSellerOrder ? (compra.cliente?.nome || 'Cliente') : (compra.vendedor?.nome || 'Vendedor');
    const isClosed = ['recusada', 'recusado', 'cancelado', 'entregue', 'recebido', 'concluida'].includes(status);
    const canSellerToggleAvail = isSellerOrder && !isClosed;
    const canClientDecide = !isSellerOrder && calc.hasUnavailable && !isClosed;

    return `
      <div class="card border-0 shadow-sm mb-3" style="border: 1px solid var(--border-hairline) !important;">
        <div class="card-body">
          <div class="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3">
            <div>
              <div class="meta-line mb-1">
                <span>${isSellerOrder ? 'Venda Aprovada' : 'Meu Pedido'}</span>
                <span class="meta-sep">·</span>
                <span class="tabular-nums fw-semibold text-dark">${escapeHtml(code)}</span>
                <span class="meta-sep">·</span>
                <span class="tabular-nums">${formatDate(compra.criado_em)}</span>
              </div>
              <strong>${escapeHtml(partner)}</strong>
              ${compra.endereco_entrega ? `<div class="small text-muted"><i class="bi bi-geo-alt me-1"></i>${escapeHtml(compra.endereco_entrega)}</div>` : ''}
            </div>
            <div class="d-flex align-items-center gap-2 flex-wrap">
              ${statusBadge(status)}
              <button type="button" class="btn btn-sm btn-outline-secondary btnViewCartDash" data-id="${compra.id}">
                <i class="bi bi-cart3 me-1"></i>Ver Carrinho (${itemsWithAvail.length})
              </button>
            </div>
          </div>

          <div class="rounded-3 p-2 mb-3 d-flex flex-column gap-2" style="background: var(--surface-alt);">
            ${itemsWithAvail.length ? itemsWithAvail.map(item => {
              const prod = item.produto_id ? prodMap.get(Number(item.produto_id)) : null;
              const thumb = extractProductThumb(prod, ASSETS.productFallback);
              const qty = Number(item.quantidade || 1);
              const lineSub = Number(item.preco || 0) * qty;
              const avail = item.disponivel !== false;
              const prodLink = item.produto_id ? `produto.html?produto=${item.produto_id}` : '#';
              return `
                <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 p-2 rounded-2 bg-white border ${avail ? '' : 'opacity-75'}">
                  <div class="d-flex align-items-center gap-2 min-w-0">
                    <img src="${escapeHtml(thumb)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${ASSETS.productFallback}'" style="width:46px;height:46px;object-fit:cover;border-radius:8px;flex-shrink:0;">
                    <div class="min-w-0">
                      <div class="fw-semibold small text-truncate ${avail ? '' : 'text-decoration-line-through text-muted'}">
                        ${item.produto_id ? `<a href="${prodLink}" class="text-decoration-none text-dark">${escapeHtml(item.nome)}</a>` : escapeHtml(item.nome)}
                      </div>
                      <div class="small text-muted tabular-nums">
                        ${formatMoney(item.preco)} × ${qty} = <strong>${formatMoney(lineSub)}</strong>
                        ${prod?.tipo_entrega ? ` · ${escapeHtml(prod.tipo_entrega)}` : ''}
                      </div>
                    </div>
                  </div>
                  <div class="d-flex align-items-center gap-2 flex-wrap">
                    <span class="status-label ${avail ? 'success' : 'danger'}">
                      <i class="bi ${avail ? 'bi-check-circle-fill' : 'bi-x-circle-fill'}"></i>
                      ${avail ? 'Disponível' : 'Indisponível'}
                    </span>
                    ${canSellerToggleAvail ? `
                      <button type="button" class="btn btn-sm ${avail ? 'btn-outline-danger' : 'btn-outline-success'} btnToggleItemAvail" data-compra="${compra.id}" data-item="${item.id}" data-avail="${avail ? 'false' : 'true'}">
                        ${avail ? 'Marcar Indisponível' : 'Marcar Disponível'}
                      </button>` : ''}
                  </div>
                </div>`;
            }).join('') : '<div class="small text-muted px-2">Itens registados no pedido.</div>'}
          </div>

          ${canClientDecide ? `
            <div class="alert alert-warning mb-3">
              <div class="fw-bold mb-1"><i class="bi bi-exclamation-triangle-fill me-1"></i>Produto(s) indisponível(is) no pedido</div>
              <div class="small mb-2">
                O vendedor informou que <strong>${calc.unavailableItems.map(i => escapeHtml(i.nome)).join(', ')}</strong> não está disponível.
                ${calc.availableItems.length > 0
                  ? `Os valores foram recalculados sem os itens indisponíveis: Subtotal <strong>${formatMoney(calc.availableSubtotal)}</strong> + Taxa <strong>${formatMoney(calc.newTaxa)}</strong> + Frete <strong>${formatMoney(calc.freteVal)}</strong> = <strong class="text-dark">${formatMoney(calc.newTotal)}</strong>.`
                  : 'Todos os produtos deste pedido estão indisponíveis no momento.'}
              </div>
              <div class="d-flex gap-2 flex-wrap">
                ${calc.availableItems.length > 0 ? `
                  <button type="button" class="btn btn-sm btn-success btnClientKeepOrder" data-id="${compra.id}">
                    <i class="bi bi-check2-circle me-1"></i>Manter Pedido Atualizado (${formatMoney(calc.newTotal)})
                  </button>` : ''}
                <button type="button" class="btn btn-sm btn-danger btnClientCancelOrder" data-id="${compra.id}">
                  <i class="bi bi-x-circle me-1"></i>Cancelar Pedido
                </button>
              </div>
            </div>` : ''}

          ${isSellerOrder && calc.hasUnavailable && !isClosed ? `
            <div class="alert alert-info py-2 small mb-3">
              <i class="bi bi-hourglass-split me-1"></i>Aguardando decisão do cliente (manter pedido atualizado com <strong>${formatMoney(calc.newTotal)}</strong> ou cancelar).
            </div>` : ''}

          ${!isSellerOrder && (status === 'entregue' || linkedFrete?.status === 'entregue') && !isReceived ? `
            <div class="alert alert-success d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
              <div class="small">
                <strong><i class="bi bi-box2-check-fill me-1"></i>Pedido entregue pelo entregador!</strong>
                <div class="text-muted">Confirme que recebeu a encomenda para finalizar e avaliar a entrega.</div>
              </div>
              <button type="button" class="btn btn-sm btn-success btnClientMarkCompraReceived" data-id="${compra.id}">
                <i class="bi bi-patch-check-fill me-1"></i>Marcar como Recebido
              </button>
            </div>` : ''}

          ${!isSellerOrder && isReceived && !existingRating ? `
            <div class="p-3 rounded-3 bg-light border border-success mb-3">
              <div class="fw-semibold small text-success mb-2"><i class="bi bi-patch-check-fill me-1"></i>Recebido! Avalie esta entrega</div>
              ${renderDeliveryFeedbackFormHtml(`compra-${compra.id}`, {
                produtos: itemsWithAvail.map(it => ({ id: it.id || null, nome: it.nome || 'Produto', quantidade: Number(it.quantidade || 1), preco: Number(it.preco || 0) }))
              })}
              <button type="button" class="btn btn-sm btn-primary btnSubmitCompraRating" data-id="${compra.id}">
                <i class="bi bi-send-check me-1"></i>Enviar Feedback da Entrega
              </button>
            </div>` : ''}

          ${existingRating ? (() => {
            const isMau = existingRating.classificacao === 'mau';
            return `
            <div class="p-2 px-3 rounded-3 ${isMau ? 'bg-danger bg-opacity-10 border-danger' : 'bg-light'} border mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
              <div class="small">
                <span class="status-label success me-2"><i class="bi bi-patch-check-fill"></i>Recebido pelo cliente</span>
                <span class="status-label ${isMau ? 'danger' : 'success'} me-2">
                  <i class="bi ${isMau ? 'bi-hand-thumbs-down-fill' : 'bi-hand-thumbs-up-fill'}"></i>
                  ${isMau ? 'Mau' : 'Bom'}
                </span>
                <span class="text-warning fw-bold">${'★'.repeat(existingRating.estrelas || 5)}</span>
                <span class="text-muted ms-1">(${existingRating.estrelas || 5}/5)</span>
                ${existingRating.comentario ? `<div class="mt-1">"${escapeHtml(existingRating.comentario)}"</div>` : ''}
              </div>
            </div>`;
          })() : (isReceived ? '<div class="small text-success fw-semibold mb-2"><i class="bi bi-patch-check-fill me-1"></i>Recebido pelo cliente</div>' : '')}

          <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div>
              <div class="fw-bold tabular-nums text-primary fs-6">Total: ${formatMoney(displayTotal)}</div>
              ${calc.hasUnavailable ? `<div class="small text-muted">Valor recalculado sem itens indisponíveis</div>` : ''}
            </div>
            <div class="d-flex gap-2 flex-wrap">
              ${isSellerOrder && status === 'aprovado' && !calc.hasUnavailable ? `<button class="btn btn-sm btn-primary btnOrderStage" data-id="${compra.id}" data-code="${escapeHtml(code)}" data-cli="${compra.cliente_id}" data-stage="em_preparacao">Preparar Pedido</button>` : ''}
              ${isSellerOrder && status === 'em_preparacao' && !calc.hasUnavailable ? `<button class="btn btn-sm btn-primary btnOrderStage" data-id="${compra.id}" data-code="${escapeHtml(code)}" data-cli="${compra.cliente_id}" data-stage="em_transito">Enviar / Em Trânsito</button>` : ''}
              ${isSellerOrder && status === 'em_transito' && !calc.hasUnavailable ? `<button class="btn btn-sm btn-success btnOrderStage" data-id="${compra.id}" data-code="${escapeHtml(code)}" data-cli="${compra.cliente_id}" data-stage="entregue">Confirmar Entrega</button>` : ''}
              ${!isCanceledStatus(status)
                ? (orderHasFreight(compra, linkedFrete)
                  ? `<a href="rastreio.html?codigo=${encodeURIComponent(code)}" class="btn btn-sm btn-outline-primary"><i class="bi bi-geo-alt me-1"></i>Rastrear Encomenda</a>`
                  : '<span class="small text-muted align-self-center">Sem frete — sem rastreio</span>')
                : '<span class="small text-muted align-self-center">Pedido cancelado — rastreio desativado</span>'}
            </div>
          </div>
        </div>
      </div>`;
  }).join('');

  c.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
      <div>
        <h5 class="mb-0">Compras &amp; Encomendas</h5>
        <small class="text-muted">${perfil.role === 'vendedor' ? 'Veja os produtos dos pedidos aprovados e atualize a disponibilidade em tempo real.' : 'Acompanhe o estado, disponibilidade dos produtos e rastreio das suas compras.'}</small>
      </div>
      <span class="small text-muted tabular-nums">${filtered.length} registo(s)</span>
    </div>
    <div class="tab-animate">${rows || '<div class="alert alert-info">Nenhuma compra registada ainda.</div>'}</div>`;

  document.querySelectorAll('.btnViewCartDash').forEach(btn => {
    btn.onclick = () => {
      const ctx = orderCtxMap.get(String(btn.dataset.id));
      if (!ctx) return;
      openOrderCartModal(ctx.compra, ctx.itemsWithAvail, prodMap, ctx.calc, ctx.isSellerOrder);
    };
  });

  // Seller toggles product availability
  document.querySelectorAll('.btnToggleItemAvail').forEach(btn => {
    btn.onclick = async () => {
      btn.disabled = true;
      const ctx = orderCtxMap.get(String(btn.dataset.compra));
      if (!ctx) return;
      const { compra, itemsWithAvail } = ctx;
      const targetItem = itemsWithAvail.find(i => String(i.id) === String(btn.dataset.item));
      if (!targetItem) return;

      const nextAvail = btn.dataset.avail === 'true';
      const code = compra.codigo_rastreio || `CMP-${compra.id}`;

      const trackRes = await setOrderItemAvailability({
        compra,
        item: targetItem,
        disponivel: nextAvail,
        actorId: user.id
      });

      const updatedItems = itemsWithAvail.map(i => String(i.id) === String(targetItem.id) ? { ...i, disponivel: nextAvail } : i);
      const newCalc = recalculateOrderTotals(compra, updatedItems, taxaPercent);

      const nextStatus = newCalc.hasUnavailable ? 'aguardando_cliente' : 'aprovado';
      await safeUpdate(
        'compras',
        compra.id,
        {
          valor_total: newCalc.newTotal,
          taxa: newCalc.newTaxa,
          status: nextStatus,
          status_rastreio: nextStatus
        },
        [
          { valor_total: newCalc.newTotal, taxa: newCalc.newTaxa, status_rastreio: nextStatus },
          { valor_total: newCalc.newTotal, taxa: newCalc.newTaxa }
        ]
      );

      const statusMsg = nextAvail
        ? `Produto "${targetItem.nome}" marcado novamente como disponível no pedido ${code}. Total: ${formatMoney(newCalc.newTotal)}.`
        : `Vendedor marcou "${targetItem.nome}" como indisponível no pedido ${code}. Novo total recalculado: ${formatMoney(newCalc.newTotal)}.`;

      if (compra.cliente_id) {
        await createNotification({
          user_id: compra.cliente_id,
          titulo: nextAvail ? `Produto disponível no pedido ${code}` : `Produto indisponível no pedido ${code}`,
          mensagem: nextAvail
            ? statusMsg
            : `${statusMsg} Aceda ao Dashboard para manter o pedido atualizado ou cancelar.`,
          tipo: nextAvail ? 'info' : 'warning',
          link: 'dashboard.html?tab=compras'
        });
      }

      await notifyAllAdmins({
        titulo: `Disponibilidade atualizada (${code})`,
        mensagem: `${perfil.nome || 'Vendedor'}: ${statusMsg}`,
        tipo: nextAvail ? 'info' : 'warning',
        link: 'admin.html?tab=compras'
      });

      await writeSystemLog(user.id, 'Disponibilidade de Produto Atualizada', `${code}: ${targetItem.nome} -> ${nextAvail ? 'Disponível' : 'Indisponível'} (Total: ${formatMoney(newCalc.newTotal)})`);

      if (trackRes && !trackRes.remoteSaved) {
        showToast('Aviso: não foi possível sincronizar no banco de dados remoto. Verifique as permissões RLS.', 'warning');
      } else {
        showToast(
          nextAvail ? 'Produto marcado como disponível!' : 'Produto marcado como indisponível. Cliente e Admin notificados!',
          nextAvail ? 'success' : 'warning',
          true
        );
      }
      tabCompras(c);
    };
  });

  // Client keeps updated order (removes unavailable items from cart/order)
  document.querySelectorAll('.btnClientKeepOrder').forEach(btn => {
    btn.onclick = async () => {
      btn.disabled = true;
      const ctx = orderCtxMap.get(String(btn.dataset.id));
      if (!ctx) return;
      const { compra, calc } = ctx;
      const code = compra.codigo_rastreio || `CMP-${compra.id}`;
      const removedNames = calc.unavailableItems.map(i => i.nome).join(', ');

      // 1. Try deleting unavailable products from itens_compra
      for (const unItem of calc.unavailableItems) {
        await safeQuery(supabase.from('itens_compra').delete().eq('id', unItem.id));
      }

      // 2. Try updating compras totals/status natively
      await safeUpdate(
        'compras',
        compra.id,
        {
          valor_total: calc.newTotal,
          taxa: calc.newTaxa,
          taxa_comprador_percent: calc.effectiveBuyerFeePercent,
          comissao_vendedor_valor: calc.newSellerComm,
          frete_valor: calc.freteVal,
          status: 'aprovado',
          status_rastreio: 'aprovado',
          cliente_decisao: 'mantido_atualizado',
          cliente_decisao_em: new Date().toISOString()
        },
        [
          { valor_total: calc.newTotal, taxa: calc.newTaxa, status: 'aprovado', status_rastreio: 'aprovado' },
          { valor_total: calc.newTotal, taxa: calc.newTaxa, status: 'aprovado' },
          { valor_total: calc.newTotal, taxa: calc.newTaxa }
        ]
      );

      // 3. Always record authoritative client_decision event in Supabase
      await recordOrderClientDecision({
        compra,
        decision: 'mantido_atualizado',
        removedItems: calc.unavailableItems,
        newTotal: calc.newTotal,
        newTaxa: calc.newTaxa,
        actorId: user.id
      });

      if (compra.vendedor_id) {
        await createNotification({
          user_id: compra.vendedor_id,
          titulo: `Pedido ${code} mantido pelo cliente`,
          mensagem: `Cliente aceitou manter o pedido apenas com os produtos disponíveis (${formatMoney(calc.newTotal)}). Removido: ${removedNames}.`,
          tipo: 'success',
          link: 'dashboard.html?tab=compras'
        });
      }

      await notifyAllAdmins({
        titulo: `Cliente manteve pedido atualizado (${code})`,
        mensagem: `Produtos indisponíveis eliminados (${removedNames}). Novo total confirmado: ${formatMoney(calc.newTotal)}.`,
        tipo: 'info',
        link: 'admin.html?tab=compras'
      });

      await writeSystemLog(user.id, 'Cliente Manteve Pedido Atualizado', `${code}: removidos [${removedNames}], novo total ${formatMoney(calc.newTotal)}`);
      showToast('Pedido atualizado mantido! O vendedor e o Admin foram notificados.', 'success', true);
      tabCompras(c);
    };
  });

  // Client cancels order due to unavailability
  document.querySelectorAll('.btnClientCancelOrder').forEach(btn => {
    btn.onclick = async () => {
      btn.disabled = true;
      const ctx = orderCtxMap.get(String(btn.dataset.id));
      if (!ctx) return;
      const { compra, calc } = ctx;
      const code = compra.codigo_rastreio || `CMP-${compra.id}`;
      const unNames = calc.unavailableItems.map(i => i.nome).join(', ');

      await safeUpdate(
        'compras',
        compra.id,
        {
          status: 'cancelado',
          status_rastreio: 'cancelado',
          cliente_decisao: 'cancelado',
          cliente_decisao_em: new Date().toISOString()
        },
        [
          { status: 'cancelado', status_rastreio: 'cancelado' },
          { status: 'cancelado' },
          { status: 'recusada' }
        ]
      );

      await safeQuery(supabase.from('fretes').update({ status: 'cancelado' }).eq('compra_id', compra.id));

      await recordOrderClientDecision({
        compra,
        decision: 'cancelado',
        removedItems: calc.unavailableItems,
        newTotal: 0,
        newTaxa: 0,
        actorId: user.id
      });

      if (compra.vendedor_id) {
        await createNotification({
          user_id: compra.vendedor_id,
          titulo: `Pedido ${code} cancelado pelo cliente`,
          mensagem: `O cliente optou por cancelar o pedido devido à indisponibilidade de: ${unNames}.`,
          tipo: 'danger',
          link: 'dashboard.html?tab=compras'
        });
      }

      await notifyAllAdmins({
        titulo: `Pedido cancelado pelo cliente (${code})`,
        mensagem: `Cliente cancelou o pedido após indisponibilidade de: ${unNames}.`,
        tipo: 'danger',
        link: 'admin.html?tab=compras'
      });

      await writeSystemLog(user.id, 'Cliente Cancelou Pedido', `${code}: cancelado por indisponibilidade [${unNames}]`);
      showToast('Pedido cancelado. Vendedor e Admin foram notificados.', 'warning', true);
      tabCompras(c);
    };
  });

  document.querySelectorAll('.btnOrderStage').forEach(btn => {
    btn.onclick = async () => {
      btn.disabled = true;
      const id = btn.dataset.id;
      const code = btn.dataset.code;
      const stage = btn.dataset.stage;
      const cli = btn.dataset.cli;
      const res = await safeUpdate('compras', id, { status: stage, status_rastreio: stage }, { status: stage });
      if (res.error) {
        showToast('Erro ao atualizar encomenda: ' + res.error.message, 'danger');
        btn.disabled = false;
        return;
      }
      await recordTrackingEvent({
        codigo_rastreio: code,
        tipo_referencia: 'compra',
        referencia_id: id,
        status: stage,
        titulo: `Pedido atualizado: ${getStatusMeta(stage).label}`,
        ator_id: user.id
      });
      const orderCtx = orderCtxMap.get(String(id));
      await createNotification({
        user_id: cli,
        titulo: `Encomenda ${code} atualizada`,
        mensagem: `Novo estado: ${getStatusMeta(stage).label}.`,
        tipo: 'info',
        link: orderHasFreight(orderCtx?.compra, orderCtx?.linkedFrete) ? `rastreio.html?codigo=${code}` : 'dashboard.html?tab=compras'
      });
      showToast(`Estado atualizado para ${getStatusMeta(stage).label}!`, 'success', true);
      tabCompras(c);
    };
  });

  bindDeliveryFeedbackForm(c);

  document.querySelectorAll('.btnClientMarkCompraReceived').forEach(btn => {
    btn.onclick = async () => {
      btn.disabled = true;
      const ctx = orderCtxMap.get(String(btn.dataset.id));
      if (!ctx) return;
      const { compra, linkedFrete, fAssign } = ctx;
      const code = compra.codigo_rastreio || `CMP-${compra.id}`;
      await confirmClientDeliveryReceived({
        frete: linkedFrete,
        compra,
        codigo: code,
        userId: user.id,
        entregadorId: linkedFrete?.entregador_id || fAssign?.staff_id || null,
        vendedorId: compra.vendedor_id || null,
        actorName: perfil.nome || perfil.email || 'Cliente'
      });
      showToast('Recebimento confirmado! Agora avalie a entrega.', 'success', true);
      tabCompras(c);
    };
  });

  document.querySelectorAll('.btnSubmitCompraRating').forEach(btn => {
    btn.onclick = async () => {
      const ctx = orderCtxMap.get(String(btn.dataset.id));
      if (!ctx) return;
      const { compra, linkedFrete, fAssign, itemsWithAvail } = ctx;
      const fb = readDeliveryFeedbackForm(c, `compra-${compra.id}`);
      if (!fb.valid) {
        showToast(fb.error, 'warning', true);
        return;
      }
      btn.disabled = true;
      const code = compra.codigo_rastreio || `CMP-${compra.id}`;
      await submitDeliveryRating({
        frete: linkedFrete,
        compra,
        codigo: code,
        classificacao: fb.classificacao,
        estrelas: fb.estrelas,
        comentario: fb.comentario,
        produtos: itemsWithAvail.map(it => ({
          id: it.id || null,
          nome: it.nome || 'Produto',
          quantidade: Number(it.quantidade || 1),
          preco: Number(it.preco || 0)
        })),
        userId: user.id,
        userName: perfil.nome || perfil.email || 'Cliente',
        entregadorId: linkedFrete?.entregador_id || fAssign?.staff_id || null,
        entregadorNome: linkedFrete?.entregador_nome || fAssign?.entregador_nome || '',
        vendedorId: compra.vendedor_id || null,
        vendedorNome: compra.vendedor?.nome || compra.vendedor?.email || ''
      });
      showToast('Feedback da entrega enviado! Obrigado.', 'success', true);
      tabCompras(c);
    };
  });
}

async function tabFretes(c) {
  const { data: fretes } = await safeQuery(
    supabase
      .from('fretes')
      .select('*')
      .or(`cliente_id.eq.${user.id},vendedor_id.eq.${user.id},entregador_id.eq.${user.id}`)
      .order('criado_em', { ascending: false }),
    { data: [] }
  );

  const visible = (fretes || []).filter(f => {
    if (f.cliente_id === user.id || f.entregador_id === user.id) return true;
    if (f.vendedor_id === user.id) return f.aprovado_admin === true;
    return false;
  });
  const linkedCompraIds = [...new Set(visible.map(f => f.compra_id).filter(Boolean))];
  const [assignMap, receiptRatings, linkedComprasRes] = await Promise.all([
    getFreightAssignmentsMap(visible),
    getDeliveryReceiptAndRatingsMap(visible.map(f => f.codigo_rastreio).filter(Boolean)),
    linkedCompraIds.length
      ? safeQuery(
          supabase.from('compras').select('id, codigo_rastreio, vendedor_id, itens_compra(id, nome, quantidade, preco), vendedor:vendedor_id(nome, email)').in('id', linkedCompraIds),
          { data: [] }
        )
      : Promise.resolve({ data: [] })
  ]);
  const linkedCompraById = new Map((linkedComprasRes.data || []).map(cm => [String(cm.id), cm]));

  const freteCtxMap = new Map();

  c.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
      <div>
        <h5 class="mb-0">Fretes &amp; Entregas ao Vivo</h5>
        <small class="text-muted">Acompanhe entregas no mapa, confirme recebimento e avalie o serviço de entrega.</small>
      </div>
      <a href="rastreio.html?modo=frete" class="btn btn-sm btn-primary"><i class="bi bi-plus-circle me-1"></i>Solicitar Novo Frete</a>
    </div>
    <div class="tab-animate">
      ${visible.length ? visible.map(f => {
        const canceled = isCanceledStatus(f.status);
        const assign = assignMap.get(String(f.id));
        const linkedCompra = f.compra_id ? linkedCompraById.get(String(f.compra_id)) : null;
        const produtos = (linkedCompra?.itens_compra || []).map(it => ({
          id: it.id || null,
          nome: it.nome || 'Produto',
          quantidade: Number(it.quantidade || 1),
          preco: Number(it.preco || 0)
        }));
        const courierName = f.entregador_nome || assign?.entregador_nome || '';
        const courierPhone = f.entregador_telefone || assign?.entregador_telefone || '';
        const courierId = f.entregador_id || assign?.staff_id || null;
        const isCourier = f.vendedor_id === user.id || f.entregador_id === user.id || assign?.staff_id === user.id;
        const receiptRec = receiptRatings.receiptMap.get(f.codigo_rastreio) || null;
        const ratingRec = receiptRatings.ratingMap.get(f.codigo_rastreio) || null;
        const isReceived = Boolean(receiptRec || f.cliente_confirmou_recebimento || String(f.status || '').toLowerCase() === 'recebido');
        const existingRating = ratingRec || (f.avaliacao_entrega_estrelas
          ? {
              classificacao: f.avaliacao_entrega_classificacao || (Number(f.avaliacao_entrega_estrelas) <= 2 ? 'mau' : 'bom'),
              estrelas: f.avaliacao_entrega_estrelas,
              comentario: f.avaliacao_entrega_comentario
            }
          : null);
        const displayStatus = isReceived ? 'recebido' : f.status;
        const canTransmit = isCourier && f.aprovado_admin && f.status !== 'entregue' && !isReceived && !canceled;
        const canClientConfirm = f.cliente_id === user.id && String(f.status || '').toLowerCase() === 'entregue' && !isReceived;
        const canClientRate = f.cliente_id === user.id && isReceived && !existingRating;
        const isBroadcasting = broadcastingFreightId === f.id;

        freteCtxMap.set(String(f.id), { frete: f, assign, linkedCompra, produtos, courierName, courierId });

        return `
          <div class="card border-0 shadow-sm mb-3" style="border: 1px solid var(--border-hairline) !important;">
            <div class="card-body">
              <div class="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-2">
                <div>
                  <div class="meta-line mb-1">
                    <span class="tabular-nums fw-semibold text-dark">${escapeHtml(f.codigo_rastreio)}</span>
                    <span class="meta-sep">·</span>
                    <span>${escapeHtml(f.tipo_veiculo)}</span>
                    <span class="meta-sep">·</span>
                    <span class="tabular-nums">${f.distancia_km} km</span>
                  </div>
                  <div class="fw-semibold">${escapeHtml(f.origem_endereco || 'Origem')} → ${escapeHtml(f.destino_endereco || 'Destino')}</div>
                  <div class="small text-muted mt-1">
                    <i class="bi bi-person-badge me-1 text-primary"></i>Entregador:
                    <strong class="text-dark">${escapeHtml(courierName || 'Aguardando atribuição')}</strong>
                    ${courierPhone ? ` · <span class="tabular-nums">${escapeHtml(courierPhone)}</span>` : ''}
                  </div>
                </div>
                ${statusBadge(displayStatus)}
              </div>

              ${canClientConfirm ? `
                <div class="alert alert-success d-flex justify-content-between align-items-center flex-wrap gap-2 my-2">
                  <div class="small">
                    <strong><i class="bi bi-box2-check-fill me-1"></i>O entregador marcou este frete como entregue!</strong>
                    <div class="text-muted">Confirme se recebeu a entrega para poder avaliar.</div>
                  </div>
                  <button type="button" class="btn btn-sm btn-success btnMarkFreteReceived" data-id="${f.id}">
                    <i class="bi bi-patch-check-fill me-1"></i>Marcar como Recebido
                  </button>
                </div>` : ''}

              ${canClientRate ? `
                <div class="p-3 rounded-3 bg-light border border-success my-2">
                  <div class="fw-semibold small text-success mb-2"><i class="bi bi-patch-check-fill me-1"></i>Recebido! Avalie esta entrega</div>
                  ${renderDeliveryFeedbackFormHtml(`frete-${f.id}`, { produtos })}
                  <button type="button" class="btn btn-sm btn-primary btnSubmitFreteRating" data-id="${f.id}">
                    <i class="bi bi-send-check me-1"></i>Enviar Feedback da Entrega
                  </button>
                </div>` : ''}

              ${existingRating ? (() => {
                const isMau = existingRating.classificacao === 'mau';
                return `
                <div class="p-2 px-3 rounded-3 ${isMau ? 'bg-danger bg-opacity-10 border-danger' : 'bg-light'} border my-2 small">
                  <span class="status-label success me-2"><i class="bi bi-patch-check-fill"></i>Recebido pelo cliente</span>
                  <span class="status-label ${isMau ? 'danger' : 'success'} me-2">
                    <i class="bi ${isMau ? 'bi-hand-thumbs-down-fill' : 'bi-hand-thumbs-up-fill'}"></i>
                    ${isMau ? 'Mau' : 'Bom'}
                  </span>
                  <span class="text-warning fw-bold">${'★'.repeat(existingRating.estrelas || 5)}</span>
                  <span class="text-muted ms-1 tabular-nums">(${existingRating.estrelas || 5}/5)</span>
                  ${existingRating.comentario ? `<div class="mt-1">"${escapeHtml(existingRating.comentario)}"</div>` : ''}
                </div>`;
              })() : ''}

              <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 pt-2 border-top">
                <span class="tabular-nums fw-bold text-primary">${formatMoney(f.valor_frete)}</span>
                <div class="d-flex gap-2 flex-wrap">
                  ${canTransmit ? `
                    <button class="btn btn-sm ${isBroadcasting ? 'btn-danger' : 'btn-outline-success'} btnGpsStream" data-id="${f.id}">
                      <i class="bi bi-broadcast me-1"></i>${isBroadcasting ? 'Parar GPS ao Vivo' : 'Transmitir GPS ao Vivo'}
                    </button>
                    <button class="btn btn-sm btn-success btnMarkFreteEntregue" data-id="${f.id}">
                      <i class="bi bi-check-circle me-1"></i>Marcar como Entregue
                    </button>` : ''}
                  ${!canceled
                    ? `<a href="rastreio.html?codigo=${encodeURIComponent(f.codigo_rastreio)}" class="btn btn-sm btn-primary"><i class="bi bi-map me-1"></i>Abrir Mapa ao Vivo</a>`
                    : '<span class="small text-muted align-self-center">Cancelado — sem rastreio</span>'}
                </div>
              </div>
            </div>
          </div>`;
      }).join('') : '<div class="alert alert-info">Sem fretes registados.</div>'}
    </div>`;

  bindDeliveryFeedbackForm(c);

  document.querySelectorAll('.btnGpsStream').forEach(btn => {
    btn.onclick = () => {
      const id = Number(btn.dataset.id);
      if (broadcastingFreightId === id) {
        stopCourierGpsBroadcast();
        broadcastingFreightId = null;
        showToast('Transmissão GPS encerrada.');
        tabFretes(c);
        return;
      }
      broadcastingFreightId = id;
      startCourierGpsBroadcast(id, () => {}, err => {
        const msg = /permissions? policy/i.test(err?.message || '')
          ? 'GPS bloqueado na pré-visualização (iframe). Abra o site numa nova aba para transmitir.'
          : (err?.code === 1 ? 'Permissão GPS bloqueada no navegador.' : 'Sinal GPS indisponível neste dispositivo.');
        showToast(msg, 'warning', true);
      });
      showToast('Transmitindo localização GPS em tempo real!', 'success', true);
      tabFretes(c);
    };
  });

  document.querySelectorAll('.btnMarkFreteEntregue').forEach(btn => {
    btn.onclick = async () => {
      btn.disabled = true;
      const ctx = freteCtxMap.get(String(btn.dataset.id));
      if (!ctx) return;
      const f = ctx.frete;
      if (broadcastingFreightId === f.id) {
        stopCourierGpsBroadcast();
        broadcastingFreightId = null;
      }
      await safeUpdate('fretes', f.id, { status: 'entregue' }, { status: 'entregue' });
      if (f.compra_id) {
        await safeUpdate('compras', f.compra_id, { status: 'entregue', status_rastreio: 'entregue' }, { status: 'entregue' });
      }
      await recordTrackingEvent({
        codigo_rastreio: f.codigo_rastreio,
        tipo_referencia: 'frete',
        referencia_id: f.id,
        status: 'entregue',
        titulo: 'Entrega concluída pelo entregador',
        descricao: `Entregue por ${perfil.nome || ctx.courierName || 'Entregador'}. Aguardando confirmação de recebimento do cliente.`,
        ator_id: user.id
      });
      if (f.cliente_id) {
        await createNotification({
          user_id: f.cliente_id,
          titulo: `Entrega ${f.codigo_rastreio} concluída!`,
          mensagem: 'O entregador marcou como entregue. Marque como recebido e avalie a entrega.',
          tipo: 'success',
          link: `rastreio.html?codigo=${f.codigo_rastreio}`
        });
      }
      showToast('Frete marcado como entregue! Cliente notificado.', 'success', true);
      tabFretes(c);
    };
  });

  document.querySelectorAll('.btnMarkFreteReceived').forEach(btn => {
    btn.onclick = async () => {
      btn.disabled = true;
      const ctx = freteCtxMap.get(String(btn.dataset.id));
      if (!ctx) return;
      const { frete, courierId } = ctx;
      await confirmClientDeliveryReceived({
        frete,
        codigo: frete.codigo_rastreio,
        userId: user.id,
        entregadorId: courierId,
        vendedorId: frete.vendedor_id || null,
        actorName: perfil.nome || perfil.email || 'Cliente'
      });
      showToast('Recebimento confirmado! Agora avalie a entrega.', 'success', true);
      tabFretes(c);
    };
  });

  document.querySelectorAll('.btnSubmitFreteRating').forEach(btn => {
    btn.onclick = async () => {
      const ctx = freteCtxMap.get(String(btn.dataset.id));
      if (!ctx) return;
      const { frete, linkedCompra, produtos, courierId, courierName } = ctx;
      const fb = readDeliveryFeedbackForm(c, `frete-${frete.id}`);
      if (!fb.valid) {
        showToast(fb.error, 'warning', true);
        return;
      }
      btn.disabled = true;
      await submitDeliveryRating({
        frete,
        compra: linkedCompra,
        codigo: frete.codigo_rastreio,
        classificacao: fb.classificacao,
        estrelas: fb.estrelas,
        comentario: fb.comentario,
        produtos,
        userId: user.id,
        userName: perfil.nome || perfil.email || 'Cliente',
        entregadorId: courierId,
        entregadorNome: courierName,
        vendedorId: frete.vendedor_id || linkedCompra?.vendedor_id || null,
        vendedorNome: linkedCompra?.vendedor?.nome || linkedCompra?.vendedor?.email || ''
      });
      showToast('Obrigado pelo seu feedback da entrega!', 'success', true);
      tabFretes(c);
    };
  });
}

async function tabSubscricao(c) {
  if (perfil.role !== 'vendedor') {
    c.innerHTML = '<div class="alert alert-warning">Só vendedores podem gerir subscrição.</div>';
    return;
  }

  c.innerHTML = `
    <div class="card border-0 shadow-sm tab-animate" style="border: 1px solid var(--border-hairline) !important;">
      <div class="card-body p-4">
        <h5 class="mb-3"><i class="bi bi-star-fill text-warning me-2"></i>Subscrição Vendedor &amp; Loja</h5>
        <div class="row g-3 mb-3">
          <div class="col-md-6">
            <div class="p-3 rounded-3" style="background: var(--surface-alt); border: 1px solid var(--border-hairline);">
              <small class="text-muted d-block mb-1">Plano Vendedor</small>
              <strong class="tabular-nums fs-5">${formatMoney(systemConfig.preco_subscricao_mzn || 75)} / mês</strong>
              <div class="mt-2">${perfil.subscricao_ativa ? '<span class="status-label success">Ativa</span>' : '<span class="status-label neutral">Inativa</span>'}</div>
              <small class="text-muted d-block mt-1 tabular-nums">Expira: ${perfil.subscricao_expira_em ? formatDate(perfil.subscricao_expira_em) : 'Sem prazo'}</small>
            </div>
          </div>
          <div class="col-md-6">
            <div class="p-3 rounded-3" style="background: var(--surface-alt); border: 1px solid var(--border-hairline);">
              <small class="text-muted d-block mb-1">Plano Loja Oficial</small>
              <strong class="tabular-nums fs-5">${formatMoney(systemConfig.preco_loja_mzn || 100)} / mês</strong>
              <div class="mt-2">${perfil.loja_subscricao_ativa ? '<span class="status-label success">Ativa</span>' : '<span class="status-label neutral">Inativa</span>'}</div>
              <small class="text-muted d-block mt-1 tabular-nums">Expira: ${perfil.loja_subscricao_expira_em ? formatDate(perfil.loja_subscricao_expira_em) : 'Sem prazo'}</small>
            </div>
          </div>
        </div>
        <div class="d-flex gap-2 flex-wrap">
          <button class="btn btn-primary" id="btnSub"><i class="bi bi-whatsapp me-1"></i>Solicitar Subscrição Vendedor</button>
          <button class="btn btn-outline-primary" id="btnSubLoja"><i class="bi bi-shop me-1"></i>Solicitar Ativação de Loja</button>
        </div>
      </div>
    </div>`;

  document.getElementById('btnSub').onclick = async () => {
    const { error } = await supabase.from('pedidos_subscricao').insert({ vendedor_id: user.id, status: 'pendente' });
    if (error) {
      showToast('Erro ao solicitar subscrição: ' + error.message, 'danger');
      return;
    }
    const waUrl = openAdminWhatsApp([
      'Olá Admin! Pedido de subscrição no Dumbanengue-mz:',
      `• Vendedor: ${perfil.email || perfil.nome}`
    ].join('\n'));
    showToast('Pedido enviado! Aguarde aprovação do Admin.', 'success', true, { label: 'Abrir WhatsApp do Admin', href: waUrl });
  };

  document.getElementById('btnSubLoja').onclick = async () => {
    const { data: pedidoExistente } = await supabase
      .from('pedidos_loja')
      .select('id,status')
      .eq('vendedor_id', user.id)
      .order('criado_em', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pedidoExistente && ['pendente', 'aprovado'].includes((pedidoExistente.status || '').toLowerCase())) {
      showToast('Já existe um pedido de loja em andamento.', 'warning');
      return;
    }

    const { data: lojaExistente } = await supabase.from('lojas').select('id').eq('vendedor_id', user.id).maybeSingle();
    if (!lojaExistente) {
      await supabase.from('lojas').insert({
        vendedor_id: user.id,
        tipo: 'loja',
        nome: `${perfil.nome || 'Loja'} Oficial`,
        descricao: 'Loja em aprovação pelo Admin.',
        status: 'pendente'
      });
    }

    const { error } = await supabase.from('pedidos_loja').insert({
      vendedor_id: user.id,
      status: 'pendente',
      valor: Number(systemConfig.preco_loja_mzn || 100)
    });

    if (error) {
      showToast('Erro ao registrar pedido: ' + error.message, 'danger');
      return;
    }
    const waUrl = openAdminWhatsApp([
      'Olá Admin! Pedido de ativação de loja no Dumbanengue-mz:',
      `• Vendedor: ${perfil.email || perfil.nome}`
    ].join('\n'));
    showToast('Pedido de loja enviado ao Admin!', 'success', true, { label: 'Abrir WhatsApp do Admin', href: waUrl });
  };
}

async function tabEstatisticas(c) {
  const [{ count: totalServ }, { count: totalProd }, { count: totalSol }, { data: avals }] = await Promise.all([
    supabase.from('servicos').select('*', { count: 'exact', head: true }).eq('vendedor_id', user.id),
    supabase.from('produtos').select('*', { count: 'exact', head: true }).eq('vendedor_id', user.id),
    supabase.from('solicitacoes').select('*', { count: 'exact', head: true }).eq('vendedor_id', user.id),
    supabase.from('avaliacoes').select('estrelas').eq('vendedor_id', user.id)
  ]);
  const media = avals?.length ? (avals.reduce((a, b) => a + b.estrelas, 0) / avals.length).toFixed(1) : '—';

  c.innerHTML = `
    <h5 class="mb-3">Estatísticas</h5>
    <div class="row g-3 tab-animate">
      <div class="col-md-3 col-6"><div class="card border-0 shadow-sm text-center p-3" style="border: 1px solid var(--border-hairline) !important;"><h2 class="tabular-nums mb-0">${totalServ || 0}</h2><small class="text-muted">Serviços</small></div></div>
      <div class="col-md-3 col-6"><div class="card border-0 shadow-sm text-center p-3" style="border: 1px solid var(--border-hairline) !important;"><h2 class="tabular-nums mb-0">${totalProd || 0}</h2><small class="text-muted">Produtos</small></div></div>
      <div class="col-md-3 col-6"><div class="card border-0 shadow-sm text-center p-3" style="border: 1px solid var(--border-hairline) !important;"><h2 class="tabular-nums mb-0">${totalSol || 0}</h2><small class="text-muted">Solicitações</small></div></div>
      <div class="col-md-3 col-6"><div class="card border-0 shadow-sm text-center p-3" style="border: 1px solid var(--border-hairline) !important;"><h2 class="tabular-nums mb-0">${media}★</h2><small class="text-muted">Avaliação</small></div></div>
    </div>`;
}

async function initDashboard() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    location.replace('login.html');
    return;
  }
  user = session.user;

  const ok = await carregarPerfil();
  if (!ok) return;

  document.querySelectorAll('#menu .dash-nav-btn').forEach(a => {
    a.onclick = () => render(a.dataset.tab);
  });

  const btnSair = document.getElementById('btnSair');
  if (btnSair) {
    btnSair.onclick = async () => {
      stopCourierGpsBroadcast();
      await supabase.auth.signOut();
      location.href = 'login.html';
    };
  }

  const urlTab = new URLSearchParams(location.search).get('tab');
  render(urlTab || 'perfil');
}

initDashboard();
