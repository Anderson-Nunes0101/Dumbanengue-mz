import { supabase, WHATSAPP_ADMIN, PRECO_SUBSCRICAO, announceText } from './supabase.js';

let user = null;
let perfil = null;

const { data: { session } } = await supabase.auth.getSession();
if (!session) {
  location.href = 'login.html';
}
user = session.user;

async function carregarPerfil() {
  const { data: p, error } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (error || !p) {
    alert('Não foi possível carregar o perfil.');
    await supabase.auth.signOut();
    location.href = 'login.html';
    return;
  }
  perfil = p;

  if (!perfil.convite_codigo) {
    const code = `DUM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    await supabase.from('profiles').update({ convite_codigo: code }).eq('id', user.id);
    perfil.convite_codigo = code;
  }
}

await carregarPerfil();

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-AO', { dateStyle: 'short', timeStyle: 'short' });
}

function statusBadge(status = 'pendente') {
  const normalized = (status || 'pendente').toLowerCase();
  const map = {
    pendente: 'warning',
    aceita: 'info',
    aceito: 'info',
    aceite: 'info',
    aprovado: 'success',
    aprovada: 'success',
    concluida: 'success',
    concluido: 'success',
    recusada: 'danger',
    recusado: 'danger'
  };
  const color = map[normalized] || 'secondary';
  return `<span class="badge bg-${color}">${status || 'pendente'}</span>`;
}

function normalizeId(value) {
  if (value === null || value === undefined) return null;
  const id = String(value).trim();
  return id ? id : null;
}

function showToast(msg, tipo = 'success') {
  const existing = document.querySelector('.flash');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.className = `flash alert alert-${tipo === 'danger' ? 'danger' : 'success'} shadow-sm`;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2500);
  try { announceText(String(msg)); } catch (e) { /* ignore speech errors */ }
}

function normalizeStatusLabel(status) {
  const value = String(status || 'pendente').trim().toLowerCase();
  if (value === 'aceita' || value === 'aceite' || value === 'aceito') return 'aceite';
  if (value === 'recusada' || value === 'recusado') return 'recusado';
  if (value === 'concluida' || value === 'concluido') return 'concluido';
  return 'pendente';
}

function statusClass(status = 'pendente') {
  const value = String(status || 'pendente').trim().toLowerCase();
  if (['aprovado', 'aprovada', 'aceita', 'aceite', 'aceito', 'concluida', 'concluido'].includes(value)) return 'success';
  if (['pendente'].includes(value)) return 'warning';
  if (['recusada', 'recusado'].includes(value)) return 'danger';
  return 'info';
}

function formatDateTime(value) {
  if (!value) return { data: '—', hora: '—' };
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return { data: '—', hora: '—' };
  return {
    data: d.toLocaleDateString('pt-AO', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    hora: d.toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' })
  };
}

function render(tab) {
  const c = document.getElementById('conteudo');
  if (tab === 'perfil') return tabPerfil(c);
  if (tab === 'publicar') return tabPublicar(c);
  if (tab === 'publicarProduto') return tabPublicarProduto(c);
  if (tab === 'meus') return tabMeus(c);
  if (tab === 'meusProdutos') return tabMeusProdutos(c);
  if (tab === 'lojas') return tabLojas(c);
  if (tab === 'solicitacoes') return tabSolicitacoes(c);
  if (tab === 'compras') return tabCompras(c);
  if (tab === 'subscricao') return tabSubscricao(c);
  if (tab === 'estatisticas') return tabEstatisticas(c);
}

document.querySelectorAll('#menu a').forEach(a => {
  a.onclick = () => {
    document.querySelectorAll('#menu a').forEach(x => x.classList.remove('active'));
    a.classList.add('active');
    render(a.dataset.tab);
  };
});

document.getElementById('btnSair').onclick = async () => {
  await supabase.auth.signOut();
  location.href = 'login.html';
};

function tabPerfil(c) {
  const expiracao = perfil.subscricao_expira_em ? formatDate(perfil.subscricao_expira_em) : 'Sem prazo';
  const lojaExp = perfil.loja_subscricao_expira_em ? formatDate(perfil.loja_subscricao_expira_em) : 'Sem prazo';
  c.innerHTML = `
    <div class="card shadow-sm border-0">
      <div class="card-body">
        <h5>Meu Perfil</h5>
        <div class="row g-3">
          <div class="col-md-6">
            <p><strong>Nome:</strong> ${perfil.nome || '—'}</p>
            <p><strong>Email:</strong> ${perfil.email || '—'}</p>
            <p><strong>Telefone:</strong> ${perfil.numero || '—'}</p>
            <p><strong>Tipo:</strong> <span class="badge bg-info text-dark">${perfil.role}</span></p>
          </div>
          <div class="col-md-6">
            <p><strong>Subscrição:</strong> ${perfil.subscricao_ativa ? '<span class="badge bg-success">Ativa</span>' : '<span class="badge bg-secondary">Inativa</span>'}</p>
            <p><strong>Expira em:</strong> ${expiracao}</p>
            <p><strong>Loja:</strong> ${perfil.loja_subscricao_ativa ? '<span class="badge bg-success">Ativa</span>' : '<span class="badge bg-secondary">Inativa</span>'}</p>
            <p><strong>Loja expira em:</strong> ${lojaExp}</p>
            <p><strong>Código de convite:</strong> <code id="conviteCodigo">${perfil.convite_codigo || '—'}</code></p>
            ${perfil.role === 'vendedor' ? `
              <div class="d-flex gap-2 align-items-center mb-2">
                <button class="btn btn-outline-primary btn-sm" id="btnCopiarCodigo">Copiar código</button>
                <button class="btn btn-outline-secondary btn-sm" id="btnCopiarLink">Copiar link</button>
              </div>
              <div class="small text-muted">Registados via seu link: <strong id="convitesCount">0</strong></div>
            ` : ''}
          </div>
        </div>
      </div>
    </div>`;

  const btnCopiar = document.getElementById('btnCopiarCodigo');
  if (btnCopiar) {
    btnCopiar.onclick = async () => {
      if (!perfil.convite_codigo) return;
      try {
        await navigator.clipboard.writeText(perfil.convite_codigo);
        showToast('Código copiado!');
        announceText('Código copiado');
      } catch (err) {
        showToast('Código disponível no perfil.', 'danger');
      }
    };
  }

  const btnCopiarLink = document.getElementById('btnCopiarLink');
  const convitesCountEl = document.getElementById('convitesCount');
  if (btnCopiarLink) {
    const base = location.origin + location.pathname.replace(/\/[^/]*$/, '/');
    const inviteUrl = `${base}cadastro.html?ref=${perfil.convite_codigo}`;
    btnCopiarLink.onclick = async () => {
      try {
        await navigator.clipboard.writeText(inviteUrl);
        showToast('Link copiado!');
        announceText('Link copiado');
      } catch (err) {
        showToast('Não foi possível copiar o link.', 'danger');
      }
    };

    (async () => {
      try {
        if (perfil.convite_codigo) {
          const { count } = await supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('convite_codigo_usado', perfil.convite_codigo);
          if (convitesCountEl) convitesCountEl.textContent = String(count || 0);
        }
      } catch (err) {
        console.warn('Falha ao buscar contagem de convites', err);
      }
    })();
  }
}

async function tabPublicar(c) {
  if (perfil.role === 'cliente') {
    c.innerHTML = '<div class="alert alert-warning">Apenas vendedores podem publicar serviços.</div>';
    return;
  }

  if (!perfil.subscricao_ativa) {
    c.innerHTML = '<div class="alert alert-warning">Precisa de subscrição ativa. Vá a "Subscrição" para continuar.</div>';
    return;
  }

  const { data: cats } = await supabase.from('categorias').select('*');
  c.innerHTML = `
    <div class="card shadow-sm">
      <div class="card-body">
        <h5>Publicar Serviço</h5>
        <form id="formServico">
          <input class="form-control mb-2" name="titulo" placeholder="Título" required>
          <textarea class="form-control mb-2" name="descricao" placeholder="Descrição, preços, etc." rows="3" required></textarea>
          <input class="form-control mb-2" name="preco" type="number" step="0.01" placeholder="Preço (mzn)">
          <select class="form-select mb-2" name="categoria_id" required>
            <option value="">Categoria...</option>
            ${(cats || []).map(x => `<option value="${x.id}">${x.nome}</option>`).join('')}
          </select>
          <label class="form-label">Fotos (máx 5)</label>
          <input type="file" class="form-control mb-2" id="fotos" accept="image/*" multiple>
          <div id="previewContainer" class="mb-2 d-flex gap-2 flex-wrap"></div>
          <div class="progress mb-2" style="height: 8px; display: none" id="uploadProgress">
            <div class="progress-bar" role="progressbar" style="width: 0%"></div>
          </div>
          <label class="form-label">Localização</label>
          <input class="form-control mb-1" id="endereco" placeholder="Ex: Maputo,Marracuene">
          <button type="button" class="btn btn-outline-secondary btn-sm mb-2" id="btnGeo">
            <i class="bi bi-geo-alt"></i> Usar minha localização atual
          </button>
          <input type="hidden" id="lat"><input type="hidden" id="lng">
          <div id="mapaPreview" class="mb-2 small text-muted"></div>
          <button type="submit" id="btnPublicar" class="btn btn-primary w-100">Publicar</button>
        </form>
        <div id="msgPub" class="mt-2"></div>
      </div>
    </div>`;

  document.getElementById('btnGeo').onclick = () => {
    navigator.geolocation.getCurrentPosition(pos => {
      document.getElementById('lat').value = pos.coords.latitude;
      document.getElementById('lng').value = pos.coords.longitude;
      document.getElementById('mapaPreview').innerHTML = `📍 <a target="_blank" href="https://www.google.com/maps?q=${pos.coords.latitude},${pos.coords.longitude}">Ver no mapa</a>`;
    });
  };

  let filesSelected = [];
  const fotosInput = document.getElementById('fotos');
  const previewContainer = document.getElementById('previewContainer');

  function renderPreviews() {
    previewContainer.innerHTML = '';
    filesSelected.forEach((file, idx) => {
      const reader = new FileReader();
      const box = document.createElement('div');
      box.className = 'border rounded p-1 d-inline-block';
      reader.onload = ev => {
        box.innerHTML = `
          <img src="${ev.target.result}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 6px;">
          <div class="d-flex gap-1 justify-content-center mt-1">
            <button class="btn btn-sm btn-light btn-move" data-dir="-1" type="button">◀</button>
            <button class="btn btn-sm btn-light btn-move" data-dir="1" type="button">▶</button>
            <button class="btn btn-sm btn-danger btn-remove" type="button">✕</button>
          </div>
          <div class="mt-1 text-center small preview-badge" data-i="${idx}">Pronto</div>
        `;

        const removeBtn = box.querySelector('.btn-remove');
        const moveBtns = box.querySelectorAll('.btn-move');
        removeBtn.onclick = () => {
          filesSelected.splice(idx, 1);
          renderPreviews();
          fotosInput.value = '';
        };
        moveBtns.forEach(mb => {
          mb.onclick = () => {
            const dir = Number(mb.dataset.dir);
            const j = idx + dir;
            if (j < 0 || j >= filesSelected.length) return;
            const tmp = filesSelected[idx];
            filesSelected[idx] = filesSelected[j];
            filesSelected[j] = tmp;
            renderPreviews();
            fotosInput.value = '';
          };
        });
      };
      reader.readAsDataURL(file);
      previewContainer.appendChild(box);
    });
  }

  fotosInput.onchange = () => {
    const files = Array.from(fotosInput.files);
    if (files.length > 5) {
      alert('Máximo 5 fotos');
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
    const files = Array.from(document.getElementById('fotos').files || []);

    if (files.length > 5) {
      alert('Máximo 5 fotos');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="loading-spinner me-2"></span>Publicando...';
    announceText('Publicando serviço');

    const urls = [];
    const progressEl = document.getElementById('uploadProgress');
    const progressBar = progressEl.querySelector('.progress-bar');
    if (filesSelected.length) {
      progressEl.style.display = 'block';
      progressBar.style.width = '0%';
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
      const pct = Math.round(((i + 1) / filesSelected.length) * 100);
      progressBar.style.width = pct + '%';
      const badge = previewContainer.querySelector(`.preview-badge[data-i="${i}"]`);
      if (badge) badge.textContent = error ? 'Erro' : 'OK';
    }

    const { error: insertError } = await supabase.from('servicos').insert({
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
    });

    const msgEl = document.getElementById('msgPub');
    if (insertError) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = 'Publicar';
      msgEl.innerHTML = `<div class="alert alert-danger">${insertError.message}</div>`;
      showToast('Não foi possível publicar.', 'danger');
      announceText('Não foi possível publicar');
      return;
    }

    msgEl.innerHTML = '<div class="alert alert-success">Publicado com sucesso!</div>';
    showToast('Publicado com sucesso!');
    announceText('Publicado com sucesso');
    setTimeout(() => {
      location.href = 'index.html';
    }, 1200);
  };
}

async function tabMeus(c) {
  const { data } = await supabase.from('servicos').select('*').eq('vendedor_id', user.id).order('criado_em', { ascending: false });
  c.innerHTML = `<h5>Meus Serviços</h5>${(data || []).length ? (data || []).map(s => `
    <div class="card mb-2">
      <div class="card-body d-flex justify-content-between align-items-center">
        <div>
          <strong>${s.titulo}</strong><br>
          <small class="text-muted">${(s.descricao || '').slice(0, 80)}</small>
          <div class="mt-2"><span class="badge ${s.ativo ? 'bg-success' : 'bg-secondary'}">${s.ativo ? 'Ativo' : 'Oculto'}</span></div>
        </div>
        <div class="d-flex gap-2">
          <a href="servico.html?servico=${s.id}" class="btn btn-sm btn-outline-primary">Abrir</a>
          <button class="btn btn-sm btn-outline-danger btnDel" data-id="${s.id}">Eliminar</button>
        </div>
      </div>
    </div>`).join('') : '<p class="text-muted">Nada publicado.</p>'}`;

  document.querySelectorAll('.btnDel').forEach(b => b.onclick = async () => {
    if (!confirm('Eliminar este serviço?')) return;
    const id = normalizeId(b.dataset.id);
    if (id === null) {
      alert('Não foi possível eliminar: ID inválido.');
      return;
    }
    await supabase.from('servicos').delete().eq('id', id);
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

  const { data: cats } = await supabase.from('categorias').select('*');
  const { data: lojas } = await supabase.from('lojas').select('id,nome,status').eq('vendedor_id', user.id).eq('status', 'aprovada');

  c.innerHTML = `
    <div class="card shadow-sm">
      <div class="card-body">
        <h5>Publicar Produto</h5>
        <form id="formProduto">
          <input class="form-control mb-2" name="nome" placeholder="Nome do produto" required>
          <textarea class="form-control mb-2" name="descricao" rows="3" placeholder="Descrição do produto" required></textarea>
          <div class="row g-2">
            <div class="col-md-6"><input class="form-control" name="preco" type="number" step="0.01" placeholder="Preço (mzn)" required></div>
            <div class="col-md-6">
              <select class="form-select" name="tipo_entrega" required>
                <option value="imediata">Entrega imediata</option>
                <option value="encomenda">Encomenda (15+ dias)</option>
              </select>
            </div>
          </div>
          <select class="form-select my-2" name="categoria_id" required>
            <option value="">Categoria...</option>
            ${(cats || []).map(x => `<option value="${x.id}">${x.nome}</option>`).join('')}
          </select>
          <select class="form-select mb-2" name="loja_id">
            <option value="">Sem loja específica</option>
            ${(lojas || []).map(x => `<option value="${x.id}">${x.nome}</option>`).join('')}
          </select>
          <label class="form-label">Fotos</label>
          <input type="file" class="form-control mb-2" id="fotosProduto" accept="image/*" multiple>
          <div id="previewProduto" class="mb-2 d-flex gap-2 flex-wrap"></div>
          <div class="progress mb-2" style="height: 8px; display: none" id="uploadProgressProduto">
            <div class="progress-bar" role="progressbar" style="width: 0%"></div>
          </div>
          <button type="submit" class="btn btn-primary w-100" id="btnPublicarProduto">Publicar Produto</button>
        </form>
        <div id="msgProduto" class="mt-2"></div>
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
      box.className = 'border rounded p-1 d-inline-block';
      reader.onload = ev => {
        box.innerHTML = `
          <img src="${ev.target.result}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 6px;">
          <button class="btn btn-sm btn-danger btn-remove w-100 mt-1" type="button">Remover</button>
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
    btn.innerHTML = 'Publicando...';

    const urls = [];
    const progressEl = document.getElementById('uploadProgressProduto');
    const progressBar = progressEl.querySelector('.progress-bar');
    if (filesSelected.length) {
      progressEl.style.display = 'block';
      progressBar.style.width = '0%';
    }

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

    const { error } = await supabase.from('produtos').insert({
      vendedor_id: user.id,
      loja_id: form.get('loja_id') ? Number(form.get('loja_id')) : null,
      nome: form.get('nome'),
      descricao: form.get('descricao'),
      preco: Number(form.get('preco')),
      categoria_id: Number(form.get('categoria_id')),
      tipo_entrega: form.get('tipo_entrega'),
      fotos: urls,
      ativo: true
    });

    const msgEl = document.getElementById('msgProduto');
    if (error) {
      btn.disabled = false;
      btn.innerHTML = 'Publicar Produto';
      msgEl.innerHTML = `<div class="alert alert-danger">${error.message}</div>`;
      return;
    }

    msgEl.innerHTML = '<div class="alert alert-success">Produto publicado com sucesso!</div>';
    showToast('Produto publicado!');
    setTimeout(() => tabPublicarProduto(c), 800);
  };
}

async function tabMeusProdutos(c) {
  const { data } = await supabase.from('produtos').select('*').eq('vendedor_id', user.id).order('criado_em', { ascending: false });
  c.innerHTML = `<h5>Meus Produtos</h5>${(data || []).length ? (data || []).map(p => `
    <div class="card mb-2">
      <div class="card-body d-flex justify-content-between align-items-center">
        <div>
          <strong>${p.nome}</strong><br>
          <small class="text-muted">${(p.descricao || '').slice(0, 70)}</small>
          <div class="mt-2">
            <span class="badge bg-success">${Number(p.preco || 0).toLocaleString('pt-AO')} mzn</span>
            <span class="badge bg-secondary ms-1">${p.tipo_entrega || 'imediata'}</span>
          </div>
        </div>
        <div class="d-flex gap-2">
          <button class="btn btn-sm btn-outline-danger btnDelProduto" data-id="${p.id}">Eliminar</button>
        </div>
      </div>
    </div>`).join('') : '<p class="text-muted">Nenhum produto publicado.</p>'}`;

  document.querySelectorAll('.btnDelProduto').forEach(b => b.onclick = async () => {
    if (!confirm('Eliminar este produto?')) return;
    await supabase.from('produtos').delete().eq('id', Number(b.dataset.id));
    tabMeusProdutos(c);
  });
}

async function tabLojas(c) {
  if (perfil.role !== 'vendedor') {
    c.innerHTML = '<div class="alert alert-warning">Apenas vendedores podem gerir lojas.</div>';
    return;
  }

  const { data: lojas } = await supabase.from('lojas').select('*').eq('vendedor_id', user.id).order('criado_em', { ascending: false });

  c.innerHTML = `
    <div class="card shadow-sm mb-4 store-form-card">
      <div class="card-body">
        <h5 class="mb-3"><i class="bi bi-shop-window"></i> Criar loja</h5>
        <div class="alert alert-info small rounded-pill border-0">Loja aprovada: 100mt. Só pode ter uma loja por cada subscrição ativa.</div>
        <form id="formLoja">
          <select class="form-select mb-2" name="tipo" required>
            <option value="">Tipo de loja...</option>
            <option value="restaurante">Restaurante</option>
            <option value="salao">Salão</option>
            <option value="loja">Loja</option>
            <option value="servicos">Serviços</option>
            <option value="outros">Outros</option>
          </select>
          <input class="form-control mb-2" name="nome" placeholder="Nome da loja" required>
          <textarea class="form-control mb-2" name="descricao" rows="3" placeholder="Descrição da loja" required></textarea>
          <button class="btn btn-primary px-3" type="submit" id="btnCriarLoja">Solicitar aprovação</button>
        </form>
        <div id="msgLoja" class="mt-2"></div>
      </div>
    </div>
    <div>
      <h5 class="mb-3">Minhas Lojas</h5>
      ${(lojas || []).length ? (lojas || []).map(loja => `
        <div class="card mb-3 store-card">
          <div class="card-body d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div>
              <strong>${loja.nome}</strong><br>
              <small class="text-muted">${loja.tipo || 'Loja'} • ${loja.descricao || 'Sem descrição'}</small>
              <div class="mt-2"><span class="status-pill ${statusClass(loja.status)}">${loja.status || 'pendente'}</span></div>
            </div>
            <div class="d-flex gap-2">
              <button class="btn btn-sm btn-outline-primary btnCopyLoja" data-id="${loja.id}">Copiar link</button>
              <a href="loja.html?loja=${loja.id}" class="btn btn-sm btn-outline-secondary">Abrir</a>
            </div>
          </div>
        </div>`).join('') : '<p class="text-muted">Ainda sem lojas.</p>'}
    </div>`;

  document.getElementById('formLoja').onsubmit = async e => {
    e.preventDefault();
    if (!perfil.loja_subscricao_ativa) {
      document.getElementById('msgLoja').innerHTML = '<div class="alert alert-warning">Necesita de subscrição de loja ativa para solicitar criação.</div>';
      return;
    }

    const form = new FormData(e.target);
    const { data: existentes } = await supabase.from('lojas').select('id').eq('vendedor_id', user.id).maybeSingle();
    if (existentes) {
      document.getElementById('msgLoja').innerHTML = '<div class="alert alert-warning">Você já possui uma loja registada.</div>';
      return;
    }

    const { error } = await supabase.from('lojas').insert({
      vendedor_id: user.id,
      tipo: form.get('tipo'),
      nome: form.get('nome'),
      descricao: form.get('descricao'),
      status: 'pendente'
    });

    if (error) {
      document.getElementById('msgLoja').innerHTML = `<div class="alert alert-danger">${error.message}</div>`;
      return;
    }

    document.getElementById('msgLoja').innerHTML = '<div class="alert alert-success">Loja enviada para aprovação do admin.</div>';
    showToast('Loja enviada para aprovação');
    tabLojas(c);
  };

  document.querySelectorAll('.btnCopyLoja').forEach(btn => {
    btn.onclick = async () => {
      const link = `${location.origin}${location.pathname.replace(/\/[^/]*$/, '/')}loja.html?loja=${btn.dataset.id}`;
      try {
        await navigator.clipboard.writeText(link);
        showToast('Link da loja copiado!');
      } catch (err) {
        showToast('Não foi possível copiar.', 'danger');
      }
    };
  });
}

async function tabSolicitacoes(c) {
  if (perfil.role === 'vendedor') {
    const { data } = await supabase
      .from('solicitacoes')
      .select('*, servicos(titulo), profiles:cliente_id(nome,numero)')
      .eq('vendedor_id', user.id)
      .order('criado_em', { ascending: false });

    const pedidos = (data || []).map(s => {
      const status = normalizeStatusLabel(s.status);
      const mostrarAceitar = status === 'pendente';
      const mostrarRecusar = status === 'pendente';
      const mostrarConcluir = status === 'aceite';

      return `
        <div class="border rounded p-3 mb-3 position-relative">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <strong>${s.servicos?.titulo || 'Serviço'}</strong>
            ${statusBadge(s.status)}
          </div>
          <div class="small text-muted mb-2">Cliente: ${s.profiles?.nome || '—'} • ${s.profiles?.numero || '—'}</div>
          <div class="small text-muted mb-3">${formatDate(s.criado_em)}</div>
          <div class="d-flex gap-2 flex-wrap">
            ${mostrarAceitar ? `<button class="btn btn-sm btn-success btnAccept" data-id="${s.id}">Aceitar</button>` : ''}
            ${mostrarConcluir ? `<button class="btn btn-sm btn-primary btnComplete" data-id="${s.id}">Marcar como concluído</button>` : ''}
            ${mostrarRecusar ? `<button class="btn btn-sm btn-outline-danger btnReject" data-id="${s.id}">Recusar</button>` : ''}
          </div>
        </div>
      `;
    }).join('');

    c.innerHTML = `<h5>Solicitações Recebidas</h5>${(data || []).length ? pedidos : '<p class="text-muted">Sem solicitações.</p>'}`;

    document.querySelectorAll('.btnAccept').forEach(b => b.onclick = async () => {
      const id = normalizeId(b.dataset.id);
      if (id === null) return;
      await supabase.from('solicitacoes').update({ status: 'aceita' }).eq('id', id);
      showToast('Solicitação aceita.');
      tabSolicitacoes(c);
    });

    document.querySelectorAll('.btnComplete').forEach(b => b.onclick = async () => {
      const id = normalizeId(b.dataset.id);
      if (id === null) return;
      await supabase.from('solicitacoes').update({ status: 'concluida', concluida_em: new Date().toISOString() }).eq('id', id);
      showToast('Serviço concluído.');
      tabSolicitacoes(c);
    });

    document.querySelectorAll('.btnReject').forEach(b => b.onclick = async () => {
      const id = normalizeId(b.dataset.id);
      if (id === null) return;
      await supabase.from('solicitacoes').update({ status: 'recusada' }).eq('id', id);
      showToast('Solicitação recusada.');
      tabSolicitacoes(c);
    });
    return;
  }

  const { data } = await supabase
    .from('solicitacoes')
    .select('*, servicos(titulo, vendedor_id), profiles:vendedor_id(nome,numero)')
    .eq('cliente_id', user.id)
    .order('criado_em', { ascending: false });

  const rows = await Promise.all((data || []).map(async solicitacao => {
    const { data: reviewData } = await supabase.from('avaliacoes').select('id').eq('cliente_id', user.id).eq('servico_id', solicitacao.servico_id).maybeSingle();
    const jaAvaliou = !!reviewData;

    const avaliacaoHtml = jaAvaliou
      ? '<div class="small text-success">Você já avaliou este serviço.</div>'
      : (solicitacao.status === 'concluida' ? `
        <div class="mt-3">
          <div class="mb-2">
            <label class="form-label">Avaliar serviço</label>
            <select class="form-select form-select-sm estrelas-${solicitacao.id}">
              <option value="5">⭐⭐⭐⭐⭐</option>
              <option value="4">⭐⭐⭐⭐</option>
              <option value="3">⭐⭐⭐</option>
              <option value="2">⭐⭐</option>
              <option value="1">⭐</option>
            </select>
          </div>
          <textarea class="form-control form-control-sm mb-2 comentario-${solicitacao.id}" rows="2" placeholder="Comentário..."></textarea>
          <button class="btn btn-sm btn-warning btnAvaliar" data-id="${solicitacao.id}" data-vendedor="${solicitacao.servicos?.vendedor_id || ''}" data-servico="${solicitacao.servico_id}">Avaliar</button>
        </div>` : '');

    return `
      <div class="border rounded p-3 mb-3">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <strong>${solicitacao.servicos?.titulo || 'Serviço'}</strong>
          ${statusBadge(solicitacao.status)}
        </div>
        <div class="small text-muted mb-2">Vendedor: ${solicitacao.profiles?.nome || '—'}</div>
        <div class="small text-muted mb-3">${formatDate(solicitacao.criado_em)}</div>
        ${solicitacao.status === 'aceita' ? `<button class="btn btn-sm btn-primary btnConcluir" data-id="${solicitacao.id}">Marcar como concluído</button>` : ''}
        ${avaliacaoHtml}
      </div>
    `;
  }));

  c.innerHTML = `<h5>Minhas Solicitações</h5>${rows.length ? rows.join('') : '<p class="text-muted">Você ainda não fez solicitações.</p>'}`;

  document.querySelectorAll('.btnConcluir').forEach(b => b.onclick = async () => {
    await supabase.from('solicitacoes').update({ status: 'concluida', concluida_em: new Date().toISOString() }).eq('id', b.dataset.id);
    showToast('Solicitação concluída.');
    tabSolicitacoes(c);
  });

  document.querySelectorAll('.btnAvaliar').forEach(b => {
    b.onclick = async () => {
      const estrelas = Number(document.querySelector(`.estrelas-${b.dataset.id}`)?.value || 5);
      const comentario = document.querySelector(`.comentario-${b.dataset.id}`)?.value || '';
      const { data: existing } = await supabase.from('avaliacoes').select('id').eq('cliente_id', user.id).eq('servico_id', Number(b.dataset.servico)).maybeSingle();
      if (existing) {
        alert('Você só pode avaliar um serviço uma vez.');
        return;
      }

      const { error } = await supabase.from('avaliacoes').insert({
        vendedor_id: b.dataset.vendedor,
        cliente_id: user.id,
        servico_id: Number(b.dataset.servico),
        estrelas,
        comentario
      });

      if (error) {
        alert('Não foi possível enviar a avaliação: ' + error.message);
        return;
      }

      showToast('Avaliação enviada!');
      announceText('Avaliação enviada');
      tabSolicitacoes(c);
    };
  });
}

async function tabCompras(c) {
  const { data } = await supabase
    .from('compras')
    .select('*, itens_compra(*), cliente:cliente_id(nome,email), vendedor:vendedor_id(nome,email)')
    .or(`cliente_id.eq.${user.id},vendedor_id.eq.${user.id}`)
    .order('criado_em', { ascending: false });

  const rows = (data || []).map(compra => {
    const status = String(compra.status || 'pendente');
    const { data: dataCompra, hora: horaCompra } = formatDateTime(compra.criado_em);
    const total = Number(compra.valor_total || 0);
    const partner = perfil.role === 'vendedor'
      ? (compra.cliente?.nome || 'Cliente')
      : (compra.vendedor?.nome || 'Vendedor');

    return `
      <div class="card mb-3 purchase-card">
        <div class="card-body">
          <div class="d-flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
            <div>
              <div class="small text-uppercase text-primary fw-bold mb-1">${perfil.role === 'vendedor' ? 'Compra para cliente' : 'Compra'}</div>
              <strong>${partner}</strong>
            </div>
            <span class="status-pill ${statusClass(status)}">${status}</span>
          </div>

          <div class="purchase-meta row g-2 mb-3">
            <div class="col-6 col-md-3">
              <small class="text-muted d-block">Data</small>
              <strong>${dataCompra}</strong>
            </div>
            <div class="col-6 col-md-3">
              <small class="text-muted d-block">Hora</small>
              <strong>${horaCompra}</strong>
            </div>
            <div class="col-6 col-md-3">
              <small class="text-muted d-block">Preço</small>
              <strong>${total.toLocaleString('pt-AO')} mzn</strong>
            </div>
            <div class="col-6 col-md-3">
              <small class="text-muted d-block">Status</small>
              <strong>${status}</strong>
            </div>
          </div>

          <div class="purchase-items">
            ${(compra.itens_compra || []).length ? (compra.itens_compra || []).map(item => `
              <div class="d-flex justify-content-between align-items-center py-2 border-bottom">
                <span>${item.nome}</span>
                <span class="text-end">
                  <span class="fw-semibold">${Number(item.preco || 0).toLocaleString('pt-AO')} mzn</span>
                  <span class="text-muted small"> x ${item.quantidade || 1}</span>
                </span>
              </div>
            `).join('') : '<div class="small text-muted">Sem itens nesta compra.</div>'}
          </div>

          <div class="mt-3 text-end fw-bold fs-5 text-success">Total: ${total.toLocaleString('pt-AO')} mzn</div>
        </div>
      </div>
    `;
  }).join('');

  c.innerHTML = `<h5 class="mb-3"><i class="bi bi-receipt"></i> Histórico de Compras</h5>${rows.length ? rows : '<div class="alert alert-info">Nenhuma compra registada.</div>'}`;
}

async function tabSubscricao(c) {
  if (perfil.role !== 'vendedor') {
    c.innerHTML = '<div class="alert alert-warning">Só vendedores podem gerir subscrição.</div>';
    return;
  }

  c.innerHTML = `
    <div class="card shadow-sm subscription-card">
      <div class="card-body">
        <h5 class="mb-3"><i class="bi bi-star-fill text-warning"></i> Subscrição Vendedor</h5>
        <div class="row g-3">
          <div class="col-md-6">
            <div class="p-3 rounded-4 bg-light border">
              <small class="text-muted d-block mb-1">Preço</small>
              <strong>${PRECO_SUBSCRICAO}</strong>
            </div>
          </div>
          <div class="col-md-6">
            <div class="p-3 rounded-4 bg-light border">
              <small class="text-muted d-block mb-1">Loja</small>
              <strong>100mt</strong>
            </div>
          </div>
        </div>
        <div class="mt-3">
          <p class="mb-2">Estado: ${perfil.subscricao_ativa ? '<span class="badge bg-success">Ativa</span>' : '<span class="badge bg-secondary">Inativa</span>'}</p>
          <p class="mb-0"><strong>Expira em:</strong> ${perfil.subscricao_expira_em ? formatDate(perfil.subscricao_expira_em) : 'Sem prazo definido'}</p>
        </div>
        <div class="d-flex gap-2 flex-wrap mt-4">
          <button class="btn btn-success" id="btnSub"><i class="bi bi-whatsapp"></i> Fazer Subscrição</button>
          <button class="btn btn-warning" id="btnSubLoja"><i class="bi bi-shop"></i> Solicitar Loja</button>
        </div>
      </div>
    </div>`;

  document.getElementById('btnSub').onclick = async () => {
    const { error } = await supabase.from('pedidos_subscricao').insert({ vendedor_id: user.id, status: 'pendente' });
    if (!error) {
      const msg = encodeURIComponent(`Quero fazer subscrição (vendedor: ${perfil.nome} - ${perfil.email})`);
      window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${msg}`, '_blank');
      showToast('Pedido enviado! Aguarde aprovação do admin.');
    }
  };

  document.getElementById('btnSubLoja').onclick = async () => {
    if (!perfil || perfil.role !== 'vendedor') {
      showToast('Apenas vendedores podem solicitar loja.', 'danger');
      return;
    }

    const { data: pedidoExistente } = await supabase
      .from('pedidos_loja')
      .select('id,status')
      .eq('vendedor_id', user.id)
      .order('criado_em', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pedidoExistente && ['pendente', 'aprovado'].includes((pedidoExistente.status || '').toLowerCase())) {
      showToast('Já existe um pedido de loja em andamento.', 'danger');
      return;
    }

    const { data: lojaExistente } = await supabase.from('lojas').select('id,status').eq('vendedor_id', user.id).maybeSingle();

    if (!lojaExistente) {
      const { error: lojaError } = await supabase.from('lojas').insert({
        vendedor_id: user.id,
        tipo: 'loja',
        nome: `${perfil.nome || 'Loja'} em aprovação`,
        descricao: 'Solicitação de criação de loja pendente de aprovação pelo admin.',
        status: 'pendente'
      });

      if (lojaError) {
        console.warn('Erro ao criar a loja pendente:', lojaError);
      }
    }

    const { error } = await supabase.from('pedidos_loja').insert({
      vendedor_id: user.id,
      status: 'pendente',
      valor: 100
    });

    if (error) {
      console.error('Erro ao registrar pedido de loja:', error);
      showToast('Não foi possível registrar o pedido de loja: ' + error.message, 'danger');
      return;
    }

    const msg = encodeURIComponent(`Quero ativar a loja (vendedor: ${perfil.nome} - ${perfil.email}) - valor 100mt`);
    window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${msg}`, '_blank');
    showToast('Pedido de loja enviado ao admin.');
  };
}

async function tabEstatisticas(c) {
  const { count: totalServ } = await supabase.from('servicos').select('*', { count: 'exact', head: true }).eq('vendedor_id', user.id);
  const { count: totalProd } = await supabase.from('produtos').select('*', { count: 'exact', head: true }).eq('vendedor_id', user.id);
  const { count: totalSol } = await supabase.from('solicitacoes').select('*', { count: 'exact', head: true }).eq('vendedor_id', user.id);
  const { data: avals } = await supabase.from('avaliacoes').select('estrelas').eq('vendedor_id', user.id);
  const media = avals?.length ? (avals.reduce((a, b) => a + b.estrelas, 0) / avals.length).toFixed(1) : '—';

  c.innerHTML = `
    <h5>Estatísticas</h5>
    <div class="row g-3">
      <div class="col-md-3"><div class="card text-center p-3"><h2>${totalServ || 0}</h2><small>Serviços</small></div></div>
      <div class="col-md-3"><div class="card text-center p-3"><h2>${totalProd || 0}</h2><small>Produtos</small></div></div>
      <div class="col-md-3"><div class="card text-center p-3"><h2>${totalSol || 0}</h2><small>Solicitações</small></div></div>
      <div class="col-md-3"><div class="card text-center p-3"><h2>${media}★</h2><small>Avaliação</small></div></div>
    </div>`;
}

render('perfil');
