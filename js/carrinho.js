import { supabase, WHATSAPP_ADMIN } from './supabase.js';

const CART_KEY = 'dumbanengue_cart_v1';
const TAXA = 0.10;

function getCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { return []; }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

function formatMoney(value) {
  return `${Number(value || 0).toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mzn`;
}

function renderCart() {
  const items = getCart();
  const cartItems = document.getElementById('cartItems');
  if (!items.length) {
    cartItems.innerHTML = '<div class="alert alert-info mb-0">Seu carrinho está vazio.</div>';
    document.getElementById('subtotal').textContent = '0.00 mzn';
    document.getElementById('taxa').textContent = '0.00 mzn';
    document.getElementById('total').textContent = '0.00 mzn';
    return;
  }

  const subtotal = items.reduce((sum, item) => sum + Number(item.preco || 0) * Number(item.quantidade || 1), 0);
  const taxa = subtotal * TAXA;
  const total = subtotal + taxa;

  document.getElementById('subtotal').textContent = formatMoney(subtotal);
  document.getElementById('taxa').textContent = formatMoney(taxa);
  document.getElementById('total').textContent = formatMoney(total);

  cartItems.innerHTML = items.map((item, index) => `
    <div class="border rounded p-3 mb-3">
      <div class="d-flex gap-3 align-items-center">
        <img src="${item.foto || 'https://via.placeholder.com/120x120?text=Produto'}" style="width:80px;height:80px;object-fit:cover;border-radius:10px;">
        <div class="flex-grow-1">
          <div class="fw-bold">${item.nome}</div>
          <div class="small text-muted">${item.entrega || 'Entrega imediata'}</div>
          <div class="text-success fw-semibold">${formatMoney(Number(item.preco || 0))}</div>
        </div>
        <div class="d-flex align-items-center gap-2">
          <button class="btn btn-sm btn-outline-secondary" data-action="minus" data-index="${index}">-</button>
          <span class="fw-semibold">${item.quantidade || 1}</span>
          <button class="btn btn-sm btn-outline-secondary" data-action="plus" data-index="${index}">+</button>
          <button class="btn btn-sm btn-outline-danger" data-action="remove" data-index="${index}"><i class="bi bi-trash"></i></button>
        </div>
      </div>
    </div>
  `).join('');

  cartItems.querySelectorAll('button[data-action]').forEach(btn => {
    const idx = Number(btn.dataset.index);
    const action = btn.dataset.action;
    btn.onclick = () => {
      const cart = getCart();
      if (action === 'plus') cart[idx].quantidade = (Number(cart[idx].quantidade) || 1) + 1;
      if (action === 'minus') {
        cart[idx].quantidade = (Number(cart[idx].quantidade) || 1) - 1;
        if (cart[idx].quantidade <= 0) cart.splice(idx, 1);
      }
      if (action === 'remove') cart.splice(idx, 1);
      saveCart(cart);
      renderCart();
    };
  });
}

async function finalizarCompra() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    alert('Faça login para finalizar a compra.');
    location.href = 'login.html';
    return;
  }

  const items = getCart();
  if (!items.length) {
    alert('Seu carrinho está vazio.');
    return;
  }

  const subtotal = items.reduce((sum, item) => sum + Number(item.preco || 0) * Number(item.quantidade || 1), 0);
  const taxa = subtotal * TAXA;
  const total = subtotal + taxa;

  const { data: compra, error: compraError } = await supabase.from('compras').insert({
    cliente_id: session.user.id,
    vendedor_id: items[0]?.vendedor_id || null,
    status: 'pendente',
    valor_total: total,
    taxa: taxa,
    link_carrinho: `${location.origin}/carrinho.html`
  }).select().single();

  if (compraError || !compra) {
    alert('Não foi possível guardar a compra: ' + (compraError?.message || 'erro')); return;
  }

  const itensInsert = items.map(item => ({
    compra_id: compra.id,
    nome: item.nome,
    preco: Number(item.preco || 0),
    quantidade: Number(item.quantidade || 1),
    produto_id: item.tipo === 'produto' ? Number(item.id) : null,
    servico_id: item.tipo === 'servico' ? Number(item.id) : null
  }));

  const { error: itensError } = await supabase.from('itens_compra').insert(itensInsert);
  if (itensError) {
    alert('Compra criada mas não foi possível guardar os itens: ' + itensError.message);
  }

  const texto = encodeURIComponent(
    `Gostaria de finalizar essa compra.\n\nItens:\n${items.map(item => `- ${item.nome} x ${item.quantidade} = ${formatMoney(Number(item.preco || 0) * Number(item.quantidade || 1))}`).join('\n')}\n\nSubtotal: ${formatMoney(subtotal)}\nTaxa: ${formatMoney(taxa)}\nTotal: ${formatMoney(total)}\nLink do carrinho: ${location.origin}/carrinho.html?compra=${compra.id}`
  );

  localStorage.removeItem(CART_KEY);
  renderCart();
  window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${texto}`, '_blank');
  alert('Compra registrada e encaminhada para o WhatsApp do admin.');
}

document.getElementById('btnFinalizarCompra').onclick = finalizarCompra;
renderCart();
