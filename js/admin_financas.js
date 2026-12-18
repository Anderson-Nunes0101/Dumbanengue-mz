import {
  supabase,
  formatDate,
  formatMoney,
  escapeHtml,
  safeHref,
  showToast,
  safeQuery,
  getOrderStateMaps,
  isCanceledStatus,
  resolveCartTieredFees
} from './supabase.js';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  ADMIN_SUB_ROLES,
  generateFinanceRef,
  filterByPeriod,
  getFinanceSettings,
  saveFinanceSettings,
  getOrderRateSnapshotsMap,
  listCashbookEntries,
  addCashbookEntry,
  reverseCashbookEntry,
  listExpenses,
  addExpense,
  listSellerPayouts,
  createSellerPayout,
  confirmSellerPayout,
  listRefunds,
  createRefundRequest,
  resolveRefund,
  listCreditMovements,
  getBlockedCreditUsers,
  toggleUserCreditBlock,
  addCreditMovement,
  listMarketingCampaigns,
  saveMarketingCampaign,
  getSiteVisits,
  getAdminSubRolesMap,
  setAdminSubRole,
  recordRichAudit,
  listRichAudit,
  buildEnterpriseMetrics,
  exportRowsToCsv,
  exportRowsToExcel,
  exportReportToPdf
} from './financas.js';

let overviewPeriod = '30d';
let overviewStart = '';
let overviewEnd = '';
let overviewChart = null;

async function fetchCoreDatasets() {
  const [
    { data: compras = [] },
    { data: sols = [] },
    { data: fretes = [] },
    { data: profiles = [] },
    { data: lojas = [] },
    { data: categorias = [] },
    settings,
    cashbook,
    expenses,
    payouts,
    refunds,
    credits
  ] = await Promise.all([
    safeQuery(supabase.from('compras').select('*, itens_compra(*), cliente:cliente_id(nome,email), vendedor:vendedor_id(nome,email)').order('criado_em', { ascending: false }), { data: [] }),
    safeQuery(supabase.from('solicitacoes').select('*, servicos(titulo)').order('criado_em', { ascending: false }), { data: [] }),
    safeQuery(supabase.from('fretes').select('*').order('criado_em', { ascending: false }), { data: [] }),
    safeQuery(supabase.from('profiles').select('*').order('criado_em', { ascending: false }), { data: [] }),
    safeQuery(supabase.from('lojas').select('id, status'), { data: [] }),
    safeQuery(supabase.from('categorias').select('*').order('nome'), { data: [] }),
    getFinanceSettings(),
    listCashbookEntries(),
    listExpenses(),
    listSellerPayouts(),
    listRefunds(),
    listCreditMovements()
  ]);

  const codes = (compras || []).map(c => c.codigo_rastreio || `CMP-${c.id}`);
  const [{ decisionMap }, snapshotMap] = await Promise.all([
    getOrderStateMaps(codes),
    getOrderRateSnapshotsMap(codes)
  ]);

  return {
    compras,
    sols,
    fretes,
    profiles,
    lojas,
    categorias,
    settings,
    cashbook,
    expenses,
    payouts,
    refunds,
    credits,
    decisionMap,
    snapshotMap
  };
}

function periodFilterToolbarHtml() {
  const opts = [
    { id: 'hoje', label: 'Hoje' },
    { id: '7d', label: 'Últimos 7 dias' },
    { id: '30d', label: 'Últimos 30 dias' },
    { id: 'mes', label: 'Este mês' },
    { id: 'ano', label: 'Este ano' },
    { id: 'tudo', label: 'Todo histórico' },
    { id: 'custom', label: 'Período personalizado' }
  ];
  return `
    <div class="admin-surface p-3 mb-4 d-flex flex-wrap align-items-end gap-2 justify-content-between">
      <div class="d-flex flex-wrap align-items-end gap-2">
        <div>
          <label class="form-label small text-secondary mb-1">Período</label>
          <select id="finPeriodSelect" class="form-select form-select-sm" style="width:190px;">
            ${opts.map(o => `<option value="${o.id}" ${overviewPeriod === o.id ? 'selected' : ''}>${o.label}</option>`).join('')}
          </select>
        </div>
        <div id="finCustomRangeWrap" class="${overviewPeriod === 'custom' ? 'd-flex' : 'd-none'} gap-2 align-items-end">
          <div>
            <label class="form-label small text-secondary mb-1">Início</label>
            <input type="date" id="finStartInput" class="form-control form-control-sm" value="${escapeHtml(overviewStart)}">
          </div>
          <div>
            <label class="form-label small text-secondary mb-1">Fim</label>
            <input type="date" id="finEndInput" class="form-control form-control-sm" value="${escapeHtml(overviewEnd)}">
          </div>
          <button type="button" id="btnApplyCustomPeriod" class="btn btn-sm btn-primary">Aplicar</button>
        </div>
      </div>
      <div class="small text-warning">
        <i class="bi bi-info-circle me-1"></i><strong>Regra de controlo:</strong> Volume de vendas ≠ Receita ≠ Lucro
      </div>
    </div>`;
}

function bindPeriodToolbar(rerender) {
  const sel = document.getElementById('finPeriodSelect');
  if (sel) {
    sel.onchange = () => {
      overviewPeriod = sel.value;
      if (overviewPeriod === 'custom') {
        document.getElementById('finCustomRangeWrap')?.classList.remove('d-none');
        document.getElementById('finCustomRangeWrap')?.classList.add('d-flex');
      } else {
        rerender();
      }
    };
  }
  const btn = document.getElementById('btnApplyCustomPeriod');
  if (btn) {
    btn.onclick = () => {
      overviewStart = document.getElementById('finStartInput')?.value || '';
      overviewEnd = document.getElementById('finEndInput')?.value || '';
      rerender();
    };
  }
}

// ===== 1. VISÃO GERAL EMPRESARIAL (10 INDICADORES + FILTRO DE PERÍODO) =====
export async function renderEnterpriseOverview(ctx) {
  const data = await fetchCoreDatasets();
  const m = buildEnterpriseMetrics({ ...data, period: overviewPeriod, customStart: overviewStart, customEnd: overviewEnd });

  const pendentesAprov = (data.compras || []).filter(c => ['pendente', 'aguardando_aprovacao'].includes(String(c.status).toLowerCase())).length +
    (data.sols || []).filter(s => ['pendente', 'aguardando_aprovacao'].includes(String(s.status).toLowerCase())).length +
    (data.fretes || []).filter(f => f.status === 'aguardando_aprovacao').length;
  const fretesAtivos = (data.fretes || []).filter(f => !['entregue', 'cancelado'].includes(String(f.status).toLowerCase())).length;
  const vendedoresAtivos = (data.profiles || []).filter(p => p.role === 'vendedor' && p.subscricao_ativa).length;

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-3">
      <div>
        <h3 class="mb-1">Centro de Controlo — Visão Geral</h3>
        <p class="text-secondary small mb-0">Indicadores financeiros, vendas, saldos separados e operações em tempo real.</p>
      </div>
      <div class="d-flex gap-2 flex-wrap">
        <button class="btn btn-outline-primary btn-sm" id="btnRunSweep"><i class="bi bi-magic me-1"></i>Executar Automação Subscrições</button>
        <button class="btn btn-primary btn-sm" id="btnGoAprovacoes"><i class="bi bi-check2-square me-1"></i>Fila de Aprovações (${pendentesAprov})</button>
      </div>
    </div>

    ${periodFilterToolbarHtml()}

    <div class="row g-3 mb-4 tab-animate">
      <div class="col-6 col-md-4 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Volume de Vendas</div>
          <div class="fs-5 fw-bold tabular-nums text-light">${formatMoney(m.volumeVendas)}</div>
          <div class="small text-secondary">Valor total dos produtos vendidos</div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Receita do Dumbanengue</div>
          <div class="fs-5 fw-bold tabular-nums text-info">${formatMoney(m.receitaDumbanengue)}</div>
          <div class="small text-secondary">Comissões e taxas ganhas</div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Despesas</div>
          <div class="fs-5 fw-bold tabular-nums text-danger">${formatMoney(m.totalDespesas)}</div>
          <div class="small text-secondary">Dinheiro gasto pela empresa</div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Lucro Líquido</div>
          <div class="fs-5 fw-bold tabular-nums ${m.lucroLiquido >= 0 ? 'text-success' : 'text-danger'}">${formatMoney(m.lucroLiquido)}</div>
          <div class="small text-secondary">Receita menos despesas</div>
        </div>
      </div>

      <div class="col-6 col-md-4 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Valores dos Vendedores</div>
          <div class="fs-5 fw-bold tabular-nums text-warning">${formatMoney(m.valoresDevidosVendedoresTotal)}</div>
          <div class="small text-secondary">Pendente devido aos vendedores</div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Saldo Financeiro Empresa</div>
          <div class="fs-5 fw-bold tabular-nums text-success">${formatMoney(m.saldoDisponivelEmpresa)}</div>
          <div class="small text-secondary">Dinheiro próprio disponível</div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Pedidos Pendentes / Concluídos</div>
          <div class="fs-5 fw-bold tabular-nums">
            <span class="text-warning">${m.pedidosPendentes}</span>
            <span class="text-secondary fs-6">/</span>
            <span class="text-success">${m.pedidosConcluidos}</span>
          </div>
          <div class="small text-secondary">Em processamento vs finalizados</div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-3">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary mb-1">Reembolsos · Créditos Internos</div>
          <div class="fs-5 fw-bold tabular-nums text-danger">${formatMoney(m.totalReembolsos)}</div>
          <div class="small text-secondary tabular-nums">Créditos em circulação: <strong class="text-info">${formatMoney(m.creditSummary.totalCirculating)}</strong></div>
        </div>
      </div>
    </div>

    <div class="row g-4">
      <div class="col-lg-8">
        <div class="admin-surface p-4 h-100">
          <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
            <h6 class="mb-0">Resumo Financeiro &amp; Operacional</h6>
            <span class="small text-secondary tabular-nums">${vendedoresAtivos} vendedores ativos · ${fretesAtivos} fretes ativos · ${data.lojas.filter(l => l.status === 'aprovada').length} lojas</span>
          </div>
          <canvas id="adminChart" style="max-height:280px;"></canvas>
        </div>
      </div>
      <div class="col-lg-4">
        <div class="admin-surface p-4 h-100">
          <h6 class="mb-3">Atalhos Rápidos</h6>
          <div class="d-grid gap-2">
            <button class="btn btn-outline-light btn-sm text-start" data-jump="fin_caixa"><i class="bi bi-journal-text me-2 text-success"></i>Livro de Caixa Imutável</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="fin_vendedores"><i class="bi bi-wallet2 me-2 text-warning"></i>Pagamentos a Vendedores</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="fin_saldos"><i class="bi bi-bank me-2 text-info"></i>Contas &amp; Saldos Separados</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="aprovacoes"><i class="bi bi-shield-check me-2 text-warning"></i>Aprovar Compras &amp; Serviços</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="fretes"><i class="bi bi-geo-alt me-2 text-info"></i>Monitorar Fretes &amp; Atribuir Equipa</button>
            <button class="btn btn-outline-light btn-sm text-start" data-jump="fin_relatorios"><i class="bi bi-file-earmark-spreadsheet me-2 text-primary"></i>Exportar Relatórios (PDF / Excel / CSV)</button>
          </div>
        </div>
      </div>
    </div>
  `;

  bindPeriodToolbar(() => renderEnterpriseOverview(ctx));

  document.getElementById('btnGoAprovacoes').onclick = () => document.querySelector('#tabs [data-t="aprovacoes"]')?.click();
  document.querySelectorAll('[data-jump]').forEach(b => {
    b.onclick = () => document.querySelector(`#tabs [data-t="${b.dataset.jump}"]`)?.click();
  });
  document.getElementById('btnRunSweep').onclick = async () => {
    const count = await ctx.runAutomaticSubscriptionSweep();
    showToast(`Automação concluída: ${count} subscrição(ões) expirada(s) atualizadas.`, 'success');
    renderEnterpriseOverview(ctx);
  };

  if (window.Chart) {
    if (overviewChart) overviewChart.destroy();
    const canvas = document.getElementById('adminChart');
    overviewChart = new window.Chart(canvas, {
      type: 'bar',
      data: {
        labels: ['Volume Vendas', 'Receita Dumbanengue', 'Despesas', 'Lucro Líquido', 'Devido Vendedores', 'Reembolsos'],
        datasets: [{
          label: 'Valor (mzn)',
          data: [m.volumeVendas, m.receitaDumbanengue, m.totalDespesas, m.lucroLiquido, m.valoresDevidosVendedoresTotal, m.totalReembolsos],
          backgroundColor: ['#3b82f6', '#06b6d4', '#ef4444', '#10b981', '#f59e0b', '#ec4899'],
          borderRadius: 8
        }]
      },
      options: {
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: '#94a3b8' }, grid: { display: false } },
          y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148,163,184,0.12)' } }
        }
      }
    });
  }
}

