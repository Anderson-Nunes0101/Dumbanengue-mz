import { supabase } from './supabase.js';

const params = new URLSearchParams(location.search);
const lojaId = params.get('loja');
const root = document.getElementById('lojaConteudo');

function getCart() {
  try { return JSON.parse(localStorage.getItem('dumbanengue_cart_v1') || '[]'); } catch { return []; }
}

function saveCart(cart) {
  localStorage.setItem('dumbanengue_cart_v1', JSON.stringify(cart));
}

function addToCart(item) {
  const cart = getCart();
  const key = `produto:${item.id}`;
  const existing = cart.find(el => `${el.tipo}:${el.id}` === key);
  if(existing){ existing.quantidade += 1; }
  else cart.push({ id: item.id, tipo: 'produto', nome: item.nome, preco: Number(item.preco || 0), foto: item.fotos?.[0] || '', vendedor_id: item.vendedor_id, quantidade: 1, entrega: item.tipo_entrega || 'imediata' });
  saveCart(cart);
  alert('Produto adicionado ao carrinho.');
}

if (!lojaId) {
  root.innerHTML = '<div class="alert alert-warning">Loja não encontrada.</div>';
  throw new Error('Loja inválida');
}

const { data: loja, error } = await supabase.from('lojas').select('*, profiles:vendedor_id(nome,email)').eq('id', Number(lojaId)).single();
if (error || !loja) {
  root.innerHTML = '<div class="alert alert-warning">Loja não encontrada.</div>';
} else {
  const { data: produtos } = await supabase.from('produtos').select('*').eq('loja_id', loja.id).order('criado_em', { ascending:false });
  const { data: servicos } = await supabase.from('servicos').select('*').eq('vendedor_id', loja.vendedor_id).order('criado_em', { ascending:false });

  const produtosAtivos = (produtos || []).filter(item => item.ativo !== false);
  const servicosAtivos = (servicos || []).filter(item => item.ativo !== false);

  const cards = [
    ...((produtosAtivos || []).map(p => `
      <div class="col-md-6 col-lg-4">
        <div class="card h-100 shadow-sm product-card-list" data-product-detail="${p.id}">
          <img src="${Array.isArray(p.fotos) && p.fotos[0] ? p.fotos[0] : 'https://via.placeholder.com/400x220?text=Produto'}" class="card-img-top" style="height: 200px; object-fit: cover;" />
          <div class="card-body">
            <span class="badge bg-primary mb-2">Produto</span>
            <h5>${p.nome}</h5>
            <p class="small text-muted">${(p.descricao || '').slice(0,120)}</p>
            <div class="fw-bold text-success">${Number(p.preco || 0).toLocaleString('pt-AO')} mzn</div>
            <div class="small text-muted mb-2">Entrega: ${p.tipo_entrega || 'imediata'}</div>
            <div class="d-grid gap-2">
              <a href="produto.html?produto=${p.id}" class="btn btn-outline-primary btn-sm">Ver detalhes</a>
              <button class="btn btn-success btn-sm" data-add-product="${p.id}">Adicionar ao carrinho</button>
            </div>
          </div>
        </div>
      </div>
    `)),
    ...((servicosAtivos || []).map(s => `
      <div class="col-md-6 col-lg-4">
        <div class="card h-100 shadow-sm">
          <img src="${Array.isArray(s.fotos) && s.fotos[0] ? s.fotos[0] : 'https://via.placeholder.com/400x220?text=Serviço'}" class="card-img-top" style="height: 200px; object-fit: cover;" />
          <div class="card-body">
            <span class="badge bg-warning text-dark mb-2">Serviço</span>
            <h5>${s.titulo}</h5>
            <p class="small text-muted">${(s.descricao || '').slice(0,120)}</p>
            <div class="fw-bold text-success">${s.preco ? Number(s.preco).toLocaleString('pt-AO') + ' mzn' : 'A combinar'}</div>
            <a href="servico.html?servico=${s.id}" class="btn btn-primary btn-sm mt-2 w-100">Ver detalhes</a>
          </div>
        </div>
      </div>
    `))
  ].join('');

  root.innerHTML = `
    <div class="card shadow-sm mb-4">
      <div class="card-body">
        <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
          <div>
            <h3 class="mb-1">${loja.nome}</h3>
            <div class="text-muted">${loja.tipo || 'Loja'} • ${loja.profiles?.nome || 'Vendedor'}</div>
          </div>
          <button class="btn btn-outline-primary" id="btnCopyLoja">Copiar link da loja</button>
        </div>
        <p class="mt-3 mb-0">${loja.descricao || 'Loja sem descrição.'}</p>
      </div>
    </div>
    <div class="row g-3">
      ${cards || '<div class="col-12"><div class="alert alert-info">Ainda não há itens nesta loja.</div></div>'}
    </div>
  `;

  document.getElementById('btnCopyLoja').onclick = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}${location.pathname}?loja=${loja.id}`); alert('Link copiado!'); }
    catch { alert('Não foi possível copiar o link da loja.'); }
  };

  document.querySelectorAll('[data-product-detail]').forEach(card => {
    card.onclick = (event) => {
      if (event.target.closest('a, button')) return;
      const id = Number(card.dataset.productDetail);
      window.location.href = `produto.html?produto=${id}`;
    };
  });

  document.querySelectorAll('[data-add-product]').forEach(button => {
    button.onclick = async (event) => {
      event.stopPropagation();
      const id = Number(button.dataset.addProduct);
      const item = (produtos || []).find(p => Number(p.id) === id);
      if (item) addToCart(item);
    };
  });
}
