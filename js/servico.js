import { supabase, WHATSAPP_ADMIN } from './supabase.js';

async function carregar(){
  const params = new URLSearchParams(location.search);
  const id = params.get('servico');
  const root = document.getElementById('conteudoServico');
  if(!id){ root.innerHTML = '<div class="alert alert-warning">Nenhum serviço especificado.</div>'; return; }

  root.innerHTML = '<div class="text-center py-5">Carregando serviço...</div>';
  const { data, error } = await supabase.from('servicos')
    .select('*, profiles:vendedor_id (id,nome)')
    .eq('id', id)
    .single();
  if(error || !data){ console.warn('Erro ao carregar serviço', error); root.innerHTML = '<div class="alert alert-danger">Serviço não encontrado.</div>'; return; }

  const s = data;
  const fotos = Array.isArray(s.fotos) ? s.fotos : (typeof s.fotos === 'string' ? (JSON.parse(s.fotos||'[]')||[]) : []);
  const main = fotos[0] || 'https://via.placeholder.com/800x450?text=Sem+foto';

  root.innerHTML = `
    <div class="row g-3">
      <div class="col-md-7">
        <div class="mb-3 text-center">
          <img id="imgMain" src="${main}" style="width:100%;height:auto;max-height:70vh;object-fit:contain;border-radius:8px" />
        </div>
        <div id="thumbs" class="d-flex gap-2"></div>
      </div>
      <div class="col-md-5">
        <h3 id="titulo">${s.titulo}</h3>
        <p class="text-muted">Vendedor: <a href="#" id="linkVendedor">${s.profiles?.nome || 'Vendedor'}</a></p>
        <h4 class="text-success">${s.preco ? Number(s.preco).toLocaleString('pt-AO') + ' mzn' : 'A combinar'}</h4>
        <p id="descricao" class="small">${s.descricao || ''}</p>
        <p id="endereco">${s.endereco || ''}</p>
        <div class="mt-3">
          <button id="btnSolicitar" class="btn btn-success"><i class="bi bi-whatsapp"></i> Solicitar Serviço</button>
        </div>
      </div>
    </div>
  `;

  const thumbs = document.getElementById('thumbs');
  fotos.forEach(u => {
    const d = document.createElement('div'); d.style.width='72px'; d.style.height='72px'; d.className='border rounded';
    d.innerHTML = `<img src="${u}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;cursor:pointer">`;
    const img = d.querySelector('img'); if(img) img.onclick = () => document.getElementById('imgMain').src = u;
    thumbs.appendChild(d);
  });

  document.getElementById('linkVendedor').onclick = (e) => { e.preventDefault(); location.href = `index.html#vendedor-${s.profiles?.id || ''}`; };

  document.getElementById('btnSolicitar').onclick = async () => {
    const { data: session } = await supabase.auth.getSession();
    const user = session?.user || null;
    if(!user){ alert('Faça login para solicitar.'); location.href = 'login.html'; return; }
    // fetch vendedor_id
    const { data: serv } = await supabase.from('servicos').select('vendedor_id').eq('id', id).single();
    const link = `${location.origin}/servico.html?servico=${id}`;
    const msg = encodeURIComponent(`Quero solicitar esse serviço: ${s.titulo}\n${link}`);
    window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${msg}`, '_blank');
  };
}

carregar();