// ===== 2.1 LIVRO DE CAIXA (IMUTÁVEL: SÓ ESTORNO, NUNCA APAGAR) =====
export async function renderFinCaixa(ctx) {
  const entries = await listCashbookEntries();
  const totalEntradas = entries.filter(e => e.tipo === 'entrada').reduce((s, e) => s + Number(e.valor || 0), 0);
  const totalSaidas = entries.filter(e => e.tipo === 'saida').reduce((s, e) => s + Number(e.valor || 0), 0);
  const estornosIds = new Set(entries.filter(e => e.estorna_id).map(e => String(e.estorna_id)));

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-1">Livro de Caixa (Imutável)</h4>
        <p class="text-secondary small mb-0">Registo histórico de entradas e saídas. Movimentos não podem ser apagados — use Estorno em caso de erro.</p>
      </div>
      <button class="btn btn-primary btn-sm" id="btnNewCashEntry"><i class="bi bi-plus-circle me-1"></i>Novo Lançamento</button>
    </div>

    <div class="row g-3 mb-4 tab-animate">
      <div class="col-md-4"><div class="admin-surface p-3"><div class="small text-secondary">Total Entradas</div><div class="fs-5 fw-bold text-success tabular-nums">${formatMoney(totalEntradas)}</div></div></div>
      <div class="col-md-4"><div class="admin-surface p-3"><div class="small text-secondary">Total Saídas</div><div class="fs-5 fw-bold text-danger tabular-nums">${formatMoney(totalSaidas)}</div></div></div>
      <div class="col-md-4"><div class="admin-surface p-3"><div class="small text-secondary">Movimentos Registados</div><div class="fs-5 fw-bold tabular-nums">${entries.length}</div></div></div>
    </div>

    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>ID / Data</th><th>Descrição</th><th>Tipo</th><th>Categoria / Método</th><th>Valor</th><th>Responsável</th><th class="text-end">Ações</th></tr></thead>
          <tbody>
            ${entries.length ? entries.map(e => {
              const badgeCls = e.tipo === 'entrada' ? 'success' : e.tipo === 'saida' ? 'danger' : 'warning';
              const isEstornado = estornosIds.has(String(e.id));
              return `
                <tr>
                  <td class="small tabular-nums"><code>${escapeHtml(e.id)}</code><br><span class="text-secondary">${formatDate(e.criado_em)}</span></td>
                  <td>
                    <strong>${escapeHtml(e.descricao)}</strong>
                    ${e.referencia_pedido ? `<div class="small text-info">Ref: ${escapeHtml(e.referencia_pedido)}</div>` : ''}
                    ${e.observacoes ? `<div class="small text-secondary">${escapeHtml(e.observacoes)}</div>` : ''}
                  </td>
                  <td>
                    <span class="status-label ${badgeCls}">${escapeHtml(e.tipo.toUpperCase())}</span>
                    ${isEstornado ? '<div class="small text-warning mt-1">Estornado</div>' : ''}
                  </td>
                  <td class="small">${escapeHtml(e.categoria || 'geral')}<br><span class="text-secondary">${escapeHtml(e.metodo_pagamento || 'numerario')}</span></td>
                  <td class="tabular-nums fw-bold">${formatMoney(e.valor)}</td>
                  <td class="small">${escapeHtml(e.admin_nome || 'Sistema')}
                    ${e.comprovativo_url ? `<br><a href="${escapeHtml(safeHref(e.comprovativo_url))}" target="_blank" rel="noopener noreferrer" class="text-info">Comprovativo</a>` : ''}
                  </td>
                  <td class="text-end">
                    ${e.tipo !== 'estorno' && !isEstornado
                      ? `<button class="btn btn-sm btn-outline-warning btnEstornoCaixa" data-id="${escapeHtml(e.id)}">Estornar</button>`
                      : '<span class="small text-secondary">Imutável</span>'}
                  </td>
                </tr>`;
            }).join('') : '<tr><td colspan="7" class="text-center text-secondary py-4">Nenhum lançamento no livro de caixa ainda.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btnNewCashEntry').onclick = () => {
    ctx.openModal('Novo Movimento no Livro de Caixa', `
      <form id="formCashEntry">
        <div class="row g-2 mb-2">
          <div class="col-md-6">
            <label class="form-label small">Tipo de Movimento</label>
            <select class="form-select" name="tipo" required>
              <option value="entrada">Entrada</option>
              <option value="saida">Saída</option>
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label small">Valor (mzn)</label>
            <input type="number" step="0.01" min="0.01" class="form-control" name="valor" required>
          </div>
        </div>
        <div class="mb-2">
          <label class="form-label small">Descrição</label>
          <input class="form-control" name="descricao" placeholder="Ex: Comissão de pedido #102, Destaque loja..." required>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-md-6">
            <label class="form-label small">Categoria</label>
            <select class="form-select" name="categoria">
              <option value="comissao">Comissão</option>
              <option value="taxa_comprador">Taxa Comprador</option>
              <option value="taxa_servico">Taxa de Serviço</option>
              <option value="publicidade">Publicidade &amp; Destaque</option>
              <option value="servicos_futuros">Serviços da Plataforma</option>
              <option value="operacional">Operacional / Ajuste</option>
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label small">Método de Pagamento</label>
            <select class="form-select" name="metodo_pagamento">
              ${PAYMENT_METHODS.map(pm => `<option value="${pm.id}">${pm.label}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-md-6">
            <label class="form-label small">Referência (automática)</label>
            <div class="input-group">
              <input class="form-control tabular-nums" name="referencia_pedido" id="inpCashRef" value="${escapeHtml(generateFinanceRef('CX'))}" required>
              <button type="button" class="btn btn-outline-secondary" id="btnGenCashRef" title="Gerar nova referência"><i class="bi bi-arrow-clockwise"></i></button>
            </div>
          </div>
          <div class="col-md-6">
            <label class="form-label small">Link / Ref Comprovativo</label>
            <input class="form-control" name="comprovativo_url" placeholder="https://... ou Ref M-Pesa">
          </div>
        </div>
        <div class="mb-3">
          <label class="form-label small">Observações</label>
          <textarea class="form-control" name="observacoes" rows="2"></textarea>
        </div>
        <button class="btn btn-primary w-100" type="submit">Registar no Livro de Caixa</button>
      </form>`, modal => {
      const btnGenCashRef = document.getElementById('btnGenCashRef');
      if (btnGenCashRef) {
        btnGenCashRef.onclick = () => {
          const inp = document.getElementById('inpCashRef');
          if (inp) inp.value = generateFinanceRef('CX');
        };
      }
      document.getElementById('formCashEntry').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const created = await addCashbookEntry({
          tipo: fd.get('tipo'),
          valor: Number(fd.get('valor')),
          descricao: fd.get('descricao'),
          categoria: fd.get('categoria'),
          metodo_pagamento: fd.get('metodo_pagamento'),
          referencia_pedido: fd.get('referencia_pedido'),
          comprovativo_url: fd.get('comprovativo_url'),
          observacoes: fd.get('observacoes'),
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName
        });
        await recordRichAudit({
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName,
          sub_role: ctx.adminSubRole,
          acao: 'Movimento de Caixa Registado',
          entidade: `livro_caixa:${created.id}`,
          valor_anterior: '—',
          valor_novo: `${created.tipo} ${formatMoney(created.valor)}`,
          motivo: created.descricao
        });
        modal.hide();
        showToast('Movimento registado no livro de caixa!', 'success');
        renderFinCaixa(ctx);
      };
    });
  };

  document.querySelectorAll('.btnEstornoCaixa').forEach(b => b.onclick = () => {
    const orig = entries.find(x => String(x.id) === String(b.dataset.id));
    if (!orig) return;
    ctx.confirmSensitiveAction(
      `Estornar Movimento ${orig.id}`,
      `Será lançado um movimento de estorno para anular ${orig.tipo.toUpperCase()} de ${formatMoney(orig.valor)} ("${orig.descricao}"), mantendo o histórico intacto.`,
      async motivo => {
        await reverseCashbookEntry(orig, motivo, ctx.user, ctx.adminName);
        await recordRichAudit({
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName,
          sub_role: ctx.adminSubRole,
          acao: 'Estorno no Livro de Caixa',
          entidade: `livro_caixa:${orig.id}`,
          valor_anterior: `${orig.tipo} ${formatMoney(orig.valor)}`,
          valor_novo: 'ESTORNADO',
          motivo
        });
        showToast('Estorno registado mantendo o histórico!', 'warning');
        renderFinCaixa(ctx);
      }
    );
  });
}

// ===== 2.2 RECEITAS DO DUMBANENGUE (FRETES SEPARADOS) =====
export async function renderFinReceitas(ctx) {
  const data = await fetchCoreDatasets();
  const m = buildEnterpriseMetrics({ ...data, period: overviewPeriod, customStart: overviewStart, customEnd: overviewEnd });

  document.getElementById('conteudo').innerHTML = `
    <div class="mb-3">
      <h4 class="mb-1">Receitas do Dumbanengue</h4>
      <p class="text-secondary small mb-0">Fontes de receita da plataforma separadas por origem. Fretes pertencentes a entregadores não entram na receita da plataforma.</p>
    </div>

    ${periodFilterToolbarHtml()}

    <div class="row g-3 mb-4 tab-animate">
      <div class="col-md-4 col-xl">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary">Comissões de Vendedores</div>
          <div class="fs-5 fw-bold text-info tabular-nums">${formatMoney(m.comissoesVendedores)}</div>
        </div>
      </div>
      <div class="col-md-4 col-xl">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary">Taxas aos Compradores</div>
          <div class="fs-5 fw-bold text-primary tabular-nums">${formatMoney(m.taxasCompradores)}</div>
        </div>
      </div>
      <div class="col-md-4 col-xl">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary">Taxas de Serviços</div>
          <div class="fs-5 fw-bold text-success tabular-nums">${formatMoney(m.taxasServicos)}</div>
        </div>
      </div>
      <div class="col-md-6 col-xl">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary">Publicidade &amp; Destaques</div>
          <div class="fs-5 fw-bold text-warning tabular-nums">${formatMoney(m.receitaPublicidade)}</div>
        </div>
      </div>
      <div class="col-md-6 col-xl">
        <div class="admin-surface p-3 h-100">
          <div class="small text-secondary">Outros Serviços Plataforma</div>
          <div class="fs-5 fw-bold text-light tabular-nums">${formatMoney(m.receitaOutrosServicos)}</div>
        </div>
      </div>
    </div>

    <div class="row g-4">
      <div class="col-lg-8">
        <div class="admin-surface p-3">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h6 class="mb-0">Receita por Pedido (Taxas Fixadas no Momento da Compra)</h6>
            <strong class="text-info tabular-nums">Total Receita: ${formatMoney(m.receitaDumbanengue)}</strong>
          </div>
          <div class="table-responsive" style="max-height:420px;overflow:auto;">
            <table class="table table-admin table-striped align-middle mb-0">
              <thead><tr><th>Pedido</th><th>Produtos</th><th>Comissão Vendedor</th><th>Taxa Comprador</th><th>Receita Plataforma</th></tr></thead>
              <tbody>
                ${m.orderFinList.filter(x => !x.fin.canceled && !x.fin.refunded).map(({ fin }) => `
                  <tr>
                    <td class="tabular-nums small"><strong>${escapeHtml(fin.code)}</strong></td>
                    <td class="tabular-nums">${formatMoney(fin.productsSubtotal)}</td>
                    <td class="tabular-nums">${formatMoney(fin.sellerCommValue)} <small class="text-secondary">(${fin.sellerPct}%)</small></td>
                    <td class="tabular-nums">${formatMoney(fin.buyerFeeValue)} <small class="text-secondary">(${fin.buyerPct}%)</small></td>
                    <td class="tabular-nums fw-bold text-info">${formatMoney(fin.dumbanengueRevenue)}</td>
                  </tr>`).join('') || '<tr><td colspan="5" class="text-center text-secondary py-3">Sem pedidos válidos neste período.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="col-lg-4">
        <div class="admin-surface p-4 h-100 border border-warning border-opacity-25">
          <h6 class="mb-2"><i class="bi bi-truck text-warning me-2"></i>Fretes (Conta Separada)</h6>
          <div class="fs-3 fw-bold tabular-nums text-warning mb-2">${formatMoney(m.totalFretesEntregadores)}</div>
          <p class="small text-secondary mb-3">
            Este montante corresponde aos fretes cobrados para entregas. Quando pertence integralmente ao motorista ou transportador, <strong>não é somado à receita do Dumbanengue</strong>.
          </p>
          <div class="small text-secondary border-top border-secondary border-opacity-25 pt-2">
            Para registar receitas de <strong>Publicidade</strong> ou <strong>Serviços Futuros</strong>, lance uma Entrada no Livro de Caixa escolhendo a respetiva categoria.
          </div>
        </div>
      </div>
    </div>
  `;

  bindPeriodToolbar(() => renderFinReceitas(ctx));
}

// ===== 2.3 VALORES A PAGAR AOS VENDEDORES + EXTRATO INDIVIDUAL =====
export async function renderFinVendedores(ctx) {
  const data = await fetchCoreDatasets();
  const m = buildEnterpriseMetrics({ ...data, period: overviewPeriod, customStart: overviewStart, customEnd: overviewEnd });

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-1">Valores a Pagar aos Vendedores</h4>
        <p class="text-secondary small mb-0">Extrato por vendedor, liquidação de saldos e confirmação de transferências com comprovativo.</p>
      </div>
      <div class="admin-surface px-3 py-2">
        <span class="small text-secondary me-2">Total Pendente aos Vendedores:</span>
        <strong class="text-warning tabular-nums">${formatMoney(m.valoresDevidosVendedoresTotal)}</strong>
      </div>
    </div>

    <div class="admin-surface p-3 mb-4">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Vendedor</th><th>Total Vendido</th><th>Comissões</th><th>Líquido Vendedor</th><th>Já Transferido</th><th>Pendente a Pagar</th><th class="text-end">Ações</th></tr></thead>
          <tbody>
            ${m.sellerStatements.length ? m.sellerStatements.map(s => `
              <tr>
                <td><strong>${escapeHtml(s.nome)}</strong><br><small class="text-secondary">${escapeHtml(s.email)}</small></td>
                <td class="tabular-nums">${formatMoney(s.totalVendido)}</td>
                <td class="tabular-nums text-info">${formatMoney(s.comissoesCobradas)}</td>
                <td class="tabular-nums fw-semibold">${formatMoney(s.totalLiquidoVendedor)}</td>
                <td class="tabular-nums text-success">${formatMoney(s.totalTransferido)}</td>
                <td class="tabular-nums fw-bold text-warning">${formatMoney(s.totalPendente)}</td>
                <td class="text-end">
                  <button class="btn btn-sm btn-outline-info btnExtratoVend" data-id="${escapeHtml(s.vendedor_id)}">Extrato</button>
                  <button class="btn btn-sm btn-primary btnPagarVend" data-id="${escapeHtml(s.vendedor_id)}">Pagar</button>
                </td>
              </tr>`).join('') : '<tr><td colspan="7" class="text-center text-secondary py-4">Nenhuma venda de vendedor registada ainda.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="admin-surface p-3">
      <h6 class="mb-3">Histórico de Pagamentos / Transferências aos Vendedores (${data.payouts.length})</h6>
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>ID / Data</th><th>Vendedor</th><th>Valor</th><th>Método / Ref</th><th>Estado</th><th class="text-end">Ações</th></tr></thead>
          <tbody>
            ${data.payouts.length ? data.payouts.map(p => `
              <tr>
                <td class="small tabular-nums"><code>${escapeHtml(p.id)}</code><br><span class="text-secondary">${formatDate(p.criado_em)}</span></td>
                <td><strong>${escapeHtml(p.vendedor_nome)}</strong></td>
                <td class="tabular-nums fw-bold">${formatMoney(p.valor)}</td>
                <td class="small">${escapeHtml(p.metodo_pagamento)} ${p.referencia ? `· Ref: ${escapeHtml(p.referencia)}` : ''}
                  ${p.comprovativo_url ? `<br><a href="${escapeHtml(safeHref(p.comprovativo_url))}" target="_blank" rel="noopener noreferrer" class="text-info">Ver Comprovativo</a>` : ''}
                </td>
                <td>${p.status === 'pago' ? '<span class="status-label success">Pago &amp; Confirmado</span>' : '<span class="status-label warning">Pendente Confirmação</span>'}</td>
                <td class="text-end">
                  ${p.status !== 'pago'
                    ? `<button class="btn btn-sm btn-success btnConfirmPayout" data-id="${escapeHtml(p.id)}">Confirmar Pago</button>`
                    : `<span class="small text-secondary tabular-nums">${formatDate(p.pago_em)}</span>`}
                </td>
              </tr>`).join('') : '<tr><td colspan="6" class="text-center text-secondary py-3">Sem pagamentos registados.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.querySelectorAll('.btnExtratoVend').forEach(b => b.onclick = () => {
    const s = m.sellerStatements.find(x => String(x.vendedor_id) === String(b.dataset.id));
    if (!s) return;
    ctx.openModal(`Extrato Financeiro — ${s.nome}`, `
      <div class="row g-2 mb-3">
        <div class="col-6 col-md-4"><div class="p-2 rounded border border-secondary border-opacity-25"><small class="text-secondary d-block">Total Vendido</small><strong class="tabular-nums">${formatMoney(s.totalVendido)}</strong></div></div>
        <div class="col-6 col-md-4"><div class="p-2 rounded border border-secondary border-opacity-25"><small class="text-secondary d-block">Vendas Concluídas</small><strong class="tabular-nums">${formatMoney(s.vendasConcluidas)}</strong></div></div>
        <div class="col-6 col-md-4"><div class="p-2 rounded border border-secondary border-opacity-25"><small class="text-secondary d-block">Comissões Cobradas</small><strong class="tabular-nums text-info">${formatMoney(s.comissoesCobradas)}</strong></div></div>
        <div class="col-6 col-md-4"><div class="p-2 rounded border border-secondary border-opacity-25"><small class="text-secondary d-block">Total Recebido (Líquido)</small><strong class="tabular-nums">${formatMoney(s.totalLiquidoVendedor)}</strong></div></div>
        <div class="col-6 col-md-4"><div class="p-2 rounded border border-secondary border-opacity-25"><small class="text-secondary d-block">Total Já Transferido</small><strong class="tabular-nums text-success">${formatMoney(s.totalTransferido)}</strong></div></div>
        <div class="col-6 col-md-4"><div class="p-2 rounded border border-secondary border-opacity-25"><small class="text-secondary d-block">Total Pendente</small><strong class="tabular-nums text-warning">${formatMoney(s.totalPendente)}</strong></div></div>
      </div>
      <h6 class="small text-uppercase text-secondary mb-2">Histórico de Pagamentos</h6>
      <div style="max-height:240px;overflow:auto;">
        ${s.historicoPagamentos.length ? s.historicoPagamentos.map(p => `
          <div class="d-flex justify-content-between align-items-center border-bottom border-secondary border-opacity-25 py-2 small">
            <div>
              <strong>${formatMoney(p.valor)}</strong> · ${escapeHtml(p.metodo_pagamento)} ${p.referencia ? `(${escapeHtml(p.referencia)})` : ''}
              <div class="text-secondary tabular-nums">${formatDate(p.criado_em)}</div>
            </div>
            <div>${p.status === 'pago' ? '<span class="status-label success">Pago</span>' : '<span class="status-label warning">Pendente</span>'}</div>
          </div>`).join('') : '<p class="text-secondary small">Nenhum pagamento efetuado a este vendedor.</p>'}
      </div>`);
  });

  document.querySelectorAll('.btnPagarVend').forEach(b => b.onclick = () => {
    const s = m.sellerStatements.find(x => String(x.vendedor_id) === String(b.dataset.id));
    if (!s) return;
    ctx.openModal(`Registar Pagamento — ${s.nome}`, `
      <form id="formPaySeller">
        <div class="alert alert-warning small">
          <strong>Atenção:</strong> Marque como pago apenas após existir confirmação da transferência ou entrega do dinheiro.
        </div>
        <div class="row g-2 mb-2">
          <div class="col-md-6">
            <label class="form-label small">Valor a Transferir (Pendente: ${formatMoney(s.totalPendente)})</label>
            <input type="number" step="0.01" min="1" class="form-control" name="valor" value="${s.totalPendente > 0 ? s.totalPendente : ''}" required>
          </div>
          <div class="col-md-6">
            <label class="form-label small">Método</label>
            <select class="form-select" name="metodo_pagamento">
              ${PAYMENT_METHODS.map(pm => `<option value="${pm.id}">${pm.label}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-md-6">
            <label class="form-label small">Referência (automática)</label>
            <div class="input-group">
              <input class="form-control tabular-nums" name="referencia" id="inpPayRef" value="${escapeHtml(generateFinanceRef('PAY'))}" required>
              <button type="button" class="btn btn-outline-secondary" id="btnGenPayRef" title="Gerar nova referência"><i class="bi bi-arrow-clockwise"></i></button>
            </div>
          </div>
          <div class="col-md-6">
            <label class="form-label small">Comprovativo (URL / Recibo)</label>
            <input class="form-control" name="comprovativo_url" placeholder="https://...">
          </div>
        </div>
        <div class="mb-2">
          <label class="form-label small">Observações</label>
          <input class="form-control" name="observacoes" placeholder="Opcional">
        </div>
        <div class="form-check form-switch mb-3">
          <input class="form-check-input" type="checkbox" id="chkConfirmTransfer" name="confirmado">
          <label class="form-check-label small" for="chkConfirmTransfer">Transferência/entrega já confirmada (marcar como PAGO agora)</label>
        </div>
        <button class="btn btn-primary w-100" type="submit">Guardar Operação</button>
      </form>`, modal => {
      const btnGenPayRef = document.getElementById('btnGenPayRef');
      if (btnGenPayRef) {
        btnGenPayRef.onclick = () => {
          const inp = document.getElementById('inpPayRef');
          if (inp) inp.value = generateFinanceRef('PAY');
        };
      }
      document.getElementById('formPaySeller').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const confirmado = document.getElementById('chkConfirmTransfer').checked;
        const val = Number(fd.get('valor'));
        const ref = String(fd.get('referencia') || '').trim() || generateFinanceRef('PAY');
        const comp = String(fd.get('comprovativo_url') || '').trim();
        await createSellerPayout({
          vendedor_id: s.vendedor_id,
          vendedor_nome: s.nome,
          valor: val,
          metodo_pagamento: fd.get('metodo_pagamento'),
          referencia: ref,
          comprovativo_url: comp,
          confirmado_transferencia: confirmado,
          observacoes: fd.get('observacoes'),
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName
        });
        await recordRichAudit({
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName,
          sub_role: ctx.adminSubRole,
          acao: confirmado ? 'Pagamento a Vendedor Confirmado' : 'Pagamento a Vendedor Iniciado',
          entidade: s.nome,
          valor_anterior: `Pendente ${formatMoney(s.totalPendente)}`,
          valor_novo: `${confirmado ? 'Pago' : 'Pendente'} ${formatMoney(val)}`,
          motivo: ref || 'Liquidação de vendas'
        });
        modal.hide();
        showToast(confirmado ? 'Pagamento confirmado e lançado no caixa!' : 'Pagamento registado como pendente de confirmação.', 'success');
        renderFinVendedores(ctx);
      };
    });
  });

  document.querySelectorAll('.btnConfirmPayout').forEach(b => b.onclick = () => {
    const p = data.payouts.find(x => String(x.id) === String(b.dataset.id));
    if (!p) return;
    ctx.openModal(`Confirmar Pagamento ${p.id}`, `
      <form id="formConfirmPayout">
        <p class="small text-secondary">Confirme a transferência de <strong>${formatMoney(p.valor)}</strong> para <strong>${escapeHtml(p.vendedor_nome)}</strong>.</p>
        <div class="mb-2">
          <label class="form-label small">Referência / Nº Recibo (automática)</label>
          <input class="form-control tabular-nums" name="referencia" value="${escapeHtml(p.referencia || generateFinanceRef('PAY'))}" required>
        </div>
        <div class="mb-3">
          <label class="form-label small">Comprovativo (URL opcional)</label>
          <input class="form-control" name="comprovativo_url" value="${escapeHtml(p.comprovativo_url || '')}">
        </div>
        <button class="btn btn-success w-100" type="submit">Confirmar como PAGO</button>
      </form>`, modal => {
      document.getElementById('formConfirmPayout').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await confirmSellerPayout(p, {
          referencia: fd.get('referencia'),
          comprovativo_url: fd.get('comprovativo_url'),
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName
        });
        await recordRichAudit({
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName,
          sub_role: ctx.adminSubRole,
          acao: 'Confirmação de Pagamento a Vendedor',
          entidade: p.id,
          valor_anterior: 'pendente',
          valor_novo: `pago (${formatMoney(p.valor)})`,
          motivo: String(fd.get('referencia') || '')
        });
        modal.hide();
        showToast('Pagamento confirmado e registado no livro de caixa!', 'success');
        renderFinVendedores(ctx);
      };
    });
  });
}

