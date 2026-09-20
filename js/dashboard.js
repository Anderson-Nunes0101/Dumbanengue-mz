import { supabase, WHATSAPP_ADMIN, PRECO_SUBSCRICAO } from './supabase.js';

let user, perfil;

const { data:{ session } } = await supabase.auth.getSession();
if(!session){ location.href = 'login.html'; }
user = session.user;

const { data: p } = await supabase.from('profiles').select('*').eq('id', user.id).single();
perfil = p;

// Render inicial
document.querySelectorAll('#menu a').forEach(a => a.onclick = () => {
  document.querySelectorAll('#menu a').forEach(x=>x.classList.remove('active'));
  a.classList.add('active');
  render(a.dataset.tab);
});

document.getElementById('btnSair').onclick = async () => {
  await supabase.auth.signOut(); location.href='login.html';
};

function render(tab){
  const c = document.getElementById('conteudo');
  if(tab==='perfil') return tabPerfil(c);
  if(tab==='publicar') return tabPublicar(c);
  if(tab==='meus') return tabMeus(c);
  if(tab==='solicitacoes') return tabSolicitacoes(c);
  if(tab==='subscricao') return tabSubscricao(c);
  if(tab==='estatisticas') return tabEstatisticas(c);
}
render('perfil');

/* ---------- PERFIL ---------- */
function tabPerfil(c){
  c.innerHTML = `
    <div class="card shadow-sm">
      <div class="card-body">
        <h5>Meu Perfil</h5>
        <p><strong>Nome:</strong> ${perfil.nome}</p>
        <p><strong>Email:</strong> ${perfil.email}</p>
        <p><strong>Telefone:</strong> ${perfil.numero}</p>
        <p><strong>Tipo:</strong> <span class="badge bg-info">${perfil.role}</span></p>
        <p><strong>Subscrição:</strong> ${perfil.subscricao_ativa ? '<span class="badge bg-success">Ativa</span>' : '<span class="badge bg-secondary">Inativa</span>'}</p>
      </div>
    </div>`;
}

