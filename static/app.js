let _loading = 0, _loadingTimer = null;
function _showLoading() {
  clearTimeout(_loadingTimer);
  if (++_loading === 1) _loadingTimer = setTimeout(() => document.body.classList.add('loading'), 200);
}
function _hideLoading() {
  if (--_loading === 0) { clearTimeout(_loadingTimer); document.body.classList.remove('loading'); }
}

function safeLoad(fn) {
  return async (...args) => { try { return await fn(...args); } catch(e) { toast('Erro ao carregar', 'erro'); } };
}

function btnLoading(btn) { btn.disabled = true; const t = btn.textContent; btn.textContent = '…'; return () => { btn.disabled = false; btn.textContent = t; }; }

const $ = id => document.getElementById(id);
const api = (url, method, data) => {
  if (typeof method === 'object' || method === undefined) { data = method; method = data ? 'POST' : 'GET'; }
  _showLoading();
  return fetch(url, {method: method || (data ? 'POST' : 'GET'),
    headers: {'Content-Type':'application/json'}, body: data ? JSON.stringify(data) : null}).then(r=>r.json()).finally(_hideLoading);
}
function esc(s) { return String(s||'').replace(/[&<>"']/g, function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); };
const del = url => { _showLoading(); return fetch(url, {method:'DELETE'}).then(r=>r.json()).finally(_hideLoading); };
const put = (url, data) => { _showLoading(); return fetch(url, {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)}).then(r=>r.json()).finally(_hideLoading); };

// navegação + recarregar aba ao clicar
document.querySelectorAll('.nav a').forEach(a => {
  a.onclick = () => {
    document.querySelectorAll('.nav a, .tab').forEach(el => el.classList.remove('ativo'));
    a.classList.add('ativo'); $(a.dataset.tab).classList.add('ativo');
    localStorage.setItem('gs_tab', a.dataset.tab);
    // Recarrega dados da aba
    const fn = _tabs[a.dataset.tab];
    if (fn) fn();
  };
});

// Auto-refresh a cada 15s
let _refreshTimer = null;
setInterval(() => {
  const tab = (document.querySelector('.nav a.ativo') || {}).dataset?.tab;
  if (tab) {
    // Não recarrega se tem detalhe expandido
    let expanded = false;
    document.querySelectorAll('[id^="fin-det-"]').forEach(el => {
      if (el.style.display !== 'none') expanded = true;
    });
    if (!expanded) {
      const fn = _tabs[tab];
      if (fn) fn();
    }
  }
  carregarAlertas();
  // Pulse dot
  const sub = document.querySelector('.sub');
  if (sub) { sub.style.transition = 'opacity .15s'; sub.style.opacity = '.5'; setTimeout(() => sub.style.opacity = '', 300); }
}, 15000);

// toast
function toast(msg, tipo='ok') {
  const t = document.createElement('div');
  t.className = `toast ${tipo}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

// modal
let _encDirty = false;
function _modalKeydown(e) {
  if (e.key === 'Escape') { fechaModal(); }
  if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') {
    const btn = $('modal-c').querySelector('.btn-p');
    if (btn) btn.click();
  }
}
function abreModal(html) { _encDirty = false; $('modal-c').innerHTML = html; $('modal').classList.add('ativo'); document.addEventListener('keydown', _modalKeydown); }
function fechaModal() {
  if (_encDirty && !confirm('⚠️ Há alterações não salvas. Descartar?')) return;
  $('modal').classList.remove('ativo'); document.removeEventListener('keydown', _modalKeydown);
  _encDirty = false;
}

// ── helpers ──
const _sort = {}; // {tab: {idx:N, asc:bool}}
const _tabs = {}; // {tab: carregarFn}

function _sortRows(rows, cols, state) {
  if (!state) return rows;
  const col = cols[state.idx];
  if (!col || !col.label) return rows;
  const copy = [...rows];
  copy.sort((a, b) => {
    let va = col.fn(a, 0), vb = col.fn(b, 0);
    // Strip HTML
    va = va.replace(/<[^>]+>/g,'').trim();
    vb = vb.replace(/<[^>]+>/g,'').trim();
    // Try numeric
    const na = parseFloat(va.replace('R$ ','').replace(/\./g,'').replace(',','.').replace(/[^0-9.\-]/g,''));
    const nb = parseFloat(vb.replace('R$ ','').replace(/\./g,'').replace(',','.').replace(/[^0-9.\-]/g,''));
    if (!isNaN(na) && !isNaN(nb)) return state.asc ? na - nb : nb - na;
    return state.asc ? (va||'').localeCompare(vb||'') : (vb||'').localeCompare(va||'');
  });
  return copy;
}

function tabela(rows, cols, tabName) {
  if (!rows || !rows.length) return '<p class="sub">Nenhum registro.</p>';
  const state = tabName ? _sort[tabName] : null;
  if (state) rows = _sortRows(rows, cols, state);
  const ths = cols.map((c,i)=>{
    let arrow = '';
    if (state && state.idx === i) arrow = state.asc ? ' ▲' : ' ▼';
    const cl = c.label && tabName ? ' sortable' : '';
    const onclick = c.label && tabName ? ` onclick="_sort['${tabName}']={idx:${i},asc:${state && state.idx===i ? !state.asc : true}};_tabs['${tabName}']()"` : '';
    return `<th${onclick} class="${cl}">${c.label}${arrow}</th>`;
  }).join('');
  return `<div class="tbl-wrap"><table><thead><tr>${ths}</tr></thead><tbody>${
    rows.map((r,i)=>'<tr data-id="'+r.id+'">'+cols.map(c=>{
      let attrs = '';
      if (c.editable) attrs += ' data-editable data-field="'+c.field+'"';
      return '<td'+(c.cls?' class="'+c.cls+'"':'')+attrs+'>'+c.fn(r,i)+'</td>';
    }).join('')+'</tr>').join('')
  }</tbody></table></div>`;
}

// ── RESUMO ──


  function editarAtividade(a) {
    const tipos = ["abate","venda","morte_natural","morte_acidental","consumo_proprio","fuga","doacao","nascimento","compra","ganho","entrada","saida"];
    const labels = {"abate":"Abate","venda":"Venda","morte_natural":"Morte natural","morte_acidental":"Morte acidental","consumo_proprio":"Consumo proprio","fuga":"Fuga","doacao":"Doacao","nascimento":"Nascimento","compra":"Compra","ganho":"Ganho","entrada":"Entrada","saida":"Saida"};
    const opts = tipos.map(function(t) { return '<option value="' + t + '"' + (t === a.mov_tipo ? ' selected' : '') + '>' + (labels[t] || t) + '</option>'; }).join('');
    abreModal(
      '<h3>Editar Movimento</h3>' +
      '<div style="display:grid;gap:8px;margin:12px 0">' +
        '<label>Data <input type="date" id="ed-data" value="' + a.data + '"></label>' +
        '<label>Tipo <select id="ed-tipo">' + opts + '</select></label>' +
        '<label>Quantidade <input type="number" id="ed-qtd" value="' + a.qtd + '" min="1"></label>' +
        '<label>Observacoes <textarea id="ed-obs" rows="2">' + (a.obs || '') + '</textarea></label>' +
      '</div>' +
      '<div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarEditarAtividade(' + a.id + ')">Salvar</button></div>'
    );
  }

  async function salvarEditarAtividade(id) {
    const body = { id: id, data: document.getElementById('ed-data').value, quantidade: parseInt(document.getElementById('ed-qtd').value), observacoes: document.getElementById('ed-obs').value };
    await api('/api/atividades/update', { method:'POST', body: JSON.stringify(body) });
    fechaModal();
    carregarResumo();
  }

async function carregarResumo() {
  const [d, ativs] = await Promise.all([
    api('/api/resumo'),
    api('/api/atividades').catch(() => [])
  ]);
  const r = d.reembolso;
  const tagMap = { entrada:'Compra', saida:'Consumo', ajuste:'Ajuste', producao:'Produção', animal:'Animal' };

  $('stats').innerHTML = `${d.julio_animais} (Julio) + ${d.luiz_animais} (Luiz) · ${d.insumos_count} insumos`;
  $('resumo').innerHTML = `
    <div class="cards">
      <div class="card"><div class="val">${d.julio_animais+d.luiz_animais}</div><div class="lbl">animais totais</div></div>
      <div class="card"><div class="val">${r.geral.total} <span style="font-size:.8rem">kg/dia</span></div><div class="lbl">consumo total</div></div>
      <div class="card"><div class="val ama">${r.custo_total_mes}</div><div class="lbl">custo total/mês</div></div>
      <div class="card"><div class="val verde">R$ ${r.custo_luiz_30}</div><div class="lbl">reembolso Luiz/mês</div></div>
    </div>
    <div class="cards">
      <div class="card"><div class="val">${r.custo_racao_kg}</div><div class="lbl">custo/kg ração</div></div>
      <div class="card"><div class="val">R$ ${r.custo_quirera_kg}</div><div class="lbl">custo/kg quirera</div></div>
      <div class="card"><div class="val">${r.julio.total} <span style="font-size:.8rem">kg</span></div><div class="lbl">Julio · ${(100-r.pct_luiz).toFixed(0)}%</div></div>
      <div class="card"><div class="val ama">${r.luiz.total} <span style="font-size:.8rem">kg</span></div><div class="lbl">Luiz · ${r.pct_luiz}%</div></div>
    </div>
    <p class="sub">📌 Watchdog: seg 08:00 via cron · <code>python3 ~/.hermes/scripts/verificar-estoque.py</code> <a href="#" onclick="carregarResumo();return false" style="margin-left:12px;color:#4CAF50;text-decoration:none;font-size:.8rem">⟳ atualizar</a></p>
    ${ativs.length ? `<h2 style="margin-top:20px">Atividades</h2><div class="atividades">${
      ativs.map(a => `<div class="atv-item"><span class="atv-data">${a.data}</span><span class="atv-tag atv-${a.tipo}">${tagMap[a.tipo]||a.tipo}</span><span class="atv-desc">${a.desc}</span>${a.id ? `<span class="atv-edit" onclick='editarAtividade(${JSON.stringify(a)})'>✏️</span>` : ''}</div>`).join('')
    }</div>` : ''}
  `;
}
_tabs['resumo'] = safeLoad(carregarResumo);

// ── ANIMAIS ──
let modoPreco = 'vivo'; // 'vivo' ou 'carne'
async function carregarAnimais() {
  const rows = await api('/api/animais');
  const totalVivo = rows.reduce((s, r) => s + (r.valor_vivo || 0), 0);
  const totalCarne = rows.reduce((s, r) => s + (r.valor_carne || 0), 0);
  const total = modoPreco === 'vivo' ? totalVivo : totalCarne;
  $('animais').innerHTML = `
    <div class="bar">
      <span style="flex:1"></span>
      <span style="font-size:.82rem;color:var(--muted)">Preço:
        <a href="#" onclick="modoPreco='vivo';carregarAnimais();return false" style="${modoPreco==='vivo'?'color:var(--accent);font-weight:600':'color:var(--muted)'}">À vivo</a>
        ·
        <a href="#" onclick="modoPreco='carne';carregarAnimais();return false" style="${modoPreco==='carne'?'color:var(--accent);font-weight:600':'color:var(--muted)'}">Carne</a>
      </span>
      <button class="btn btn-p" onclick="formAnimal()">+ Animal</button>
    </div>` +
    tabela(rows, [
      {label:'Nome', fn:r=>r.nome},
      {label:'Espécie', fn:r=>r.especie},
      {label:'Qtd', fn:r=>r.quantidade},
      {label:'Peso', fn:r=>r.peso_medio_kg+' kg'},
      {label:'Preço', fn:r=>{
        const p = (modoPreco==='carne' && r.especie==='porco') ? 30 : r.preco_venda;
        return r.preco_tipo==='kg' ? 'R$ '+p+'/kg' : 'R$ '+p+'/un';
      }},
      {label:'Valor R$', fn:r=>'<b style="color:var(--green)">R$ '+(modoPreco==='vivo'?r.valor_vivo:r.valor_carne).toLocaleString('pt-BR',{minimumFractionDigits:2})+ '</b>'},
      {label:'Dono', fn:r=>`<span class="tag tag-${r.dono||'julio'}">${r.dono||'julio'}</span>`},
      {label:'Obs', fn:r=>r.observacoes||'-'},
      {label:'', fn:(r,i)=>`<span class="actions">
        <span onclick="formMovimento(${r.id},'${r.nome}')" title="Vender/Abater">📉</span>
        <span onclick="formAnimal(${r.id})" title="Editar">✏️</span>
        <span onclick="delAnimal(${r.id},'${r.nome}')" title="Excluir">🗑️</span>
        <span onclick="toggleHistorico(${r.id})" title="Histórico">📋</span>
      </span>`, cls:'acoes-cell'},
    ], 'animais') +
    `<div style="text-align:right;margin-top:8px;padding:8px 12px;background:var(--card);border-radius:8px;border:1px solid var(--border)">
      <b>Total estoque (${modoPreco==='vivo'?'vivo':'carne'}): R$ ${total.toLocaleString('pt-BR',{minimumFractionDigits:2})}</b>
      ${modoPreco==='vivo' ? `<span style="color:var(--muted);font-size:.75rem;margin-left:8px">Carne: R$ ${totalCarne.toLocaleString('pt-BR',{minimumFractionDigits:2})}</span>` : ''}
    </div>
    <h2 style="margin-top:24px;font-size:1rem">Movimentações de Animais <a href="#" onclick="carregarAnimais();return false" style="font-size:.75rem;font-weight:400;color:#4CAF50;text-decoration:none">⟳ atualizar</a></h2>
    <div class="atividades" id="anim-mov-list">Carregando...</div>`;
  try {
    const movs = await api('/api/atividades/animais');
    const tagMap2 = { animal:'Animal' };
    document.getElementById('anim-mov-list').innerHTML = movs.length
      ? movs.map(a => '<div class="atv-item"><span class="atv-data">' + a.data + '</span><span class="atv-tag atv-' + a.tipo + '">' + (tagMap2[a.tipo]||a.tipo) + '</span><span class="atv-desc">' + a.desc + '</span>' + (a.id ? '<span class="atv-edit" onclick="editarAtividade(' + JSON.stringify(a).replace(/"/g,'&quot;') + ')">✏️</span>' : '') + '</div>').join('')
      : '<div style="color:var(--muted);padding:8px">Nenhuma movimentação.</div>';
  } catch(e) {}
}

_tabs['encomendas'] = safeLoad(carregarEncomendas);
let _encFiltro = '';
async function carregarEncomendas() {
  try {
    const rows = await api('/api/encomendas');
    const q = _encFiltro.toLowerCase();
    const filtra = r => !q || r.cliente.toLowerCase().includes(q) || String(r.id).includes(q);
    const pendentes = rows.filter(r => r.status === 'pendente' && filtra(r));
    const entregues = rows.filter(r => r.status === 'entregue' && filtra(r));
    const aReceber = entregues.filter(r => r.saldo > 0);
    const pagas = entregues.filter(r => r.saldo <= 0);

    let html = '<div style="margin-bottom:12px;display:flex;gap:8px;flex-wrap:wrap">';
    html += '<input id="enc-filtro" placeholder="🔍 Buscar cliente ou #" style="flex:1;min-width:140px;padding:5px 8px;border-radius:6px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:.82rem" value="' + _encFiltro.replace(/"/g,'&quot;') + '" oninput="_encFiltro=this.value;carregarEncomendas()">';
    html += '<button class="btn" onclick="formNovaEncomenda()">➕ Nova Encomenda</button>';
    html += '<button class="btn" onclick="carregarEncomendas()" style="background:#e8eaf6">⟳ Atualizar</button>';
    html += '</div>';

    // 📦 Encomendas Pendentes
    html += '<h3 style="margin:16px 0 8px">📦 Encomendas Pendentes</h3>';
    if (!pendentes.length) {
      if (q) html += '<p style="color:#888;margin:4px 0 12px">Nenhuma encomenda pendente com esse filtro.</p>';
      else html += '<p style="color:#888;margin:4px 0 12px">Nenhuma encomenda pendente.</p>';
    } else {
      html += '<table class="tbl"><thead><tr><th>#</th><th>Cliente</th><th>Data</th><th>Valor</th><th>Desc</th><th>Total</th><th>Itens</th><th>Ação</th></tr></thead><tbody>';
      for (const r of pendentes) {
        html += `<tr ondblclick="editarEncomenda(${r.id})" style="cursor:pointer" title="Duplo-clique para editar">
          <td>${r.id}</td>
          <td><strong>${esc(r.cliente)}</strong></td>
          <td>${r.data_pedido}</td>
          <td>R$ ${Number(r.valor_total||0).toFixed(2)}</td>
          <td>${r.desconto ? 'R$ '+Number(r.desconto).toFixed(2) : '-'}</td>
          <td><strong>R$ ${Number(r.valor_final||r.valor_total).toFixed(2)}</strong></td>
          <td>${r.qtd_itens}</td>
          <td>
            <button class="btn-sm" onclick="verEncomenda(${r.id})">👁️</button>
            <button class="btn-sm" onclick="editarEncomenda(${r.id})" style="background:#fff9c4">✏️</button>
            <button class="btn-sm" onclick="entregarEncomenda(${r.id})" style="background:#c8e6c9">✅</button>
          </td>
        </tr>`;
      }
      html += '</tbody></table>';
    }

    // 💰 Contas a Receber
    html += '<h3 style="margin:24px 0 8px">💰 Contas a Receber</h3>';
    if (!aReceber.length) {
      html += '<p style="color:#888;margin:4px 0 12px">Nenhuma conta a receber.</p>';
    } else {
      let totalGeral = 0;
      html += '<table class="tbl"><thead><tr><th>#</th><th>Cliente</th><th>Data</th><th>Valor</th><th>Pago</th><th style="color:#e65100">Saldo</th><th>Ação</th></tr></thead><tbody>';
      for (const r of aReceber) {
        totalGeral += r.saldo;
        const venc = (r.data_venc || r.data_entrega) && (r.data_venc || r.data_entrega) < new Date().toISOString().slice(0,10);
        html += `<tr ondblclick="editarEncomenda(${r.id})" style="cursor:pointer" title="Duplo-clique para editar">
          <td>${r.id}</td>
          <td><strong>${esc(r.cliente)}</strong></td>
          <td>${r.data_venc || r.data_entrega || r.data_pedido}</td>
          <td>R$ ${Number(r.valor_final||r.valor_total).toFixed(2)}</td>
          <td>R$ ${Number(r.total_pago||0).toFixed(2)}</td>
          <td style="color:${venc?'#c62828':'#e65100'};font-weight:bold">R$ ${Number(r.saldo).toFixed(2)}${venc?' 🔴':''}</td>
          <td>
            <button class="btn-sm" onclick="verEncomenda(${r.id})">👁️</button>
            <button class="btn-sm" onclick="registrarPagamento(${r.id})" style="background:#fff9c4">💰</button>
          </td>
        </tr>`;
      }
      html += '</tbody></table>';
      html += `<p style="margin-top:8px;font-size:1.1rem"><strong>Total a Receber: R$ ${totalGeral.toFixed(2)}</strong></p>`;
    }

    // Pagas (recolhível)
    if (pagas.length) {
      html += '<details style="margin-top:16px"><summary style="cursor:pointer;color:#888">✅ Pagas ('+pagas.length+')</summary>';
      html += '<table class="tbl" style="margin-top:8px"><thead><tr><th>#</th><th>Cliente</th><th>Valor</th></tr></thead><tbody>';
      for (const r of pagas) html += `<tr><td>${r.id}</td><td>${esc(r.cliente)}</td><td>R$ ${Number(r.valor_final).toFixed(2)}</td></tr>`;
      html += '</tbody></table></details>';
    }

    $('encomendas').innerHTML = html;
  } catch(e) {
    $('encomendas').innerHTML = '<p class="erro">Erro ao carregar encomendas</p>';
  }
}

async function registrarPagamento(id) {
  const v = prompt('Valor recebido (R$):');
  if (!v) return;
  const valor = parseFloat(v.replace(',','.'));
  if (isNaN(valor)||valor<=0) return alert('Valor inválido');
  try {
    const rows = await api('/api/encomendas');
    const enc = rows.find(r=>r.id===id);
    if (!enc||!enc.venda_id) return alert('Venda não encontrada');
    await api('/api/contas-receber/pagar', {venda_id: enc.venda_id, valor});
    carregarEncomendas();
    toast('✅ R$ '+valor.toFixed(2)+' recebido de '+enc.cliente);
  } catch(e) { alert('Erro: '+e.message); }
}

async function formNovaEncomenda() {
  // Preencher clientes sugeridos
  const clientes = await api('/api/encomendas/clientes').catch(() => []);
  const sugestoes = (clientes || []).map(c => `<option value="${esc(c.cliente)}">`).join('');
  abreModal(`
    <h3>📋 Nova Encomenda</h3>
    <div id="enc-form" oninput="_encDirty=true">
      <label>Cliente <input id="enc-cliente" list="enc-clientes" placeholder="Nome do cliente" style="width:260px"></label>
      <datalist id="enc-clientes">${sugestoes}</datalist>
      <label>Data entrega <input id="enc-entrega" type="date" value="${new Date(Date.now()+30*86400000).toISOString().slice(0,10)}"></label>
      <label>Desconto <input id="enc-desconto-pct" type="number" step="0.1" value="0" min="0" max="100" style="width:55px" oninput="const m=document.getElementById('modal-c');const s=parseFloat(m.querySelector('#enc-desconto')?.value)||0;m.querySelector('#enc-desconto').value=(s*parseFloat(this.value)/100).toFixed(2)">% = <input id="enc-desconto" type="number" step="0.01" value="0" min="0" style="width:80px" oninput="const m=document.getElementById('modal-c');const v=parseFloat(this.value)||0;const sub=Array.from(m.querySelectorAll('.enc-valor')).reduce((s,e)=>s+(parseFloat(e.value)||0),0);m.querySelector('#enc-desconto-pct').value=sub>0?(v/sub*100).toFixed(1):0"> R$</label>
      <label>Obs <input id="enc-obs" placeholder="opcional" style="width:300px"></label>
      <hr>
      <div id="enc-itens">
        <div class="enc-item" style="display:flex;gap:6px;margin-bottom:4px">
          <input placeholder="Item" class="enc-desc" style="flex:2">
          <input type="number" step="0.01" placeholder="Qtd/kg" class="enc-qtd" style="width:80px">
          <input type="number" step="0.01" placeholder="R$/kg" class="enc-preco" style="width:80px">
          <input type="number" step="0.01" placeholder="R$ total" class="enc-valor" style="width:90px">
        </div>
      </div>
      <button class="btn" onclick="addEncItem()">➕ Adicionar item</button>
      <hr>
      <button class="btn" onclick="salvarEncomenda()">💾 Salvar Encomenda</button>
    </div>
  `);
}

let encItemCount = 1;
function addEncItem() {
  encItemCount++;
  const div = document.createElement('div');
  div.className = 'enc-item';
  div.style.cssText = 'display:flex;gap:6px;margin-bottom:4px';
  div.innerHTML = `
    <input placeholder="Item" class="enc-desc" style="flex:2">
    <input type="number" step="0.01" placeholder="Qtd/kg" class="enc-qtd" style="width:80px">
    <input type="number" step="0.01" placeholder="R$/kg" class="enc-preco" style="width:80px">
    <input type="number" step="0.01" placeholder="R$ total" class="enc-valor" style="width:90px">
    <button class="btn-sm" onclick="this.parentElement.remove()">✕</button>`;
  const container = document.querySelector('#modal-c #enc-itens');
  if (container) container.appendChild(div);
}

async function salvarEncomenda() {
  const modal = document.getElementById('modal-c');
  const itens = [];
  modal.querySelectorAll('.enc-item').forEach(row => {
    const descEl = row.querySelector('.enc-desc');
    if (!descEl) return;
    const desc = descEl.value.trim();
    if (!desc) return;
    const qtd = parseFloat(row.querySelector('.enc-qtd')?.value) || null;
    const preco = parseFloat(row.querySelector('.enc-preco')?.value) || null;
    const valor = parseFloat(row.querySelector('.enc-valor')?.value) || null;
    itens.push({ descricao: desc, quantidade: qtd, preco_kg: preco, valor_total: valor });
  });
  if (!itens.length) return alert('Adicione pelo menos um item');
  const clienteEl = modal.querySelector('#enc-cliente');
  const entregaEl = modal.querySelector('#enc-entrega');
  const valorDescEl = modal.querySelector('#enc-desconto');
  const obsEl = modal.querySelector('#enc-obs');
  if (!clienteEl) return alert('Erro: campo cliente não encontrado');
  const desconto = parseFloat(valorDescEl?.value) || 0;
  const body = {
    cliente: clienteEl.value.trim(),
    data_entrega: entregaEl?.value || null,
    desconto,
    observacoes: obsEl?.value?.trim() || '',
    itens,
  };
  try {
    const r = await api('/api/encomendas', body);
    if (!r.ok) throw new Error(r.erro || 'Erro desconhecido');
    _encDirty = false; fechaModal();
    carregarEncomendas();
    toast('✅ Encomenda registrada!');
  } catch(e) {
    alert('Erro: ' + e.message);
  }
}

async function editarEncomenda(id) {
  const e = await api('/api/encomendas/'+id);
  if (!e || !e.encomenda) return alert('Não encontrada');
  const enc = e.encomenda;
  const itens = e.itens || [];
  const clientes = await api('/api/encomendas/clientes').catch(() => []);
  const sugestoes = (clientes || []).map(c => `<option value="${esc(c.cliente)}">`).join('');

  let itensHtml = '';
  for (const item of itens) {
    itensHtml += `<tr class="enc-item">
      <td><input class="enc-desc" value="${esc(item.descricao)}" placeholder="Item" style="width:100%"></td>
      <td><input type="number" step="0.01" class="enc-qtd" value="${item.quantidade||''}" placeholder="0" oninput="calcItem(this)" style="width:70px"></td>
      <td><input type="number" step="0.01" class="enc-preco" value="${item.preco_kg||''}" placeholder="0" oninput="calcItem(this)" style="width:70px"></td>
      <td><input type="number" step="0.01" class="enc-valor" value="${item.valor_total||''}" placeholder="0" oninput="recalcTotal()" style="width:80px"></td>
      <td><button class="btn-sm" onclick="this.closest('tr').remove();recalcTotal()" style="color:var(--red)">✕</button></td>
    </tr>`;
  }
  abreModal(`
    <style>
      .edit-enc { font-size:.85rem; }
      .edit-enc .header-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px 16px; margin-bottom:12px; }
      .edit-enc .header-grid label { display:block; font-size:.75rem; color:var(--muted); margin-bottom:2px; }
      .edit-enc .header-grid input { width:100%; padding:5px 8px; border-radius:6px; border:1px solid var(--border); background:var(--bg); color:var(--text); }
      .edit-enc .obs-row { margin-bottom:10px; }
      .edit-enc .obs-row input { width:100%; padding:5px 8px; border-radius:6px; border:1px solid var(--border); background:var(--bg); color:var(--text); }
      .edit-enc table.items { width:100%; border-collapse:collapse; }
      .edit-enc table.items th { font-size:.7rem; color:var(--muted); font-weight:400; text-align:left; padding:3px 4px; border-bottom:1px solid var(--border); }
      .edit-enc table.items td { padding:3px 4px; vertical-align:middle; }
      .edit-enc table.items input { padding:4px 6px; border-radius:4px; border:1px solid var(--border); background:var(--bg); color:var(--text); font-size:.8rem; }
      .edit-enc .item-actions { text-align:right; }
      .edit-enc .totals { margin-top:8px; padding-top:6px; border-top:1px solid var(--border); text-align:right; font-size:.85rem; }
      .edit-enc .totals .line { padding:2px 0; }
      .edit-enc .totals .final { font-size:1rem; font-weight:700; color:var(--accent); padding-top:4px; margin-top:4px; border-top:1px solid var(--border); }
      .edit-enc .btn-row { display:flex; gap:6px; justify-content:flex-end; margin-top:12px; }
    </style>
    <div class="edit-enc" oninput="_encDirty=true">
      <h3>✏️ Editar Encomenda #${enc.id}</h3>
      <div class="header-grid">
        <div><label>Cliente</label>
          <input id="enc-cliente" list="enc-clientes-${id}" value="${esc(enc.cliente)}">
          <datalist id="enc-clientes-${id}">${sugestoes}</datalist>
        </div>
        <div><label>Data entrega</label>
          <input id="enc-entrega" type="date" value="${enc.data_entrega||''}">
        </div>
      </div>
      <div class="obs-row"><label style="font-size:.75rem;color:var(--muted);margin-bottom:2px;display:block">Observações</label>
        <input id="enc-obs" value="${esc(enc.observacoes||'')}">
      </div>
      <table class="items">
        <thead><tr><th style="width:40%">Item</th><th style="width:60px">Qtd/kg</th><th style="width:60px">R$/kg</th><th style="width:70px">Total</th><th style="width:28px"></th></tr></thead>
        <tbody id="enc-itens">${itensHtml}</tbody>
      </table>
      <button class="btn" onclick="addEncItemMelhorado()" style="margin-top:4px">➕ Adicionar item</button>
      <div class="totals" id="enc-totals">
        <div class="line">Subtotal: <strong id="enc-subtotal">R$ 0,00</strong></div>
        <div class="line">Desconto: <input id="enc-desconto-pct" type="number" step="0.1" value="0" min="0" max="100" oninput="recalcFromPct()" style="width:50px;text-align:right;display:inline;padding:2px 4px;border-radius:4px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:.8rem"> % = <input id="enc-desconto" type="number" step="0.01" value="${enc.desconto||0}" min="0" oninput="recalcFromValor()" style="width:70px;text-align:right;display:inline;padding:2px 4px;border-radius:4px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:.8rem"> R$</div>
        <div class="final">Total: <span id="enc-final">R$ 0,00</span></div>
      </div>
      <div class="btn-row">
        <button class="btn" onclick="fechaModal()">Cancelar</button>
        <button class="btn btn-p" onclick="salvarEdicaoEncomenda(${id})">💾 Salvar</button>
      </div>
    </div>
  `);
  encItemCount = itens.length;
  recalcTotal();
}

// Auto-cálculo do valor do item: qtd × preco = valor
function calcItem(el) {
  const row = el.closest('.enc-item');
  if (!row) return;
  const qtd = parseFloat(row.querySelector('.enc-qtd')?.value) || 0;
  const preco = parseFloat(row.querySelector('.enc-preco')?.value) || 0;
  const valor = row.querySelector('.enc-valor');
  if (qtd && preco && valor) {
    valor.value = (qtd * preco).toFixed(2);
  }
  recalcTotal();
}

// Recalcula subtotal + final
function recalcTotal() {
  const modal = document.getElementById('modal-c');
  let subtotal = 0;
  modal.querySelectorAll('.enc-item').forEach(row => {
    subtotal += parseFloat(row.querySelector('.enc-valor')?.value) || 0;
  });
  const subEl = modal.querySelector('#enc-subtotal');
  if (subEl) subEl.textContent = 'R$ ' + subtotal.toFixed(2);
  // always apply from R$ value (source of truth)
  recalcFromValor();
}

function recalcFromPct() {
  const modal = document.getElementById('modal-c');
  let subtotal = parseFloat(modal.querySelector('#enc-subtotal')?.textContent?.replace('R$ ','').replace(',','.')) || 0;
  const pctEl = modal.querySelector('#enc-desconto-pct');
  const valorEl = modal.querySelector('#enc-desconto');
  const finEl = modal.querySelector('#enc-final');
  const pct = parseFloat(pctEl?.value) || 0;
  const desc = Math.round(subtotal * pct) / 100;
  if (valorEl) valorEl.value = desc.toFixed(2);
  const total = subtotal - desc;
  if (finEl) finEl.textContent = 'R$ ' + Math.max(0, total).toFixed(2);
}

function recalcFromValor() {
  const modal = document.getElementById('modal-c');
  let subtotal = parseFloat(modal.querySelector('#enc-subtotal')?.textContent?.replace('R$ ','').replace(',','.')) || 0;
  const pctEl = modal.querySelector('#enc-desconto-pct');
  const valorEl = modal.querySelector('#enc-desconto');
  const finEl = modal.querySelector('#enc-final');
  const desc = parseFloat(valorEl?.value) || 0;
  const pct = subtotal > 0 ? Math.round(desc / subtotal * 1000) / 10 : 0;
  if (pctEl) pctEl.value = pct.toFixed(1);
  const total = subtotal - desc;
  if (finEl) finEl.textContent = 'R$ ' + Math.max(0, total).toFixed(2);
}

function addEncItemMelhorado() {
  encItemCount++;
  const tbody = document.querySelector('#modal-c #enc-itens');
  if (!tbody) return;
  const tr = document.createElement('tr');
  tr.className = 'enc-item';
  tr.innerHTML = `
    <td><input class="enc-desc" placeholder="Item" style="width:100%"></td>
    <td><input type="number" step="0.01" class="enc-qtd" placeholder="0" oninput="calcItem(this)" style="width:70px"></td>
    <td><input type="number" step="0.01" class="enc-preco" placeholder="0" oninput="calcItem(this)" style="width:70px"></td>
    <td><input type="number" step="0.01" class="enc-valor" placeholder="0" oninput="recalcTotal()" style="width:80px"></td>
    <td><button class="btn-sm" onclick="this.closest('tr').remove();recalcTotal()" style="color:var(--red)">✕</button></td>
  `;
  tbody.appendChild(tr);
}

async function salvarEdicaoEncomenda(id) {
  const modal = document.getElementById('modal-c');
  const itens = [];
  modal.querySelectorAll('.enc-item').forEach(row => {
    const descEl = row.querySelector('.enc-desc');
    if (!descEl) return;
    const desc = descEl.value.trim();
    if (!desc) return;
    const qtd = parseFloat(row.querySelector('.enc-qtd')?.value) || null;
    const preco = parseFloat(row.querySelector('.enc-preco')?.value) || null;
    const valor = parseFloat(row.querySelector('.enc-valor')?.value) || null;
    itens.push({ descricao: desc, quantidade: qtd, preco_kg: preco, valor_total: valor });
  });
  if (!itens.length) return alert('Adicione pelo menos um item');
  const clienteEl = modal.querySelector('#enc-cliente');
  const entregaEl = modal.querySelector('#enc-entrega');
  const valorDescEl = modal.querySelector('#enc-desconto');
  const obsEl = modal.querySelector('#enc-obs');
  if (!clienteEl) return alert('Erro: campo cliente não encontrado');
  const desconto = parseFloat(valorDescEl?.value) || 0;
  const body = {
    cliente: clienteEl.value.trim(),
    data_entrega: entregaEl?.value || null,
    desconto,
    observacoes: obsEl?.value?.trim() || '',
    itens,
  };
  try {
    const r = await put('/api/encomendas/'+id, body);
    if (!r.ok) throw new Error(r.erro || 'Erro desconhecido');
    _encDirty = false; fechaModal();
    carregarEncomendas();
    toast('✅ Encomenda #' + id + ' atualizada!');
  } catch(e) {
    alert('Erro ao salvar: ' + e.message);
  }
}

async function verEncomenda(id) {
  const e = await api('/api/encomendas/'+id);
  if (!e) return alert('Não encontrada');
  const enc = e.encomenda;
  const itens = e.itens || [];
  let html = `<h3>📋 Encomenda #${enc.id}</h3>
    <p><strong>Cliente:</strong> ${esc(enc.cliente)}</p>
    <p><strong>Data:</strong> ${enc.data_pedido} | <strong>Entrega:</strong> ${enc.data_entrega || '-'}</p>
    <p><strong>Valor:</strong> R$ ${Number(enc.valor_total).toFixed(2)} | <strong>Desconto:</strong> ${enc.desconto ? 'R$ '+Number(enc.desconto).toFixed(2) : '-'} | <strong>Total:</strong> R$ ${Number(enc.valor_total - (enc.desconto||0)).toFixed(2)}</p>
    <p><strong>Status:</strong> ${enc.status} | <strong>Obs:</strong> ${enc.observacoes || '-'}</p>
    <table class="tbl"><thead><tr><th>Item</th><th>Qtd</th><th>R$/kg</th><th>Total</th></tr></thead><tbody>`;
  for (const item of itens) {
    html += `<tr><td>${esc(item.descricao)}</td><td>${item.quantidade || '-'}</td><td>${item.preco_kg ? 'R$ '+Number(item.preco_kg).toFixed(2) : '-'}</td><td>R$ ${Number(item.valor_total).toFixed(2)}</td></tr>`;
  }
  html += '</tbody></table>';
  if (enc.status === 'pendente') {
    html += `<br><button class="btn" onclick="entregarEncomenda(${enc.id});fecharModal()">✅ Entregar</button> `;
    html += `<button class="btn" style="background:#e57373" onclick="cancelarEncomenda(${enc.id});fecharModal()">✕ Cancelar</button>`;
  }
  abreModal(html);
}

async function entregarEncomenda(id) {
  if (!confirm('Confirmar entrega desta encomenda?')) return;
  try {
    const r = await api('/api/encomendas/'+id+'/entregar', {});
    carregarEncomendas();
    toast('✅ Encomenda #' + id + ' entregue' + (r.venda_id ? ' — Venda #'+r.venda_id+' criada' : ''));
  } catch(e) { alert('Erro: ' + e.message); }
}

async function cancelarEncomenda(id) {
  if (!confirm('Cancelar esta encomenda?')) return;
  try {
    await api('/api/encomendas/'+id+'/cancelar', {});
    carregarEncomendas();
    toast('Encomenda #' + id + ' cancelada');
  } catch(e) { alert('Erro: ' + e.message); }
}

_tabs['animais'] = safeLoad(carregarAnimais);

function formAnimal(id) {
  if (!id) {
    abreModal(`
      <h3>Novo animal</h3>
      <div class="form-grid">
        <div><label>Nome</label><input id="a-nome" value=""></div>
        <div><label>Espécie</label><select id="a-especie" onchange="ajustaPreco()"><option>porco</option><option>galinha</option><option>pato</option><option>marreco</option></select></div>
        <div><label>Quantidade</label><input id="a-qtd" type="number" value="1" min="1"></div>
        <div><label>Peso médio (kg)</label><input id="a-peso" type="number" value="1" step=".1"></div>
        <div><label>Preço venda</label><input id="a-preco" type="number" value="" step=".01" placeholder="auto"></div>
        <div><label>Tipo preço</label><select id="a-tpreco"><option value="kg">R$/kg</option><option value="un">R$/un</option></select></div>
        <div class="full"><label>Dono</label><select id="a-dono"><option value="julio">Julio</option><option value="luiz">Luiz</option></select></div>
        <div class="full"><label>Observações</label><input id="a-obs" value=""></div>
      </div>
      <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarAnimal()">Salvar</button></div>
    `);
  } else {
    api('/api/animais/'+id).then(a => {
      abreModal(`
        <h3>Editar ${a.nome}</h3>
        <div class="form-grid">
          <div><label>Nome</label><input id="a-nome" value="${a.nome}"></div>
          <div><label>Espécie</label><select id="a-especie" onchange="ajustaPreco()"><option${a.especie=='porco'?' selected':''}>porco</option><option${a.especie=='galinha'?' selected':''}>galinha</option><option${a.especie=='pato'?' selected':''}>pato</option><option${a.especie=='marreco'?' selected':''}>marreco</option></select></div>
          <div><label>Quantidade</label><input id="a-qtd" type="number" value="${a.quantidade}" min="1"></div>
          <div><label>Peso médio (kg)</label><input id="a-peso" type="number" value="${a.peso_medio_kg}" step=".1"></div>
          <div><label>Preço venda</label><input id="a-preco" type="number" value="${a.preco_venda||''}" step=".01" placeholder="auto"></div>
          <div><label>Tipo preço</label><select id="a-tpreco"><option value="kg"${a.preco_tipo=='kg'?' selected':''}>R$/kg</option><option value="un"${a.preco_tipo=='un'?' selected':''}>R$/un</option></select></div>
          <div class="full"><label>Dono</label><select id="a-dono"><option value="julio"${a.dono=='julio'?' selected':''}>Julio</option><option value="luiz"${a.dono=='luiz'?' selected':''}>Luiz</option></select></div>
          <div class="full"><label>Observações</label><input id="a-obs" value="${a.observacoes||''}"></div>
        </div>
        <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarAnimal(${id})">Salvar</button></div>
      `);
    });
  }
}

async function salvarAnimal(id) {
  const data = {
    nome: $('a-nome').value, especie: $('a-especie').value,
    quantidade: parseInt($('a-qtd').value), peso_medio_kg: parseFloat($('a-peso').value),
    observacoes: $('a-obs').value, dono: $('a-dono').value,
    preco_venda: $('a-preco').value ? parseFloat($('a-preco').value) : null,
    preco_tipo: $('a-tpreco').value,
  };
  if (id) { await put('/api/animais/'+id, data); toast('Animal atualizado'); }
  else { await api('/api/animais', data); toast('Animal criado'); }
  fechaModal(); carregarAnimais();
}

function ajustaPreco() {
  const esp = $('a-especie').value;
  $('a-tpreco').value = esp==='porco' ? 'kg' : 'un';
}

async function delAnimal(id, nome) {
  if (!confirm('Desativar '+nome+'?')) return;
  await del('/api/animais/'+id);
  toast('Animal desativado'); carregarAnimais();
}

function formMovimento(id, nome) {
  const hoje = new Date().toISOString().slice(0,10);
  abreModal(`
    <h3>📉 Vender / Abater — ${nome}</h3>
    <form id="movForm" onsubmit="salvarMovimento(event)">
      <input type="hidden" name="animal_id" value="${id}">
      <label>Tipo</label>
      <select name="tipo" onchange="document.getElementById('peso-fields').style.display=(this.value==='abate'||this.value==='venda')?'block':'none'" style="width:100%;padding:8px;border-radius:6px;border:1px solid var(--border)">
        <option value="venda">💰 Venda</option>
        <option value="abate">🔪 Abate</option>
        <option value="morte_natural">⚰️ Morte natural</option>
        <option value="morte_acidental">💥 Morte acidental</option>
        <option value="fuga">🏃 Fuga</option>
        <option value="doacao">🎁 Doação</option>
        <option value="consumo_proprio">🍖 Consumo próprio</option>
        <option value="nascimento">🐣 Nascimento</option>
        <option value="compra">📦 Compra</option>
        <option value="ganho">🤝 Ganho</option>
      </select>
      <label>Quantidade</label>
      <input type="number" name="quantidade" min="1" required style="width:100%">
      <label>Data</label>
      <input type="date" name="data" value="${hoje}" style="width:100%">
      <div id="peso-fields" style="display:none">
        <label>Peso limpo / carcaça (kg)</label>
        <input type="number" step="0.1" name="peso_limpo" placeholder="kg" style="width:100%">
        <label>Valor total (R$)</label>
        <input type="number" step="0.01" name="valor_total" placeholder="R$" style="width:100%">
      </div>
      <label>Observações</label>
      <input type="text" name="observacoes" placeholder="motivo, destino, etc" style="width:100%">
      <div style="margin-top:12px;display:flex;gap:8px">
        <button type="submit" class="btn btn-p" style="flex:1">Salvar</button>
        <button type="button" class="btn" onclick="fechaModal()">Cancelar</button>
      </div>
    </form>
  `);
  setTimeout(function() {
    var sel = document.querySelector('select[name="tipo"]');
    if (sel && sel.onchange) sel.onchange();
  }, 50);
}
async function salvarMovimento(ev) {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  const obj = {};
  fd.forEach((v,k)=>obj[k]=v);
  obj.quantidade = parseInt(obj.quantidade);
  obj.valor_total = obj.valor_total ? parseFloat(obj.valor_total) : null;
  if (obj.peso_limpo) {
    const pl = parseFloat(obj.peso_limpo);
    obj.observacoes = (obj.observacoes ? obj.observacoes + ' - ' : '') + 'peso limpo: ' + pl + 'kg' + (obj.valor_total ? ', R$ ' + Number(obj.valor_total).toFixed(2) : '');
    delete obj.peso_limpo;
  }
  const r = await api('/api/animais/movimento', 'POST', obj);
  fechaModal();
  toast(`Movimento registrado. Novo estoque: ${r.nova_quantidade}`);
  carregarAnimais();
}
async function toggleHistorico(id) {
  const rows = await api('/api/animais/movimentos/'+id);
  if (!rows || !rows.length) { toast('Nenhum movimento registrado'); return; }
  let html = '<div style="min-width:400px"><h3>📋 Histórico de movimentações</h3><table style="width:100%;font-size:.9rem"><tr><th>Data</th><th>Tipo</th><th>Qtd</th><th>Valor</th><th>Obs</th></tr>';
  const tipoLabel = {'venda':'💰 Venda','abate':'🔪 Abate','morte_natural':'⚰️ Morte natural','morte_acidental':'💥 Morte acidental','fuga':'🏃 Fuga','doacao':'🎁 Doação','consumo_proprio':'🍖 Consumo próprio','nascimento':'🐣 Nascimento','compra':'📦 Compra','ganho':'🤝 Ganho','entrada':'📥 Entrada','ajuste':'🔧 Ajuste'};
  for (const m of rows) {
    html += `<tr><td>${m.data}</td><td>${tipoLabel[m.tipo]||m.tipo}</td><td>${m.quantidade}</td><td>${m.valor_total?'R$ '+Number(m.valor_total).toFixed(2):'-'}</td><td style="color:var(--muted);font-size:.85rem">${m.observacoes||''}</td></tr>`;
  }
  html += '</table></div>';
  abreModal(html);
}

// ── INSUMOS ──
async function carregarInsumos() {
  const [rows, hist, ativs] = await Promise.all([
    api('/api/insumos'),
    api('/api/estoque-historico').catch(() => null),
    api('/api/atividades').catch(() => [])
  ]);
  let html = '<div class="bar"><span style="flex:1"></span><button class="btn btn-p" onclick="formInsumo()">+ Insumo</button></div>';
  if (hist && hist.series.length > 0) {
    html += '<div class="chart-wrap"><canvas id="estoqueChart"></canvas></div>';
  }
  $('insumos').innerHTML = html + tabela(rows.filter(r=>r.ativo), [
    {label:'Nome', fn:r=>r.nome},
    {label:'Estoque', fn:r=>{
      const cl = r.estoque_kg < r.estoque_min ? 'verm' : 'verde';
      return `<b class="${cl}">${r.estoque_kg}</b> ${r.unidade}`;
    }},
    {label:'Mínimo', fn:r=>r.estoque_min+' '+r.unidade},
    {label:'Custo médio', fn:r=>'R$ '+Number(r.custo_medio).toFixed(2)+'/kg'},
    {label:'Valor estoque', fn:r=>'R$ '+Number((r.estoque_kg||0)*(r.custo_medio||0)).toLocaleString('pt-BR',{minimumFractionDigits:2})},
    {label:'', fn:(r,i)=>`<span class="actions"><span onclick="verHistoricoInsumo(${r.id},'${r.nome}')" title="Histórico">📋</span><span onclick="formConsumoIns(${r.id})" title="Consumir">📤</span><span onclick="formAjuste(${r.id})" title="Ajustar estoque">⚖️</span><span onclick="formInsumo(${r.id})" title="Editar">✏️</span><span onclick="delInsumo(${r.id},'${r.nome}')" title="Excluir">🗑️</span></span>`, cls:'acoes-cell'},
  ], 'insumos');
  if (hist && hist.series.length > 0) renderEstoqueChart(hist);
  // Log de movimentações recentes (apenas insumos, sem animais)
  const insAtivs = ativs.filter(a => a.tipo !== 'animal');
  if (insAtivs.length) {
    const el = document.getElementById('insumos');
    el.insertAdjacentHTML('beforeend', '<h3 style="margin-top:16px">📋 Movimentações recentes</h3><div style="background:var(--card);border:1px solid var(--border);border-radius:6px;padding:8px 12px;max-height:300px;overflow-y:auto;font-size:.82rem">' +
      insAtivs.map(a => `<div style="padding:3px 0;border-bottom:1px solid var(--border)"><b style="color:${a.tipo==='entrada'?'var(--green)':a.tipo==='saida'?'var(--red)':'var(--accent)'}">${a.tipo==='entrada'?'+':a.tipo==='saida'?'-':'~'}</b> ${a.data} — ${esc(a.desc)}</div>`).join('') +
      '</div>');
  }
}
_tabs['insumos'] = safeLoad(carregarInsumos);

async function verHistoricoInsumo(id, nome) {
  const hist = await api('/api/insumos/' + id + '/historico').catch(() => []);
  let html = `<h3>📋 Histórico: ${esc(nome)}</h3>`;
  if (!hist.length) { html += '<p style="color:var(--muted)">Nenhuma movimentação registrada.</p>'; }
  else {
    html += '<div style="max-height:500px;overflow-y:auto;font-size:.82rem"><table class="tbl"><thead><tr><th>Data</th><th>Tipo</th><th>Qtd (kg)</th><th>Valor</th><th>Fornecedor</th><th>Obs</th></tr></thead><tbody>';
    for (const m of hist) {
      const tipo = m.tipo === 'entrada' ? '🟢 Entrada' : m.tipo === 'saida' ? '🔴 Saída' : '🟡 Ajuste';
      html += `<tr><td>${m.data}</td><td>${tipo}</td><td style="color:${m.tipo==='entrada'?'var(--green)':'var(--red)'}">${m.tipo==='entrada'?'+':''}${Math.abs(m.quantidade_kg)}</td><td>${m.valor_total ? 'R$ '+Number(m.valor_total).toFixed(2) : '-'}</td><td>${esc(m.fornecedor||'-')}</td><td>${esc(m.observacoes||'-')}</td></tr>`;
    }
    html += '</tbody></table></div>';
  }
  abreModal(html);
}

let _estoqueChart = null;
function renderEstoqueChart(hist) {
  if (_estoqueChart) _estoqueChart.destroy();
  const c = document.getElementById('estoqueChart');
  if (!c) return;
  const cores = ['#e74c3c','#3498db','#2ecc71','#f39c12','#9b59b6','#1abc9c','#e67e22','#34495e','#1abc9c','#e91e63'];
  const ds = hist.insumos.map((ins, i) => ({
    label: ins.nome,
    data: hist.series.map(s => s.estoque[ins.id] || 0),
    fill: true,
    tension: 0.3,
    backgroundColor: cores[i % cores.length] + '40',
    borderColor: cores[i % cores.length],
    borderWidth: 1,
    pointRadius: 0,
    yAxisID: 'y',
  }));
  ds.push({
    label: 'Preço médio (R$/kg)',
    data: hist.series.map(s => s.preco_medio),
    fill: false,
    tension: 0.3,
    borderColor: '#fff',
    borderWidth: 2,
    borderDash: [5, 5],
    pointRadius: 1,
    yAxisID: 'y1',
  });
  _estoqueChart = new Chart(c, {
    type: 'line',
    data: { labels: hist.series.map(s => s.data.slice(5)), datasets: ds },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        y: { stacked: false, title: { display: true, text: 'kg' }, ticks: { font: {size:10} } },
        y1: { position: 'right', title: { display: true, text: 'R$/kg' }, grid: { drawOnChartArea: false }, ticks: { font: {size:10} } },
        x: { ticks: { font: {size:10}, maxTicksLimit: 20 } }
      },
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, padding: 8, font: {size:10} } },
        tooltip: { callbacks: { label: ctx => ctx.dataset.yAxisID === 'y1' ? 'R$ ' + ctx.parsed.y : ctx.parsed.y + ' kg' } }
      }
    }
  });
}

function formInsumo(id) {
  if (!id) {
    abreModal(`
      <h3>Novo insumo</h3>
      <div class="form-grid">
        <div><label>Nome</label><input id="i-nome" value=""></div>
        <div><label>Unidade</label><input id="i-unid" value="kg"></div>
        <div><label>Estoque (kg)</label><input id="i-est" type="number" value="0" step=".1"></div>
        <div><label>Estoque mínimo</label><input id="i-min" type="number" value="0" step=".1"></div>
        <div class="full"><label>Custo médio (R$/kg)</label><input id="i-custo" type="number" value="0" step=".01"></div>
        <div><label>kg/saca padrão</label><input id="i-saca" type="number" value="60" step="1"></div>
      </div>
      <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarInsumo()">Salvar</button></div>
    `);
  } else {
    api('/api/insumos').then(rows => {
      const r = rows.find(x=>x.id==id);
      abreModal(`
        <h3>Editar ${r.nome}</h3>
        <div class="form-grid">
          <div><label>Nome</label><input id="i-nome" value="${r.nome}"></div>
          <div><label>Unidade</label><input id="i-unid" value="${r.unidade}"></div>
          <div><label>Estoque (kg)</label><input id="i-est" type="number" value="${r.estoque_kg}" step=".1"></div>
          <div><label>Estoque mínimo</label><input id="i-min" type="number" value="${r.estoque_min}" step=".1"></div>
          <div class="full"><label>Custo médio (R$/kg)</label><input id="i-custo" type="number" value="${r.custo_medio}" step=".01"></div>
          <div><label>kg/saca padrão</label><input id="i-saca" type="number" value="${r.saca_padrao||60}" step="1"></div>
        </div>
        <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarInsumo(${id})">Salvar</button></div>
      `);
    });
  }
}

async function salvarInsumo(id) {
  const data = {
    nome: $('i-nome').value, estoque_kg: parseFloat($('i-est').value),
    estoque_min: parseFloat($('i-min').value), custo_medio: parseFloat($('i-custo').value),
    saca_padrao: parseFloat($('i-saca').value) || 60,
  };
  if (id) { await put('/api/insumos/'+id, data); toast('Insumo atualizado'); }
  else { /* criação simplificada via INSERT direto no SQL pra usar unidade */ }
  fechaModal(); carregarInsumos();
}

async function delInsumo(id, nome) {
  if (!confirm('Desativar '+nome+'?')) return;
  await del('/api/insumos/'+id);
  toast('Insumo desativado'); carregarInsumos();
}

// ── COMPRAS ──
let _subCompra = 'compras-feed';
function mudaSubCompra(tab) {
  _subCompra = tab;
  localStorage.setItem('gs_subtab_compras', tab);
  document.querySelectorAll('#compras .tg-btn').forEach(b => {
    b.classList.toggle('ativo', b.dataset.subtab === tab);
  });
  $('compras-feed').style.display = tab === 'compras-feed' ? '' : 'none';
  $('compras-precos').style.display = tab === 'compras-precos' ? '' : 'none';
  if (tab === 'compras-precos') carregarPrecos();
}

async function carregarCompras() {
  $('compras').innerHTML = `
    <div style="display:flex;gap:4px;margin-bottom:8px">
      <button class="tg-btn ativo" data-subtab="compras-feed" onclick="mudaSubCompra('compras-feed')">📦 Compras</button>
      <button class="tg-btn" data-subtab="compras-precos" onclick="mudaSubCompra('compras-precos')">📈 Preços</button>
    </div>
    <div id="compras-feed"></div>
    <div id="compras-precos" style="display:none"></div>`;
  carregarComprasFeed();
}

async function carregarComprasFeed() {
  const rows = await api('/api/insumos');
  const ativos = rows.filter(r=>r.ativo);
  const precos = await api('/api/precos');
  // Agrupa por data
  const grupos = {};
  for (const r of precos) {
    if (!grupos[r.data]) grupos[r.data] = [];
    grupos[r.data].push(r);
  }
  const datas = Object.keys(grupos).sort().reverse();
  let html = '<div class="bar"><span style="flex:1"></span><button class="btn btn-p" onclick="formCompra()">+ Compra</button></div>';
  if (!datas.length) {
    html += '<p class="sub">Nenhuma compra registrada.</p>';
  } else {
    let totalGeral = 0;
    for (const dt of datas) {
      const items = grupos[dt];
      const subTotal = items.reduce((s, r) => s + r.preco_kg * r.quantidade_kg, 0);
      totalGeral += subTotal;
      html += `<div style="margin-top:8px;overflow-x:auto"><table class="tbl-compras"><colgroup><col style="max-width:220px"><col style="width:72px"><col style="width:48px"><col style="width:70px"><col style="width:60px"><col style="width:48px"><col style="width:70px"><col style="width:60px"><col><col style="width:60px"></colgroup><thead><tr>
        <th colspan="10" style="background:var(--card);color:var(--accent);font-size:.85rem">📅 ${dt}</th>
      </tr><tr style="font-size:.72rem;color:var(--muted)">
        <th>Insumo</th><th>Preço/saca</th><th>kg/saca</th><th>Preço/kg</th><th>Qtd</th><th>Sacas</th><th>Total</th><th>Fornec.</th><th>Obs</th><th></th>
      </tr></thead><tbody>`;
      for (const r of items) {
        const obs = r.observacoes || '';
        const obsShort = obs.length > 40 ? obs.slice(0,40)+'...' : obs;
        html += `<tr data-id="${r.id}">
          <td>${r.insumo_nome}</td>
          <td>R$ ${Number(r.preco_saca || r.preco_kg * (r.saca_kg||60)).toFixed(2)}</td>
          <td>${r.saca_kg||60}</td>
          <td>R$ ${r.preco_kg.toFixed(2)}</td>
          <td>${r.quantidade_kg}</td>
          <td>${(()=>{const sk=r.saca_kg||60;return (r.quantidade_kg/sk).toFixed(1)})()}</td>
          <td><b>R$ ${(r.preco_kg * r.quantidade_kg).toFixed(2)}</b></td>
          <td>${r.fornecedor||'-'}</td>
          <td ${obs ? `title="${obs}"` : ''} style="font-size:.78rem;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:default">${obsShort||'-'}</td>
          <td class="acoes-cell" style="white-space:nowrap">
            <button class="btn-sm" onclick="editCompra(${r.id})" title="Editar">✏️</button>
            <button class="btn-sm" onclick="delCompra(${r.id},'${r.insumo_nome}')" title="Excluir">🗑️</button>
          </td>
        </tr>`;
      }
      html += `<tr style="background:var(--card)"><td colspan="8" style="text-align:right;font-weight:600">Subtotal</td>
        <td colspan="2"><b style="color:var(--green)">R$ ${subTotal.toFixed(2)}</b></td></tr>`;
      html += '</tbody></table></div>';
    }
    html += `<div style="text-align:right;margin-top:6px;padding:8px 12px;background:var(--card);border:1px solid var(--border);border-radius:8px">
      <b>Total geral compras: R$ ${totalGeral.toFixed(2)}</b></div>`;
  }
  $('compras-feed').innerHTML = html;
}
_tabs['compras'] = safeLoad(carregarCompras);

function formCompra() {
  Promise.all([api('/api/insumos'), api('/api/precos')]).then(([insumos, precos]) => {
    const ativos = insumos.filter(r => r.ativo);
    // último preço por insumo
    const ult = {};
    for (const p of precos) {
      if (!ult[p.insumo_id] || p.data > ult[p.insumo_id].data) ult[p.insumo_id] = p;
    }
    const hoje = new Date().toISOString().slice(0,10);
    let html = `<h3>Nova compra</h3>
      <div class="form-grid" style="grid-template-columns:1fr 1fr">
        <div><label>Data</label><input id="c-data" type="date" value="${hoje}"></div>
        <div><label>Fornecedor</label><input id="c-forn" value=""></div>
        <div class="full"><label>Observações (pagamento, etc)</label><input id="c-obs" value=""></div>
      </div>
      <div style="margin-top:8px;overflow-x:auto"><table class="tbl-compra">
      <thead><tr>
        <th style="width:32px">☑</th><th>Insumo</th>
        <th style="width:88px">Preço/saca</th><th style="width:58px">kg/saca</th>
        <th style="width:78px">Preço/kg</th><th style="width:72px">Qtd (kg)</th><th style="width:78px">Total</th>
      </tr></thead><tbody>`;
    for (const ins of ativos) {
      const u = ult[ins.id];
      const ps = u ? u.preco_saca.toFixed(2) : '';
      const sk = ins.saca_padrao || 60;
      const pk = ps ? (parseFloat(ps)/sk).toFixed(2) : '0.0000';
      const i = ins.id;
      html += `<tr>
        <td style="text-align:center"><input type="checkbox" class="c-chk" data-id="${i}"></td>
        <td>${ins.nome}</td>
        <td><input type="number" class="c-psaca" data-id="${i}" value="${ps}" step="0.01" style="width:78px" oninput="recalcCR(${i})"></td>
        <td><input type="number" class="c-sk" data-id="${i}" value="${sk}" step="1" style="width:48px" oninput="recalcCR(${i})"></td>
        <td class="c-pk" data-id="${i}" style="color:#94a3b8;font-style:italic">R$ ${pk}</td>
        <td><input type="number" class="c-qtd" data-id="${i}" value="" step="0.1" style="width:62px" oninput="recalcCR(${i})"></td>
        <td class="c-total" data-id="${i}" style="color:#94a3b8;font-style:italic">R$ 0.00</td>
      </tr>`;
    }
    html += `</tbody></table></div>
      <div class="btns" style="margin-top:10px">
        <button class="btn" onclick="fechaModal()">Cancelar</button>
        <button class="btn btn-p" onclick="salvarCompra()">Registrar</button>
      </div>`;
    abreModal(html);
  });
}

function recalcCR(id) {
  const ps = parseFloat(document.querySelector(`.c-psaca[data-id="${id}"]`).value) || 0;
  const sk = parseFloat(document.querySelector(`.c-sk[data-id="${id}"]`).value) || 60;
  const qtd = parseFloat(document.querySelector(`.c-qtd[data-id="${id}"]`).value) || 0;
  const pk = sk > 0 ? ps / sk : 0;
  document.querySelector(`.c-pk[data-id="${id}"]`).textContent = 'R$ ' + pk.toFixed(2);
  document.querySelector(`.c-total[data-id="${id}"]`).textContent = 'R$ ' + (pk * qtd).toFixed(2);
}

async function salvarCompra() {
  const data = $('c-data').value;
  const forn = $('c-forn').value;
  const checks = document.querySelectorAll('.c-chk:checked');
  let count = 0;
  for (const chk of checks) {
    const id = parseInt(chk.dataset.id);
    const qtd = parseFloat(document.querySelector(`.c-qtd[data-id="${id}"]`).value) || 0;
    const ps = parseFloat(document.querySelector(`.c-psaca[data-id="${id}"]`).value) || 0;
    const sk = parseFloat(document.querySelector(`.c-sk[data-id="${id}"]`).value) || 60;
    if (qtd <= 0 || ps <= 0) continue;
    await api('/api/compras', {insumo_id: id, quantidade_kg: qtd, preco_saca: ps, saca_kg: sk, data: data, fornecedor: forn, observacoes: $('c-obs').value});
    count++;
  }
  if (count) {
    toast(count + ' compra(s) registrada(s)');
    fechaModal();
    carregarCompras();
    carregarInsumos();
  } else {
    toast('Marque ao menos um insumo com quantidade e preço', 'erro');
  }
}

async function editCompra(id) {
  const precos = await api('/api/precos');
  const r = precos.find(p => p.id === id);
  if (!r) return toast('Registro não encontrado', 'erro');
  const ativos = await api('/api/insumos').then(x => x.filter(i=>i.ativo));
  const opts = ativos.map(i => `<option value="${i.id}"${i.id===r.insumo_id?' selected':''}>${i.nome}</option>`).join('');
  abreModal(`
    <h3>Editar compra #${id}</h3>
    <div class="form-grid">
      <div class="full"><label>Insumo</label><select id="e-insumo">${opts}</select></div>
      <div><label>Preço/saca (R$)</label><input id="e-psaca" type="number" value="${r.preco_saca?r.preco_saca.toFixed(2):''}" step=".01"></div>
      <div><label>kg/saca</label><input id="e-saca" type="number" value="${r.saca_kg||60}" step="1"></div>
      <div><label>Quantidade (kg)</label><input id="e-qtd" type="number" value="${r.quantidade_kg}" step=".1"></div>
      <div><label>Data</label><input id="e-data" type="date" value="${r.data}"></div>
      <div class="full"><label>Fornecedor</label><input id="e-forn" value="${r.fornecedor||''}"></div>
      <div class="full"><label>Observações</label><input id="e-obs" value="${(r.observacoes||'').replace(/"/g,'&quot;')}"></div>
    </div>
    <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarEditCompra(${id})">Salvar</button></div>
  `);
}

async function salvarEditCompra(id) {
  const body = {
    quantidade_kg: parseFloat($('e-qtd').value),
    preco_saca: parseFloat($('e-psaca').value),
    saca_kg: parseFloat($('e-saca').value),
    data: $('e-data').value,
    fornecedor: $('e-forn').value,
    observacoes: $('e-obs').value,
  };
  const r = await api('/api/precos/'+id, 'PUT', body);
  if (r.ok) { toast('Compra atualizada'); fechaModal(); carregarCompras(); carregarInsumos(); }
  else toast(r.erro, 'erro');
}

async function delCompra(id, nome) {
  if (!confirm('Excluir compra de '+nome+'?')) return;
  const r = await del('/api/precos/'+id);
  if (r.ok) { toast('Compra excluída'); carregarCompras(); carregarInsumos(); }
  else toast(r.erro, 'erro');
}

// ── CONSUMO ──
async function carregarConsumo() {
  const rows = await api('/api/insumos');
  const ativos = rows.filter(r=>r.ativo);
  $('consumo').innerHTML = '<div class="bar"><span style="flex:1"></span><button class="btn btn-p" onclick="formConsumo()">+ Consumo</button></div>' +
    '<h2>Últimos movimentos</h2>' + tabela(await api('/api/movimentos'), [
      {label:'Data', fn:r=>r.data},
      {label:'Insumo', fn:r=>r.insumo_nome},
      {label:'Qtd', fn:r=>r.quantidade_kg+' kg'},
      {label:'Tipo', fn:r=>r.tipo},
      {label:'Obs', fn:r=>r.observacoes||'-'},
      {label:'', fn:(r,i)=>`<span class="actions"><span onclick="editConsumo(${r.id})" title="Editar">✏️</span><span onclick="delConsumo(${r.id},'${r.insumo_nome}')" title="Excluir">🗑️</span></span>`, cls:'acoes-cell'},
    ], 'consumo');
}
// carregarConsumo removido da navegação — mantido como função auxiliar

function formConsumo() {
  api('/api/insumos').then(rows => {
    const opts = rows.filter(r=>r.ativo && r.estoque_kg>0).map(r=>`<option value="${r.id}">${r.nome} (${r.estoque_kg} kg)</option>`).join('');
    if (!opts) return toast('Nenhum insumo com estoque disponível', 'erro');
    abreModal(`
      <h3>Registrar consumo</h3>
      <div class="form-grid">
        <div class="full"><label>Insumo</label><select id="k-insumo">${opts}</select></div>
        <div><label>Quantidade (kg)</label><input id="k-qtd" type="number" value="1" step=".1" min="0.1"></div>
        <div><label>Data</label><input id="k-data" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
        <div class="full"><label>Observação</label><input id="k-obs" value="consumo manual"></div>
      </div>
      <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarConsumo()">Registrar</button></div>
    `);
  });
}

async function salvarConsumo() {
  const r = await api('/api/consumo', {
    insumo_id: parseInt($('k-insumo').value),
    quantidade_kg: parseFloat($('k-qtd').value),
    data: $('k-data').value,
    observacao: $('k-obs').value,
  });
  if (r.ok) { toast('Consumo registrado'); fechaModal(); carregarInsumos(); }
  else toast(r.erro, 'erro');
}

async function editConsumo(id) {
  const rows = await api('/api/movimentos');
  const r = rows.find(x => x.id === id);
  if (!r) return toast('Registro não encontrado', 'erro');
  const insumos = await api('/api/insumos').then(x => x.filter(i=>i.ativo));
  const opts = insumos.map(i => `<option value="${i.id}"${i.id===r.insumo_id?' selected':''}>${i.nome} (${i.estoque_kg} kg)</option>`).join('');
  abreModal(`
    <h3>Editar consumo #${id}</h3>
    <div class="form-grid">
      <div class="full"><label>Insumo</label><select id="ke-insumo">${opts}</select></div>
      <div><label>Quantidade (kg)</label><input id="ke-qtd" type="number" value="${Math.abs(r.quantidade_kg)}" step=".1" min="0.1"></div>
      <div><label>Data</label><input id="ke-data" type="date" value="${r.data}"></div>
      <div class="full"><label>Observação</label><input id="ke-obs" value="${(r.observacoes||'').replace(/"/g,'&quot;')}"></div>
    </div>
    <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarEditConsumo(${id})">Salvar</button></div>
  `);
}

async function salvarEditConsumo(id) {
  const body = {
    quantidade_kg: parseFloat($('ke-qtd').value),
    data: $('ke-data').value,
    observacoes: $('ke-obs').value,
  };
  const r = await put('/api/consumo/'+id, body);
  if (r.ok) { toast('Consumo atualizado'); fechaModal(); carregarInsumos(); }
  else toast(r.erro, 'erro');
}

async function delConsumo(id, nome) {
  if (!confirm('Excluir consumo de '+nome+'?')) return;
  const r = await del('/api/consumo/'+id);
  if (r.ok) { toast('Consumo excluído'); carregarInsumos(); }
  else toast(r.erro, 'erro');
}

// ── ATALHOS DO ESTOQUE ──
function formConsumoIns(id) {
  api('/api/insumos').then(rows => {
    const ins = rows.find(r => r.id === id);
    if (!ins || ins.estoque_kg <= 0) return toast('Insumo sem estoque disponível', 'erro');
    abreModal(`
      <h3>Consumir: ${ins.nome}</h3>
      <p class="sub">Estoque atual: ${ins.estoque_kg} kg</p>
      <div class="form-grid">
        <div class="full"><label>Insumo (fixo)</label><input value="${ins.nome}" disabled style="opacity:.6"></div>
        <div><label>Quantidade (kg)</label><input id="k-qtd" type="number" value="1" step=".1" min="0.1"></div>
        <div><label>Data</label><input id="k-data" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
        <div class="full"><label>Observação</label><input id="k-obs" value="consumo manual"></div>
      </div>
      <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarConsumoIns(${id})">Registrar</button></div>
    `);
  });
}

async function salvarConsumoIns(id) {
  const r = await api('/api/consumo', {
    insumo_id: id,
    quantidade_kg: parseFloat($('k-qtd').value),
    data: $('k-data').value,
    observacao: $('k-obs').value,
  });
  if (r.ok) { toast('Consumo registrado'); fechaModal(); carregarInsumos(); }
  else toast(r.erro, 'erro');
}

function formAjuste(id) {
  api('/api/insumos').then(rows => {
    const ins = rows.find(r => r.id === id);
    const hoje = new Date().toISOString().slice(0,10);
    abreModal(`
      <h3>Ajustar estoque: ${ins.nome}</h3>
      <p class="sub">Estoque atual: <b>${ins.estoque_kg} kg</b></p>
      <div class="form-grid">
        <div><label>Diferença (kg)</label><input id="a-qtd" type="number" value="0" step=".1">
          <span style="font-size:.7rem;color:var(--muted)">Positivo = entrada, negativo = saída</span></div>
        <div><label>Data</label><input id="a-data" type="date" value="${hoje}"></div>
        <div class="full"><label>Motivo</label><input id="a-obs" placeholder="ex: quebra, sobra, erro de contagem"></div>
      </div>
      <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarAjuste(${id})">Aplicar ajuste</button></div>
    `);
  });
}

async function salvarAjuste(id) {
  const qtd = parseFloat($('a-qtd').value);
  if (qtd === 0) return toast('Diferença deve ser diferente de zero', 'erro');
  const r = await api('/api/ajuste', {
    insumo_id: id,
    quantidade_kg: qtd,
    data: $('a-data').value,
    observacao: $('a-obs').value,
  });
  if (r.ok) { toast(`Estoque ajustado em ${qtd} kg`); fechaModal(); carregarInsumos(); }
  else toast(r.erro, 'erro');
}

// ── PRODUÇÃO DE RAÇÃO ──
async function carregarProducao() {
  const formulas = await api('/api/formulas');
  const insumos = await api('/api/insumos');
  const producoes = await api('/api/producao');
  let html = '<div class="bar"><span style="flex:1"></span><button class="btn btn-p" onclick="formProducao()">Produzir ração</button></div>' +
    (formulas.length ? formulas.map(f => {
      return `<div class="reembolso-box">
        <h3>${f.nome}
          <span style="float:right">
            <span class="actions"><span onclick="editFormula(${f.id})" title="Editar">✏️</span><span onclick="delFormula(${f.id},'${f.nome.replace(/'/g,"\\'")}')" title="Excluir">🗑️</span></span>
          </span>
        </h3>
        <div class="linha">${f.descricao} · rende ${f.rendimento_kg} kg</div>
      </div>`;
    }).join('') : '<p class="sub">Nenhuma fórmula cadastrada.</p>');
  // Histórico de produções
  if (producoes && producoes.length) {
    html += '<h2>Histórico de produções</h2>' +
    tabela(producoes, [
      {label:'Data', fn:r=>r.data},
      {label:'Fórmula', fn:r=>r.formula_nome},
      {label:'Ingredientes', fn:r=>{
        if (!r.itens || !r.itens.length) return '-';
        const lotes = r.lotes || 1;
        return r.itens.map(i => `${i.insumo_nome}: ${(i.quantidade_kg * lotes).toFixed(1)}kg`).join('<br>');
      }},
      {label:'Qtd (kg)', fn:r=>r.quantidade_kg+' kg'},
      {label:'Lotes', fn:r=>r.lotes},
      {label:'', fn:(r,i)=>`<span class="actions"><span onclick="delProducao(${r.id},'${r.formula_nome}')" title="Excluir">🗑️</span></span>`, cls:'acoes-cell'},
    ], 'producao');
  } else {
    html += '<p class="sub" style="margin-top:12px">Nenhuma produção registrada.</p>';
  }
  $('producao').innerHTML = html;
}
_tabs['producao'] = safeLoad(carregarProducao);

function formProducao() {
  api('/api/formulas').then(rows => {
    const opts = rows.map(r=>`<option value="${r.id}">${r.nome} (${r.rendimento_kg}kg/lote)</option>`).join('');
    if (!opts) return toast('Nenhuma fórmula cadastrada', 'erro');
    const hoje = new Date().toISOString().slice(0,10);
    abreModal(`
      <h3>Produzir ração</h3>
      <p class="sub">Debita os insumos da fórmula do estoque.</p>
      <div class="form-grid">
        <div class="full"><label>Fórmula</label><select id="p-formula">${opts}</select></div>
        <div><label>Lotes</label><input id="p-lotes" type="number" value="1" min="1"></div>
        <div><label>Data</label><input id="p-data" type="date" value="${hoje}"></div>
      </div>
      <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarProducao()">Produzir</button></div>
    `);
  });
}

async function salvarProducao() {
  const r = await api('/api/produzir-racao', {
    formula_id: parseInt($('p-formula').value),
    lotes: parseInt($('p-lotes').value),
    data: $('p-data').value,
  });
  if (r.ok) { toast(r.racao_kg+' kg de ração produzidos'); fechaModal(); carregarProducao(); carregarInsumos(); }
  else toast(r.erro, 'erro');
}

async function editFormula(id) {
  const insumos = await api('/api/insumos').then(x => x.filter(r=>r.ativo));
  const dados = await api('/api/formulas/'+id);
  const f = dados.formula;
  const itens = dados.itens;
  const checks = insumos.map(r => {
    const selecionado = itens.some(i => i.insumo_id === r.id);
    const qtd = itens.find(i => i.insumo_id === r.id);
    return `<label style="display:flex;gap:6px;align-items:center;margin:4px 0">
      <input type="checkbox" class="fi-cb" value="${r.id}" data-nome="${r.nome}"${selecionado?' checked':''}> ${r.nome}
      <input type="number" class="fi-qtd" style="width:70px;margin-left:auto" value="${qtd?qtd.quantidade_kg:''}" placeholder="kg" step=".1" min="0">
    </label>`;
  }).join('');
  const insOpts = '<option value="">(nenhum)</option>' + insumos.map(r => `<option value="${r.id}"${r.id===f.produto_insumo_id?' selected':''}>${r.nome}</option>`).join('');
  abreModal(`
    <h3>Editar fórmula: ${f.nome}</h3>
    <div class="form-grid">
      <div class="full"><label>Nome</label><input id="f-nome" value="${f.nome}"></div>
      <div class="full"><label>Descrição</label><input id="f-desc" value="${(f.descricao||'').replace(/"/g,'&quot;')}"></div>
      <div class="full"><label>Rendimento (kg/lote)</label><input id="f-rend" type="number" value="${f.rendimento_kg}" step=".1"></div>
      <div class="full"><label>Produto gerado (insumo de estoque)</label><select id="f-produto">${insOpts}</select></div>
      <div class="full"><h3 style="margin-top:8px">Ingredientes</h3>${checks}</div>
    </div>
    <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarEditFormula(${id})">Salvar</button></div>
  `);
}

async function salvarEditFormula(id) {
  const cbs = document.querySelectorAll('.fi-cb:checked');
  const itens = Array.from(cbs).map(cb => {
    const qtd = parseFloat(cb.parentElement.querySelector('.fi-qtd').value) || 0;
    return {insumo_id: parseInt(cb.value), quantidade_kg: qtd};
  }).filter(i => i.quantidade_kg > 0);
  if (!itens.length) return toast('Selecione ao menos um ingrediente', 'erro');
  const pid = $('f-produto').value;
  const r = await put('/api/formulas/'+id, {
    nome: $('f-nome').value,
    descricao: $('f-desc').value,
    rendimento_kg: parseFloat($('f-rend').value),
    produto_insumo_id: pid ? parseInt(pid) : null,
    itens: itens,
  });
  if (r.ok) { toast('Fórmula atualizada'); fechaModal(); carregarProducao(); }
  else toast(r.erro, 'erro');
}

async function delFormula(id, nome) {
  if (!confirm('Excluir fórmula "'+nome+'"?')) return;
  const r = await del('/api/formulas/'+id);
  if (r.ok) { toast('Fórmula excluída'); carregarProducao(); }
  else toast(r.erro, 'erro');
}

async function delProducao(id, nome) {
  if (!confirm('Excluir produção de '+nome+'?')) return;
  const r = await del('/api/producao/'+id);
  if (r.ok) { toast('Produção excluída'); carregarProducao(); carregarInsumos(); }
  else toast(r.erro, 'erro');
}

// ── PREÇOS ──
let precosChart = null;
let pendentes = {};

function __latest(rows, date, field) {
  let v = null;
  for (const r of rows) { if (r.data <= date) v = r[field]; else break; }
  return v;
}

function stripVal(v) {
  if (v == null) return '';
  return String(v).replace(/^R\$\s*/, '').replace(/\s*kg$/, '').trim();
}

async function carregarPrecos() {
  pendentes = {};
  const rows = await api('/api/precos');

  // Group by insumo, sort asc
  const grupos = {};
  for (const r of rows) {
    if (!grupos[r.insumo_id]) grupos[r.insumo_id] = { nome: r.insumo_nome, rows: [] };
    grupos[r.insumo_id].rows.push(r);
  }
  for (const g of Object.values(grupos)) g.rows.sort((a,b)=>a.data>b.data?1:-1);

  // Build chart data (shared between line and stacked views)
  const allDates = [...new Set(rows.map(r=>r.data))].sort();
  const datasets = [];
  const paleta = ['#f59e0b','#10b981','#3b82f6','#ef4444','#8b5cf6','#ec4899'];
  let ci = 0, fubaRows=null, fareloRows=null, nucleoRows=null;

  for (const [id, g] of Object.entries(grupos)) {
    const color = paleta[ci++ % paleta.length];
    const data = allDates.map(d => __latest(g.rows, d, 'preco_kg'));
    datasets.push({label:g.nome, data, borderColor:color, backgroundColor:color+'33', fill:false, tension:0.2, spanGaps:true});
    if (g.nome === 'fubazao') fubaRows = g.rows;
    else if (g.nome === 'farelo_soja') fareloRows = g.rows;
    else if (g.nome === 'nucleo_crescimento') nucleoRows = g.rows;
  }

  // Ration price line (80-20-5)
  if (fubaRows && fareloRows && nucleoRows) {
    const ration = allDates.map(d => {
      const f=__latest(fubaRows,d,'preco_kg'), fa=__latest(fareloRows,d,'preco_kg'), n=__latest(nucleoRows,d,'preco_kg');
      if (f==null||fa==null||n==null) return null;
      return (0.80*f + 0.20*fa + 0.05*n)/1.05;
    });
    datasets.push({label:'Ração 80-20-5', data:ration, borderColor:'#fff', borderWidth:3, borderDash:[5,3], fill:false, tension:0.2, spanGaps:true});
  }

  // Store for toggle
  window._precosDates = allDates;
  window._precosLineDS = datasets;
  window._fubaRows = fubaRows;
  window._fareloRows = fareloRows;
  window._nucleoRows = nucleoRows;

  // HTML: toggle + chart + grouped tables
  let html = '<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">'
    + '<span class="sub" style="font-size:.78rem">Visualizar:</span>'
    + '<label class="tg-btn"><input type="radio" name="cm" value="line" onclick="renderChart(\'line\')" checked> 📈 Linhas</label>'
    + '<label class="tg-btn"><input type="radio" name="cm" value="sankey" onclick="renderChart(\'sankey\')"> Composição (80-20-5)</label></div>';
  html += '<div style="background:#1a1a20;border-radius:8px;padding:12px;margin-bottom:12px">'
    + '<canvas id="chart-precos" width="800" height="280"></canvas></div>';

  for (const [id, g] of Object.entries(grupos)) {
    html += `<h4 style="margin:12px 0 2px;font-size:.85rem;color:#f59e0b">${g.nome}</h4>`;
    html += tabela(g.rows, [
      {label:'Data', field:'data', editable:true, fn:(r,i)=>r.data},
      {label:'Preço/saca', field:'preco_saca', editable:true, fn:(r,i)=>'R$ '+Number(r.preco_saca||r.preco_kg*(r.saca_kg||60)).toFixed(2)},
      {label:'kg/saca', field:'saca_kg', editable:true, fn:(r,i)=>r.saca_kg||60},
      {label:'Preço/kg', cls:'calc', fn:(r,i)=>{const sk=r.saca_kg||60;const ps=r.preco_saca||r.preco_kg*sk;return sk>0?'R$ '+(ps/sk).toFixed(2):'R$ 0';}},
      {label:'Fornecedor', field:'fornecedor', editable:true, fn:(r,i)=>r.fornecedor||'-'},
    ], 'precos');
  }
  html += '<div id="save-bar" style="display:none"><button class="btn btn-p" onclick="salvarPrecos()">💾 Salvar alterações</button><span class="sub" id="save-count"></span></div>';
  $('compras-precos').innerHTML = html;

  // Build & render initial chart
  renderChart('line');

  // Inline editing
  document.getElementById('compras-precos').querySelectorAll('[data-editable]').forEach(td => {
    td.addEventListener('dblclick', function() {
      if (this.querySelector('input')) return;
      const field = this.dataset.field, val = stripVal(this.textContent);
      const inp = document.createElement('input');
      inp.className = 'edt-inline';
      if (field==='data') { inp.type='date'; inp.value=val; }
      else if (['preco_saca','saca_kg'].includes(field)) { inp.type='number'; inp.step=field==='saca_kg'?'1':'0.01'; inp.min='0'; inp.value=val; }
      else { inp.type='text'; inp.value=val; }
      inp.dataset.orig = val;
      inp.addEventListener('blur', ()=>finalizaEdicao(this));
      inp.addEventListener('keydown', e=>{
        if(e.key==='Enter'){e.preventDefault();inp.blur();}
        if(e.key==='Escape'){e.preventDefault();inp.value=inp.dataset.orig;inp.blur();}
      });
      this.textContent='';this.appendChild(inp);inp.focus();inp.select();
    });
  });
}
// _tabs['precos'] removido — agora é sub-aba de Compras

function finalizaEdicao(td) {
  const inp = td.querySelector('input');
  if (!inp) return;
  const novo = inp.value.trim(), orig = inp.dataset.orig;
  td.textContent = novo||'-';
  if (novo===orig) return;
  const id = td.closest('tr').dataset.id, field = td.dataset.field;
  if (!pendentes[id]) pendentes[id]={};
  pendentes[id][field]=novo;
  mostraSaveBar();
  atualizaPrecoKg(td.closest('tr'));
}

function atualizaPrecoKg(tr) {
  const tds = tr.querySelectorAll('td'), id=tr.dataset.id, p=pendentes[id]||{};
  const ps=parseFloat(p.preco_saca??stripVal(tds[1].textContent))||0;
  const sk=parseFloat(p.saca_kg??tds[2].textContent)||60;
  tds[3].textContent=sk>0?'R$ '+(ps/sk).toFixed(2):'R$ 0';
}

function mostraSaveBar() {
  const bar=document.getElementById('save-bar'), n=Object.keys(pendentes).length;
  bar.style.display=n?'':'none';
  document.getElementById('save-count').textContent=n+' linha(s) alterada(s)';
}

async function salvarPrecos() {
  const btn=document.querySelector('#save-bar .btn');
  btn.disabled=true;btn.textContent='Salvando...';
  try {
    for(const[id,campos]of Object.entries(pendentes)){
      const body={};
      for(const[k,v]of Object.entries(campos))body[k]=k==='preco_kg'?parseFloat(v)||0:v;
      await api('/api/precos/'+id,'PUT',body);
    }
    pendentes={};mostraSaveBar();
    await carregarPrecos();carregarInsumos();
  }catch(e){alert('Erro ao salvar: '+e.message);}
  finally{btn.disabled=false;btn.textContent='💾 Salvar alterações';}
}

function renderChart(mode) {
  if (mode === 'sankey') { renderSankey(); return; }
  if (precosChart) { precosChart.destroy(); precosChart = null; }
  const canvas = document.getElementById('chart-precos');
  if (canvas) canvas.style.display = '';
  const svg = document.getElementById('sankey-precos');
  if (svg) { svg.style.display = 'none'; }
  const ctx = document.getElementById('chart-precos')?.getContext('2d');
  if (!ctx || !window._precosDates?.length) return;
  precosChart = new Chart(ctx, {
    type:'line',
    data:{labels:window._precosDates, datasets:window._precosLineDS},
    options:{responsive:true, maintainAspectRatio:false,
      plugins:{legend:{labels:{color:'#ccc',font:{size:10}}}},
      scales:{x:{ticks:{color:'#888',font:{size:10}},grid:{color:'#333'}},
              y:{title:{display:true,text:'R$/kg',color:'#888'},ticks:{color:'#888',font:{size:10}},grid:{color:'#333'}}}
    }
  });
}

function renderSankey() {
  if (precosChart) { precosChart.destroy(); precosChart = null; }
  const canvas = document.getElementById('chart-precos');
  if (canvas) canvas.style.display = '';
  const svg = document.getElementById('sankey-precos');
  if (svg) svg.style.display = 'none';

  const dates = window._precosDates;
  const fubaR = window._fubaRows, fareloR = window._fareloRows, nucleoR = window._nucleoRows;
  if (!dates?.length) return;

  // Ingredient config
  const ings = [];
  if (fubaR) ings.push({key:'fubazao', label:'Fubazao', color:'#f59e0b', pct:.80});
  if (fareloR) ings.push({key:'farelo_soja', label:'Farelo Soja', color:'#10b981', pct:.20});
  if (nucleoR) ings.push({key:'nucleo_crescimento', label:'Nucleo', color:'#3b82f6', pct:.05});
  if (!ings.length) return;

  function lp(rows, m) { return rows ? __latest(rows, m + '-28', 'preco_kg') : null; }

  // Data prep: stack contributions by date
  const ds = ings.map(ing => {
    const data = dates.map(d => {
      const pk = lp(ing.key === 'fubazao' ? fubaR : ing.key === 'farelo_soja' ? fareloR : nucleoR, d);
      return pk != null ? +(pk * ing.pct / 1.05).toFixed(2) : null;
    });
    return { label: ing.label, data, borderColor: ing.color, backgroundColor: ing.color + '99', fill: true, tension: .15, spanGaps: true, pointRadius: 0 };
  });

  // Add total formula price line
  const totalData = dates.map((d, i) => {
    let sum = 0;
    for (const ing of ings) {
      const pk = lp(ing.key === 'fubazao' ? fubaR : ing.key === 'farelo_soja' ? fareloR : nucleoR, d);
      if (pk != null) sum += pk * ing.pct / 1.05;
    }
    return sum > 0 ? +sum.toFixed(2) : null;
  });
  ds.push({ label: 'Total', data: totalData, borderColor: '#fff', backgroundColor: 'transparent', borderWidth: 2, borderDash: [4, 3], fill: false, tension: .15, spanGaps: true, pointRadius: 0 });

  const ctx = canvas?.getContext('2d');
  if (!ctx) return;

  precosChart = new Chart(ctx, {
    type: 'line',
    data: { labels: dates, datasets: ds },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { ticks: { color: '#888', font: {size:10} }, grid: { color: '#333' } },
        y: { stacked: true, title: { display: true, text: 'R$/kg', color: '#888' }, ticks: { color: '#888', font: {size:10} }, grid: { color: '#333' } }
      },
      plugins: {
        legend: { position: 'bottom', labels: { color: '#ccc', font: {size:10}, boxWidth: 12, padding: 8 } },
        tooltip: { mode: 'index', intersect: false, callbacks: { label: ctx => ctx.parsed.y != null ? ctx.dataset.label + ': R$ ' + ctx.parsed.y.toFixed(2) : '' } }
      }
    }
  });
}

// ── FÓRMULAS ──
async function carregarFormulas() {
  const formulas = await api('/api/formulas');
  const insumos = await api('/api/insumos').then(r => r.filter(x=>x.ativo));
  let html = '<div class="bar"><span style="flex:1"></span><button class="btn btn-p" onclick="formFormula()">+ Fórmula</button></div>';
  for (const f of formulas) {
    const itens = await api('/api/formulas/'+f.id).then(r => r.itens);
    html += `<div class="reembolso-box">
      <h3>${f.nome}
        <span style="float:right">
          <span class="actions"><span onclick="editFormula(${f.id})" title="Editar">✏️</span><span onclick="delFormula(${f.id},'${f.nome.replace(/'/g,"\\'")}')" title="Excluir">🗑️</span></span>
        </span>
      </h3>
      <div class="linha">${f.descricao}</div>
      <div class="linha">Rendimento: ${f.rendimento_kg} kg/lote</div>
      <div class="linha" style="margin-top:4px"><b>Ingredientes:</b></div>
      ${itens.map(i => `<div class="linha" style="padding-left:12px">• ${i.quantidade_kg} kg ${i.insumo_nome}</div>`).join('')}
    </div>`;
  }
  if (!formulas.length) html += '<p class="sub">Nenhuma fórmula cadastrada.</p>';
  $('formulas').innerHTML = html;
}
_tabs['formulas'] = safeLoad(carregarFormulas);

function formFormula() {
  api('/api/insumos').then(rows => {
    const ativos = rows.filter(r=>r.ativo);
    const checks = ativos.map(r => `<label style="display:flex;gap:6px;align-items:center;margin:4px 0">
      <input type="checkbox" class="fi-cb" value="${r.id}" data-nome="${r.nome}"> ${r.nome}
      <input type="number" class="fi-qtd" style="width:70px;margin-left:auto" placeholder="kg" step=".1" min="0">
    </label>`).join('');
    const insOpts = '<option value="">(nenhum)</option>' + ativos.map(r => `<option value="${r.id}">${r.nome}</option>`).join('');
    abreModal(`
      <h3>Nova fórmula</h3>
      <div class="form-grid">
        <div class="full"><label>Nome</label><input id="f-nome" value=""></div>
        <div class="full"><label>Descrição</label><input id="f-desc" value=""></div>
        <div class="full"><label>Rendimento (kg/lote)</label><input id="f-rend" type="number" value="100" step=".1"></div>
        <div class="full"><label>Produto gerado (insumo de estoque)</label><select id="f-produto">${insOpts}</select></div>
        <div class="full"><h3 style="margin-top:8px">Ingredientes</h3>${checks}</div>
      </div>
      <div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarFormula()">Salvar</button></div>
    `);
  });
}

async function salvarFormula() {
  const cbs = document.querySelectorAll('.fi-cb:checked');
  const itens = Array.from(cbs).map(cb => {
    const qtd = parseFloat(cb.parentElement.querySelector('.fi-qtd').value) || 0;
    return {insumo_id: parseInt(cb.value), quantidade_kg: qtd};
  }).filter(i => i.quantidade_kg > 0);
  if (!itens.length) return toast('Selecione ao menos um ingrediente', 'erro');
  const pid = $('f-produto').value;
  const r = await api('/api/formulas', {
    nome: $('f-nome').value,
    descricao: $('f-desc').value,
    rendimento_kg: parseFloat($('f-rend').value),
    produto_insumo_id: pid ? parseInt(pid) : null,
    itens: itens,
  });
  if (r.ok) { toast('Fórmula criada'); fechaModal(); carregarFormulas(); }
  else toast(r.erro, 'erro');
}

// ── LUIZ ──
async function carregarLuiz() {
  const [r, lotes] = await Promise.all([
    api('/api/reembolso'),
    api('/api/lotes/luiz').catch(() => [])
  ]);
  const l = r.luiz; const j = r.julio;

  // Tabela de lotes
  let lotesHtml = '';
  for (const lt of lotes) {
    const ck = r.custo_racao_kg;
    const cDia = lt.consumo_dia_kg * ck;
    lotesHtml += '<tr data-id="' + lt.id + '"><td>' + (lt.nome || ('Lote #' + lt.id)) + '</td>' +
      '<td>' + lt.data_entrada + '</td>' +
      '<td>' + (lt.data_nascimento || '-') + '</td>' +
      '<td>' + lt.quantidade + '</td>' +
      '<td>' + lt.peso_medio_kg + ' kg</td>' +
      '<td>' + (lt.fase || '-') + '</td>' +
      '<td>' + lt.consumo_dia_kg.toFixed(2) + ' kg</td>' +
      '<td>R$ ' + cDia.toFixed(2) + '</td>' +
      '<td class="acoes-cell">' +
        '<span onclick="formPesoLuiz(' + lt.id + ',' + lt.quantidade + ',' + lt.peso_medio_kg + ',\'' + (lt.nome || 'Lote ' + lt.id) + '\')" title="Atualizar peso">📏</span> ' +
        '<span onclick="verHistoricoLuiz(' + lt.id + ')" title="Historico">📋</span>' +
      '</td></tr>';
  }

  // Cards existentes
  let det = '';
  for (const [fase, itens] of l.itens) {
    for (const i of itens) {
      det += '<div class="linha">' + i.qtd + 'x ' + i.fase + ': ' + i.total + ' kg/dia</div>';
      if (i.racao > 0) {
        det += '<div class="linha" style="padding-left:16px">Racao: ' + i.racao + ' kg x R$ ' + r.custo_racao_kg + '/kg = R$ ' + (i.racao * r.custo_racao_kg).toFixed(2) + '</div>';
      }
      if (i.quirera > 0) {
        det += '<div class="linha" style="padding-left:16px">Quirera: ' + i.quirera + ' kg x R$ ' + r.custo_quirera_kg + '/kg = R$ ' + (i.quirera * r.custo_quirera_kg).toFixed(2) + '</div>';
      }
    }
  }

  $('luiz').innerHTML =
    '<div class="cards">' +
      '<div class="card"><div class="val ama">' + l.total + ' <span style="font-size:.8rem">kg/dia</span></div><div class="lbl">consumo Luiz</div></div>' +
      '<div class="card"><div class="val verde">R$ ' + r.custo_luiz_30 + '</div><div class="lbl">reembolso (30d)</div></div>' +
      '<div class="card"><div class="val">R$ ' + r.custo_luiz_31 + '</div><div class="lbl">reembolso (31d)</div></div>' +
      '<div class="card"><div class="val">R$ ' + r.custo_luiz_dia + '</div><div class="lbl">custo/dia</div></div>' +
    '</div>' +

    '<div class="reembolso-box">' +
      '<h3> Lotes do Luiz <button class="btn btn-p" style="font-size:.8rem;padding:2px 8px;margin-left:8px" onclick="formNovoLote()">+ Novo lote</button></h3>' +
      '<div style="overflow-x:auto"><table style="width:100%;font-size:.85rem"><tr style="background:var(--card)">' +
        '<th>Lote</th><th>Entrada</th><th>Nascimento</th><th>Qtd</th><th>Peso</th><th>Fase</th><th>Consumo/dia</th><th>Custo/dia</th><th></th>' +
      '</tr>' + (lotesHtml || '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:12px">Nenhum lote cadastrado.</td></tr>') + '</table></div>' +
    '</div>' +

    '<div class="reembolso-box">' +
      '<h3> Animais (por fase)</h3>' + det +
    '</div>' +
    '<div class="reembolso-box">' +
      '<h3> Resumo financeiro</h3>' +
      '<div class="linha">Racao: ' + l.racao + ' kg/dia x R$ ' + r.custo_racao_kg + '/kg = R$ ' + (l.racao * r.custo_racao_kg).toFixed(2) + '/dia</div>' +
      '<div class="linha">Quirera: ' + l.quirera + ' kg/dia x R$ ' + r.custo_quirera_kg + '/kg = R$ ' + (l.quirera * r.custo_quirera_kg).toFixed(2) + '/dia</div>' +
      '<div class="linha total">Total/dia: R$ ' + r.custo_luiz_dia + '</div>' +
      '<div class="linha total">Total/mes: R$ ' + r.custo_luiz_30 + ' (30d) | R$ ' + r.custo_luiz_31 + ' (31d)</div>' +
    '</div>' +
    '<div class="reembolso-box">' +
      '<h3> Comparativo</h3>' +
      '<div class="linha">Julio: ' + j.total + ' kg/dia (' + (100 - r.pct_luiz).toFixed(0) + '%)</div>' +
      '<div class="linha">Luiz:  ' + l.total + ' kg/dia (' + r.pct_luiz + '%)</div>' +
      '<div class="linha total">Total: ' + r.geral.total + ' kg/dia</div>' +
    '</div>';
  carregarGraficoPesoLuiz();
}
_tabs['financeiro'] = safeLoad(carregarFinanceiro);
_tabs['chacara'] = safeLoad(carregarChacara);

// ── ALERTAS ──
let _alertas = [];
async function carregarAlertas() {
  _alertas = await api('/api/alertas').catch(() => []);
  const nav = document.getElementById('nav');
  let badge = document.getElementById('alert-badge');
  if (!badge) {
    badge = document.createElement('span'); badge.id = 'alert-badge';
    badge.style.cssText = 'margin-left:auto;font-size:.75rem;cursor:pointer';
    badge.onclick = abreModalAlertas;
    nav.appendChild(badge);
  }
  if (_alertas.length) {
    const urgentes = _alertas.filter(a => a.tipo === 'estoque_baixo' || a.tipo === 'enc_vencida').length;
    badge.innerHTML = `<span style="background:#f85149;color:#fff;border-radius:10px;padding:2px 8px;font-weight:600">${urgentes} urgente(s)</span>`;
    badge.title = 'Clique para ver todos os alertas';
  } else { badge.innerHTML = '<span style="color:var(--green);font-size:.75rem">✅ Tudo em dia</span>'; badge.title = ''; }
}

async function abreModalAlertas() {
  // Busca também encomendas pendentes e contas a receber
  const encs = await api('/api/encomendas').catch(() => []);
  const pendentes = encs.filter(e => e.status === 'pendente');
  const aReceber = encs.filter(e => e.status === 'entregue' && e.saldo > 0);

  let html = '<div style="min-width:420px;max-width:600px"><h3>🔔 Central de Alertas</h3>';

  if (_alertas.length) {
    html += '<div style="margin:12px 0">';
    for (const a of _alertas) {
      const icon = a.tipo === 'estoque_baixo' ? '⚠️' : a.tipo === 'enc_vencida' ? '🔴' : '🟡';
      html += `<div style="background:var(--card);border:1px solid var(--border);border-radius:6px;padding:6px 10px;margin:4px 0;font-size:.85rem">${icon} ${a.msg}</div>`;
    }
    html += '</div>';
  }

  if (pendentes.length) {
    html += '<h4 style="margin-top:12px;color:var(--yellow)">📦 Encomendas Pendentes</h4>';
    for (const e of pendentes) {
      html += `<div style="background:var(--card);border:1px solid var(--border);border-radius:6px;padding:6px 10px;margin:4px 0;font-size:.82rem">
        <b>#${e.id} ${esc(e.cliente)}</b> — R$ ${Number(e.valor_final||e.valor_total).toFixed(2)}
        ${e.data_entrega ? ' | 🗓 '+e.data_entrega : ''}
        <span style="float:right"><button class="btn-sm" onclick="fechaModal();document.querySelector('.nav a[data-tab=encomendas]').click()">📋 Ver</button></span>
      </div>`;
    }
  }

  if (aReceber.length) {
    let total = aReceber.reduce((s,e) => s + e.saldo, 0);
    html += `<h4 style="margin-top:12px;color:var(--orange)">💰 Contas a Receber: R$ ${total.toFixed(2)}</h4>`;
    for (const e of aReceber) {
      html += `<div style="background:var(--card);border:1px solid var(--border);border-radius:6px;padding:6px 10px;margin:4px 0;font-size:.82rem">
        <b>#${e.id} ${esc(e.cliente)}</b> — R$ ${e.saldo.toFixed(2)}
        <span style="float:right"><button class="btn-sm" style="background:#fff9c4" onclick="fechaModal();document.querySelector('.nav a[data-tab=encomendas]').click()">💰 Cobrar</button></span>
      </div>`;
    }
  }

  if (!_alertas.length && !pendentes.length && !aReceber.length) {
    html += '<p style="color:var(--green);text-align:center;padding:20px">✅ Nada pendente. Tudo em dia!</p>';
  }

  html += '</div>';
  abreModal(html);
}

// ── FINANCEIRO ──
async function carregarFinanceiro() {
  const d = await api('/api/financeiro/mensal');
  // Build month map
  const meses = new Set();
  for (const r of (d.vendas||[])) meses.add(r.mes);
  for (const r of (d.pagamentos||[])) meses.add(r.mes);
  for (const r of (d.despesas||[])) meses.add(r.mes);
  const sorted = [...meses].sort();
  let html = '<h2>💰 Resumo Financeiro Mensal</h2><p class="sub">Vendas = faturamento bruto | Recebido = dinheiro que entrou | Saldo = Recebido − Despesas</p><div class="tbl-wrap"><table class="tbl" style="font-size:.85rem"><thead><tr><th>Mês</th><th>Vendas</th><th>Recebido</th><th>Despesas</th><th style="color:var(--green)">Saldo</th></tr></thead><tbody>';
  let tVendas=0, tRecb=0, tDesp=0, tSacas=0;
  for (const mes of sorted) {
    const vendas = Number((d.vendas||[]).find(r => r.mes === mes)?.total || 0);
    const recebido = Number((d.pagamentos||[]).find(r => r.mes === mes)?.total || 0);
    const desp = Number((d.despesas||[]).find(r => r.mes === mes)?.total || 0);
    const sacas = Number((d.sacas||[]).find(r => r.mes === mes)?.total || 0);
    tSacas += sacas;
    const saldo = vendas - desp;
    tVendas += vendas; tRecb += recebido; tDesp += desp;
    const cl = saldo >= 0 ? 'verde' : 'verm';
    html += `<tr id="fin-row-${mes}"><td><button class="btn-sm" onclick="expandirMes('${mes}')" id="fin-btn-${mes}" style="font-weight:bold">+</button> <b>${mes}</b></td><td>R$ ${vendas.toFixed(2)}</td><td>R$ ${recebido.toFixed(2)}</td><td>R$ ${desp.toFixed(2)}</td><td class="${cl}"><b>R$ ${saldo.toFixed(2)}</b></td></tr>
    <tr id="fin-det-${mes}" style="display:none"><td colspan="5" style="padding:0"><div id="fin-det-content-${mes}" style="background:var(--card);border:1px solid var(--border);border-radius:6px;padding:12px;margin:4px 0;font-size:.82rem"></div></td></tr>`;
  }
  html += `</tbody></table></div>`;
  if (sorted.length) {
    const sacasDetalhe = (d.sacas_insumo||[]).map(s => `${esc(s.nome)} ${Number(s.total).toFixed(1)}`).join(', ');
    html += `<div style="text-align:right;margin-top:6px;padding:8px 12px;background:var(--card);border-radius:8px;font-size:.85rem">
    <span>Faturamento: <b>R$ ${tVendas.toFixed(2)}</b> | Recebido: <b class="verde">R$ ${tRecb.toFixed(2)}</b> | Gasto: <b class="verm">R$ ${tDesp.toFixed(2)}</b> | Sacas: <b>${tSacas.toFixed(1)}</b> ${sacasDetalhe ? '('+sacasDetalhe+')' : ''} | Saldo: <b class="${tVendas-tDesp>=0?'verde':'verm'}">R$ ${(tVendas-tDesp).toFixed(2)}</b></span></div>`;
  }
  else html += '<p class="sub">Nenhum dado financeiro ainda.</p>';
  // alertas
  try {
    const a = await api('/api/alertas');
    if (a.length) html += '<h2 style="margin-top:16px">🔔 Alertas</h2>' + a.map(x => `<div style="background:var(--card);border:1px solid var(--border);border-radius:6px;padding:8px 12px;margin:4px 0;font-size:.85rem">${x.msg}</div>`).join('');
  } catch(e) {}
  $('financeiro').innerHTML = html;
}

async function expandirMes(mes) {
  const detRow = document.getElementById('fin-det-' + mes);
  const btn = document.getElementById('fin-btn-' + mes);
  if (!detRow || !btn) return;
  if (detRow.style.display !== 'none') { detRow.style.display = 'none'; btn.textContent = '+'; return; }

  const content = document.getElementById('fin-det-content-' + mes);
  content.innerHTML = '<p style="color:var(--muted)">Carregando…</p>';
  detRow.style.display = '';
  btn.textContent = '−';

  const d = await api('/api/financeiro/detalhe/' + mes).catch(() => null);
  if (!d) { content.innerHTML = '<p class="verm">Erro ao carregar.</p>'; return; }

  let html = '';
  if (d.vendas && d.vendas.length) {
    html += '<h4 style="margin-bottom:4px;color:var(--green)">📦 Vendas</h4>';
    for (const v of d.vendas) html += `<div style="padding:2px 0">${v.data} — ${esc(v.cliente)}: <b>R$ ${Number(v.valor_total).toFixed(2)}</b> ${v.observacoes ? '<span style="color:var(--muted)">('+esc(v.observacoes)+')</span>' : ''}</div>`;
  }
  if (d.pagamentos && d.pagamentos.length) {
    html += '<h4 style="margin:8px 0 4px;color:var(--accent)">💵 Pagamentos</h4>';
    for (const p of d.pagamentos) html += `<div style="padding:2px 0">${p.data} — ${esc(p.cliente||'')}: <b>R$ ${Number(p.valor).toFixed(2)}</b></div>`;
  }
  if (d.compras && d.compras.length) {
    html += '<h4 style="margin:8px 0 4px;color:var(--red)">🛒 Compras</h4>';
    for (const c of d.compras) { const sc = c.saca_kg || 60; const sacas = (c.quantidade_kg / sc).toFixed(1); html += `<div style="padding:2px 0">${c.data} — ${esc(c.insumo)}: ${sacas} scs (${sc}kg) x R$${Number(c.preco_saca||0).toFixed(2)} = <b>R$ ${Number(c.total).toFixed(2)}</b> ${c.fornecedor ? '('+esc(c.fornecedor)+')' : ''}</div>`; }
  }
  if (!html) html = '<p style="color:var(--muted)">Nenhum lançamento neste mês.</p>';
  content.innerHTML = html;
}

// ── FILTRO ENCOMENDAS ──
function _filtraEnc(rows) {
  const q = ($('enc-filtro')||{}).value?.toLowerCase() || '';
  if (!q) return rows;
  return rows.filter(r => (r.cliente||'').toLowerCase().includes(q) || String(r.id).includes(q));
}

// ── GRÁFICO PESO LOTE (LUIZ) ──
async function carregarGraficoPesoLuiz() {
  const lotes = await api('/api/lotes/luiz').catch(() => []);
  if (!lotes.length) return;
  for (const lote of lotes) {
    const hist = await api('/api/lotes/luiz/historico/' + lote.id).catch(() => []);
    if (!hist || hist.length < 2) continue;
    const sorted = [...hist].sort((a,b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
    // Add a chart button next to the name
    const nameCell = document.querySelector(`tr[data-id="${lote.id}"] td:first-child`);
    if (nameCell && !nameCell.querySelector('.peso-chart-btn')) {
      const btn = document.createElement('span');
      btn.className = 'peso-chart-btn';
      btn.textContent = '📈';
      btn.style.cssText = 'cursor:pointer;margin-left:4px;font-size:.8rem';
      btn.title = 'Ver gráfico de peso';
      btn.onclick = () => {
        const cid = 'tmp-peso-chart';
        abreModal(`<h3>📈 ${lote.nome || 'Lote #' + lote.id}</h3><div style="height:250px"><canvas id="${cid}"></canvas></div>`);
        setTimeout(() => {
          new Chart(document.getElementById(cid), {
            type: 'line',
            data: {
              labels: sorted.map(r => r.data),
              datasets: [{
                label: 'Peso médio',
                data: sorted.map(r => r.peso_medio_kg),
                borderColor: '#58a6ff', backgroundColor: '#58a6ff33', fill: true,
                tension: 0.3, pointRadius: 4,
              }]
            },
            options: {
              responsive: true, maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                x: { ticks: { color: '#888', font: {size:10} }, grid: { color: '#333' } },
                y: { title: { display: true, text: 'kg', color: '#888' }, ticks: { color: '#888', font: {size:10} }, grid: { color: '#333' } }
              }
            }
          });
        }, 100);
      };
      nameCell.appendChild(btn);
    }
  }
}

function formNovoLote() {
  const hoje = new Date().toISOString().slice(0,10);
  abreModal(
    '<h3> Novo lote (Luiz)</h3>' +
    '<div style="display:grid;gap:8px;margin:12px 0">' +
      '<label>Nome <input id="l-nome" value="" placeholder="ex: Leitoes Mar/25" style="width:100%"></label>' +
      '<label>Data entrada <input type="date" id="l-ent" value="' + hoje + '" style="width:100%"></label>' +
      '<label>Data nascimento <input type="date" id="l-nasc" value="" style="width:100%"></label>' +
      '<label>Quantidade <input type="number" id="l-qtd" value="1" min="1" style="width:100%"></label>' +
      '<label>Peso medio (kg) <input type="number" id="l-peso" value="1" step="0.1" style="width:100%"></label>' +
      '<label>Observacoes <input id="l-obs" value="" style="width:100%"></label>' +
    '</div>' +
    '<div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarNovoLote()">Salvar</button></div>'
  );
}

async function salvarNovoLote() {
  const body = {
    nome: document.getElementById('l-nome').value,
    data_entrada: document.getElementById('l-ent').value,
    data_nascimento: document.getElementById('l-nasc').value,
    quantidade: parseInt(document.getElementById('l-qtd').value),
    peso_medio_kg: parseFloat(document.getElementById('l-peso').value),
    observacoes: document.getElementById('l-obs').value
  };
  await api('/api/lotes/luiz', 'POST', body);
  fechaModal();
  carregarLuiz();
}

function formPesoLuiz(id, qtd, peso, nome) {
  const hoje = new Date().toISOString().slice(0,10);
  abreModal(
    '<h3> Atualizar peso - ' + nome + '</h3>' +
    '<div style="display:grid;gap:8px;margin:12px 0">' +
      '<label>Data <input type="date" id="pw-data" value="' + hoje + '" style="width:100%"></label>' +
      '<label>Quantidade <input type="number" id="pw-qtd" value="' + qtd + '" min="0" style="width:100%"></label>' +
      '<label>Peso medio (kg) <input type="number" id="pw-peso" value="' + peso + '" step="0.1" style="width:100%"></label>' +
      '<label>Obs <input id="pw-obs" value="" placeholder="motivo da alteracao" style="width:100%"></label>' +
    '</div>' +
    '<div class="btns"><button class="btn" onclick="fechaModal()">Cancelar</button><button class="btn btn-p" onclick="salvarPesoLuiz(' + id + ')">Salvar</button></div>'
  );
}

async function salvarPesoLuiz(id) {
  const body = {
    lote_id: id,
    data: document.getElementById('pw-data').value,
    quantidade: parseInt(document.getElementById('pw-qtd').value),
    peso_medio_kg: parseFloat(document.getElementById('pw-peso').value),
    observacoes: document.getElementById('pw-obs').value
  };
  await api('/api/lotes/luiz/peso', 'POST', body);
  fechaModal();
  carregarLuiz();
}

async function verHistoricoLuiz(id) {
  const rows = await api('/api/lotes/luiz/historico/' + id);
  if (!rows || !rows.length) { toast('Sem historico'); return; }
  let html = '<div style="min-width:400px"><h3> Historico de peso</h3><table style="width:100%;font-size:.9rem">' +
    '<tr><th>Data</th><th>Qtd</th><th>Peso</th><th>Obs</th></tr>';
  for (const r of rows) {
    html += '<tr><td>' + r.data + '</td><td>' + r.quantidade + '</td><td>' + r.peso_medio_kg + ' kg</td><td style="color:var(--muted);font-size:.85rem">' + (r.observacoes || '') + '</td></tr>';
  }
  html += '</table></div>';
  abreModal(html);
}

// ── Chácara ──
async function carregarChacara() {
  const tab = $('chacara');
  if (!tab) return;
  try {
    const dashboard = await api('/api/chacara/dashboard');
    if (!dashboard.ok) { tab.innerHTML = '<p style="color:red">Erro ao carregar dashboard</p>'; return; }
    const cats = await api('/api/chacara/categorias');
    const despesas = await api('/api/chacara/despesas');

    let html = '<div class="grid2">';
    html += '<div class="card"><h3>Total Geral</h3><div class="big">R$ ' + dashboard.total_geral.toFixed(2) + '</div></div>';
    html += '<div class="card"><h3>Este Mês</h3><div class="big">R$ ' + dashboard.total_mes.toFixed(2) + '</div></div>';
    html += '<div class="card"><h3>Média Mensal</h3><div class="big">R$ ' + dashboard.media_mensal.toFixed(2) + '</div></div>';
    html += '</div>';

    // Barras por categoria
    const max = Math.max(...dashboard.categorias.map(c => c.total), 1);
    html += '<div class="card"><h3>Por Categoria (' + new Date().getFullYear() + ')</h3>';
    for (const c of dashboard.categorias) {
      if (c.total > 0) {
        const pct = (c.total / max * 100).toFixed(0);
        html += '<div style="display:flex;align-items:center;gap:8px;margin:4px 0"><span>' + c.icone + ' ' + c.nome + '</span>' +
          '<div style="flex:1;background:#333;border-radius:4px;height:18px"><div style="background:' + c.cor + ';width:' + pct + '%;height:100%;border-radius:4px;min-width:2px"></div></div>' +
          '<span style="min-width:70px;text-align:right">R$ ' + c.total.toFixed(2) + '</span></div>';
      }
    }
    html += '</div>';

    // Últimas despesas
    html += '<div class="card"><h3>Últimas Despesas</h3>';
    html += '<table style="width:100%;font-size:.9rem"><tr><th>Data</th><th>Cat</th><th>Descrição</th><th style="text-align:right">Valor</th><th></th></tr>';
    for (const d of (despesas || []).slice(0, 15)) {
      html += '<tr><td>' + (d.data||'').substring(0,10) + '</td><td>' + (d.categoria_icone||'') + ' ' + (d.categoria_nome||'') + '</td>' +
        '<td>' + esc(d.descricao||'') + '</td><td style="text-align:right">R$ ' + parseFloat(d.valor).toFixed(2) + '</td>' +
        '<td><button onclick="editarDespesa(' + d.id + ')" style="font-size:.75rem;padding:2px 6px">✏️</button> ' +
        '<button onclick="excluirDespesa(' + d.id + ')" style="font-size:.75rem;padding:2px 6px;color:#f44">✕</button></td></tr>';
    }
    html += '</table></div>';

    // Formulário nova despesa
    html += '<div class="card"><h3>Nova Despesa</h3>';
    html += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">';
    html += '<label>Data<input type="date" id="ch_data" value="' + new Date().toISOString().substring(0,10) + '"></label>';
    html += '<label>Categoria<select id="ch_cat">';
    for (const c of cats) {
      html += '<option value="' + c.id + '">' + c.icone + ' ' + c.nome + '</option>';
    }
    html += '</select></label>';
    html += '<label>Valor R$<input type="number" step="0.01" id="ch_valor" placeholder="0.00"></label>';
    html += '<label>Forma pgto<select id="ch_forma"><option>Dinheiro</option><option>Pix</option><option>Cartão</option><option>Boleto</option></select></label>';
    html += '<label>Descrição<input type="text" id="ch_desc"></label>';
    html += '<label>Fornecedor<input type="text" id="ch_forn"></label>';
    html += '<label>Obs<input type="text" id="ch_obs"></label>';
    html += '<div></div>';
    html += '</div>';
    html += '<button onclick="salvarDespesa()" class="prim" style="margin-top:8px">💾 Salvar</button>';
    html += '<input type="hidden" id="ch_edit_id" value="">';
    html += '<span id="ch_msg" style="margin-left:12px"></span>';
    html += '</div>';

    tab.innerHTML = html;
  } catch(e) { tab.innerHTML = '<p style="color:red">Erro: ' + e.message + '</p>'; }
}

async function salvarDespesa() {
  const editId = $('ch_edit_id').value;
  const data = {
    data: $('ch_data').value,
    categoria_id: parseInt($('ch_cat').value),
    valor: parseFloat($('ch_valor').value),
    descricao: $('ch_desc').value,
    fornecedor: $('ch_forn').value,
    forma_pagamento: $('ch_forma').value,
    observacoes: $('ch_obs').value
  };
  if (!data.valor || !data.categoria_id) { $('ch_msg').textContent = 'Preencha valor e categoria'; return; }
  try {
    let r;
    if (editId) {
      r = await put('/api/chacara/despesas/' + editId, data);
    } else {
      r = await api('/api/chacara/despesas', data);
    }
    if (r.ok) { $('ch_msg').textContent = editId ? '✅ Atualizado!' : '✅ Salvo!'; carregarChacara(); }
    else { $('ch_msg').textContent = '❌ ' + (r.erro || 'Erro'); }
  } catch(e) { $('ch_msg').textContent = '❌ ' + e.message; }
}

async function editarDespesa(id) {
  try {
    const d = await api('/api/chacara/despesas/' + id);
    if (d.erro) { toast(d.erro, 'erro'); return; }
    $('ch_edit_id').value = d.id;
    $('ch_data').value = d.data ? d.data.substring(0,10) : '';
    $('ch_cat').value = d.categoria_id;
    $('ch_valor').value = d.valor;
    $('ch_desc').value = d.descricao || '';
    $('ch_forn').value = d.fornecedor || '';
    $('ch_forma').value = d.forma_pagamento || 'Dinheiro';
    $('ch_obs').value = d.observacoes || '';
    $('ch_msg').textContent = 'Editando #' + id;
  } catch(e) { toast('Erro: ' + e.message, 'erro'); }
}

async function excluirDespesa(id) {
  if (!confirm('Excluir despesa #' + id + '?')) return;
  try {
    const r = await del('/api/chacara/despesas/' + id);
    if (r.ok) { carregarChacara(); toast('Excluído'); }
    else { toast(r.erro || 'Erro', 'erro'); }
  } catch(e) { toast(e.message, 'erro'); }
}

// ── init ──
carregarResumo(); carregarAnimais(); carregarInsumos(); carregarCompras();
carregarProducao(); carregarFormulas(); carregarLuiz();
carregarEncomendas(); carregarAlertas(); carregarFinanceiro(); carregarChacara();

// Restaura última aba ativa
const savedTab = localStorage.getItem('gs_tab');
if (savedTab) {
  const link = document.querySelector(`.nav a[data-tab="${savedTab}"]`);
  if (link) {
    document.querySelectorAll('.nav a, .tab').forEach(el => el.classList.remove('ativo'));
    link.classList.add('ativo');
    $(savedTab).classList.add('ativo');
  }
  // restaura sub-aba de Compras
  if (savedTab === 'compras') {
    const sub = localStorage.getItem('gs_subtab_compras');
    if (sub) mudaSubCompra(sub);
  }
}