// ===== 2.4 GESTÃO DE TAXAS, COMISSÕES & SIMULADOR =====
export async function renderFinTaxas(ctx) {
  const [{ data: cats = [] }, { data: profiles = [] }, cfg] = await Promise.all([
    safeQuery(supabase.from('categorias').select('*').order('nome'), { data: [] }),
    safeQuery(supabase.from('profiles').select('id,nome,email,role').eq('role', 'vendedor'), { data: [] }),
    getFinanceSettings()
  ]);

  const catOverrides = cfg.comissoes_categoria || {};
  const exemptSet = new Set((cfg.isencoes_vendedores || []).map(String));

  document.getElementById('conteudo').innerHTML = `
    <div class="mb-3">
      <h4 class="mb-1">Gestão de Taxas &amp; Comissões</h4>
      <p class="text-secondary small mb-0">Cada pedido guarda uma cópia das taxas no momento da compra — alterações futuras nunca recalculam pedidos antigos.</p>
    </div>

    <div class="row g-4 tab-animate">
      <div class="col-lg-7">
        <div class="admin-surface p-4">
          <form id="formRatesConfig">
            <h6 class="mb-3">Taxas Base da Plataforma</h6>
            <div class="row g-3 mb-3">
              <div class="col-md-4">
                <label class="form-label small">Comissão do Vendedor (%)</label>
                <input type="number" step="0.1" min="0" class="form-control tabular-nums" name="comissao_vendedor_percent" id="inpSellerPct" value="${cfg.comissao_vendedor_percent}">
              </div>
              <div class="col-md-4">
                <label class="form-label small">Taxa do Comprador (%)</label>
                <input type="number" step="0.1" min="0" class="form-control tabular-nums" name="taxa_comprador_percent" id="inpBuyerPct" value="${cfg.taxa_comprador_percent}">
              </div>
              <div class="col-md-4">
                <label class="form-label small">Taxa Serviço Fixa (mzn)</label>
                <input type="number" step="1" min="0" class="form-control tabular-nums" name="taxa_servico_mzn" value="${cfg.taxa_servico_mzn}">
              </div>
            </div>

            <h6 class="mb-2 mt-4">Taxas Promocionais (Campanha Temporária)</h6>
            <div class="row g-2 mb-3">
              <div class="col-md-3">
                <label class="form-label small">Campanha</label>
                <input class="form-control form-control-sm" name="campanha_nome" value="${escapeHtml(cfg.campanha_nome || '')}" placeholder="Ex: Natal">
              </div>
              <div class="col-md-3">
                <label class="form-label small">Comissão Promo (%)</label>
                <input type="number" step="0.1" class="form-control form-control-sm" name="taxa_promocional_vendedor_percent" value="${escapeHtml(cfg.taxa_promocional_vendedor_percent ?? '')}">
              </div>
              <div class="col-md-3">
                <label class="form-label small">Início</label>
                <input type="date" class="form-control form-control-sm" name="promo_inicio" value="${escapeHtml(cfg.promo_inicio || '')}">
              </div>
              <div class="col-md-3">
                <label class="form-label small">Fim</label>
                <input type="date" class="form-control form-control-sm" name="promo_fim" value="${escapeHtml(cfg.promo_fim || '')}">
              </div>
            </div>

            <h6 class="mb-2 mt-4">Comissão Específica por Categoria (Opcional)</h6>
            <div class="row g-2 mb-3" style="max-height:170px;overflow:auto;">
              ${(cats || []).map(c => `
                <div class="col-md-6">
                  <div class="input-group input-group-sm">
                    <span class="input-group-text">${escapeHtml(c.nome)}</span>
                    <input type="number" step="0.1" min="0" class="form-control cat-rate-input" data-cat="${escapeHtml(c.nome)}" value="${escapeHtml(catOverrides[c.nome] ?? '')}" placeholder="Padrão (${cfg.comissao_vendedor_percent}%)">
                  </div>
                </div>`).join('')}
            </div>

            <h6 class="mb-2 mt-4">Isenções de Comissão (Vendedores)</h6>
            <div class="d-flex flex-wrap gap-2 mb-4" style="max-height:130px;overflow:auto;">
              ${(profiles || []).map(v => `
                <label class="border border-secondary border-opacity-25 rounded px-2 py-1 small d-flex align-items-center gap-1">
                  <input type="checkbox" class="form-check-input exempt-seller-chk" value="${escapeHtml(v.id)}" ${exemptSet.has(String(v.id)) ? 'checked' : ''}>
                  <span>${escapeHtml(v.nome || v.email)}</span>
                </label>`).join('') || '<span class="small text-secondary">Nenhum vendedor registado.</span>'}
            </div>

            <div class="p-3 rounded-3 mb-3 small" style="background: rgba(56, 189, 248, 0.08); border: 1px solid rgba(56, 189, 248, 0.25);">
              <div class="fw-semibold text-info mb-1"><i class="bi bi-layers me-1"></i>Regras Progressivas Ativas no Checkout</div>
              <div class="text-secondary">
                • Vendedor: <strong>${cfg.comissao_vendedor_percent}%</strong> sobre o subtotal dos produtos do vendedor (sem frete nem taxa do comprador).<br>
                • Cliente: <strong>&le; 4.500 mzn</strong> → ${cfg.taxa_comprador_percent}% &nbsp;|&nbsp;
                <strong>4.501 – 15.000 mzn</strong> (inclui &le; 6.000 mzn) → 5% &nbsp;|&nbsp;
                <strong>&gt; 15.000 mzn</strong> → 0% + Frete Grátis.
              </div>
            </div>

            <button class="btn btn-primary w-100" type="submit">Guardar Taxas &amp; Regras</button>
          </form>
        </div>
      </div>

      <div class="col-lg-5">
        <div class="admin-surface p-4 h-100">
          <h6 class="mb-3"><i class="bi bi-calculator text-info me-2"></i>Simulação de um Pedido</h6>
          <div class="mb-3">
            <label class="form-label small">Valor dos Produtos (mzn)</label>
            <input type="number" id="simOrderVal" class="form-control tabular-nums" value="1000" min="1">
          </div>
          <div id="simBreakdown" class="p-3 rounded-3" style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1);"></div>
          <p class="small text-secondary mt-3 mb-0">Comissão do vendedor aplica-se só aos produtos (sem frete nem taxa do comprador). Acima de 15.000 mzn o cliente fica isento de taxa e frete.</p>
        </div>
      </div>
    </div>
  `;

  function updateSim() {
    const val = Number(document.getElementById('simOrderVal')?.value || 0);
    const sPct = Number(document.getElementById('inpSellerPct')?.value || 0);
    const baseBPct = Number(document.getElementById('inpBuyerPct')?.value || 0);
    const tiered = resolveCartTieredFees(val, baseBPct, 0);
    const bPct = tiered.buyerFeePercent;
    const sComm = Number((val * (sPct / 100)).toFixed(2));
    const bFee = tiered.buyerFee;
    const sellerGets = Number((val - sComm).toFixed(2));
    const buyerPays = Number((val + bFee).toFixed(2));
    const grossRev = Number((sComm + bFee).toFixed(2));
    const tierNote = tiered.freeFreight
      ? 'Isento (> 15.000 mzn · Frete Grátis)'
      : val > 4500
        ? 'Escalão > 4.500 mzn (5%)'
        : `Escalão ≤ 4.500 mzn (${bPct}%)`;

    document.getElementById('simBreakdown').innerHTML = `
      <div class="d-flex justify-content-between small mb-2"><span>Valor dos produtos</span><strong class="tabular-nums">${formatMoney(val)}</strong></div>
      <div class="d-flex justify-content-between small mb-2"><span>Comissão do vendedor (${sPct}%)</span><strong class="tabular-nums text-info">${formatMoney(sComm)}</strong></div>
      <div class="d-flex justify-content-between small mb-2"><span>Taxa do comprador (${bPct}% · ${tierNote})</span><strong class="tabular-nums text-primary">${formatMoney(bFee)}</strong></div>
      <div class="d-flex justify-content-between small mb-2"><span>Frete ao comprador</span><strong class="tabular-nums ${tiered.freeFreight ? 'text-success' : 'text-secondary'}">${tiered.freeFreight ? 'Grátis (0 mzn)' : 'Calculado por distância'}</strong></div>
      <hr class="border-secondary border-opacity-25 my-2">
      <div class="d-flex justify-content-between small mb-2"><span>Valor recebido pelo vendedor</span><strong class="tabular-nums text-warning">${formatMoney(sellerGets)}</strong></div>
      <div class="d-flex justify-content-between small mb-2"><span>Total pago pelo comprador (sem frete)</span><strong class="tabular-nums text-light">${formatMoney(buyerPays)}</strong></div>
      <div class="d-flex justify-content-between fw-bold text-success pt-2 border-top border-secondary border-opacity-25">
        <span>Receita bruta do Dumbanengue</span>
        <span class="tabular-nums">${formatMoney(grossRev)}</span>
      </div>`;
  }

  ['simOrderVal', 'inpSellerPct', 'inpBuyerPct'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updateSim);
  });
  updateSim();

  document.getElementById('formRatesConfig').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const comissoes_categoria = {};
    document.querySelectorAll('.cat-rate-input').forEach(inp => {
      if (inp.value !== '') comissoes_categoria[inp.dataset.cat] = Number(inp.value);
    });
    const isencoes_vendedores = Array.from(document.querySelectorAll('.exempt-seller-chk:checked')).map(c => c.value);

    const next = {
      comissao_vendedor_percent: Number(fd.get('comissao_vendedor_percent')),
      taxa_comprador_percent: Number(fd.get('taxa_comprador_percent')),
      taxa_servico_mzn: Number(fd.get('taxa_servico_mzn')),
      campanha_nome: fd.get('campanha_nome'),
      taxa_promocional_vendedor_percent: fd.get('taxa_promocional_vendedor_percent'),
      promo_inicio: fd.get('promo_inicio'),
      promo_fim: fd.get('promo_fim'),
      comissoes_categoria,
      isencoes_vendedores
    };
    await saveFinanceSettings(next, ctx.user.id);
    await recordRichAudit({
      admin_id: ctx.user.id,
      admin_nome: ctx.adminName,
      sub_role: ctx.adminSubRole,
      acao: 'Taxas e Comissões Atualizadas',
      entidade: 'finance_settings',
      valor_anterior: `Vend ${cfg.comissao_vendedor_percent}% / Comp ${cfg.taxa_comprador_percent}%`,
      valor_novo: `Vend ${next.comissao_vendedor_percent}% / Comp ${next.taxa_comprador_percent}%`,
      motivo: 'Atualização de política de comissões'
    });
    showToast('Taxas e comissões guardadas! Pedidos antigos mantêm as taxas originais.', 'success');
  };
}