/* ---------- PUBLICAR ---------- */
async function tabPublicar(c){
  if(perfil.role==='cliente'){ c.innerHTML='<div class="alert alert-warning">Apenas vendedores podem publicar.</div>'; return; }
  if(!perfil.subscricao_ativa){ c.innerHTML='<div class="alert alert-warning">Precisa de subscrição ativa. Vá a "Subscrição".</div>'; return; }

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
            ${cats.map(x=>`<option value="${x.id}">${x.nome}</option>`).join('')}
          </select>
          <label class="form-label">Fotos (máx 5)</label>
          <input type="file" class="form-control mb-2" id="fotos" accept="image/*" multiple>
          <div id="previewContainer" class="mb-2 d-flex gap-2 flex-wrap"></div>
          <div class="progress mb-2" style="height:8px;display:none" id="uploadProgress">
            <div class="progress-bar" role="progressbar" style="width:0%"></div>
          </div>
          <label class="form-label">Localização</label>
          <input class="form-control mb-1" id="endereco" placeholder="Ex: Maputo,Marracuene">
          <button type="button" class="btn btn-outline-secondary btn-sm mb-2" id="btnGeo">
            <i class="bi bi-geo-alt"></i> Usar minha localização atual
          </button>
          <input type="hidden" id="lat"><input type="hidden" id="lng">
          <div id="mapaPreview" class="mb-2 small text-muted"></div>
          <button class="btn btn-primary w-100">Publicar</button>
        </form>
        <div id="msgPub" class="mt-2"></div>
      </div>
    </div>`;

  document.getElementById('btnGeo').onclick = () => {
    navigator.geolocation.getCurrentPosition(pos => {
      document.getElementById('lat').value = pos.coords.latitude;
      document.getElementById('lng').value = pos.coords.longitude;
      document.getElementById('mapaPreview').innerHTML =
        `📍 <a target="_blank" href="https://www.google.com/maps?q=${pos.coords.latitude},${pos.coords.longitude}">Ver no mapa</a>`;
    });
  };

  const fotosInput = document.getElementById('fotos');
  const previewContainer = document.getElementById('previewContainer');
  let filesSelected = [];
  function renderPreviews(){
    previewContainer.innerHTML = '';
    filesSelected.forEach((file, idx) => {
      const reader = new FileReader();
      const box = document.createElement('div'); box.className='border rounded p-1 d-inline-block';
      reader.onload = ev => {
        box.innerHTML = `
          <img src="${ev.target.result}" style="width:100%;height:100%;object-fit:cover;border-radius:6px">
          <div class="preview-actions">
            <button class="btn btn-sm btn-light btn-move" data-dir="-1">◀</button>
            <button class="btn btn-sm btn-light btn-move" data-dir="1">▶</button>
            <button class="btn btn-sm btn-danger btn-remove">✕</button>
          </div>
          <div class="preview-badge">Pronto</div>
        `;
        // attach action handlers for this box (capture idx)
        const removeBtn = box.querySelector('.btn-remove');
        const moveBtns = box.querySelectorAll('.btn-move');
        removeBtn.onclick = () => { filesSelected.splice(idx,1); renderPreviews(); fotosInput.value=''; };
        moveBtns.forEach(mb => mb.onclick = () => {
          const dir = +mb.dataset.dir; const j = idx + dir; if(j<0||j>=filesSelected.length) return;
          const tmp = filesSelected[idx]; filesSelected[idx] = filesSelected[j]; filesSelected[j] = tmp; renderPreviews(); fotosInput.value='';
        });
      };
      reader.readAsDataURL(file);
      previewContainer.appendChild(box);
    });
  }

  fotosInput.onchange = () => {
    const files = Array.from(fotosInput.files);
    if(files.length > 5){ alert('Máximo 5 fotos'); fotosInput.value=''; return; }
    filesSelected = files;
    renderPreviews();
  };

  document.getElementById('formServico').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const files = document.getElementById('fotos').files;
    if(files.length > 5){ alert('Máximo 5 fotos'); return; }

    const urls = [];
    const uploadErrors = [];
    const progressEl = document.getElementById('uploadProgress');
    const progressBar = progressEl.querySelector('.progress-bar');
    if(filesSelected.length) { progressEl.style.display='block'; progressBar.style.width='0%'; }
    let uploadedCount = 0;

    for(const file of filesSelected){
      // sanitiza nome de ficheiro para evitar caracteres problemáticos
      const safeName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_');
      const path = `${user.id}/${Date.now()}_${safeName}`;
      const { data: upData, error: upError } = await supabase.storage.from('servicos').upload(path, file);
      console.log('Upload result for', path, upData, upError);
      if(!upError && upData){
        const { data } = supabase.storage.from('servicos').getPublicUrl(path);
        if(data?.publicUrl) urls.push(data.publicUrl);
        else uploadErrors.push({ path, message: 'Sem publicUrl retornada' });
      } else {
        uploadErrors.push({ path, message: upError?.message || String(upError) });
      }
      // atualiza progresso baseado em arquivos completos
      if(filesSelected.length){ uploadedCount++; const pct = Math.round((uploadedCount/filesSelected.length)*100); progressBar.style.width = pct + '%';
        // update badge for this index if present
        const badge = previewContainer.querySelector(`.preview-badge[data-i="${uploadedCount-1}"]`);
        if(badge) badge.textContent = upError ? 'Erro' : 'OK';
      }
    }
    console.log('URLs das fotos antes de inserir serviço:', urls);
    // lista ficheiros no bucket para diagnóstico
    try{
      const { data: listData, error: listError } = await supabase.storage.from('servicos').list(user.id);
      console.log('Lista de ficheiros no bucket (pasta do user):', listData, listError);
    }catch(err){ console.warn('Erro ao listar ficheiros do bucket:', err); }

    const { data: insertData, error: insertError } = await supabase.from('servicos').insert({
      vendedor_id: user.id,
      titulo: f.get('titulo'),
      descricao: f.get('descricao'),
      preco: f.get('preco') ? parseFloat(f.get('preco')) : null,
      categoria_id: parseInt(f.get('categoria_id')),
      fotos: urls,
      endereco: document.getElementById('endereco').value,
      latitude: parseFloat(document.getElementById('lat').value) || null,
      longitude: parseFloat(document.getElementById('lng').value) || null
    });
    console.log('Resultado insert servicos:', insertData, insertError);
    if(uploadErrors.length) console.warn('Erros de upload ocorridos:', uploadErrors);
    document.getElementById('msgPub').innerHTML = insertError
      ? `<div class=\"alert alert-danger\">${insertError.message}</div>`
      : `<div class=\"alert alert-success\">Publicado com sucesso! ${uploadErrors.length?'<br><small class=\"text-warning\">Algumas fotos não foram carregadas.</small>':''}</div>`;
    if(!insertError){
      // redireciona automaticamente para o feed para ver o serviço publicado
      setTimeout(() => { location.href = 'index.html'; }, 1100);
    }
  };
}

