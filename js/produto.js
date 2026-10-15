import { supabase } from './supabase.js';

const params = new URLSearchParams(location.search);
const produtoId = params.get('produto');
const root = document.getElementById('conteudoProduto');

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
  if (existing) {
    existing.quantidade += 1;
  } else {
    cart.push({
      id: item.id,
      tipo: 'produto',
      nome: item.nome,
      preco: Number(item.preco || 0),
      foto: item.fotos?.[0] || '',
      vendedor_id: item.vendedor_id,
      loja_id: item.loja_id || null,
      quantidade: 1,
      entrega: item.tipo_entrega || 'imediata'
    });
  }
  saveCart(cart);
  alert('Produto adicionado ao carrinho.');
}

if (!produtoId) {
  root.innerHTML = '<div class="alert alert-warning">Produto não encontrado.</div>';
  throw new Error('Produto inválido');
}

const { data: produto, error } = await supabase
  .from('produtos')
  .select('*, profiles:vendedor_id(id,nome), loja:loja_id(id,nome)')
  .eq('id', Number(produtoId))
  .single();

if (error || !produto) {
  root.innerHTML = '<div class="alert alert-warning">Produto não encontrado.</div>';
} else {
  const fotos = Array.isArray(produto.fotos) ? produto.fotos : (typeof produto.fotos === 'string' ? (JSON.parse(produto.fotos || '[]') || []) : []);
  const main = fotos[0] || 'https://via.placeholder.com/800x450?text=Sem+foto';
  const lojaHtml = produto.loja
    ? `<p class="text-muted mb-2">Loja: <a href="loja.html?loja=${produto.loja.id}">${produto.loja.nome}</a></p>`
    : '<p class="text-muted mb-2">Loja: Produto independente</p>';

  root.innerHTML = `
    <div class="row g-3">
      <div class="col-md-7">
        <div class="mb-3 text-center">
          <img id="imgMain" src="${main}" style="width:100%;height:auto;max-height:70vh;object-fit:contain;border-radius:8px" />
        </div>
        <div id="thumbs" class="d-flex gap-2"></div>
      </div>
      <div class="col-md-5">
        <h3>${produto.nome}</h3>
        ${lojaHtml}
        <p class="text-muted mb-2">Vendedor: ${produto.profiles?.nome || 'Vendedor'}</p>
        <h4 class="text-success">${Number(produto.preco || 0).toLocaleString('pt-AO')} mzn</h4>
        <p class="small mb-3">${produto.descricao || 'Sem descrição.'}</p>
        <div class="mb-3">
          <span class="badge bg-primary">${produto.tipo_entrega || 'imediata'}</span>
        </div>
        <div class="d-grid gap-2">
          <button id="btnAddCarrinho" class="btn btn-success"><i class="bi bi-cart-plus"></i> Adicionar ao carrinho</button>
          <a href="index.html" class="btn btn-outline-secondary">Voltar ao feed</a>
        </div>
      </div>
    </div>
  `;

  const thumbs = document.getElementById('thumbs');
  fotos.forEach((url) => {
    const d = document.createElement('div');
    d.style.width = '72px';
    d.style.height = '72px';
    d.className = 'border rounded';
    d.innerHTML = `<img src="${url}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;cursor:pointer">`;
    const img = d.querySelector('img');
    if (img) {
      img.onclick = () => document.getElementById('imgMain').src = url;
    }
    thumbs.appendChild(d);
  });

  document.getElementById('btnAddCarrinho').onclick = () => addToCart({
    id: produto.id,
    nome: produto.nome,
    preco: produto.preco,
    fotos,
    vendedor_id: produto.vendedor_id,
    loja_id: produto.loja_id,
    tipo_entrega: produto.tipo_entrega
  });
}