// ===== 2.5 GESTÃO DE DESPESAS =====
export async function renderFinDespesas(ctx) {
  const expenses = await listExpenses();
  const now = new Date();
  const curMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthPrefix = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  const curTotal = expenses.filter(e => String(e.data_despesa || e.criado_em).startsWith(curMonthPrefix)).reduce((s, e) => s + Number(e.valor || 0), 0);
  const prevTotal = expenses.filter(e => String(e.data_despesa || e.criado_em).startsWith(prevMonthPrefix)).reduce((s, e) => s + Number(e.valor || 0), 0);
  const diff = curTotal - prevTotal;

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-1">Gestão de Despesas</h4>
        <p class="text-secondary small mb-0">Registe cada despesa operacional com comprovativo; cada despesa cria saída automática no Livro de Caixa.</p>
      </div>
      <button class="btn btn-primary btn-sm" id="btnAddExpense"><i class="bi bi-plus-circle me-1"></i>Registar Despesa</button>
    </div>

    <div class="row g-3 mb-4 tab-animate">
      <div class="col-md-4"><div class="admin-surface p-3"><div class="small text-secondary">Despesas Este Mês</div><div class="fs-5 fw-bold text-danger tabular-nums">${formatMoney(curTotal)}</div></div></div>
      <div class="col-md-4"><div class="admin-surface p-3"><div class="small text-secondary">Mês Anterior (${prevMonthPrefix})</div><div class="fs-5 fw-bold tabular-nums">${formatMoney(prevTotal)}</div></div></div>
      <div class="col-md-4"><div class="admin-surface p-3"><div class="small text-secondary">Comparação Mensal</div><div class="fs-5 fw-bold tabular-nums ${diff <= 0 ? 'text-success' : 'text-warning'}">${diff >= 0 ? '+' : ''}${formatMoney(diff)}</div></div></div>
    </div>

    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Responsável</th><th>Valor</th><th>Comprovativo</th></tr></thead>
          <tbody>
            ${expenses.length ? expenses.map(e => `
              <tr>
                <td class="tabular-nums small">${escapeHtml(e.data_despesa || formatDate(e.criado_em))}</td>
                <td><strong>${escapeHtml(e.descricao)}</strong>${e.observacoes ? `<div class="small text-secondary">${escapeHtml(e.observacoes)}</div>` : ''}</td>
                <td><span class="status-label neutral">${escapeHtml(e.categoria)}</span></td>
                <td class="small">${escapeHtml(e.responsavel_nome || 'Admin')}</td>
                <td class="tabular-nums fw-bold text-danger">${formatMoney(e.valor)}</td>
                <td class="small">${e.comprovativo_url ? `<a href="${escapeHtml(safeHref(e.comprovativo_url))}" target="_blank" rel="noopener noreferrer" class="text-info">Abrir</a>` : '—'}</td>
              </tr>`).join('') : '<tr><td colspan="6" class="text-center text-secondary py-4">Nenhuma despesa registada ainda.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btnAddExpense').onclick = () => {
    ctx.openModal('Registar Nova Despesa', `
      <form id="formAddExpense">
        <div class="mb-2">
          <label class="form-label small">Descrição</label>
          <input class="form-control" name="descricao" placeholder="Ex: Anúncio Facebook, Internet escritório..." required>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-md-6">
            <label class="form-label small">Categoria</label>
            <select class="form-select" name="categoria" required>
              ${EXPENSE_CATEGORIES.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label small">Valor (mzn)</label>
            <input type="number" step="0.01" min="0.01" class="form-control" name="valor" required>
          </div>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-md-6">
            <label class="form-label small">Data</label>
            <input type="date" class="form-control" name="data_despesa" value="${new Date().toISOString().slice(0, 10)}" required>
          </div>
          <div class="col-md-6">
            <label class="form-label small">Método</label>
            <select class="form-select" name="metodo_pagamento">
              ${PAYMENT_METHODS.map(pm => `<option value="${pm.id}">${pm.label}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="mb-2">
          <label class="form-label small">Comprovativo (URL / Ref)</label>
          <input class="form-control" name="comprovativo_url" placeholder="https://... ou Ref recibo">
        </div>
        <div class="mb-3">
          <label class="form-label small">Observações</label>
          <textarea class="form-control" name="observacoes" rows="2"></textarea>
        </div>
        <button class="btn btn-primary w-100" type="submit">Guardar Despesa</button>
      </form>`, modal => {
      document.getElementById('formAddExpense').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const created = await addExpense({
          descricao: fd.get('descricao'),
          categoria: fd.get('categoria'),
          valor: Number(fd.get('valor')),
          data_despesa: fd.get('data_despesa'),
          metodo_pagamento: fd.get('metodo_pagamento'),
          comprovativo_url: fd.get('comprovativo_url'),
          observacoes: fd.get('observacoes'),
          responsavel_id: ctx.user.id,
          responsavel_nome: ctx.adminName,
          admin_id: ctx.user.id
        });
        await recordRichAudit({
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName,
          sub_role: ctx.adminSubRole,
          acao: 'Despesa Registada',
          entidade: `despesa:${created.id}`,
          valor_anterior: '—',
          valor_novo: `${created.categoria} ${formatMoney(created.valor)}`,
          motivo: created.descricao
        });
        modal.hide();
        showToast('Despesa registada e lançada no Livro de Caixa!', 'success');
        renderFinDespesas(ctx);
      };
    });
  };
}

// ===== 2.6 CONTAS E SALDOS FINANCEIROS (5 TIPOS SEPARADOS) =====
export async function renderFinSaldos(ctx) {
  const data = await fetchCoreDatasets();
  const m = buildEnterpriseMetrics({ ...data, period: 'tudo' });

  document.getElementById('conteudo').innerHTML = `
    <div class="mb-3">
      <h4 class="mb-1">Contas e Saldos Financeiros Separados</h4>
      <p class="text-secondary small mb-0">Separação rigorosa de fundos para nunca misturar dinheiro próprio da empresa com dinheiro de vendedores ou créditos internos.</p>
    </div>

    <div class="row g-3 mb-4 tab-animate">
      <div class="col-md-6 col-xl-4">
        <div class="admin-surface p-4 h-100 border border-success border-opacity-25">
          <div class="small text-secondary mb-1">1. Dinheiro Efetivamente Disponível (Empresa)</div>
          <div class="fs-3 fw-bold tabular-nums text-success">${formatMoney(m.saldoDisponivelEmpresa)}</div>
          <div class="small text-secondary mt-2">Receitas próprias acumuladas menos despesas, reembolsos pagos e reservas.</div>
        </div>
      </div>
      <div class="col-md-6 col-xl-4">
        <div class="admin-surface p-4 h-100 border border-warning border-opacity-25">
          <div class="small text-secondary mb-1">2. Valores Recebidos que Pertencem aos Vendedores</div>
          <div class="fs-3 fw-bold tabular-nums text-warning">${formatMoney(m.valoresDevidosVendedoresTotal)}</div>
          <div class="small text-secondary mt-2">Saldo líquido das vendas ainda não transferido aos vendedores.</div>
        </div>
      </div>
      <div class="col-md-6 col-xl-4">
        <div class="admin-surface p-4 h-100 border border-info border-opacity-25">
          <div class="small text-secondary mb-1">3. Valores que Ainda Devem ser Cobrados</div>
          <div class="fs-3 fw-bold tabular-nums text-info">${formatMoney(m.valoresACobrarClientes)}</div>
          <div class="small text-secondary mt-2">Pedidos em aberto com pagamento pendente por confirmar.</div>
        </div>
      </div>
      <div class="col-md-6 col-xl-6">
        <div class="admin-surface p-4 h-100 border border-danger border-opacity-25">
          <div class="small text-secondary mb-1">4. Valores Reservados para Reembolsos</div>
          <div class="fs-3 fw-bold tabular-nums text-danger">${formatMoney(m.reembolsosReservados)}</div>
          <div class="small text-secondary mt-2">Pedidos de reembolso solicitados aguardando liquidação.</div>
        </div>
      </div>
      <div class="col-md-6 col-xl-6">
        <div class="admin-surface p-4 h-100 border border-primary border-opacity-25">
          <div class="small text-secondary mb-1">5. Créditos Internos dos Utilizadores</div>
          <div class="fs-3 fw-bold tabular-nums text-primary">${formatMoney(m.creditSummary.totalCirculating)}</div>
          <div class="small text-secondary mt-2">Saldo virtual interno — nunca confundido com caixa bancário real.</div>
        </div>
      </div>
    </div>
  `;
}

// ===== 2.7 REEMBOLSOS E CANCELAMENTOS =====
export async function renderFinReembolsos(ctx) {
  const [refunds, { data: compras = [] }] = await Promise.all([
    listRefunds(),
    safeQuery(supabase.from('compras').select('id, codigo_rastreio, valor_total, cliente_id, cliente:cliente_id(nome)').order('criado_em', { ascending: false }).limit(80), { data: [] })
  ]);

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-1">Reembolsos e Cancelamentos</h4>
        <p class="text-secondary small mb-0">Pedidos cancelados ou reembolsados deixam imediatamente de contar como vendas concluídas.</p>
      </div>
      <button class="btn btn-primary btn-sm" id="btnNewRefund"><i class="bi bi-arrow-counterclockwise me-1"></i>Registar Pedido de Reembolso</button>
    </div>

    <div class="admin-surface p-3">
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>ID / Data</th><th>Pedido Original</th><th>Cliente</th><th>Valor</th><th>Motivo</th><th>Estado</th><th class="text-end">Ações</th></tr></thead>
          <tbody>
            ${refunds.length ? refunds.map(r => {
              const cls = r.status === 'pago' ? 'success' : r.status === 'aprovado' ? 'info' : r.status === 'rejeitado' ? 'danger' : 'warning';
              return `
                <tr>
                  <td class="small tabular-nums"><code>${escapeHtml(r.id)}</code><br><span class="text-secondary">${formatDate(r.criado_em)}</span></td>
                  <td class="tabular-nums"><strong>${escapeHtml(r.pedido_codigo)}</strong></td>
                  <td>${escapeHtml(r.cliente_nome || 'Cliente')}</td>
                  <td class="tabular-nums fw-bold text-danger">${formatMoney(r.valor)}</td>
                  <td class="small">${escapeHtml(r.motivo)}
                    ${r.comprovativo_url ? `<br><a href="${escapeHtml(safeHref(r.comprovativo_url))}" target="_blank" rel="noopener noreferrer" class="text-info">Comprovativo</a>` : ''}
                  </td>
                  <td><span class="status-label ${cls}">${escapeHtml(r.status.toUpperCase())}</span></td>
                  <td class="text-end">
                    ${r.status === 'solicitado' ? `
                      <button class="btn btn-sm btn-success btnRefundPay" data-id="${escapeHtml(r.id)}">Aprovar &amp; Pagar</button>
                      <button class="btn btn-sm btn-outline-danger btnRefundReject" data-id="${escapeHtml(r.id)}">Rejeitar</button>` : ''}
                    ${r.status === 'aprovado' ? `<button class="btn btn-sm btn-success btnRefundPay" data-id="${escapeHtml(r.id)}">Marcar Pago</button>` : ''}
                  </td>
                </tr>`;
            }).join('') : '<tr><td colspan="7" class="text-center text-secondary py-4">Nenhum pedido de reembolso registado.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btnNewRefund').onclick = () => {
    ctx.openModal('Registar Solicitação de Reembolso', `
      <form id="formNewRefund">
        <div class="mb-2">
          <label class="form-label small">Selecionar Pedido</label>
          <select class="form-select" id="selRefundCompra">
            <option value="">Selecionar compra ou digitar código...</option>
            ${(compras || []).map(c => `<option value="${c.id}" data-code="${escapeHtml(c.codigo_rastreio || `CMP-${c.id}`)}" data-cli="${escapeHtml(c.cliente_id || '')}" data-cliname="${escapeHtml(c.cliente?.nome || 'Cliente')}" data-val="${Number(c.valor_total || 0)}">${escapeHtml(c.codigo_rastreio || `CMP-${c.id}`)} — ${escapeHtml(c.cliente?.nome || 'Cliente')} (${formatMoney(c.valor_total)})</option>`).join('')}
          </select>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-md-6">
            <label class="form-label small">Código / Referência (automática)</label>
            <input class="form-control tabular-nums" name="pedido_codigo" id="inpRefundCode" value="${escapeHtml(generateFinanceRef('RMD'))}" required>
          </div>
          <div class="col-md-6">
            <label class="form-label small">Valor a Reembolsar (mzn)</label>
            <input type="number" step="0.01" min="0.01" class="form-control" name="valor" id="inpRefundVal" required>
          </div>
        </div>
        <div class="mb-2">
          <label class="form-label small">Motivo</label>
          <textarea class="form-control" name="motivo" rows="2" required></textarea>
        </div>
        <div class="mb-3">
          <label class="form-label small">Comprovativo (opcional)</label>
          <input class="form-control" name="comprovativo_url" placeholder="https://...">
        </div>
        <button class="btn btn-primary w-100" type="submit">Registar Reembolso</button>
      </form>`, modal => {
      const sel = document.getElementById('selRefundCompra');
      sel.onchange = () => {
        const opt = sel.selectedOptions[0];
        if (!opt || !opt.value) {
          document.getElementById('inpRefundCode').value = generateFinanceRef('RMD');
          return;
        }
        document.getElementById('inpRefundCode').value = opt.dataset.code || generateFinanceRef('RMD');
        document.getElementById('inpRefundVal').value = opt.dataset.val || '';
      };
      document.getElementById('formNewRefund').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const opt = sel.selectedOptions[0];
        await createRefundRequest({
          pedido_codigo: fd.get('pedido_codigo'),
          compra_id: opt?.value ? Number(opt.value) : null,
          cliente_id: opt?.dataset?.cli || null,
          cliente_nome: opt?.dataset?.cliname || 'Cliente',
          valor: Number(fd.get('valor')),
          motivo: fd.get('motivo'),
          comprovativo_url: fd.get('comprovativo_url'),
          admin_id: ctx.user.id
        });
        modal.hide();
        showToast('Reembolso registado como solicitado!', 'info');
        renderFinReembolsos(ctx);
      };
    });
  };

  document.querySelectorAll('.btnRefundPay').forEach(b => b.onclick = () => {
    const r = refunds.find(x => String(x.id) === String(b.dataset.id));
    if (!r) return;
    ctx.openModal(`Confirmar Reembolso ${r.id}`, `
      <form id="formConfirmRefund">
        <p class="small text-secondary">Pedido: <strong>${escapeHtml(r.pedido_codigo)}</strong> · Valor: <strong class="text-danger">${formatMoney(r.valor)}</strong></p>
        <div class="mb-2">
          <label class="form-label small">Comprovativo da Devolução</label>
          <input class="form-control" name="comprovativo_url" value="${escapeHtml(r.comprovativo_url || '')}" required placeholder="Ref M-Pesa ou link comprovativo">
        </div>
        <div class="mb-3">
          <label class="form-label small">Motivo / Notas Finais</label>
          <input class="form-control" name="motivo" value="${escapeHtml(r.motivo)}" required>
        </div>
        <button class="btn btn-success w-100" type="submit">Confirmar Devolução &amp; Atualizar Saldos</button>
      </form>`, modal => {
      document.getElementById('formConfirmRefund').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await resolveRefund(r, 'pago', {
          comprovativo_url: fd.get('comprovativo_url'),
          motivo: fd.get('motivo'),
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName
        });
        await recordRichAudit({
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName,
          sub_role: ctx.adminSubRole,
          acao: 'Reembolso Pago',
          entidade: r.pedido_codigo,
          valor_anterior: r.status,
          valor_novo: `pago (${formatMoney(r.valor)})`,
          motivo: String(fd.get('motivo'))
        });
        modal.hide();
        showToast('Reembolso liquidado, pedido marcado como reembolsado e caixa atualizado!', 'success');
        renderFinReembolsos(ctx);
      };
    });
  });

  document.querySelectorAll('.btnRefundReject').forEach(b => b.onclick = () => {
    const r = refunds.find(x => String(x.id) === String(b.dataset.id));
    if (!r) return;
    ctx.confirmSensitiveAction(`Rejeitar Reembolso ${r.id}`, `Informe o motivo da rejeição para ${r.pedido_codigo}.`, async motivo => {
      await resolveRefund(r, 'rejeitado', { motivo, admin_id: ctx.user.id, admin_nome: ctx.adminName });
      showToast('Reembolso rejeitado.', 'warning');
      renderFinReembolsos(ctx);
    });
  });
}

// ===== 3. GESTÃO DE CRÉDITOS INTERNOS =====
export async function renderFinCreditos(ctx) {
  const [{ data: profiles = [] }, movements, blockedMap] = await Promise.all([
    safeQuery(supabase.from('profiles').select('*').order('nome'), { data: [] }),
    listCreditMovements(),
    getBlockedCreditUsers()
  ]);

  const data = await fetchCoreDatasets();
  const { creditSummary } = buildEnterpriseMetrics({ ...data, credits: movements, profiles, period: 'tudo' });

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-1">Gestão de Créditos Internos</h4>
        <p class="text-secondary small mb-0">Créditos internos não são dinheiro bancário da empresa — mantêm registo separado de emissão, indicações, resgates e estornos.</p>
      </div>
      <button class="btn btn-primary btn-sm" id="btnMovCredito"><i class="bi bi-coin me-1"></i>Movimentar Créditos</button>
    </div>

    <div class="row g-3 mb-4 tab-animate">
      <div class="col-6 col-md-3"><div class="admin-surface p-3"><div class="small text-secondary">Em Circulação</div><div class="fs-5 fw-bold text-info tabular-nums">${formatMoney(creditSummary.totalCirculating)}</div></div></div>
      <div class="col-6 col-md-3"><div class="admin-surface p-3"><div class="small text-secondary">Total Emitido</div><div class="fs-5 fw-bold text-success tabular-nums">${formatMoney(creditSummary.totalIssued)}</div></div></div>
      <div class="col-6 col-md-3"><div class="admin-surface p-3"><div class="small text-secondary">Por Indicações</div><div class="fs-5 fw-bold text-primary tabular-nums">${formatMoney(creditSummary.totalReferral)}</div></div></div>
      <div class="col-6 col-md-3"><div class="admin-surface p-3"><div class="small text-secondary">Utilizados / Resgatados</div><div class="fs-5 fw-bold text-warning tabular-nums">${formatMoney(creditSummary.totalUsed)}</div></div></div>
    </div>

    <div class="row g-4">
      <div class="col-lg-5">
        <div class="admin-surface p-3">
          <h6 class="mb-3">Saldos por Utilizador</h6>
          <div style="max-height:380px;overflow:auto;">
            ${(profiles || []).map(u => {
              const saldo = creditSummary.balances.get(String(u.id)) || 0;
              const isBlocked = blockedMap.get(String(u.id)) === true;
              return `
                <div class="d-flex justify-content-between align-items-center border-bottom border-secondary border-opacity-25 py-2">
                  <div>
                    <strong class="small">${escapeHtml(u.nome || u.email)}</strong>
                    <div class="small text-secondary">${escapeHtml(u.role)} ${isBlocked ? '<span class="badge bg-danger ms-1">Bloqueado</span>' : ''}</div>
                  </div>
                  <div class="d-flex align-items-center gap-2">
                    <span class="tabular-nums fw-bold text-info">${formatMoney(saldo)}</span>
                    <button class="btn btn-sm ${isBlocked ? 'btn-outline-success' : 'btn-outline-danger'} btnToggleCredBlock" data-id="${u.id}" data-blk="${isBlocked ? '1' : '0'}">${isBlocked ? 'Desbloquear' : 'Bloquear'}</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="col-lg-7">
        <div class="admin-surface p-3">
          <h6 class="mb-3">Histórico de Créditos (${movements.length})</h6>
          <div class="table-responsive" style="max-height:380px;overflow:auto;">
            <table class="table table-admin table-striped align-middle mb-0">
              <thead><tr><th>Data / ID</th><th>Utilizador</th><th>Tipo</th><th>Valor</th><th>Ref &amp; Motivo</th><th class="text-end">Ações</th></tr></thead>
              <tbody>
                ${movements.length ? movements.map(c => `
                  <tr>
                    <td class="small tabular-nums"><code>${escapeHtml(c.id)}</code><br><span class="text-secondary">${formatDate(c.criado_em)}</span></td>
                    <td class="small">${escapeHtml(c.user_nome || 'Utilizador')}</td>
                    <td><span class="status-label ${['debito', 'resgate', 'estorno'].includes(c.tipo) ? 'warning' : 'success'}">${escapeHtml(c.tipo)}</span></td>
                    <td class="tabular-nums fw-bold">${formatMoney(c.valor)}</td>
                    <td class="small"><strong>${escapeHtml(c.referencia)}</strong><br><span class="text-secondary">${escapeHtml(c.motivo)}</span></td>
                    <td class="text-end">
                      ${c.tipo !== 'estorno' ? `<button class="btn btn-sm btn-outline-warning btnReverseCred" data-id="${escapeHtml(c.id)}">Reverter</button>` : '—'}
                    </td>
                  </tr>`).join('') : '<tr><td colspan="6" class="text-center text-secondary py-3">Sem movimentações de crédito.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btnMovCredito').onclick = () => {
    ctx.openModal('Movimentar Créditos Internos', `
      <form id="formMovCred">
        <div class="mb-2">
          <label class="form-label small">Utilizador</label>
          <select class="form-select" name="user_id" required>
            <option value="">Selecionar...</option>
            ${(profiles || []).map(p => `<option value="${p.id}" data-nome="${escapeHtml(p.nome || p.email)}">${escapeHtml(p.nome || p.email)} (${escapeHtml(p.role)})</option>`).join('')}
          </select>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-md-6">
            <label class="form-label small">Operação</label>
            <select class="form-select" name="tipo" required>
              <option value="credito">Adicionar Crédito</option>
              <option value="indicacao">Crédito por Indicação</option>
              <option value="debito">Retirar Crédito</option>
              <option value="resgate">Resgatar / Converter</option>
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label small">Valor (mzn)</label>
            <input type="number" step="0.01" min="0.01" class="form-control" name="valor" required>
          </div>
        </div>
        <div class="mb-2">
          <label class="form-label small">Referência (gerada automaticamente)</label>
          <div class="input-group">
            <input class="form-control tabular-nums" name="referencia" id="inpCredRef" value="${escapeHtml(generateFinanceRef('CRD'))}" required>
            <button type="button" class="btn btn-outline-secondary" id="btnGenCredRef" title="Gerar nova referência"><i class="bi bi-arrow-clockwise"></i></button>
          </div>
        </div>
        <div class="mb-3">
          <label class="form-label small">Motivo Obrigatório</label>
          <textarea class="form-control" name="motivo" rows="2" required></textarea>
        </div>
        <button class="btn btn-primary w-100" type="submit">Executar Movimento de Crédito</button>
      </form>`, modal => {
      const btnGenCredRef = document.getElementById('btnGenCredRef');
      if (btnGenCredRef) {
        btnGenCredRef.onclick = () => {
          const inp = document.getElementById('inpCredRef');
          if (inp) inp.value = generateFinanceRef('CRD');
        };
      }
      document.getElementById('formMovCred').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const sel = e.target.querySelector('[name="user_id"]');
        const userNome = sel.selectedOptions[0]?.dataset?.nome || '';
        try {
          const res = await addCreditMovement({
            user_id: fd.get('user_id'),
            user_nome: userNome,
            tipo: fd.get('tipo'),
            valor: Number(fd.get('valor')),
            referencia: fd.get('referencia'),
            motivo: fd.get('motivo'),
            admin_id: ctx.user.id
          });
          await recordRichAudit({
            admin_id: ctx.user.id,
            admin_nome: ctx.adminName,
            sub_role: ctx.adminSubRole,
            acao: `Crédito Interno (${res.tipo})`,
            entidade: userNome,
            valor_anterior: '—',
            valor_novo: formatMoney(res.valor),
            motivo: `${res.referencia} — ${res.motivo}`
          });
          modal.hide();
          showToast('Créditos atualizados com sucesso!', 'success');
          renderFinCreditos(ctx);
        } catch (err) {
          showToast(err.message || 'Erro ao movimentar crédito.', 'danger');
        }
      };
    });
  };

  document.querySelectorAll('.btnToggleCredBlock').forEach(b => b.onclick = () => {
    const uid = b.dataset.id;
    const nextBlk = b.dataset.blk !== '1';
    ctx.confirmSensitiveAction(
      nextBlk ? 'Bloquear Movimentações de Crédito' : 'Desbloquear Movimentações',
      'Informe o motivo desta alteração de segurança na conta de créditos.',
      async motivo => {
        await toggleUserCreditBlock(uid, nextBlk, motivo, ctx.user);
        await recordRichAudit({
          admin_id: ctx.user.id,
          admin_nome: ctx.adminName,
          sub_role: ctx.adminSubRole,
          acao: nextBlk ? 'Créditos Bloqueados' : 'Créditos Desbloqueados',
          entidade: uid,
          valor_anterior: nextBlk ? 'ativo' : 'bloqueado',
          valor_novo: nextBlk ? 'bloqueado' : 'ativo',
          motivo
        });
        showToast(nextBlk ? 'Conta bloqueada para créditos.' : 'Conta desbloqueada.', 'info');
        renderFinCreditos(ctx);
      }
    );
  });

  document.querySelectorAll('.btnReverseCred').forEach(b => b.onclick = () => {
    const orig = movements.find(x => String(x.id) === String(b.dataset.id));
    if (!orig) return;
    ctx.confirmSensitiveAction(
      `Reverter Crédito ${orig.id}`,
      `Reverter ${orig.tipo} de ${formatMoney(orig.valor)} para ${orig.user_nome}.`,
      async motivo => {
        await addCreditMovement({
          user_id: orig.user_id,
          user_nome: orig.user_nome,
          tipo: 'estorno',
          valor: orig.valor,
          referencia: `EST-${orig.id}`,
          motivo,
          estorna_id: orig.id,
          admin_id: ctx.user.id
        });
        showToast('Operação de crédito revertida!', 'warning');
        renderFinCreditos(ctx);
      }
    );
  });
}

// ===== 2.8 RELATÓRIOS FINANCEIROS & EXPORTAÇÃO (PDF, EXCEL, CSV) =====
export async function renderFinRelatorios(ctx) {
  const data = await fetchCoreDatasets();
  const m = buildEnterpriseMetrics({ ...data, period: overviewPeriod, customStart: overviewStart, customEnd: overviewEnd });

  const reports = [
    {
      id: 'caixa_diario',
      title: 'Relatório Diário de Caixa',
      headers: ['ID', 'Data', 'Tipo', 'Descrição', 'Categoria', 'Método', 'Valor (mzn)'],
      rows: m.pCash.map(c => [c.id, formatDate(c.criado_em), c.tipo, c.descricao, c.categoria, c.metodo_pagamento, c.valor])
    },
    {
      id: 'receitas_mensais',
      title: 'Relatório de Receitas do Dumbanengue',
      headers: ['Pedido', 'Produtos (mzn)', 'Comissão Vendedor (mzn)', 'Taxa Comprador (mzn)', 'Receita Dumbanengue (mzn)'],
      rows: m.orderFinList.filter(x => !x.fin.canceled && !x.fin.refunded).map(({ fin }) => [fin.code, fin.productsSubtotal, fin.sellerCommValue, fin.buyerFeeValue, fin.dumbanengueRevenue])
    },
    {
      id: 'despesas',
      title: 'Relatório de Despesas',
      headers: ['ID', 'Data', 'Categoria', 'Descrição', 'Responsável', 'Valor (mzn)'],
      rows: m.pExpenses.map(e => [e.id, e.data_despesa || formatDate(e.criado_em), e.categoria, e.descricao, e.responsavel_nome || 'Admin', e.valor])
    },
    {
      id: 'lucro_prejuizo',
      title: 'Relatório de Lucro e Prejuízo',
      headers: ['Indicador', 'Valor (mzn)'],
      rows: [
        ['Volume de Vendas (Produtos)', m.volumeVendas],
        ['Comissões de Vendedores', m.comissoesVendedores],
        ['Taxas aos Compradores', m.taxasCompradores],
        ['Taxas de Serviços', m.taxasServicos],
        ['Publicidade & Outros Serviços', m.receitaPublicidade + m.receitaOutrosServicos],
        ['Receita Bruta Dumbanengue', m.receitaDumbanengue],
        ['Total de Despesas', m.totalDespesas],
        ['Lucro Líquido', m.lucroLiquido]
      ]
    },
    {
      id: 'comissoes',
      title: 'Relatório de Comissões por Pedido',
      headers: ['Pedido', 'Comissão %', 'Comissão (mzn)', 'Taxa Comprador %', 'Taxa Comprador (mzn)'],
      rows: m.orderFinList.map(({ fin }) => [fin.code, fin.sellerPct, fin.sellerCommValue, fin.buyerPct, fin.buyerFeeValue])
    },
    {
      id: 'pagamentos_vendedores',
      title: 'Relatório de Pagamentos aos Vendedores',
      headers: ['Vendedor', 'Email', 'Total Vendido', 'Comissões', 'Líquido', 'Transferido', 'Pendente'],
      rows: m.sellerStatements.map(s => [s.nome, s.email, s.totalVendido, s.comissoesCobradas, s.totalLiquidoVendedor, s.totalTransferido, s.totalPendente])
    },
    {
      id: 'reembolsos',
      title: 'Relatório de Reembolsos',
      headers: ['ID', 'Data', 'Pedido', 'Cliente', 'Estado', 'Valor (mzn)', 'Motivo'],
      rows: m.pRefunds.map(r => [r.id, formatDate(r.criado_em), r.pedido_codigo, r.cliente_nome, r.status, r.valor, r.motivo])
    },
    {
      id: 'creditos_internos',
      title: 'Relatório de Créditos Internos',
      headers: ['ID', 'Data', 'Utilizador', 'Tipo', 'Valor (mzn)', 'Referência', 'Motivo'],
      rows: data.credits.map(c => [c.id, formatDate(c.criado_em), c.user_nome, c.tipo, c.valor, c.referencia, c.motivo])
    },
    {
      id: 'fluxo_caixa',
      title: 'Relatório de Fluxo de Caixa & Saldos',
      headers: ['Conta / Fundo', 'Saldo (mzn)'],
      rows: [
        ['1. Disponível Empresa', m.saldoDisponivelEmpresa],
        ['2. Pertencente a Vendedores (Pendente)', m.valoresDevidosVendedoresTotal],
        ['3. Valores a Cobrar (Clientes)', m.valoresACobrarClientes],
        ['4. Reservado para Reembolsos', m.reembolsosReservados],
        ['5. Créditos Internos em Circulação', m.creditSummary.totalCirculating],
        ['Fretes de Entregadores (Período)', m.totalFretesEntregadores]
      ]
    }
  ];

  document.getElementById('conteudo').innerHTML = `
    <div class="mb-3">
      <h4 class="mb-1">Relatórios Financeiros &amp; Exportação</h4>
      <p class="text-secondary small mb-0">Gere e exporte relatórios oficiais em PDF, Excel (.xls) ou CSV para contabilidade e tomada de decisão.</p>
    </div>

    ${periodFilterToolbarHtml()}

    <div class="row g-3 tab-animate">
      ${reports.map(r => `
        <div class="col-md-6 col-xl-4">
          <div class="admin-surface p-3 h-100 d-flex flex-column justify-content-between">
            <div>
              <h6 class="mb-1">${escapeHtml(r.title)}</h6>
              <div class="small text-secondary tabular-nums mb-3">${r.rows.length} linha(s) de dados</div>
            </div>
            <div class="d-flex gap-2 flex-wrap">
              <button class="btn btn-sm btn-outline-danger btnExpPdf" data-rep="${r.id}"><i class="bi bi-file-earmark-pdf me-1"></i>PDF</button>
              <button class="btn btn-sm btn-outline-success btnExpXls" data-rep="${r.id}"><i class="bi bi-file-earmark-excel me-1"></i>Excel</button>
              <button class="btn btn-sm btn-outline-info btnExpCsv" data-rep="${r.id}"><i class="bi bi-filetype-csv me-1"></i>CSV</button>
            </div>
          </div>
        </div>`).join('')}
    </div>
  `;

  bindPeriodToolbar(() => renderFinRelatorios(ctx));

  document.querySelectorAll('.btnExpPdf').forEach(b => b.onclick = () => {
    const rep = reports.find(r => r.id === b.dataset.rep);
    if (rep) exportReportToPdf(rep.title, `Período: ${overviewPeriod}`, rep.headers, rep.rows);
  });
  document.querySelectorAll('.btnExpXls').forEach(b => b.onclick = () => {
    const rep = reports.find(r => r.id === b.dataset.rep);
    if (rep) exportRowsToExcel(`dumbanengue_${rep.id}`, rep.title, rep.headers, rep.rows);
  });
  document.querySelectorAll('.btnExpCsv').forEach(b => b.onclick = () => {
    const rep = reports.find(r => r.id === b.dataset.rep);
    if (rep) exportRowsToCsv(`dumbanengue_${rep.id}`, rep.headers, rep.rows);
  });
}

// ===== 7. MARKETING & CAMPANHAS =====
export async function renderMarketing(ctx) {
  const [data, campaigns, visits] = await Promise.all([
    fetchCoreDatasets(),
    listMarketingCampaigns(),
    getSiteVisits()
  ]);

  const pVisits = filterByPeriod(visits, 'criado_em', overviewPeriod, overviewStart, overviewEnd);
  const pProfiles = filterByPeriod(data.profiles, 'criado_em', overviewPeriod, overviewStart, overviewEnd);
  const novosClientes = pProfiles.filter(p => p.role === 'cliente').length;
  const novosVendedores = pProfiles.filter(p => p.role === 'vendedor').length;
  const vendedoresAtivos = data.profiles.filter(p => p.role === 'vendedor' && p.subscricao_ativa).length;

  const clientOrdersCount = new Map();
  data.compras.forEach(c => {
    if (c.cliente_id && !isCanceledStatus(c.status)) {
      clientOrdersCount.set(c.cliente_id, (clientOrdersCount.get(c.cliente_id) || 0) + 1);
    }
  });
  const clientesRecorrentes = Array.from(clientOrdersCount.values()).filter(n => n > 1).length;
  const totalOrdersPeriod = filterByPeriod(data.compras, 'criado_em', overviewPeriod, overviewStart, overviewEnd).length;
  const taxaConversao = pVisits.length > 0 ? ((totalOrdersPeriod / pVisits.length) * 100).toFixed(1) : '0.0';
  const totalMktCost = campaigns.reduce((s, c) => s + Number(c.custo || 0), 0);
  const cac = novosClientes > 0 ? totalMktCost / novosClientes : 0;

  document.getElementById('conteudo').innerHTML = `
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
      <div>
        <h4 class="mb-1">Marketing &amp; Campanhas</h4>
        <p class="text-secondary small mb-0">Aquisição de clientes e vendedores, conversão, recorrência e desempenho por campanha.</p>
      </div>
      <button class="btn btn-primary btn-sm" id="btnNewCampaign"><i class="bi bi-megaphone me-1"></i>Nova Campanha</button>
    </div>

    ${periodFilterToolbarHtml()}

    <div class="row g-3 mb-4 tab-animate">
      <div class="col-6 col-md-3"><div class="admin-surface p-3"><div class="small text-secondary">Visitantes (Sessões)</div><div class="fs-5 fw-bold tabular-nums">${pVisits.length}</div></div></div>
      <div class="col-6 col-md-3"><div class="admin-surface p-3"><div class="small text-secondary">Novos Clientes / Vendedores</div><div class="fs-5 fw-bold tabular-nums text-info">${novosClientes} / ${novosVendedores}</div></div></div>
      <div class="col-6 col-md-3"><div class="admin-surface p-3"><div class="small text-secondary">Taxa de Conversão</div><div class="fs-5 fw-bold tabular-nums text-success">${taxaConversao}%</div></div></div>
      <div class="col-6 col-md-3"><div class="admin-surface p-3"><div class="small text-secondary">Recorrentes · CAC</div><div class="fs-5 fw-bold tabular-nums">${clientesRecorrentes} · ${formatMoney(cac)}</div></div></div>
    </div>

    <div class="admin-surface p-3">
      <div class="d-flex justify-content-between align-items-center mb-3">
        <h6 class="mb-0">Campanhas Registadas (${campaigns.length})</h6>
        <span class="small text-secondary">Vendedores ativos: ${vendedoresAtivos}</span>
      </div>
      <div class="table-responsive">
        <table class="table table-admin table-striped align-middle mb-0">
          <thead><tr><th>Campanha</th><th>Código</th><th>Canal</th><th>Investimento (CAC)</th><th>Desconto</th><th>Período</th><th>Estado</th></tr></thead>
          <tbody>
            ${campaigns.length ? campaigns.map(c => `
              <tr>
                <td><strong>${escapeHtml(c.nome)}</strong></td>
                <td><code>${escapeHtml(c.codigo || '—')}</code></td>
                <td class="small">${escapeHtml(c.canal || '—')}</td>
                <td class="tabular-nums">${formatMoney(c.custo)}</td>
                <td class="tabular-nums">${Number(c.desconto_percent || 0)}%</td>
                <td class="small tabular-nums">${escapeHtml(c.data_inicio || '—')} → ${escapeHtml(c.data_fim || 'Contínuo')}</td>
                <td><span class="status-label ${c.ativa !== false ? 'success' : 'neutral'}">${c.ativa !== false ? 'Ativa' : 'Pausada'}</span></td>
              </tr>`).join('') : '<tr><td colspan="7" class="text-center text-secondary py-4">Nenhuma campanha criada ainda.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  bindPeriodToolbar(() => renderMarketing(ctx));

  document.getElementById('btnNewCampaign').onclick = () => {
    ctx.openModal('Criar Campanha de Marketing', `
      <form id="formNewCamp">
        <div class="mb-2"><label class="form-label small">Nome da Campanha</label><input class="form-control" name="nome" required></div>
        <div class="row g-2 mb-2">
          <div class="col-md-6"><label class="form-label small">Código (automático)</label><input class="form-control tabular-nums" name="codigo" value="${escapeHtml(generateFinanceRef('MKT'))}"></div>
          <div class="col-md-6"><label class="form-label small">Canal</label><input class="form-control" name="canal" value="Redes Sociais"></div>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-md-6"><label class="form-label small">Investimento / Custo (mzn)</label><input type="number" step="0.01" class="form-control" name="custo" value="0"></div>
          <div class="col-md-6"><label class="form-label small">Desconto (%)</label><input type="number" step="0.1" class="form-control" name="desconto_percent" value="0"></div>
        </div>
        <div class="row g-2 mb-3">
          <div class="col-md-6"><label class="form-label small">Data Início</label><input type="date" class="form-control" name="data_inicio" value="${new Date().toISOString().slice(0, 10)}"></div>
          <div class="col-md-6"><label class="form-label small">Data Fim</label><input type="date" class="form-control" name="data_fim"></div>
        </div>
        <button class="btn btn-primary w-100" type="submit">Guardar Campanha</button>
      </form>`, modal => {
      document.getElementById('formNewCamp').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await saveMarketingCampaign({
          nome: fd.get('nome'),
          codigo: fd.get('codigo'),
          canal: fd.get('canal'),
          custo: Number(fd.get('custo')),
          desconto_percent: Number(fd.get('desconto_percent')),
          data_inicio: fd.get('data_inicio'),
          data_fim: fd.get('data_fim'),
          ativa: true
        }, ctx.user);
        modal.hide();
        showToast('Campanha criada!', 'success');
        renderMarketing(ctx);
      };
    });
  };
}

// ===== 8. SEGURANÇA & AUDITORIA ADMINISTRATIVA =====
export async function renderAuditoria(ctx) {
  const [{ data: profiles = [] }, subRoleMap, audits] = await Promise.all([
    safeQuery(supabase.from('profiles').select('*').eq('role', 'admin'), { data: [] }),
    getAdminSubRolesMap(),
    listRichAudit()
  ]);

  document.getElementById('conteudo').innerHTML = `
    <div class="mb-3">
      <h4 class="mb-1">Segurança &amp; Auditoria Administrativa</h4>
      <p class="text-secondary small mb-0">Sub-funções administrativas com controlo de permissões e registo detalhado de alterações (valor anterior vs novo, motivo e dispositivo).</p>
    </div>

    <div class="row g-4 tab-animate">
      <div class="col-lg-5">
        <div class="admin-surface p-3 h-100">
          <h6 class="mb-3">Perfis de Acesso Admin</h6>
          ${(profiles || []).map(a => {
            const curSub = a.sub_role_admin || subRoleMap.get(String(a.id)) || 'superadmin';
            return `
              <div class="border border-secondary border-opacity-25 rounded-3 p-3 mb-2">
                <div class="fw-bold small">${escapeHtml(a.nome || a.email)}</div>
                <div class="small text-secondary mb-2">${escapeHtml(a.email || '')}</div>
                <div class="input-group input-group-sm">
                  <select class="form-select selAdminSubRole" data-id="${a.id}">
                    ${ADMIN_SUB_ROLES.map(r => `<option value="${r.id}" ${curSub === r.id ? 'selected' : ''}>${escapeHtml(r.label)}</option>`).join('')}
                  </select>
                  <button class="btn btn-outline-info btnSaveSubRole" data-id="${a.id}" data-cur="${escapeHtml(curSub)}">Aplicar</button>
                </div>
              </div>`;
          }).join('') || '<p class="text-secondary small">Nenhum administrador encontrado.</p>'}
        </div>
      </div>

      <div class="col-lg-7">
        <div class="admin-surface p-3 h-100">
          <h6 class="mb-3">Registo de Auditoria Detalhado (${audits.length})</h6>
          <div style="max-height:460px;overflow:auto;">
            ${audits.length ? audits.map(l => `
              <div class="border-bottom border-secondary border-opacity-25 py-2 small">
                <div class="d-flex justify-content-between gap-2">
                  <strong>${escapeHtml(l.acao)}</strong>
                  <span class="text-secondary tabular-nums">${formatDate(l.criado_em)}</span>
                </div>
                <div class="text-secondary">
                  Por: <strong class="text-light">${escapeHtml(l.admin_nome || 'Admin')}</strong> (${escapeHtml(l.sub_role || 'superadmin')})
                  ${l.entidade ? ` · Alvo: <code>${escapeHtml(l.entidade)}</code>` : ''}
                </div>
                ${(l.valor_anterior || l.valor_novo) ? `<div class="mt-1"><span class="text-danger">${escapeHtml(l.valor_anterior || '—')}</span> → <span class="text-success">${escapeHtml(l.valor_novo || '—')}</span></div>` : ''}
                ${l.motivo ? `<div class="text-info">Motivo: ${escapeHtml(l.motivo)}</div>` : ''}
                ${l.info_tecnica ? `<div class="text-secondary" style="font-size:0.7rem;">${escapeHtml(l.info_tecnica)}</div>` : ''}
              </div>`).join('') : '<p class="text-secondary small">Nenhum registo de auditoria ainda.</p>'}
          </div>
        </div>
      </div>
    </div>
  `;

  document.querySelectorAll('.btnSaveSubRole').forEach(b => b.onclick = async () => {
    const uid = b.dataset.id;
    const sel = document.querySelector(`.selAdminSubRole[data-id="${uid}"]`);
    const nextRole = sel?.value || 'superadmin';
    await setAdminSubRole(uid, nextRole, ctx.user);
    await recordRichAudit({
      admin_id: ctx.user.id,
      admin_nome: ctx.adminName,
      sub_role: ctx.adminSubRole,
      acao: 'Sub-função Administrativa Alterada',
      entidade: uid,
      valor_anterior: b.dataset.cur,
      valor_novo: nextRole,
      motivo: 'Gestão de permissões administrativas'
    });
    showToast('Sub-função administrativa atualizada!', 'success');
    renderAuditoria(ctx);
  });
}