/* ---------- MEUS SERVIÇOS ---------- */
async function tabMeus(c){
  const { data } = await supabase.from('servicos').select('*').eq('vendedor_id', user.id).order('criado_em',{ascending:false});
  c.innerHTML = `<h5>Meus Serviços</h5>${data?.length? data.map(s=>`
    <div class="card mb-2"><div class="card-body d-flex justify-content-between">
      <div><strong>${s.titulo}</strong><br><small class="text-muted">${s.descricao.slice(0,80)}</small></div>
      <button class="btn btn-sm btn-outline-danger btnDel" data-id="${s.id}"><i class="bi bi-trash"></i></button>
    </div></div>
  `).join('') : '<p class="text-muted">Nada publicado.</p>'}`;
  document.querySelectorAll('.btnDel').forEach(b => b.onclick = async () => {
    const id = b.dataset.id;
    console.log('Solicita eliminar serviço id=', id);
    if(!confirm('Eliminar?')) return;
    await supabase.from('servicos').delete().eq('id', Number(id));
    tabMeus(c);
  });
}

/* ---------- SOLICITAÇÕES ---------- */
async function tabSolicitacoes(c){
  const { data } = await supabase
    .from('solicitacoes')
    .select('*, servicos(titulo), profiles:cliente_id(nome)')
    .order('criado_em',{ascending:false});
  c.innerHTML = `<h5>Histórico de Solicitações</h5>${data?.length? data.map(s=>`
    <div class="border rounded p-2 mb-2">
      <strong>${s.servicos?.titulo}</strong> - ${s.profiles?.nome}
      <span class="badge bg-secondary">${s.status}</span>
      <br><small class="text-muted">${new Date(s.criado_em).toLocaleString()}</small>
    </div>`).join('') : '<p class="text-muted">Sem solicitações.</p>'}`;
}

/* ---------- SUBSCRIÇÃO ---------- */
async function tabSubscricao(c){
  if(perfil.role!=='vendedor'){ c.innerHTML='<div class="alert alert-warning">Só para vendedores.</div>'; return; }
  c.innerHTML = `
    <div class="card shadow-sm">
      <div class="card-body">
        <h5><i class="bi bi-star-fill text-warning"></i> Subscrição Vendedor</h5>
        <p>Preço: <strong>${PRECO_SUBSCRICAO}</strong></p>
        <p>Estado: ${perfil.subscricao_ativa ? '<span class="badge bg-success">Ativa</span>' : '<span class="badge bg-secondary">Inativa</span>'}</p>
        <button class="btn btn-success" id="btnSub">
          <i class="bi bi-whatsapp"></i> Fazer Subscrição
        </button>
      </div>
    </div>`;
  document.getElementById('btnSub').onclick = async () => {
    await supabase.from('pedidos_subscricao').insert({ vendedor_id: user.id });
    const msg = encodeURIComponent(`Quero fazer subscrição (vendedor: ${perfil.nome} - ${perfil.email})`);
    window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${msg}`, '_blank');
    alert('Pedido enviado! Aguarde aprovação do admin.');
  };
}

/* ---------- ESTATÍSTICAS ---------- */
async function tabEstatisticas(c){
  const { count: totalServ } = await supabase.from('servicos').select('*',{count:'exact',head:true}).eq('vendedor_id', user.id);
  const { count: totalSol } = await supabase.from('solicitacoes').select('*',{count:'exact',head:true}).eq('vendedor_id', user.id);
  const { data: avals } = await supabase.from('avaliacoes').select('estrelas').eq('vendedor_id', user.id);
  const media = avals?.length ? (avals.reduce((a,b)=>a+b.estrelas,0)/avals.length).toFixed(1) : '—';
  c.innerHTML = `
    <h5>Estatísticas</h5>
    <div class="row g-3">
      <div class="col-md-4"><div class="card text-center p-3"><h2>${totalServ||0}</h2>Serviços</div></div>
      <div class="col-md-4"><div class="card text-center p-3"><h2>${totalSol||0}</h2>Solicitações</div></div>
      <div class="col-md-4"><div class="card text-center p-3"><h2>${media}★</h2>Avaliação</h2></div></div>
    </div>`;
}
