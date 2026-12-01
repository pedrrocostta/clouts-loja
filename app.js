/* CLOUTS — loja online (sem dependências). */
const CONFIG = {
  whatsapp: '5531992452756',                 // (31) 99245-2756, número comercial
  instagram: 'clouts.oficial',
  cidades: ['Contagem', 'Betim', 'Belo Horizonte'],
  freteGratisAcima: 300,                     // frete grátis (serviço dos Correios mais barato) em pedidos a partir de R$ 300 (subtotal das peças) em Contagem, Betim e BH. Mantenha igual a FRETE_GRATIS_ACIMA em api/_lib.js
  // Pagamento online (Mercado Pago, Pix e cartão). Mude para true SÓ depois de configurar as chaves na Vercel (veja LEIA-ME.md → Pagamento)
  // e de definir os preços. Ligado, o amigo indicado só conta depois da primeira compra paga.
  pagamentoOnline: true,
  // Grade de banners no computador (carrossel grande + carrossel vertical ao lado). false = só quem abrir a loja com ?banners=1 enxerga (para aprovar antes). Mude para true para ligar para todos.
  bannersGrade: false
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const brl = v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Peças de teste (código começando com TESTE): não entram em nenhuma lista da loja; só aparecem na busca pelo código exato. Servem para testar o pagamento. */
const SECRETAS = [], ehSecreta = d => /^teste/i.test(String(d.cod || '').trim());
const byId = id => PRODUTOS.find(p => p.id === id) || SECRETAS.find(p => p.id === id);
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/* Fotos hospedadas no Cloudinary: pede uma versão menor e em formato leve (WebP/AVIF) conforme o uso. Outras fotos passam direto. */
const foto = (u, w) => (typeof u === 'string' && /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/v?\d/.test(u)) ? u.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${w}/`) : u;
const waLink = txt => `https://wa.me/${CONFIG.whatsapp}${txt ? '?text=' + encodeURIComponent(txt) : ''}`;

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
/* ---------- Catálogo em tempo real (Firestore) ---------- */
const pick = (id, sec) => byId(id) || PRODUTOS.find(p => p.secao === sec) || PRODUTOS[0] || { img: '' };
const TAM_ORDEM = ['34', '36', '38', '40', '42', '44', '46', '48', '50', '52', '54', 'PP', 'P', 'M', 'G', 'GG', 'GGG'];
const tipoTam = p => p.tipoTam || (/cal[cç]a|bermuda|short/i.test(`${p.nome || ''} ${p.modelo || ''}`) ? 'numero' : /jaqueta|colete|camisa|camiseta|blusa|vestido|cropped|casaco|body|saia|macac|regata|moletom/i.test(`${p.nome || ''} ${p.modelo || ''}`) ? 'letra' : 'numero');
const sizesAll = p => tipoTam(p) === 'letra' ? ['PP', 'P', 'M', 'G', 'GG', 'GGG']
  : [...new Set([...(p.secao === 'feminino' ? ['36', '38', '40', '42', '44', '46'] : ['38', '40', '42', '44', '46', '48']), ...(p.tam || []).filter(t => /^\d+$/.test(t))])].sort((a, b) => a - b);
/* Agrupa os modelos longos nos filtros da loja (ex.: "Jaqueta Jeans Feminina Tradicional" entra em "Jaqueta"). */
const GRUPOS = ['Jaqueta', 'Cigarrete', 'Wide Leg', 'Boot Cut', 'Flare', 'Skinny', 'Slim', 'Reta', 'Pantalona', 'Jogger', 'Cargo', 'Mom', 'Baggy', 'Bermuda', 'Short', 'Saia', 'Vestido', 'Colete', 'Camisa', 'Blusa', 'Conjunto'];
const grupo = p => GRUPOS.find(g => norm(p.modelo || p.nome).includes(norm(g))) || p.modelo || '';
const soldOut = p => !!p.esgotado || !(p.tam || []).length;
/* Estoque por tamanho (painel → Peças): quantas unidades existem do tamanho. Sem controle ativado = sem limite. */
const estMax = (p, tam) => (p.estoque && Number.isFinite(Number(p.estoque[tam]))) ? Number(p.estoque[tam]) : Infinity;
const unid = n => `${n} unidade${n === 1 ? '' : 's'}`;
const topList = () => MAIS_VENDIDOS.map(byId).filter(Boolean);
function applyCatalog(docs) {
  if (!docs || !docs.length) return false;
  const list = docs.filter(d => d.visivel !== false && d.cod && d.img)
    .map(d => ({ tam: [], preco: 0, extras: [], modelo: '', nome: d.cod, ...d }))
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.cod).localeCompare(String(b.cod)));
  PRODUTOS.length = 0; PRODUTOS.push(...list.filter(p => !ehSecreta(p))); SECRETAS.length = 0; SECRETAS.push(...list.filter(ehSecreta));
  MAIS_VENDIDOS.length = 0;
  MAIS_VENDIDOS.push(...list.filter(p => p.maisVendido && !ehSecreta(p)).sort((a, b) => (a.rankMV ?? 999) - (b.rankMV ?? 999)).map(p => p.id));
  return true;
}
/* Na primeira visita só existe o catálogo local (products.js, sem preços): enquanto o catálogo online não chega, a loja mostra "Carregando preço" em vez de R$ 0,00. */
let precosOk = false;
try { precosOk = applyCatalog(JSON.parse(localStorage.getItem('clouts.catalogo'))); } catch {}
const temPreco = p => Number(p.preco) > 0;
const semPrecoTxt = () => precosOk ? 'Consulte o preço' : 'Carregando preço…';
const auth = () => window.CloutsAuth;
const me = () => auth()?.user || null;
const favKey = () => 'clouts.favs.' + (me()?.uid || 'visitante');
let cart = store.get('clouts.cart', []).filter(i => byId(i.id));
let favs = store.get(favKey(), []).filter(byId);
let ship = store.get('clouts.ship', null);
let cupons = [];                                   // cupons do usuário logado (Firestore)
let cupomAtivo = store.get('clouts.cupom', null);   // código aplicado no carrinho
let avisos = store.get('clouts.avisos', []), avisoVisto = Number(store.get('clouts.avisoVisto', 0)) || 0, avisosOk = false;
let stopCupons = null, stopConv = null, pendingShare = false, cuponsLoaded = false, refN = 0, granting = false;
// Cupom único por cliente, que sobe conforme os amigos entram pelo link dele: 1 amigo = 5%, 5 = 10%, 10 = 20%. Vale uma vez.
const TIERS = [{ n: 1, p: 5 }, { n: 5, p: 10 }, { n: 10, p: 20 }];
const REF_MAX = 10;
const tierPct = n => n >= 10 ? 20 : n >= 5 ? 10 : n >= 1 ? 5 : 0;
const meuCupom = () => cupons.find(c => c.codigo === 'AMIGO') || null;
try { const r = new URLSearchParams(location.search).get('ref'); if (r && /^[A-Za-z0-9]{20,40}$/.test(r)) localStorage.setItem('clouts.ref', r); } catch {}
try { const tp = new URLSearchParams(location.search).get('testepag'); if (tp === '1') localStorage.setItem('clouts.testepag', '1'); else if (tp === '0') localStorage.removeItem('clouts.testepag'); } catch {}   // ?testepag=1 mostra o botão de pagamento só neste navegador (para testar antes de ligar para todos)
try { const bq = new URLSearchParams(location.search).get('banners'); if (bq === '1') localStorage.setItem('clouts.banners', '1'); else if (bq === '0') localStorage.removeItem('clouts.banners'); } catch {}
const GRADE = () => CONFIG.bannersGrade || String(store.get('clouts.banners', '')) === '1';
const CORREIOS = () => true;   // frete dos Correios sempre ligado
const pagBotao = () => CONFIG.pagamentoOnline || String(store.get('clouts.testepag', '')) === '1';
try { const c = (new URLSearchParams(location.search).get('codigo') || '').toUpperCase(); if (/^[A-Z0-9]{8}$/.test(c)) localStorage.setItem('clouts.codigo', c); } catch {}
let meuCod = null, aplicando = false;
/* Configurações da loja feitas no painel (liga/desliga cupons, frase da barra, WhatsApp). */
let loja = store.get('clouts.cfg', {});
const ligado = k => loja[k] !== false;
function aplicarConfig(c) {
  loja = c || {}; store.set('clouts.cfg', loja);
  const tb = $('.topbar'); if (tb && loja.barra) tb.textContent = loja.barra;
  if (/^[0-9]{10,15}$/.test(loja.whatsapp || '')) CONFIG.whatsapp = loja.whatsapp;
  document.body.classList.toggle('sem-ind', !ligado('cupomAmigo') && !ligado('cupomBemvindo'));
  if (!ligado('cupomBemvindo')) $('#codeForm')?.remove();
  iniciarMedicao(); avisoCookies();
}
/* ---------- Medição (Google Analytics e Pixel da Meta): só depois que o visitante aceita os cookies ---------- */
const GA_ID_PADRAO = 'G-VQ23DQ3JFY';          // código de medição da CLOUTS (é público). Fica embutido para a medição nunca depender de preencher o painel; o painel (Site) pode trocar por outro.
const gaIdAtivo = () => loja.gaId || GA_ID_PADRAO;
const medicao = { ga: false, px: false };
function iniciarMedicao() {
  if (store.get('clouts.cookies', null) !== 'sim') return;
  if (!medicao.ga && /^G-[A-Z0-9]{4,15}$/.test(gaIdAtivo())) {
    medicao.ga = true; window.dataLayer = window.dataLayer || []; window.gtag = function () { dataLayer.push(arguments); };
    gtag('js', new Date()); gtag('config', gaIdAtivo());
    const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + gaIdAtivo(); document.head.appendChild(s);
  }
  if (!medicao.px && /^[0-9]{5,20}$/.test(loja.pixelId || '')) {
    medicao.px = true;
    !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', loja.pixelId); fbq('track', 'PageView');
  }
}
/* Evento para o Analytics (ga) e para o Pixel (fb). d = { ga: {...}, fb: {...} } */
const track = (ga, fb, d = {}) => { try { if (medicao.ga) gtag('event', ga, d.ga || {}); if (medicao.px && fb) fbq('track', fb, d.fb || {}); } catch {} };
const trkItem = (p, q = 1) => ({ item_id: p.cod, item_name: p.nome, price: p.preco, quantity: q });
function avisoCookies() {
  if (!(gaIdAtivo() || loja.pixelId) || store.get('clouts.cookies', null) || $('#ckBar')) return;
  const el = document.createElement('div'); el.id = 'ckBar'; el.className = 'ck'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Cookies');
  el.innerHTML = '<p>Usamos cookies para entender o uso da loja e mostrar anúncios mais úteis. Veja a <a href="privacidade.html">Política de privacidade</a>.</p><div><button type="button" data-ck="nao">Recusar</button><button type="button" data-ck="sim" class="y">Aceitar</button></div>';
  el.onclick = e => { const b = e.target.closest('[data-ck]'); if (!b) return; store.set('clouts.cookies', b.dataset.ck); el.remove(); iniciarMedicao(); };
  document.body.appendChild(el);
}
const temBemVindo = () => cupons.some(c => c.codigo === 'BEMVINDO');
/* ---------- Cupom de primeira compra (virtual: vale para conta nova, sem pedidos, dentro do prazo) e convite liberado após a 1ª compra ---------- */
let cuponsRaw = [], pedidosMeus = null, primeira = null, stopPed = null, barOk = false;
const cfgNum = (k, d) => (Number.isFinite(+loja[k]) && +loja[k] > 0 ? +loja[k] : d);
const primPct = () => Math.min(50, cfgNum('primeiraPct', 10)), primDias = () => Math.min(30, cfgNum('primeiraDias', 7));
const jaComprou = () => !!pedidosMeus?.some(o => o.status === 'pago');
const cupNome = c => (c === 'PRIMEIRA' ? 'Primeira compra' : c);
const cupomLigado = c => ligado(c.codigo === 'AMIGO' ? 'cupomAmigo' : c.codigo === 'PRIMEIRA' ? 'cupomPrimeira' : 'cupomBemvindo');
function restoTxt(exp) {
  const ms = exp - Date.now(); if (ms <= 0) return 'expirado';
  const h = Math.ceil(ms / 3600000); if (h <= 24) return h <= 1 ? 'expira em menos de 1 hora' : `expira em ${h} horas`;
  const d = Math.ceil(ms / 86400000); return `expira em ${d} dias`;
}
/* Gasta o cupom de primeira compra: pedido pago ou pedido do WhatsApp em andamento. Pix/cartão aberto e não pago NÃO gasta. Mesma regra de api/_lib.js: mexa nos dois. */
const gastaPrimeira = o => !['cancelado', 'recusado'].includes(o.status) && !(o.origem !== 'whatsapp' && o.status === 'aguardando');
function calcPrimeira() {
  primeira = null; const u = me();
  if (u && pedidosMeus && ligado('cupomPrimeira') && !pedidosMeus.some(gastaPrimeira)) {
    const exp = (u.criadoEm || 0) + primDias() * 86400000;
    if (u.criadoEm && exp > Date.now()) primeira = { codigo: 'PRIMEIRA', percent: primPct(), usado: false, origem: 'primeira', expira: exp, criado: u.criadoEm };
  }
  rebuildCupons();
}
function renderPcBar() {
  const el = $('#pcBar'); if (!el) return;
  const u = me(); let h = '';
  if (auth()?.configured && ligado('cupomPrimeira')) {
    if (!u && barOk) h = `<span><b>${primPct()}% OFF</b> na sua primeira compra</span><button type="button" id="pcGo">Entrar com Google</button>`;
    else if (u && primeira) {
      const lembrete = Date.now() - primeira.criado >= 3 * 86400000;
      h = `<span>${lembrete ? 'Seu cupom está esperando por você! ' : ''}Cupom <b>Primeira compra</b> · ${primeira.percent}% OFF · ${restoTxt(primeira.expira)}</span><button type="button" id="pcGo">Usar agora</button>`;
    }
  }
  el.hidden = !h; el.innerHTML = h;
  const b = $('#pcGo'); if (b) b.onclick = () => { if (me()) { if (!cupomAtivo) { cupomAtivo = 'PRIMEIRA'; store.set('clouts.cupom', cupomAtivo); } openCart(); } else openLogin('', true); };
}
function onCompra() {
  const u = me(); document.body.classList.toggle('sem-conv', !(u && jaComprou()));
  if (!u || !jaComprou()) return;
  const k = 'clouts.conv.' + u.uid;
  if (!localStorage.getItem(k) && ligado('cupomAmigo')) { try { localStorage.setItem(k, '1'); } catch {} setTimeout(() => { toast('Novo cupom desbloqueado: convide amigos!'); openInvite(true); }, 1500); }
}
let rebuildPending = false;
/* Quem recebe um código de amigo cola aqui: ganha o cupom BEMVINDO (10% na primeira compra); quem convidou sobe de degrau depois da 1ª compra paga. */
async function aplicarCodigo(raw) {
  const u = me(); if (!u) return { ok: false, msg: 'Entre com o Google para usar um código.' };
  const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{8}$/.test(code)) return { ok: false, msg: 'Código inválido. Ele tem 8 letras e números.' };
  if (aplicando) return { ok: false, msg: 'Aguarde…' };
  aplicando = true;
  try {
    const ref = await CloutsDB.resolverCodigo(code);
    if (!ref) return { ok: false, msg: 'Código não encontrado.' };
    if (ref === u.uid) return { ok: false, msg: 'Você não pode usar o seu próprio código.' };
    await CloutsDB.registrarIndicacao(u.uid, ref, code);
    try { localStorage.removeItem('clouts.codigo'); } catch {}
    if (!CONFIG.pagamentoOnline) registrarConvite(u.uid, ref);   // enquanto o pagamento online não está ligado, o amigo conta ao usar o código
    return { ok: true };
  } catch (e) {
    return { ok: false, msg: e?.code === 'permission-denied' ? 'Não foi possível usar este código. Cada cliente usa um código só, uma vez.' : 'Não foi possível validar agora. Tente de novo.' };
  } finally { aplicando = false; }
}
const codigoFormHTML = () => {
  if (temBemVindo() || !ligado('cupomBemvindo')) return '';
  return `<form class="codeform" id="codeForm"><label for="codeIn"><b>Recebeu um código de amigo?</b><small>Cole aqui e ganhe 10% OFF na primeira compra.</small></label>
    <div><input id="codeIn" maxlength="12" autocomplete="off" autocapitalize="characters" placeholder="Ex.: K7M2QX9P" value="${esc(localStorage.getItem('clouts.codigo') || '')}"><button class="btn btn-dark" type="submit">Usar código</button></div><p class="note" id="codeMsg"></p></form>`;
};
function bindCodigoForm() {
  const f = $('#codeForm'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault(); const m = $('#codeMsg'), b = f.querySelector('button'); b.disabled = true; m.className = 'note'; m.textContent = 'Validando…';
    const r = await aplicarCodigo($('#codeIn').value); b.disabled = false;
    if (r.ok) toast('Código aplicado! Seu cupom de 10% OFF foi liberado.'); else { m.className = 'note bad'; m.textContent = r.msg; }
  };
}
let campAtiva = store.get('clouts.camp', null);   // código promocional do dono aplicado no carrinho {codigo, percent}
const cupomObj = () => (campAtiva && cupomAtivo === campAtiva.codigo && ligado('campanhas') ? { ...campAtiva, camp: true } : null)
  || cupons.find(c => c.codigo === cupomAtivo && !c.usado && cupomLigado(c)) || null;
async function aplicarCampanha(raw) {
  const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 3) return { ok: false, msg: 'Digite o código promocional.' };
  if (!ligado('campanhas')) return { ok: false, msg: 'Códigos promocionais estão desativados no momento.' };
  try {
    const c = await CloutsDB.campanha(code), exp = c?.expiraEm?.toMillis?.();
    if (!c || c.ativo !== true || (exp && exp < Date.now())) return { ok: false, msg: 'Código inválido ou expirado.' };
    campAtiva = { codigo: code, percent: c.percent }; store.set('clouts.camp', campAtiva); cupomAtivo = code; store.set('clouts.cupom', code);
    return { ok: true, percent: c.percent };
  } catch { return { ok: false, msg: 'Não foi possível validar agora. Tente de novo.' }; }
}
/* Black Friday automática, todo ano: +5% em toda a loja da segunda da semana da Black Friday até o domingo da semana seguinte, 23h59 de Brasília (duas semanas). Os preços aparecem "de X por Y".
 * Black Friday = sexta depois da 4ª quinta de novembro (2026: 27/11; vale de 23/11 a 06/12). Soma com o cupom. O servidor confere (api/_lib.js, bfJanela): mexa nos dois. */
function bfJanela(ms) {
  const ano = new Date(ms - 3 * 3600000).getUTCFullYear();
  let q = 0, d = 1; for (; d <= 30; d++) if (new Date(Date.UTC(ano, 10, d)).getUTCDay() === 4 && ++q === 4) break;
  const sexta = Date.UTC(ano, 10, d + 1, 3, 0, 0);
  return { inicio: sexta - 4 * 86400000, fim: sexta + 10 * 86400000 - 1000 };
}
const BF = { pct: 5, get inicio() { return bfJanela(Date.now()).inicio; }, get fim() { return bfJanela(Date.now()).fim; } };
const bfVale = () => { const n = Date.now(); return n >= BF.inicio && n <= BF.fim; };
const bfFimTxt = () => { const d = new Date(BF.fim - 3 * 3600000); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
const bfObj = () => (bfVale() ? { percent: BF.pct } : null);
const precoBf = p => (bfVale() && p.preco > 0 ? Math.round((p.preco - Math.round(p.preco * BF.pct) / 100) * 100) / 100 : p.preco);   // mesma conta do carrinho
const descontoCupom = () => { const c = cupomObj(); return c ? Math.round(cartTotal() * c.percent) / 100 : 0; };
const descontoValor = () => { const p = (cupomObj()?.percent || 0) + (bfObj()?.percent || 0); return p ? Math.round(cartTotal() * p) / 100 : 0; };
const descontoBf = () => Math.round((descontoValor() - descontoCupom()) * 100) / 100;
const descLinhas = () => { const c = cupomObj(), b = bfObj(); return (c ? `<div class="tot disc"><span>Cupom ${esc(cupNome(c.codigo))} (${c.percent}%)</span><span>− ${brl(descontoCupom())}</span></div>` : '') + (b ? `<div class="tot disc"><span>Black Friday (${b.percent}%)</span><span>− ${brl(descontoBf())}</span></div>` : ''); };
function bfBanner() {
  const t = document.querySelector('.topbar'); if (!t || !bfVale()) return;
  t.classList.add('bf'); t.innerHTML = `<b>BLACK FRIDAY</b> · ${BF.pct}% OFF em toda a loja até domingo (${bfFimTxt()}) · soma com o cupom de primeira compra`;
}
const totalPedido = () => Math.max(0, cartTotal() - descontoValor()) + (freteValor() || 0);   // { cep, cidade, bairro, rua, valor }
/* Guarda o carrinho do cliente logado no servidor (com calma, 8 s depois da última mudança) para o lembrete de carrinho abandonado. */
let cartTm;
const syncCarrinho = () => { clearTimeout(cartTm); cartTm = setTimeout(() => { if (me()) CloutsDB.email({ acao: 'carrinho', itens: cart.map(i => ({ id: i.id, q: i.q, tam: i.tam })) }); }, 8000); };
const saveCart = () => { store.set('clouts.cart', cart); renderCart(); syncCarrinho(); };
const saveFavs = () => { store.set(favKey(), favs); updateBadges(); };

const svg = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
const ICON = {
  swap: '<svg viewBox="0 0 24 24"><path d="M17 3l4 4-4 4M3 11V9a2 2 0 0 1 2-2h16M7 21l-4-4 4-4M21 13v2a2 2 0 0 1-2 2H3"/></svg>',
  heart: svg('<path d="M12 20s-7-4.4-9-9.2C1.6 7.4 3.7 4.5 6.8 4.5c1.9 0 3.6 1 5.2 3 1.6-2 3.3-3 5.2-3 3.1 0 5.2 2.9 3.8 6.3C19 15.6 12 20 12 20Z"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  bag: svg('<path d="M5 8h14l-1.2 11.5H6.2L5 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>'),
  truck: svg('<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'),
  chat: svg('<path d="M4 5h16v11H9l-5 4V5Z"/>'),
  card: svg('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h3"/>'),
  tag: svg('<path d="M3 12V4h8l10 10-8 8L3 12Z"/><circle cx="7.5" cy="8.5" r="1.2"/>'),
  x: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
  pix: '<svg viewBox="0 0 1200 1200" style="fill:#32bcad;stroke:none" aria-hidden="true"><path d="M280 300 480 100Q600 0 720 100L920 300H900Q842 300 800 340L625 513Q600 535 575 513L400 340Q358 300 300 300Z"/><path d="M230 350H297Q338 350 370 380L540 550Q600 600 660 550L830 380Q862 350 903 350H970L1100 480Q1150 540 1150 600Q1150 660 1100 720L970 850H903Q862 850 830 820L660 650Q600 600 540 650L370 820Q338 850 297 850H230L100 720Q50 660 50 600Q50 540 100 480Z"/><path d="M280 900 480 1100Q600 1200 720 1100L920 900H900Q842 900 800 860L625 687Q600 665 575 687L400 860Q358 900 300 900Z"/></svg>',
  google: '<svg viewBox="0 0 24 24" style="fill:none;stroke:none"><path fill="#4285F4" d="M22.500 12.200c0-.8-.1-1.500-.2-2.200H12v4.200h5.900a5 5 0 0 1-2.200 3.300v2.700h3.500c2.100-1.900 3.300-4.700 3.300-8Z"/><path fill="#34A853" d="M12 23c3 0 5.400-1 7.200-2.700l-3.500-2.700c-1 .7-2.200 1-3.700 1-2.800 0-5.200-1.900-6-4.500H2.400v2.800A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M6 14.100a6.600 6.600 0 0 1 0-4.200V7.100H2.400a11 11 0 0 0 0 9.800L6 14.100Z"/><path fill="#EA4335" d="M12 5.400c1.600 0 3 .6 4.100 1.600l3.100-3.100A11 11 0 0 0 2.400 7.100L6 9.900c.8-2.600 3.200-4.500 6-4.500Z"/></svg>'
};

let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400);
}

/* ---------- Cards ---------- */
const nCores = p => p.ref ? PRODUTOS.filter(x => x.ref === p.ref && x.secao === p.secao).length : 1;
function cardHTML(p, rank) {
  const on = favs.includes(p.id);
  return `<article class="card" data-id="${p.id}" tabindex="0" aria-label="${esc(p.nome)}">
    <div class="card-img">
      <img src="${esc(foto(p.img, 600))}" alt="${esc(p.nome)}" loading="lazy" decoding="async">
      ${rank ? `<span class="tag-p rank">#${rank}</span>` : p.premium ? '<span class="tag-p">Premium</span>' : p.diamond ? '<span class="tag-p">Diamond</span>' : ''}
      <button class="fav ${on ? 'on' : ''}" data-fav="${p.id}" aria-label="Favoritar" aria-pressed="${on}">${ICON.heart}</button>
      ${soldOut(p) ? '<span class="soldout">Esgotado</span>' : `<button class="qadd" data-quick="${p.id}" aria-label="Adicionar ao carrinho">${ICON.plus}</button>`}
    </div>
    <div class="card-b"><div class="cod">Cód. ${esc(p.cod)}</div><h3 class="nm">${esc(p.nome)}</h3>${priceHTML(p)}${nCores(p) > 1 ? `<div class="ncor">${nCores(p)} cores</div>` : ''}</div>
  </article>`;
}

/* ---------- Views ---------- */
const app = $('#app');
let heroTimer, heroTimer2;
const BANNERS = [
  { f: 'b1', href: '#/feminino', alt: 'CLOUTS — Vista seu melhor. Moda feminina' },
  { f: 'b2', href: '#/feminino', alt: 'CLOUTS — Calças jeans femininas' },
  { f: 'b3', href: '#/masculino', alt: 'CLOUTS — Moda masculina' },
  { f: 'b4', href: '#/mais-vendidos', alt: 'Estilo para todos os momentos — ver mais vendidos' }
];
/* Banner lateral (vertical no computador, faixa embaixo no celular). Cada item tem duas artes: NOME-vertical.webp (800x1000) e NOME-faixa.webp (702x270), em img/banners/.
 * Na semana da Black Friday entra na frente a arte bf-vertical / bf-faixa. Banner principal da grade: grade-bN-desktop.webp (1600x1000) e grade-bN-mobile.webp (702x900); na Black Friday entra na frente bf-desktop / bf-mobile. */
const BANNERS_LADO = [
  { f: 'lado-b3', href: '#/masculino', alt: 'CLOUTS — Moda masculina' },
  { f: 'lado-b2', href: '#/feminino', alt: 'CLOUTS — Calças jeans femininas' }
];
const BF_ALT = () => `Black Friday: ${BF.pct}% OFF em toda a loja`;
function bannersPrincipais() {
  if (!GRADE()) return BANNERS.map(b => ({ ...b, d: `${b.f}-desktop`, m: `${b.f}-mobile`, w: 2496, h: 1040 }));
  const l = BANNERS.map(b => ({ ...b, d: `grade-${b.f}-desktop`, m: `grade-${b.f}-mobile`, w: 1600, h: 1000 }));
  if (bfVale()) l.unshift({ d: 'bf-desktop', m: 'bf-mobile', href: '#/feminino', alt: BF_ALT(), w: 1600, h: 1000 });
  return l;
}
const CATS = () => [
  ['Feminino', '#/feminino', pick('f-112420-1', 'feminino').img], ['Masculino', '#/masculino', pick('m-3', 'masculino').img],
  ['Mais vendidos', '#/mais-vendidos', pick('f-112466-1', 'feminino').img], ['Cigarrete', '#/feminino?m=Cigarrete', pick('f-112725-1', 'feminino').img],
  ['Wide Leg', '#/feminino?m=Wide Leg', pick('f-112271-1', 'feminino').img], ['Moom', '#/feminino?m=Moom', pick('f-111664-1', 'feminino').img],
  ['Jaquetas', '#/feminino?m=Jaqueta', pick('f-113064-1', 'feminino').img], ['Boot Cut', '#/feminino?m=Boot Cut', pick('f-113238-1', 'feminino').img],
  ['Slim Fit', '#/masculino?m=Slim Fit', pick('m-5', 'masculino').img]
];
/* Preço com "De R$ X por R$ Y" quando a peça tem preço anterior maior que o atual. */
const emPromo = p => Number(p.precoAntigo) > Number(p.preco) && Number(p.preco) > 0;
const priceHTML = p => !temPreco(p)
  ? `<div class="price sem">${semPrecoTxt()}</div>`
  : bfVale()
  ? `<div class="price promo"><s>${brl(p.preco)}</s><b>${brl(precoBf(p))}</b><em>-${BF.pct}%</em></div>`
  : emPromo(p)
  ? `<div class="price promo"><s>${brl(p.precoAntigo)}</s><b>${brl(p.preco)}</b><em>-${Math.round((1 - p.preco / p.precoAntigo) * 100)}%</em></div>`
  : `<div class="price">${brl(p.preco)}</div>`;
const catHTML = ([n, h, img]) => `<a class="cat" href="${h}"><span><img src="${img}" alt="" loading="lazy"></span>${n}</a>`;

let vidIO = null;
function lazyVideos() {
  vidIO?.disconnect(); vidIO = null;
  const vs = $$('.vid video'); if (!vs.length || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  vidIO = new IntersectionObserver(es => es.forEach(e => { const v = e.target; if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }), { rootMargin: '80px' });
  vs.forEach(v => vidIO.observe(v));
}

function viewHome() {
  const fem = PRODUTOS.filter(p => p.secao === 'feminino'), mas = PRODUTOS.filter(p => p.secao === 'masculino');
  app.innerHTML = `
  <h1 class="sr-only">CLOUTS: calças femininas e masculinas com entrega no Brasil todo</h1>
  ${GRADE() ? '<div class="bn-grid">' : ''}<section class="bn${GRADE() ? ' bn-main' : ''}" aria-roledescription="carrossel" aria-label="Destaques">
    <div class="bn-track">${bannersPrincipais().map((b, i) => `<a class="bn-slide${i ? '' : ' on'}" href="${b.href}" aria-label="${esc(b.alt)}"><picture><source media="(max-width:700px)" srcset="img/banners/${b.m}.webp"><img src="img/banners/${b.d}.webp" alt="${esc(b.alt)}" width="${b.w}" height="${b.h}" decoding="async" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}></picture></a>`).join('')}</div>
    <button class="bn-arr prev" type="button" aria-label="Anterior">‹</button><button class="bn-arr next" type="button" aria-label="Próximo">›</button>
    <div class="hero-dots">${bannersPrincipais().map((_, i) => `<button type="button" class="${i ? '' : 'on'}" aria-label="Banner ${i + 1}"></button>`).join('')}</div>
  </section>${GRADE() ? ladoHTML() + '</div>' : ''}

  <div class="cta-row"><a class="btn btn-gold" href="#/feminino">Comprar feminino</a><a class="btn btn-dark" href="#/masculino">Comprar masculino</a></div>

  <section class="strip">
    <a href="#/entrega">${ICON.truck}<span><b>Entrega no Brasil</b>PAC e Sedex dos Correios</span></a>
    <div>${ICON.pix}<span><b>Pix e cartão</b>Pague como preferir</span></div>
    <a href="trocas.html">${ICON.swap}<span><b>Troca em 7 dias</b>Direito do consumidor</span></a>
    <a href="${waLink('Olá! Vim pelo site da CLOUTS.')}" target="_blank" rel="noopener">${ICON.chat}<span><b>Atendimento</b>Chame no WhatsApp</span></a>
  </section>

  <section class="cats-grid">${CATS().map(catHTML).join('')}<a class="cat" href="#/entrega"><span class="ic">${ICON.truck}</span>Entrega</a></section>

  <section class="sec vids">
    <a class="vid" href="#/feminino"><video src="img/video/feminino.mp4" poster="img/video/feminino.jpg" muted loop playsinline preload="none" aria-hidden="true"></video><div><span>Caimento que valoriza</span><h3>Feminino</h3></div></a>
    <a class="vid" href="#/masculino"><video src="img/video/masculino.mp4" poster="img/video/masculino.jpg" muted loop playsinline preload="none" aria-hidden="true"></video><div><span>Ajuste perfeito</span><h3>Masculino</h3></div></a>
  </section>

  <section class="sec"><div class="sec-h"><h2>Mais vendidos</h2><a href="#/mais-vendidos">Ver tudo →</a></div>
    <div class="grid">${topList().slice(0, 8).map((p, i) => cardHTML(p, i + 1)).join('')}</div></section>
  <section class="sec"><div class="sec-h"><h2>Feminino</h2><a href="#/feminino">Ver tudo →</a></div>
    <div class="grid">${fem.slice(0, 8).map(p => cardHTML(p)).join('')}</div></section>
  <section class="sec"><div class="sec-h"><h2>Masculino</h2><a href="#/masculino">Ver tudo →</a></div>
    <div class="grid">${mas.map(p => cardHTML(p)).join('')}</div></section>`;
  lazyVideos();
  heroTimer = carrossel($('.bn-main') || $('.bn'), 5000);
  if ($('.bn-lado')) heroTimer2 = carrossel($('.bn-lado'), 6500);   // o lateral passa em outro ritmo para não virar junto com o principal
}
/* Carrossel de uma caixa .bn: setas, bolinhas, deslizar o dedo e troca automática. Devolve o temporizador. */
function carrossel(box, ms) {
  const sl = $$('.bn-slide', box), dots = $$('.hero-dots button', box); let k = 0, hold = false;
  const go = n => { sl[k].classList.remove('on'); dots[k]?.classList.remove('on'); k = (n + sl.length) % sl.length; sl[k].classList.add('on'); dots[k]?.classList.add('on'); };
  const pv = $('.bn-arr.prev', box), nx = $('.bn-arr.next', box); if (pv) pv.onclick = () => go(k - 1); if (nx) nx.onclick = () => go(k + 1);
  dots.forEach((d, i) => d.onclick = () => go(i));
  let x0 = null;
  box.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; hold = true; }, { passive: true });
  box.addEventListener('touchend', e => { if (x0 != null) { const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) go(k + (dx < 0 ? 1 : -1)); } x0 = null; hold = false; }, { passive: true });
  box.onmouseenter = () => hold = true; box.onmouseleave = () => hold = false;
  return sl.length > 1 ? setInterval(() => { if (!hold && !document.hidden) go(k + 1); }, ms) : null;
}
function ladoHTML() {
  const slide = (f, href, alt) => `<a class="bn-slide" href="${href}" aria-label="${esc(alt)}"><picture><source media="(max-width:700px)" srcset="img/banners/${f}-faixa.webp"><img src="img/banners/${f}-vertical.webp" alt="${esc(alt)}" decoding="async" loading="eager"></picture></a>`;
  const todos = [...(bfVale() ? [slide('bf', '#/feminino', BF_ALT())] : []), ...BANNERS_LADO.map(b => slide(b.f, b.href, b.alt))].map((h, i) => i ? h : h.replace('class="bn-slide', 'class="bn-slide on'));
  return `<section class="bn bn-lado" aria-roledescription="carrossel" aria-label="Promoções"><div class="bn-track">${todos.join('')}</div>
    <div class="hero-dots">${todos.map((_, i) => `<button type="button" class="${i ? '' : 'on'}" aria-label="Promoção ${i + 1}"></button>`).join('')}</div></section>`;
}

function viewList(secao, q) {
  const base = PRODUTOS.filter(p => p.secao === secao);
  const modelos = [...new Set(base.map(grupo))].filter(Boolean);
  const m = q.get('m') || '', ord = q.get('o') || '';
  let list = base.filter(p => !m || grupo(p) === m || p.modelo === m);
  if (ord === 'cod') list = [...list].sort((a, b) => a.cod.localeCompare(b.cod));
  if (ord === 'nome') list = [...list].sort((a, b) => a.nome.localeCompare(b.nome));
  const fem = secao === 'feminino';
  app.innerHTML = `
  <div class="page-h"><h1>${fem ? 'Feminino' : 'Masculino'}</h1><p>${fem ? 'Jeans e jaquetas com lycra, do cigarrete ao wide leg.' : 'Calças slim fit em sarja e poliviscose com elastano.'}</p></div>
  <div class="chips" role="group" aria-label="Modelagem">
    <button class="chip ${m ? '' : 'on'}" data-m="">Todos</button>
    ${modelos.map(x => `<button class="chip ${m === x ? 'on' : ''}" data-m="${esc(x)}">${esc(x)}</button>`).join('')}
  </div>
  <div class="toolbar"><span class="count">${list.length} ${list.length === 1 ? 'peça' : 'peças'}</span>
    <select id="ord" aria-label="Ordenar"><option value="">Ordenar: Destaques</option><option value="cod" ${ord === 'cod' ? 'selected' : ''}>Código</option><option value="nome" ${ord === 'nome' ? 'selected' : ''}>Nome</option></select></div>
  <div class="grid">${list.map(p => cardHTML(p)).join('')}</div>`;
  const go = (mm, oo) => { const s = new URLSearchParams(); if (mm) s.set('m', mm); if (oo) s.set('o', oo); location.hash = `#/${secao}${s.toString() ? '?' + s : ''}`; };
  $$('.chip').forEach(c => c.onclick = () => go(c.dataset.m, ord));
  $('#ord').onchange = e => go(m, e.target.value);
}

function viewTop() {
  app.innerHTML = `<div class="page-h"><h1>Mais vendidos</h1><p>As calças que mais saem, femininas e masculinas.</p></div>
  <div class="grid" style="margin-top:16px">${topList().map((p, i) => cardHTML(p, i + 1)).join('')}</div>`;
}

/* Aba Promoções: peças com "de X por Y" do painel; na Black Friday, a loja toda está em promoção (as com preço reduzido vêm primeiro). */
function viewPromo() {
  const bf = bfVale(), corte = p => emPromo(p) ? 1 - p.preco / p.precoAntigo : 0;
  const list = PRODUTOS.filter(p => temPreco(p) && (bf || emPromo(p)) && !soldOut(p)).sort((a, b) => corte(b) - corte(a));
  const txt = !precosOk ? 'Carregando as promoções…' : !list.length ? 'Nenhuma promoção no momento.'
    : bf ? `Black Friday: ${BF.pct}% OFF em toda a loja até domingo (${bfFimTxt()}). Soma com o cupom.` : 'Peças com preço reduzido, enquanto durar o estoque.';
  app.innerHTML = `<div class="page-h"><h1>Promoções</h1><p>${txt}</p></div>
  ${list.length ? `<div class="grid" style="margin-top:16px">${list.map(p => cardHTML(p)).join('')}</div>` : precosOk ? '<div class="empty">Volte em breve ou veja os <a href="#/mais-vendidos">mais vendidos</a>.</div>' : ''}`;
}

function viewSearch(term) {
  const t = norm(term);
  const list = [...SECRETAS.filter(p => norm(String(p.cod).trim()) === t), ...PRODUTOS.filter(p => norm([p.cod, p.ref || '', p.nome, p.modelo, p.secao, p.cor || ''].join(' ')).includes(t))];
  app.innerHTML = `<div class="page-h"><h1>Busca</h1><p>${list.length} resultado(s) para “${esc(term)}”</p></div>
  ${list.length ? `<div class="grid" style="margin-top:16px">${list.map(p => cardHTML(p)).join('')}</div>` : '<div class="empty">Nada encontrado. Tente o código da peça ou “wide leg”, “cigarrete”, “slim”.</div>'}`;
}

function viewFavs() {
  const list = favs.map(byId).filter(Boolean);
  app.innerHTML = `<div class="page-h"><h1>Favoritos</h1></div>
  ${list.length ? `<div class="grid" style="margin-top:16px">${list.map(p => cardHTML(p)).join('')}</div>` : '<div class="empty">Você ainda não favoritou nenhuma peça. Toque no coração para salvar.</div>'}`;
}

function viewEntrega() {
  app.innerHTML = `<div class="page-h"><h1>Entrega e pagamento</h1><p>Entregamos no Brasil todo pelos Correios, com o valor da tabela dos Correios (PAC ou Sedex). Calcule o frete pelo CEP no carrinho.</p></div>
  <div class="deliv"><div><h3>Correios · PAC e Sedex</h3><p>Brasil todo. O valor e o prazo aparecem no carrinho.</p></div><div><h3>Contagem, Betim e Belo Horizonte</h3><p>Além dos Correios, você pode retirar com a loja ou chamar um motoboy/Uber (combinamos pelo WhatsApp).</p></div></div>
  <p class="note" style="margin-bottom:6px">${CONFIG.freteGratisAcima != null ? `<b>Frete grátis</b> (o serviço mais barato dos Correios) em pedidos a partir de ${brl(CONFIG.freteGratisAcima)} em Contagem, Betim e Belo Horizonte.` : ''}</p>
  <p class="note" style="margin-bottom:18px">Formas de pagamento: Pix e cartão de crédito.</p>
  <a class="btn btn-gold" href="#/feminino">Começar a comprar</a>`;
}

function viewCupons() {
  const u = me();
  if (!u) {
    app.innerHTML = `<div class="page-h"><h1>Meus cupons</h1></div><div class="empty">Entre com o Google para ver e usar seus cupons.<br><br><button class="btn btn-dark" id="pLogin">Entrar</button></div>`;
    $('#pLogin').onclick = () => openLogin('Entre com o Google para ver seus cupons.'); return;
  }
  app.innerHTML = `<div class="page-h"><h1>Meus cupons</h1><p>${jaComprou() ? 'Convide amigos com o seu código: seu amigo ganha 10% OFF e o seu cupom sobe de 5% a 20%.' : 'Seus cupons de desconto.'}</p></div>
  ${codigoFormHTML()}
  ${cupons.length ? `<div class="cupons">${cupons.map(c => `<article class="ticket ${c.usado ? 'used' : ''}"><div class="tk-pct"><b>${c.percent}%</b><span>OFF</span></div>
      <div class="tk-in"><div class="tk-code">${esc(cupNome(c.codigo))}</div><p>${c.usado ? 'Cupom já utilizado' : c.expira ? `Disponível, ${restoTxt(c.expira)}. Vale para todo o pedido, sem incluir o frete.` : 'Disponível. Vale para todo o pedido, sem incluir o frete.'}</p>
      ${c.usado ? '' : `<div class="tk-act"><button class="btn btn-gold sm" data-usar="${esc(c.codigo)}">Usar no carrinho</button><button class="btn btn-line sm" data-copy="${esc(c.codigo)}">Copiar código</button></div>`}</div></article>`).join('')}</div>`
    : `<div class="empty">${jaComprou() ? progressHTML() : 'Você ainda não tem cupons.'}</div>`}`;
  bindCodigoForm();
  $$('[data-usar]').forEach(b => b.onclick = () => { cupomAtivo = b.dataset.usar; store.set('clouts.cupom', cupomAtivo); openCart(); toast('Cupom aplicado'); });
  $$('[data-copy]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Código copiado'); } catch { toast(b.dataset.copy); } });
}

function viewPerfil() {
  const u = me();
  if (!u) {
    app.innerHTML = `<div class="page-h"><h1>Minha conta</h1></div><div class="empty">Entre para salvar favoritos e finalizar pedidos mais rápido.<br><br><button class="btn btn-dark" id="pLogin">Entrar</button><br><br><a class="btn btn-line" href="#/pedidos">${ICON.bag} Meus pedidos</a></div>`;
    $('#pLogin').onclick = () => openLogin(); return;
  }
  app.innerHTML = `<div class="page-h"><h1>Minha conta</h1></div>
  <div class="acct">${u.foto ? `<img src="${esc(u.foto)}" alt="" referrerpolicy="no-referrer">` : `<span class="av">${esc((u.nome || u.email || '?')[0].toUpperCase())}</span>`}
    <div><b>${esc(u.nome || 'Cliente CLOUTS')}</b><br><span class="note">${esc(u.email)}</span></div></div>
  <div class="acct-links"><a class="btn btn-line" href="#/pedidos">${ICON.bag} Meus pedidos</a><a class="btn btn-line" href="#/cupons">${ICON.tag} Meus cupons (${cupons.filter(c => !c.usado).length})</a>
  <a class="btn btn-line" href="#/favoritos">${ICON.heart} Meus favoritos (${favs.length})</a>
  <a class="btn btn-line" href="${waLink('Olá! Preciso de ajuda com meu pedido.')}" target="_blank" rel="noopener">${ICON.chat} Falar no WhatsApp</a>
  <a class="btn btn-line" href="https://instagram.com/${CONFIG.instagram}" target="_blank" rel="noopener">Instagram @${CONFIG.instagram}</a>
  <button class="btn btn-dark" id="pOut">Sair da conta</button></div>`;
  $('#pOut').onclick = async () => { await auth().signOut(); limparDadosDaConta(); toast('Você saiu da conta. Carrinho e endereço foram apagados deste aparelho.'); };
}

/* ---------- Meus pedidos ---------- */
const guardadosPed = () => store.get('clouts.convidado', []);   // pedidos feitos sem login neste aparelho
let meusPed = null, meusPedBusca = null;   // meusPed = { dono, quando, lista } | { dono, erro }
const donoPed = () => (me()?.uid || '') + '|' + guardadosPed().map(g => g.pedido).join(',');
async function apiPedidos(corpo) {
  const token = me() ? await window.CloutsAuth.token() : null;
  const r = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(corpo), cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || 'Não foi possível falar com a loja agora. Tente de novo.');
  return j;
}
async function buscarPedidos() {
  const dono = donoPed(); if (meusPedBusca === dono) return; meusPedBusca = dono;
  try { const j = await apiPedidos({ acao: 'meus', guardados: guardadosPed() }); meusPed = { dono, quando: Date.now(), lista: j.pedidos || [] }; }
  catch (e) { meusPed = { dono, quando: Date.now(), erro: e.message }; }
  meusPedBusca = null;
  if (routeKey === 'pedidos') viewPedidos();
}
function situacaoPed(o) {
  if (o.reembolsado) return ['Cancelado e reembolsado', 'ruim'];
  if (o.status === 'cancelado') return ['Cancelado', 'ruim'];
  if (o.status === 'recusado') return ['Pagamento não aprovado', 'ruim'];
  if (o.status === 'aguardando') return [o.origem === 'whatsapp' ? 'Aguardando a loja confirmar' : 'Aguardando pagamento', 'espera'];
  if (o.status === 'divergente') return ['Pagamento em conferência', 'espera'];
  return { preparando: ['Pago · em separação', 'bom'], enviado: ['Saiu para entrega', 'bom'], entregue: ['Entregue', 'bom'] }[o.andamento] || ['Pagamento confirmado', 'bom'];
}
function pedidoHTML(o) {
  const [txt, cls] = situacaoPed(o), cod = o.id.slice(0, 6).toUpperCase(), vivo = !['cancelado', 'recusado'].includes(o.status);
  const cancela = !o.pediuCancelar && vivo && o.andamento !== 'entregue';
  const wa = waLink(o.pediuCancelar && vivo ? `Olá! Pedi o cancelamento do pedido ${cod}.` : `Olá! Quero falar sobre o meu pedido ${cod}.`);
  return `<article class="ped" data-ped="${esc(o.id)}">
    <header><div><b>Pedido ${esc(cod)}</b><small>${o.criado ? new Date(o.criado).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}</small></div><span class="ped-st ${cls}">${txt}</span></header>
    <ul>${o.itens.map(i => `<li><span>${i.q}× ${esc(i.nome)}<small>Cód. ${esc(i.cod)} · Tam. ${esc(i.tam)}</small></span><b>${brl(i.preco * i.q)}</b></li>`).join('')}</ul>
    <div class="ped-tot"><span>${o.desconto ? `Desconto − ${brl(o.desconto)} · ` : ''}Frete ${o.frete ? brl(o.frete) : 'grátis'}${o.entrega ? ' · ' + esc(o.entrega) : ''}</span><b>${brl(o.total)}</b></div>
    ${o.pediuCancelar && vivo ? '<p class="ped-av"><b>Cancelamento solicitado.</b> A loja vai falar com você no WhatsApp para confirmar e devolver o valor.</p>' : ''}
    <div class="ped-bt">${cancela ? `<button type="button" class="btn btn-line sm" data-cancelar="${esc(o.id)}">${o.status === 'aguardando' ? 'Cancelar pedido' : 'Pedir cancelamento'}</button>` : ''}
      ${o.andamento === 'entregue' ? '<a class="btn btn-line sm" href="/trocas.html" target="_blank" rel="noopener">Troca ou devolução</a>' : ''}
      <a class="btn btn-dark sm" href="${esc(wa)}" target="_blank" rel="noopener">${ICON.chat} ${o.pediuCancelar && vivo ? 'Avisar no WhatsApp' : 'Falar no WhatsApp'}</a></div></article>`;
}
function viewPedidos() {
  const u = me(), tem = !!u || guardadosPed().length > 0, atual = meusPed && meusPed.dono === donoPed() ? meusPed : null;
  if (tem && (!atual || Date.now() - atual.quando > 20000)) buscarPedidos();
  const entrar = !u && auth()?.configured ? '<p class="note ped-login">Comprou com a conta Google? <button type="button" id="pedLogin">Entre para ver seus pedidos</button></p>' : '';
  const corpo = !tem ? `<div class="empty">Nenhum pedido neste aparelho.</div>`
    : !atual ? '<div class="empty">Carregando seus pedidos…</div>'
      : atual.erro ? `<div class="empty">${esc(atual.erro)}<br><br><button type="button" class="btn btn-dark" id="pedDeNovo">Tentar de novo</button></div>`
        : atual.lista.length ? `<div class="peds">${atual.lista.map(pedidoHTML).join('')}</div>` : '<div class="empty">Você ainda não tem pedidos.</div>';
  app.innerHTML = `<div class="page-h"><h1>Meus pedidos</h1><p>${u ? 'Acompanhe suas compras.' : 'Pedidos feitos neste aparelho.'}</p></div>${entrar}${corpo}`;
  if ($('#pedLogin')) $('#pedLogin').onclick = () => openLogin('Entre com o Google para ver os pedidos da sua conta.');
  if ($('#pedDeNovo')) $('#pedDeNovo').onclick = () => { meusPed = null; viewPedidos(); };
  $$('[data-cancelar]').forEach(b => b.onclick = async () => {
    const rotulo = b.textContent;
    if (!b.dataset.armado) { b.dataset.armado = '1'; b.textContent = 'Toque de novo para confirmar'; setTimeout(() => { if (b.isConnected && !b.disabled) { delete b.dataset.armado; b.textContent = rotulo; } }, 5000); return; }
    const id = b.dataset.cancelar; b.disabled = true; b.textContent = 'Enviando…';
    try {
      const j = await apiPedidos({ acao: 'cancelar', pedido: id, chave: guardadosPed().find(g => g.pedido === id)?.chave });
      if (meusPed?.lista) meusPed.lista = meusPed.lista.map(o => o.id === id ? j.pedido : o);
      if (pixTela?.pedido === id) { pararPix(); pixTela = null; renderCart(); }
      toast(j.resultado === 'cancelado' ? 'Pedido cancelado' : 'Cancelamento solicitado'); if (routeKey === 'pedidos') viewPedidos();
    } catch (e) { toast(e.message); b.disabled = false; delete b.dataset.armado; b.textContent = rotulo; }
  });
}

/* ---------- Router ---------- */
let routeKey = 'home', cur = { r: 'home', q: new URLSearchParams() };
function renderView() {
  const { r, q } = cur;
  document.body.classList.toggle('is-home', r === 'home');
  if (r === 'feminino' || r === 'masculino') viewList(r, q);
  else if (r === 'mais-vendidos') viewTop();
  else if (r === 'promocoes') viewPromo();
  else if (r === 'busca') viewSearch(q.get('q') || '');
  else if (r === 'favoritos') viewFavs();
  else if (r === 'entrega') viewEntrega();
  else if (r === 'perfil') viewPerfil();
  else if (r === 'cupons') viewCupons();
  else if (r === 'pedidos') viewPedidos();
  else { document.body.classList.add('is-home'); viewHome(); }
}
function route() {
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  clearInterval(heroTimer); clearInterval(heroTimer2); closeAll();
  const r = path.split('/').filter(Boolean)[0] || 'home';
  cur = { r: ['feminino', 'masculino', 'mais-vendidos', 'promocoes', 'busca', 'favoritos', 'entrega', 'perfil', 'cupons', 'pedidos'].includes(r) ? r : 'home', q: new URLSearchParams(qs || '') };
  routeKey = cur.r;
  renderView();
  $$('[data-isl]').forEach(a => a.classList.toggle('on', a.dataset.isl === routeKey));
  document.body.classList.toggle('on-home', routeKey === 'home');
  { const full = location.hash.slice(1) || '/'; $$('.dnav a').forEach(a => { const h = a.getAttribute('href').slice(1); a.classList.toggle('on', h === full || (h === '/' && routeKey === 'home') || (!full.includes('?') && h === '/' + routeKey)); }); }
  const b = { home: 'home', 'mais-vendidos': 'mais-vendidos', perfil: 'perfil' }[routeKey];
  $$('#bnav [data-b]').forEach(x => x.classList.toggle('on', x.dataset.b === b));
  window.scrollTo({ top: 0 });
}
let pendingRefresh = false;
function refreshCatalog() {
  const esp = $('#sheet [data-carregando]'); if (esp && precosOk) openSheet(esp.dataset.carregando);   // peça aberta antes de os preços chegarem: redesenha
  if ($('#sheet').classList.contains('open')) { pendingRefresh = true; return; }
  pendingRefresh = false;
  cart = cart.filter(i => byId(i.id)); favs = favs.filter(byId); store.set('clouts.cart', cart); store.set(favKey(), favs);
  const y = window.scrollY; clearInterval(heroTimer); clearInterval(heroTimer2); renderView(); window.scrollTo(0, y);
  renderCart();
}
window.addEventListener('hashchange', route);
const setHH = () => document.documentElement.style.setProperty('--hh', $('#hdr').offsetHeight + 'px');
window.addEventListener('resize', setHH);

/* ---------- Drawers / sheets ---------- */
function closeAll() {
  $('#cartDrawer').classList.remove('open'); $('#menuDrawer').classList.remove('open');
  $('#scrim').classList.remove('on'); closeSheet();
  document.body.style.overflow = '';
}
function openDrawer(id) {
  closeSheet(); $('#' + id).classList.add('open'); $('#scrim').classList.add('on'); document.body.style.overflow = 'hidden';
}
function showSheet(html, cls = '') {
  const s = $('#sheet');
  s.innerHTML = `<div class="sheet-in ${cls}"><button class="icon-btn sheet-x" aria-label="Fechar">${ICON.x}</button>${html}</div>`;
  s.classList.add('open'); s.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
  s.onclick = e => { if (e.target === s) closeSheet(); };
  $('.sheet-x', s).onclick = () => closeSheet();
  return s;
}
function closeSheet() {
  const s = $('#sheet'); if (!s.classList.contains('open')) return;
  s.classList.remove('open'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = '';
  if (pendingRefresh) setTimeout(refreshCatalog, 0);
  if (!$('#cartDrawer').classList.contains('open') && !$('#menuDrawer').classList.contains('open')) document.body.style.overflow = '';
}
$('#scrim').onclick = closeAll;
$$('[data-close]').forEach(b => b.onclick = closeAll);
$('#menuBtn').onclick = () => openDrawer('menuDrawer');
const openCart = () => { checkout = false; renderCart(); openDrawer('cartDrawer'); };
$('#cartBtn').onclick = $('#bCart').onclick = openCart;
$('#favBtn').onclick = () => { location.hash = '#/favoritos'; };
$('#menuDrawer').addEventListener('click', e => { if (e.target.closest('a')) closeAll(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeAll(); if ($('#promo')) { store.set('clouts.promoHide', Date.now()); hidePromo(); } } });
$('#menuWa').href = $('#ftrWa').href = waLink('Olá! Vim pelo site da CLOUTS.');

$('#searchForm').onsubmit = e => {
  e.preventDefault(); const v = $('#searchInput').value.trim();
  if (v) location.hash = '#/busca?q=' + encodeURIComponent(v);
  $('#searchInput').blur();
};

/* categorias (menu inferior) */
$('#bCat').onclick = () => {
  const s = showSheet(`<div class="cat-pane"><h2>Categorias</h2><div class="cats-grid in">${CATS().map(catHTML).join('')}</div></div>`, 'one');
  s.addEventListener('click', e => { if (e.target.closest('a.cat')) closeSheet(); });
};
$('#bPerfil').onclick = () => { location.hash = '#/perfil'; if (!me()) openLogin(); };

/* ---------- Login com Google ---------- */
/* Dentro do Instagram, Facebook ou TikTok o Google bloqueia o login: oferece abrir no Chrome/Safari levando o carrinho junto, ou comprar pelo WhatsApp. */
const dentroApp = () => /FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|; wv\)/i.test(navigator.userAgent);
function linkFora() {
  const u = new URL(location.href); if (cart.length) u.searchParams.set('carrinho', cart.map(i => `${i.id}~${i.tam}~${i.q}`).join(','));
  return u.href;
}
function abrirNoNavegador() {
  const url = linkFora(), semProto = url.replace(/^https?:\/\//, ''), android = /Android/i.test(navigator.userAgent);
  const abrir = android ? `intent://${semProto}#Intent;scheme=https;package=com.android.chrome;end` : `x-safari-https://${semProto}`;
  const pedido = cart.map(i => { const p = byId(i.id); return `• ${p.nome}, cód. ${p.cod}, tam. ${i.tam}, ${i.q}x`; }).join(String.fromCharCode(10));
  const s = showSheet(`<div class="login">
    <img src="img/logo.png" alt="" class="login-logo">
    <h2>Abra no ${android ? 'Chrome' : 'Safari'} para continuar</h2>
    <p class="note">O Google não permite entrar por dentro deste aplicativo. No navegador você entra e usa seus cupons${cart.length ? ', com o carrinho junto' : ''}.</p>
    ${pagBotao() ? '<p class="note"><b>Você também pode comprar aqui mesmo, sem login</b>, pagando com Pix ou cartão.</p><button class="btn btn-dark block" id="foraSemLogin" type="button">Continuar sem login</button>' : ''}
    <a class="btn btn-gold block" href="${esc(abrir)}">Abrir no navegador</a>
    <button class="btn btn-line block" id="foraCopiar" type="button">Copiar o link</button>
    <p class="note">Se o botão não abrir, toque nos três pontinhos no alto da tela e em <b>Abrir no navegador</b>.</p>
    <a class="btn btn-dark block" href="${esc(waLink('Olá! Quero comprar pelo WhatsApp.' + (pedido ? String.fromCharCode(10) + pedido : '')))}" target="_blank" rel="noopener">${ICON.chat} Comprar pelo WhatsApp</a></div>`, 'one narrow');
  if ($('#foraSemLogin', s)) $('#foraSemLogin', s).onclick = () => closeSheet();
  $('#foraCopiar', s).onclick = async () => { try { await navigator.clipboard.writeText(url); toast('Link copiado'); } catch { prompt('Copie o link:', url); } };
}
/* Carrinho que veio no link (?carrinho=ID~TAM~QTD,...): entra quando o catálogo estiver carregado. */
try { const c = new URLSearchParams(location.search).get('carrinho'); if (c) { store.set('clouts.trazer', c.slice(0, 1500)); const u = new URL(location.href); u.searchParams.delete('carrinho'); history.replaceState(null, '', u.pathname + u.search + u.hash); } } catch {}
function trazerCarrinho() {
  const c = store.get('clouts.trazer', null); if (!c || !precosOk) return;
  for (const parte of String(c).split(',')) {
    const [id, tam, q] = parte.split('~'), p = byId(id);
    if (p && p.tam.map(String).includes(tam) && !cart.some(i => i.id === id && i.tam === tam)) cart.push({ id, tam, q: Math.max(1, Math.min(20, Math.floor(Number(q)) || 1)) });
  }
  try { localStorage.removeItem('clouts.trazer'); } catch {}
  saveCart();
}
/* Boas-vindas da Black Friday: mostra a oferta na chegada (também dentro do Instagram/Facebook), sem pedir login para ver as peças.
 * Só aparece enquanto bfVale(): quando a Black Friday acaba, some sozinha e volta o aviso normal da primeira compra. */
function ofertaBf() {
  const prim = ligado('cupomPrimeira') ? primPct() : 0;
  const s = showSheet(`<div class="login oferta">
    <img src="img/logo.png" alt="" class="login-logo">
    <p class="of-tag">Black Friday CLOUTS · oferta por tempo limitado</p>
    <h2>${prim ? `Até ${BF.pct + prim}% OFF na primeira compra` : `${BF.pct}% OFF em toda a loja`}</h2>
    <ul><li><b>${BF.pct}% OFF</b> em toda a loja, já aplicado nos preços</li>${prim ? `<li><b>+ ${prim}% OFF</b> na primeira compra, entrando com o Google</li>` : ''}${CONFIG.freteGratisAcima != null ? `<li><b>Frete grátis</b> acima de ${brl(CONFIG.freteGratisAcima)} em Contagem, Betim e BH</li>` : ''}</ul>
    <p class="of-fim">Só até domingo, <b>${bfFimTxt()}</b>. Depois os preços voltam ao normal.</p>
    <button class="btn btn-gold block" id="ofVer" type="button">Ver as peças</button>
    ${prim ? `<button class="btn btn-line block" id="ofLogin" type="button">Quero meus ${prim}%</button>` : ''}</div>`, 'one narrow');
  $('#ofVer', s).onclick = () => { closeSheet(); if (location.hash !== '#/promocoes') location.hash = '#/promocoes'; };
  if (prim) $('#ofLogin', s).onclick = () => openLogin('', true);
}
function openLogin(motivo, oferta) {
  if (dentroApp()) return abrirNoNavegador();
  const s = showSheet(`<div class="login">
    <img src="img/logo.png" alt="" class="login-logo">
    <div class="brand-word on-light">CLOUTS</div>
    ${oferta ? `<div class="pr-big dk"><b>${primPct()}%</b><span>OFF</span></div>` : ''}
    <h2>${oferta ? `Ganhe ${primPct()}% OFF na primeira compra` : 'Entre na sua conta'}</h2>
    <p class="note">${motivo || (oferta ? `Crie sua conta em segundos com o Google. O cupom Primeira compra fica salvo e já vai para o seu carrinho. Vale por ${primDias()} dias.` : 'Crie sua conta em segundos com o Google para salvar favoritos e finalizar pedidos.')}</p>
    <button class="btn gbtn block" id="gBtn">${ICON.google} Continuar com Google</button>
    ${oferta ? '<button class="btn btn-line block" id="gLater" type="button">Agora não</button>' : ''}
    <p class="note" id="gMsg"></p></div>`, 'one narrow');
  if (oferta && $('#gLater', s)) $('#gLater', s).onclick = () => closeSheet();
  $('#gBtn', s).onclick = async () => {
    if (!auth()?.configured) { $('#gMsg', s).textContent = 'O login com Google será ativado assim que a configuração do Firebase for concluída (veja o LEIA-ME).'; return; }
    try { const u = await auth().signIn(); closeSheet(); posLogin(u); }
    catch (e) { $('#gMsg', s).textContent = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code) ? 'Login cancelado.' : msgLogin(e); }
  };
}
// Mensagem de erro do login com o motivo (código) e, no iPhone, a dica do Chrome.
function msgLogin(e) {
  const iphone = /iPhone|iPad|iPod/i.test(navigator.userAgent), dentro = /FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)/i.test(navigator.userAgent);
  const dica = dentro ? ' Você está dentro de outro aplicativo: abra o endereço no Chrome ou no Safari.' : iphone ? ' Se continuar, abra o site no Chrome.' : '';
  return 'Não foi possível entrar agora.' + dica + (e?.code ? ` (código: ${e.code})` : '');
}
function posLogin(u) {
  toast('Bem-vindo(a) à CLOUTS!');
  if (u.isNew && !CONFIG.pagamentoOnline) registrarConvite(u.uid);
  if (u.isNew) CloutsDB.meuCodigo(u.uid).catch(() => {}).finally(() => CloutsDB.email({ acao: 'boasvindas' })); else syncCarrinho();
}
/* Volta do login do Google no celular (a página foi para o Google e voltou). */
async function voltaDoLogin() {
  try {
    const u = await auth()?.redirectResult(); if (!u) return;
    if (u.erro) { toast(msgLogin(u.erro)); return; }
    posLogin(u);
  } catch (e) { console.warn('Login:', e); }
}
/* Ao sair da conta, apaga do aparelho o que é pessoal (carrinho, endereço, dados do cliente, cupom aplicado). */
let lastUid = null;
function limparDadosDaConta() {
  cart = []; ship = null; cupomAtivo = null;
  ['clouts.cart', 'clouts.ship', 'clouts.cliente', 'clouts.cupom', 'clouts.convidado'].forEach(k => { try { localStorage.removeItem(k); } catch {} });
  renderCart(); updateBadges();
}
function rebuildCupons() {
  cupons = [...cuponsRaw, ...(primeira ? [primeira] : [])];
  maybeGrant();
  // Entrou por um link com código de amigo: aplica sozinho na primeira vez.
  try { const sv = localStorage.getItem('clouts.codigo'); if (sv && !temBemVindo() && me()) aplicarCodigo(sv).then(r => { if (r.ok) toast('Código de amigo aplicado! Você ganhou 10% OFF na primeira compra.'); else if (r.msg?.startsWith('Código não') || r.msg?.startsWith('Você não') || r.msg?.startsWith('Não foi possível usar')) localStorage.removeItem('clouts.codigo'); }); } catch {}
  if (cupomAtivo && !cupomObj()) { cupomAtivo = null; store.set('clouts.cupom', null); }
  if (!cupomAtivo && primeira) { cupomAtivo = 'PRIMEIRA'; store.set('clouts.cupom', cupomAtivo); }
  if (routeKey === 'cupons') viewCupons(); if (routeKey === 'perfil') viewPerfil();
  if ($('#cartDrawer').classList.contains('open')) renderCart();
  if (cuponsRaw.length) hidePromo();
  renderPcBar();
}
function onUser(u) {
  if (u) lastUid = u.uid; else if (lastUid) { lastUid = null; limparDadosDaConta(); }
  favs =store.get(favKey(), []).filter(byId);
  $('#bPerfilLbl').textContent = u ? (u.nome.split(' ')[0] || 'Conta').slice(0, 10) : 'Perfil';
  updateBadges();
  if (routeKey === 'perfil') viewPerfil();
  if (routeKey === 'favoritos') viewFavs();
  if (routeKey === 'pedidos') viewPedidos();
  if (u && $('#sheet').querySelector('.login')) closeSheet();
  stopCupons?.(); stopCupons = null; stopConv?.(); stopConv = null; stopPed?.(); stopPed = null; cupons = []; cuponsRaw = []; pedidosMeus = null; primeira = null; cuponsLoaded = false; refN = 0; meuCod = null; onCompra(); renderPcBar();
  if (u && window.CloutsDB) CloutsDB.pedidos(u.uid, l => { pedidosMeus = l; calcPrimeira(); onCompra(); }, () => {}).then(f => { stopPed = f; });
  if (u && window.CloutsDB) CloutsDB.meuCodigo(u.uid).then(c => { meuCod = c; updateInvite(); if (routeKey === 'cupons') viewCupons(); }).catch(() => {});
  if (u && window.CloutsDB) CloutsDB.cupons(u.uid, list => { cuponsRaw = list; cuponsLoaded = true; rebuildCupons(); }, () => {}).then(f => { stopCupons = f; });
  if (u && window.CloutsDB) CloutsDB.convites(u.uid, n => { refN = n; maybeGrant(); updateInvite(); if (routeKey === 'cupons') viewCupons(); }, () => {}).then(f => { stopConv = f; });
  if (u && pendingShare) { pendingShare = false; hidePromo(); openInvite(); }
  if (u && checkout) renderCart();
}

/* ---------- Compartilhar e ganhar cupom ---------- */
const SHARE = { title: 'CLOUTS', text: 'Conheça a CLOUTS: calças femininas e masculinas. Vista seu melhor.', url: location.origin + '/' };
function promoWanted() {
  if (!auth()?.configured) return false;
  if (!jaComprou()) return false;
  if (cupons.some(c => c.origem !== 'primeira')) return false;
  const h = store.get('clouts.promoHide', 0); return !h || Date.now() - h > 24 * 3600 * 1000;
}
function showPromo(force) {
  if (!ligado('cupomAmigo') && !ligado('cupomBemvindo')) return;
  if (!force && (!promoWanted() || !ligado('popupConvite'))) return;
  if ($('#promo')) return;
  const el = document.createElement('div'); el.id = 'promo'; el.className = 'promo-ov';
  el.innerHTML = `<div class="promo-card" role="dialog" aria-modal="true" aria-labelledby="prT">
    <button class="pr-x" id="prX" aria-label="Fechar">${ICON.x}</button>
    <div class="pr-big"><b>5–20%</b><span>OFF</span></div>
    <h2 id="prT">Convide amigos e ganhe desconto</h2>
    <p>Seu amigo usa o seu código e ganha <b>10% OFF</b>. Você ganha de <b>5% a 20%</b>: <b>1 amigo</b> = 5% · <b>5</b> = 10% · <b>10</b> = 20%<br>${CONFIG.pagamentoOnline ? 'Cada amigo entra pelo seu link e faz a primeira compra.' : 'Cada amigo entra com o Google pelo seu link.'}</p>
    <button class="btn btn-gold block" id="prGo">Quero meu desconto</button></div>`;
  document.body.appendChild(el);
  const close = () => { store.set('clouts.promoHide', Date.now()); hidePromo(); };
  $('#prGo').onclick = () => shareStore();
  $('#prX').onclick = close;
  el.addEventListener('mousedown', e => { if (e.target === el) close(); });
  requestAnimationFrame(() => { el.classList.add('on'); $('#prGo').focus({ preventScroll: true }); });
}
function hidePromo() { const el = $('#promo'); if (el) { el.classList.remove('on'); setTimeout(() => el.remove(), 350); } }
function registrarConvite(uid, refDireto) {
  let ref = refDireto || null; if (!ref) { try { ref = localStorage.getItem('clouts.ref'); } catch {} }
  if (!ref || ref === uid) return;
  CloutsDB.registrarConvite(ref, uid).catch(() => {}).finally(() => { try { localStorage.removeItem('clouts.ref'); } catch {} });
}
function maybeGrant() {
  const u = me(); if (!u || !cuponsLoaded || granting) return;
  const pct = tierPct(refN); if (!pct) return;
  const c = meuCupom(); if (c && (c.usado || c.percent >= pct)) return;
  granting = true;
  CloutsDB.darCupom(u.uid, pct).then(r => {
    if (r === 'novo') { hidePromo(); toast(`Seu cupom de ${pct}% OFF foi liberado!`); }
    else if (r === 'subiu') toast(`Seu cupom subiu para ${pct}% OFF!`);
  }).catch(() => {}).finally(() => { granting = false; });
}
const inviteLink = () => meuCod ? `${location.origin}/?codigo=${meuCod}` : `${location.origin}/?ref=${me().uid}`;
function progInner() {
  const c = meuCupom(), n = Math.min(refN, REF_MAX), pct = tierPct(refN);
  if (c?.usado) return `<p class="iv-done"><b>Você já usou seu cupom.</b> O benefício vale uma vez por cliente.</p>`;
  return `<div class="prog-h"><b>${pct ? `Seu desconto agora: ${pct}% OFF` : 'Convide seus amigos'}</b><span>${n} ${n === 1 ? 'amigo' : 'amigos'}</span></div>
    <div class="prog-bar"><i style="width:${n / REF_MAX * 100}%"></i></div>
    <ul class="tiers">${TIERS.map(t => `<li class="${refN >= t.n ? 'ok' : ''}"><b>${t.p}% OFF</b><span>${t.n} ${t.n === 1 ? 'amigo' : 'amigos'}</span></li>`).join('')}</ul>`;
}
function progressHTML() {
  return `<div class="prog"><div class="prog-w">${progInner()}</div>${meuCupom()?.usado ? '' : `<p class="note">${CONFIG.pagamentoOnline ? 'Cada amigo precisa entrar pelo seu link e fazer a primeira compra.' : 'Cada amigo precisa criar a conta com o Google pelo seu link.'}</p><button class="btn btn-gold" data-invite>Ver meu link de convite</button>`}</div>`;
}
function updateInvite() {
  const s = $('#sheet .invite'); if (!s) return;
  if ($('#ivCode', s)) { $('#ivCode', s).textContent = meuCod || '…'; if ($('#ivLink', s)) $('#ivLink', s).value = inviteLink(); }
  $('.prog-w', s).innerHTML = progInner();
  $('.iv-act', s).hidden = !!meuCupom()?.usado;
}
function openInvite(novo) {
  const u = me(); if (!u) return;
  const link = inviteLink(), texto = `${SHARE.text} Use meu código ${meuCod || ''} e ganhe 10% OFF na primeira compra: ${link}`;
  const s = showSheet(`<div class="invite">${novo ? '<p class="unlock">Novo cupom desbloqueado!</p>' : ''}<div class="pr-big dk"><b>20%</b><span>OFF</span></div>
    <h2>Convide amigos e ganhe desconto</h2>
    <p class="note">${CONFIG.pagamentoOnline ? 'Cada amigo que entrar pelo seu link e fizer a primeira compra conta 1.' : 'Cada amigo que criar a conta com o Google pelo seu link conta 1.'} Seu desconto sobe sozinho e vale uma vez, no seu primeiro pedido com cupom.</p>
    <div class="prog"><div class="prog-w"></div></div>
    <div class="mycode"><small>Seu código de amigo</small><b id="ivCode">${esc(meuCod || '…')}</b><button class="btn btn-line sm" id="ivCopyCode" type="button">Copiar código</button></div>
    <div class="iv-act"><input id="ivLink" readonly value="${esc(link)}" aria-label="Seu link de convite">
      <button class="btn btn-gold block" id="ivShare">Compartilhar meu link</button>
      <button class="btn btn-line block" id="ivCopy">Copiar link</button></div></div>`, 'one narrow');
  updateInvite();
  $('#ivShare', s).onclick = async () => {
    if (navigator.share) { try { await navigator.share({ title: SHARE.title, text: SHARE.text + ' Entre pelo meu link:', url: link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank', 'noopener');
  };
  $('#ivCopyCode', s).onclick = async () => { if (!meuCod) return toast('Gerando seu código…'); try { await navigator.clipboard.writeText(meuCod); toast('Código copiado'); } catch { toast(meuCod); } };
  $('#ivCopy', s).onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Link copiado'); } catch { $('#ivLink', s).select(); toast('Selecione e copie o link'); } };
}
function shareStore() {
  if (!auth()?.configured) return;
  if (!me()) { pendingShare = true; hidePromo(); openLogin('Entre com o Google para gerar seu link e ganhar de 5% a 20% OFF ao convidar amigos.'); return; }
  if (!jaComprou()) { toast('O convite de amigos é liberado depois da sua primeira compra.'); return; }
  hidePromo(); openInvite();
}
document.addEventListener('click', e => { if (e.target.closest('[data-invite]')) openInvite(); });

/* ---------- Detalhe do produto ---------- */
/* Foto em tela cheia: beliscar (2 dedos) ou rolar o mouse para ampliar, toque duplo alterna zoom, arrastar move, deslizar troca de foto. */
function abrirZoom(list, i0) {
  let i = i0, sc = 1, tx = 0, ty = 0, d0 = 0, sc0 = 1, lastTap = 0, sx = 0, sy = 0, moved = false, px = 0, py = 0;
  const pts = new Map(), el = document.createElement('div');
  el.className = 'zoom'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Foto ampliada');
  el.innerHTML = '<img alt=""><button class="zm-x" aria-label="Fechar">×</button><button class="zm-n prev" aria-label="Foto anterior">‹</button><button class="zm-n next" aria-label="Próxima foto">›</button><span class="zm-c"></span><span class="zm-h">Toque duas vezes ou use dois dedos para ampliar</span>';
  const im = el.querySelector('img');
  const ap = () => { im.style.transform = `translate(${tx}px,${ty}px) scale(${sc})`; };
  const fit = () => { if (sc <= 1) { sc = 1; tx = ty = 0; } else { const w = im.clientWidth * (sc - 1) / 2, h = im.clientHeight * (sc - 1) / 2; tx = Math.max(-w, Math.min(w, tx)); ty = Math.max(-h, Math.min(h, ty)); } ap(); };
  const show = k => { i = (k + list.length) % list.length; im.src = list[i]; sc = 1; tx = ty = 0; ap(); el.querySelector('.zm-c').textContent = list.length > 1 ? `${i + 1}/${list.length}` : ''; el.querySelectorAll('.zm-n').forEach(b => b.hidden = list.length < 2); };
  const key = e => { if (e.key === 'Escape') fechar(); else if (e.key === 'ArrowRight') show(i + 1); else if (e.key === 'ArrowLeft') show(i - 1); };
  const fechar = () => { el.remove(); document.removeEventListener('keydown', key); };
  el.querySelector('.zm-x').onclick = fechar; el.querySelector('.prev').onclick = () => show(i - 1); el.querySelector('.next').onclick = () => show(i + 1);
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  el.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { d0 = dist(); sc0 = sc; } else { sx = px = e.clientX; sy = py = e.clientY; moved = false; }
  });
  el.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && d0) { sc = Math.max(1, Math.min(5, sc0 * dist() / d0)); moved = true; fit(); }
    else if (pts.size === 1) { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 8) moved = true; if (sc > 1) { tx += e.clientX - px; ty += e.clientY - py; fit(); } px = e.clientX; py = e.clientY; }
  });
  const up = e => {
    if (!pts.has(e.pointerId)) return; const was = pts.size; pts.delete(e.pointerId); if (was === 2) { d0 = 0; return; }
    if (e.type === 'pointercancel') return;
    const dx = e.clientX - sx;
    if (!moved) { const now = Date.now(); if (now - lastTap < 320) { sc = sc > 1 ? 1 : 2.5; tx = ty = 0; fit(); lastTap = 0; } else lastTap = now; }
    else if (sc === 1 && Math.abs(dx) > 60 && list.length > 1) show(i + (dx < 0 ? 1 : -1));
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', e => { e.preventDefault(); sc = Math.max(1, Math.min(5, sc * Math.exp(-e.deltaY * 0.0022))); fit(); }, { passive: false });
  document.addEventListener('keydown', key); document.body.appendChild(el); show(i);
  setTimeout(() => el.querySelector('.zm-h')?.remove(), 3500);
}

/* "Solicitar peça": quando o tamanho não existe (ou a peça esgotou), o cliente pede e a loja compra no fornecedor. */
const indisponiveis = p => soldOut(p) ? sizesAll(p) : sizesAll(p).filter(t => !(p.tam || []).includes(t));
const soliciteHTML = p => indisponiveis(p).length ? `<div class="req" id="reqBox"><button class="btn btn-line block" id="reqBtn" type="button">${soldOut(p) ? 'Peça esgotada? Solicitar esta peça' : 'Não achou o seu tamanho? Solicitar peça'}</button></div>` : '';
function bindSolicite(p, sheet) {
  const box = $('#reqBox', sheet); if (!box) return;
  const pedidas = () => store.get('clouts.solic', []);
  $('#reqBtn', sheet).onclick = () => {
    if (!me()) { openLogin('Entre com o Google para solicitar a peça. Avisamos você por e-mail quando ela chegar.'); return; }
    const lista = indisponiveis(p), jaPediu = t => pedidas().includes(`${p.id}_${t}`), tel0 = String((store.get('clouts.cliente', {}) || {}).tel || '').replace(/\D/g, '');
    box.innerHTML = `<div class="req-f"><b>Qual tamanho você quer?</b>
      <div class="sizes">${lista.map(t => `<button type="button" class="sz" data-rt="${t}" ${jaPediu(t) ? 'disabled title="Você já pediu este tamanho"' : ''}>${t}${jaPediu(t) ? ' ✓' : ''}</button>`).join('')}</div>
      <label class="f" for="reqTel">WhatsApp (opcional, para avisarmos mais rápido)<input id="reqTel" inputmode="tel" autocomplete="tel" maxlength="16" placeholder="(31) 99999-9999" value="${esc(tel0)}"></label>
      <button class="btn btn-gold block" id="reqOk" type="button">Enviar solicitação</button><p class="note" id="reqMsg" aria-live="polite"></p></div>`;
    let tam = null; $$('[data-rt]', box).forEach(b => b.onclick = () => { tam = b.dataset.rt; $$('[data-rt]', box).forEach(x => x.classList.toggle('on', x === b)); $('#reqMsg', box).textContent = ''; });
    if (lista.length === 1 && !jaPediu(lista[0])) $('[data-rt]', box).click();
    $('#reqOk', box).onclick = async () => {
      const m = $('#reqMsg', box); m.className = 'note';
      if (!tam) { m.className = 'note bad'; m.textContent = 'Escolha o tamanho.'; return; }
      let w = $('#reqTel', box).value.replace(/\D/g, ''); if (w && w.length <= 11) w = '55' + w;
      if (w && (w.length < 12 || w.length > 15)) { m.className = 'note bad'; m.textContent = 'Confira o WhatsApp (DDD + número).'; return; }
      const b = $('#reqOk', box); b.disabled = true; b.textContent = 'Enviando…';
      try {
        const r = await CloutsDB.solicitar(p, tam, w);
        store.set('clouts.solic', [...new Set([...pedidas(), `${p.id}_${tam}`])]);
        track('solicitar_peca', null, { ga: { item_id: p.cod, tamanho: tam } });
        box.innerHTML = `<div class="req-f ok"><b>${r === 'existe' ? 'Você já tinha pedido esta peça.' : 'Solicitação enviada!'}</b><span>Vamos comprar e avisar você por e-mail${w ? ' (e no WhatsApp)' : ''} quando o tamanho ${esc(tam)} chegar.</span></div>`;
      } catch (e) { b.disabled = false; b.textContent = 'Enviar solicitação'; m.className = 'note bad'; m.textContent = 'Não foi possível enviar agora. Tente de novo.'; }
    };
  };
}
/* Guia de medidas do painel (Site → Guia de medidas): linhas separadas por vírgula; a 1ª linha é o cabeçalho. */
function guiaHTML() {
  const linhas = String(loja.guiaMedidas || '').split('\n').map(l => l.split(',').map(c => c.trim())).filter(l => l.some(Boolean));
  if (linhas.length < 2) return '';
  const [h, ...rest] = linhas;
  return `<div class="guia"><table><thead><tr>${h.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rest.map(l => `<tr>${l.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function openSheet(id) {
  const p = byId(id); if (!p) return;
  let sel = null;
  track('view_item', 'ViewContent', { ga: { currency: 'BRL', value: p.preco, items: [trkItem(p)] }, fb: { content_ids: [p.cod], content_name: p.nome, content_type: 'product', value: p.preco, currency: 'BRL' } });
  // Cores: peças com a mesma REF são a mesma peça em cores diferentes (ex.: 113216-1, 113216-2...).
  const cores = p.ref ? PRODUTOS.filter(x => x.ref === p.ref && x.secao === p.secao) : [];
  const sheet = showSheet(`
    <div class="gal"><div class="gal-vw"><img class="gal-main" src="${esc(foto(p.img, 1000))}" alt="${esc(p.nome)}"><button class="gal-nv prev" hidden aria-label="Foto anterior">‹</button><button class="gal-nv next" hidden aria-label="Próxima foto">›</button><span class="gal-ct" hidden></span><span class="gal-zm" aria-hidden="true">Toque para ampliar</span></div><div class="gal-th" hidden></div></div>
    <div class="pinfo">
      <div class="cod">CÓDIGO ${esc(p.cod)}${p.ref ? ` · REF. ${esc(p.ref)}` : ''}</div>
      <h2>${esc(p.nome)}</h2>
      ${priceHTML(p)}
      <div class="specs"><span>${p.secao === 'feminino' ? 'Feminino' : 'Masculino'}</span><span>${esc(p.modelo)}</span>
        ${p.lycra ? `<span>Lycra ${p.lycra}%</span>` : ''}${p.cor ? `<span>Cor: ${esc(p.cor)}</span>` : ''}${p.tecido ? `<span>${esc(p.tecido)}</span>` : ''}
        ${p.premium ? '<span>Premium</span>' : ''}${p.diamond ? '<span>Diamond</span>' : ''}</div>
      ${cores.length > 1 ? `<div><div class="lbl">Cor: <b>${esc(p.cor || 'Escolha')}</b></div><div class="swatches">${cores.map(c => `<button class="swc ${c.id === p.id ? 'on' : ''}" data-c="${esc(c.id)}" aria-label="Cor ${esc(c.cor || c.cod)}" title="${esc(c.cor || c.cod)}"><img src="${esc(foto(c.img, 160))}" alt=""></button>`).join('')}</div></div>` : ''}
      <div><div class="lbl">Tamanho</div><div class="sizes">${sizesAll(p).map(t => `<button class="sz" data-t="${t}" ${p.tam.includes(t) && !p.esgotado ? '' : 'disabled'}>${t}</button>`).join('')}</div><p class="stk" id="stkMsg" aria-live="polite"></p>${soliciteHTML(p)}</div>
      <div class="buy"><span class="buy-pr">${temPreco(p) ? brl(precoBf(p)) : ''}</span>${soldOut(p) ? '<button class="btn btn-dark block" disabled>Esgotado</button>' : !temPreco(p) ? `<button class="btn btn-dark block" disabled ${precosOk ? '' : `data-carregando="${esc(p.id)}"`}>${semPrecoTxt()}</button>` : `<button class="btn btn-gold block" id="addBtn">${ICON.bag} Adicionar ao carrinho</button>`}</div>
      <a class="btn btn-line block" id="duvidaTam" href="${esc(waLink('Olá! Tenho uma dúvida de tamanho na peça ' + p.cod + ' (' + p.nome + ').'))}" target="_blank" rel="noopener">${ICON.chat} Tirar dúvida do tamanho no WhatsApp</a>
      <button class="btn btn-line block" id="favSheet">${ICON.heart} <span>${favs.includes(p.id) ? 'Remover dos favoritos' : 'Favoritar'}</span></button>
      <button class="btn btn-line block" id="shareSheet" type="button">Compartilhar esta peça</button>
      <div class="fr"><span>${ICON.truck || ''} <b>Entrega</b> no Brasil todo pelos Correios</span>${selosHTML()}</div>
      <div class="acc">
        ${p.descricao ? `<details open><summary>Descrição</summary><p class="pdesc">${esc(p.descricao)}</p></details>` : ''}
        <details><summary>Tamanho e ajuste</summary>${guiaHTML()}<p>Em dúvida entre dois tamanhos? Mande sua altura e medidas no WhatsApp que a gente indica o melhor para você.</p></details>
        <details><summary>Entrega e pagamento</summary><p>Entregamos no Brasil todo pelos Correios (PAC ou Sedex). Em Contagem, Betim e Belo Horizonte você também pode retirar ou chamar um motoboy. Pagamento por Pix e cartão.</p></details>
      </div>
    </div>`);
  // Galeria (até 10 fotos): a principal está na peça; as outras ficam em produtos/{id}/fotos e carregam ao abrir.
  let gal = [p.img, ...(p.extras || [])], gi = 0;
  const gShow = i => {
    gi = (i + gal.length) % gal.length; const im = $('.gal-main', sheet), url = gal[gi];
    im.dataset.u = url; im.src = foto(url, 600);                                   // já está no cache: aparece na hora
    if (foto(url, 1000) !== foto(url, 600)) { const hi = new Image(); hi.onload = () => { if (im.dataset.u === url) im.src = hi.src; }; hi.src = foto(url, 1000); }   // troca pela versão grande quando chegar
    $$('.gal-th img', sheet).forEach((x, k) => x.classList.toggle('on', k === gi)); $('.gal-ct', sheet).textContent = `${gi + 1}/${gal.length}`;
  };
  const gDraw = () => {
    const mu = gal.length > 1;
    $('.gal-th', sheet).hidden = !mu; $('.gal-ct', sheet).hidden = !mu; $$('.gal-nv', sheet).forEach(x => x.hidden = !mu);
    $('.gal-th', sheet).innerHTML = gal.map((g, i) => `<img src="${esc(foto(g, 160))}" alt="Foto ${i + 1}" class="${i === gi ? 'on' : ''}" data-i="${i}">`).join('');
    $$('.gal-th img', sheet).forEach(im => im.onclick = () => gShow(+im.dataset.i)); gShow(gi);
  };
  $('.gal-nv.prev', sheet).onclick = () => gShow(gi - 1); $('.gal-nv.next', sheet).onclick = () => gShow(gi + 1);
  let x0 = null; const gm = $('.gal-vw', sheet);
  gm.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  gm.addEventListener('touchend', e => { if (x0 == null || gal.length < 2) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) gShow(gi + (dx < 0 ? 1 : -1)); });
  gDraw();
  if (p.nFotos > 0 && window.CloutsDB) CloutsDB.fotos(p.id).then(ex => { if (ex.length && sheet.isConnected) { gal = [p.img, ...ex]; gDraw(); } }).catch(() => {});
  $$('.swc', sheet).forEach(b => b.onclick = () => { if (b.dataset.c !== p.id) openSheet(b.dataset.c); });
  $('.gal-main', sheet).onclick = () => abrirZoom(gal, gi);
  $$('.sz', sheet).forEach(b => b.onclick = () => { sel = b.dataset.t; $$('.sz', sheet).forEach(x => x.classList.toggle('on', x === b)); const mx = estMax(p, sel); $('#stkMsg', sheet).textContent = mx === 1 ? 'Última unidade deste tamanho!' : mx <= 3 ? `Restam só ${unid(mx)} deste tamanho` : ''; });
  if ($('#addBtn', sheet)) $('#addBtn', sheet).onclick = () => {
    if (!sel) { $$('.sz', sheet).forEach(x => { x.classList.remove('err'); void x.offsetWidth; x.classList.add('err'); }); toast('Escolha um tamanho'); return; }
    if (addToCart(p.id, sel) === false) return; closeSheet(); openCart();
  };
  bindSolicite(p, sheet);
  $('#duvidaTam', sheet).onclick = () => track('duvida_tamanho', 'Contact', { ga: { item_id: p.cod } });
  $('#shareSheet', sheet).onclick = async () => {
    const url = location.origin + '/p/' + encodeURIComponent(p.id), data = { title: p.nome + ' — CLOUTS', text: 'Olha essa peça da CLOUTS:', url };
    try { if (navigator.share) { await navigator.share(data); return; } await navigator.clipboard.writeText(url); toast('Link copiado'); } catch (e) { if (e?.name !== 'AbortError') toast('Não foi possível compartilhar'); }
  };
  $('#favSheet', sheet).onclick = () => { toggleFav(p.id); $('#favSheet span', sheet).textContent = favs.includes(p.id) ? 'Remover dos favoritos' : 'Favoritar'; };
}

function toggleFav(id) {
  favs = favs.includes(id) ? favs.filter(x => x !== id) : [...favs, id];
  saveFavs();
  $$(`[data-fav="${id}"]`).forEach(b => { b.classList.toggle('on', favs.includes(id)); b.setAttribute('aria-pressed', favs.includes(id)); });
  toast(favs.includes(id) ? 'Adicionado aos favoritos' : 'Removido dos favoritos');
}
app.addEventListener('click', e => {
  const f = e.target.closest('[data-fav]'), q = e.target.closest('[data-quick]'), c = e.target.closest('.card');
  if (f) { e.stopPropagation(); toggleFav(f.dataset.fav); if (routeKey === 'favoritos') viewFavs(); }
  else if (q) { e.stopPropagation(); openSheet(q.dataset.quick); }
  else if (c) openSheet(c.dataset.id);
});
app.addEventListener('keydown', e => { const c = e.target.closest('.card'); if (c && e.key === 'Enter' && e.target === c) openSheet(c.dataset.id); });

/* ---------- Frete por CEP (ViaCEP) ---------- */
async function lookupCep(raw) {
  const cep = String(raw).replace(/\D/g, '');
  if (cep.length !== 8) return { ok: false, msg: 'Digite um CEP com 8 números.' };
  const fmt = cep.replace(/(\d{5})(\d{3})/, '$1-$2');
  let d;
  try { d = await (await fetch(`https://viacep.com.br/ws/${cep}/json/`)).json(); }
  catch {
    // Sem acesso ao ViaCEP: identifica a cidade pela faixa do CEP (aproximado; rua e bairro ficam para o cliente digitar).
    const n = +cep, cidade = n >= 30000000 && n <= 31999999 ? 'Belo Horizonte' : n >= 32000000 && n <= 32399999 ? 'Contagem' : n >= 32600000 && n <= 32699999 ? 'Betim' : null;
    if (!cidade) return { ok: false, msg: `Não foi possível confirmar o CEP. ${CORREIOS() ? 'Tente de novo em instantes.' : 'Atendemos ' + CONFIG.cidades.join(', ') + '.'}` };
    return { ok: true, data: { cep: fmt, cidade, uf: 'MG', local: true, bairro: '', rua: '' } };
  }
  if (d.erro) return { ok: false, msg: 'CEP não encontrado.' };
  const cidade = CONFIG.cidades.find(c => norm(c) === norm(d.localidade)), local = !!cidade && d.uf === 'MG';
  if (!local && !CORREIOS()) return { ok: false, msg: `Ainda não entregamos em ${d.localidade}/${d.uf}. Atendemos ${CONFIG.cidades.join(', ')}.` };
  return { ok: true, data: { cep: fmt, cidade: local ? cidade : d.localidade, uf: d.uf || 'MG', local, bairro: d.bairro || '', rua: d.logradouro || '' } };
}
/* Entrega: própria (Contagem, Betim e BH), retirada e motoboy/Uber (combinados no WhatsApp) ou Correios PAC/Sedex (Brasil todo, preço de tabela vindo de /api/frete). O servidor recalcula tudo no pagamento. */
const LOCAIS = ['retirada', 'motoboy'], ENT_NOME = { retirada: 'Retirada com a loja', motoboy: 'Motoboy/Uber', pac: 'Correios PAC', sedex: 'Correios Sedex' };
const entTipo = () => {
  if (!ship) return null;
  const c = cotas[cotaKey()], ops = Array.isArray(c) ? c.map(o => o.tipo) : [];   // serviços dos Correios que existem para este CEP (do mais barato ao mais caro)
  return [...ops, ...(ship.local !== false ? LOCAIS : [])].includes(ship.entrega) ? ship.entrega : (ops[0] || 'pac');   // sem escolha válida: o mais barato
};
let cotas = {};   // 'cep|peças' → opções dos Correios | 'carregando' | { erro }
const cotaKey = () => ship ? String(ship.cep).replace(/\D/g, '') + '|' + cartQty() : '';
const gratisTipo = () => { if (ship?.local === false || CONFIG.freteGratisAcima == null || cartTotal() < CONFIG.freteGratisAcima) return null; const c = cotas[cotaKey()]; return Array.isArray(c) && c.length ? c[0].tipo : null; };   // acima de R$ 300 em Contagem, Betim e BH o serviço dos Correios mais barato é grátis (o servidor confere)
const freteValor = () => {
  if (!ship) return null;
  const t = entTipo();
  if (t === 'retirada' || t === 'motoboy') return 0;
  const c = cotas[cotaKey()], o = Array.isArray(c) ? c.find(x => x.tipo === t) : null;
  return o ? (t === gratisTipo() ? 0 : o.valor) : null;
};
const freteTxt = () => { const v = freteValor(); return v == null ? '—' : brl(v); };
async function carregarCotas() {
  if (!ship) return;
  const k = cotaKey(); if (cotas[k]) return;
  cotas[k] = 'carregando';
  try {
    const r = await fetch(`/api/frete?cep=${encodeURIComponent(String(ship.cep).replace(/\D/g, ''))}&q=${cartQty()}`, { cache: 'no-store' }), j = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(j.opcoes)) throw new Error(j.erro || 'Não foi possível calcular o frete dos Correios agora.');
    cotas[k] = j.opcoes;
  } catch (e) { cotas[k] = { erro: e.message || 'Não foi possível calcular o frete dos Correios agora.' }; setTimeout(() => { if (cotas[k]?.erro) delete cotas[k]; }, 20000); }
  atualizarEntrega();
}
function entBoxHTML() {
  if (!ship) return '';
  const t = entTipo(), op = (v, nome, preco, sub) => `<label><input type="radio" name="ent" value="${v}"${t === v ? ' checked' : ''}><span><b>${nome}</b><em>${preco}</em><small>${sub}</small></span></label>`;
  const c = cotas[cotaKey()], local = ship.local !== false;
  const extra = local ? op('retirada', 'Retirar com a loja', 'Grátis', 'Combinamos o local e o horário pelo WhatsApp.') + op('motoboy', 'Motoboy ou Uber', 'Grátis', 'Você chama o motoboy; combinamos a retirada pelo WhatsApp.') : '';
  if (!c || c === 'carregando') return `<div class="ent-t">Forma de entrega</div><p class="note">Consultando o frete dos Correios…</p>${extra}`;
  if (c.erro) return `<div class="ent-t">Forma de entrega</div><p class="note bad">${esc(c.erro)}</p><button type="button" class="btn btn-line sm" data-entretry>Tentar de novo</button>${extra}`;
  return `<div class="ent-t">Forma de entrega · Correios</div>${c.map(o => op(o.tipo, `${esc(o.nome)} Correios`, o.tipo === gratisTipo() ? 'Grátis' : brl(o.valor), (o.prazo ? `Prazo de até ${o.prazo} dias úteis depois da postagem.` : 'Prazo informado pelos Correios.') + (o.tipo === gratisTipo() ? ' Frete grátis acima de ' + brl(CONFIG.freteGratisAcima) + '.' : ''))).join('')}${extra}
    <p class="note">Valor igual ao da tabela dos Correios. O pedido é postado em até 2 dias úteis.</p>`;
}
function atualizarEntrega() {
  const box = $('#entBox'); if (!box || checkout) return;
  box.innerHTML = entBoxHTML(); bindEntrega();
  const g = $('#faltaGratis'); if (g) g.innerHTML = faltaTxt();
  const f = $('#fLbl'), t = $('#tLbl'), m = $('#cepMsg'); if (f) f.textContent = freteTxt(); if (t) t.textContent = brl(totalPedido()); if (m && ship) { m.classList.remove('bad'); m.textContent = shipMsg(); }
}
function bindEntrega() {
  $$('input[name="ent"]').forEach(el => el.onchange = () => { ship.entrega = el.value; store.set('clouts.ship', ship); atualizarEntrega(); });
  const r = $('[data-entretry]'); if (r) r.onclick = () => { delete cotas[cotaKey()]; atualizarEntrega(); carregarCotas(); };
}
const maskCep = v => v.replace(/\D/g, '').slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');

/* ---------- Carrinho ---------- */
function addToCart(id, tam) {
  if (!temPreco(byId(id) || {})) { toast(semPrecoTxt()); return false; }
  const it = cart.find(i => i.id === id && i.tam === tam), p0 = byId(id), mx = p0 ? estMax(p0, tam) : Infinity;
  if ((it ? it.q : 0) + 1 > mx) { toast(mx <= 1 ? 'Essa é a última unidade e já está no seu carrinho' : `Só temos ${unid(mx)} desse tamanho`); return false; }
  if (it) it.q++; else cart.push({ id, tam, q: 1 });
  saveCart(); toast('Adicionado ao carrinho');
  const p = byId(id); if (p) track('add_to_cart', 'AddToCart', { ga: { currency: 'BRL', value: p.preco, items: [trkItem(p)] }, fb: { content_ids: [p.cod], content_type: 'product', value: p.preco, currency: 'BRL' } });
}
const cartQty = () => cart.reduce((s, i) => s + i.q, 0);
const cartTotal = () => cart.reduce((s, i) => s + i.q * byId(i.id).preco, 0);

const avisosAtivos = () => avisos.filter(a => !a.expira || a.expira > Date.now());
const avisosNovos = () => avisosAtivos().filter(a => a.criado > avisoVisto);
const linkOk = l => /^#\/[a-z-]+$/.test(l || '');
const LINKS = { '#/feminino': 'Ver feminino', '#/masculino': 'Ver masculino', '#/mais-vendidos': 'Ver mais vendidos', '#/promocoes': 'Ver promoções', '#/cupons': 'Ver meus cupons', '#/entrega': 'Ver entrega' };
function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'agora'; if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24); return d === 1 ? 'ontem' : `há ${d} dias`;
}
function openAvisos() {
  const lista = avisosAtivos(), antes = avisoVisto;
  showSheet(`<div class="avisos"><h2>Avisos</h2>${lista.length ? lista.map(a => `<article class="aviso ${a.criado > antes ? 'new' : ''}">
      <div class="av-h"><span class="tag-p ${a.tipo === 'promocao' ? 'rank' : ''}">${a.tipo === 'promocao' ? 'Promoção' : 'Aviso'}</span><time>${ago(a.criado)}</time></div>
      <h3>${esc(a.titulo)}</h3><p>${esc(a.mensagem)}</p>${linkOk(a.link) ? `<a class="btn btn-gold sm" href="${esc(a.link)}">${LINKS[a.link] || 'Ver'}</a>` : ''}</article>`).join('')
    : '<div class="empty">Nenhum aviso por enquanto.<br>Quando a CLOUTS lançar uma promoção, ela aparece aqui.</div>'}</div>`, 'one');
  if (lista.length) { avisoVisto = Math.max(avisoVisto, ...lista.map(a => a.criado)); store.set('clouts.avisoVisto', avisoVisto); updateBadges(); }
}
$('#bellBtn').onclick = openAvisos;
function onAvisos(list) {
  const antigos = new Set(avisos.map(a => a.id)), novos = list.filter(a => !antigos.has(a.id) && (!a.expira || a.expira > Date.now()));
  avisos = list; store.set('clouts.avisos', list);
  if (avisosOk && novos.length) {
    toast(`${novos[0].tipo === 'promocao' ? 'Promoção' : 'Aviso'}: ${novos[0].titulo}`);
    const b = $('#bellBtn'); b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring');
  }
  avisosOk = true; updateBadges();
}

function updateBadges() {
  const n = cartQty();
  [['#cartCount', n], ['#bCartCount', n], ['#favCount', favs.length], ['#bellCount', avisosNovos().length]].forEach(([s, v]) => { const el = $(s); el.textContent = v; el.hidden = !v; });
}

let checkout = false, pixTela = null, telaCarrinho = '';
function renderCart() {
  updateBadges();
  $('#cartQtyLbl').textContent = cart.length ? `(${cartQty()} ${cartQty() === 1 ? 'item' : 'itens'})` : '';
  const body = $('#cartBody'), foot = $('#cartFoot');
  const tela = pixTela ? 'pix' : checkout ? 'dados' : 'itens'; if (tela !== telaCarrinho) { telaCarrinho = tela; $('#cartDrawer').scrollTop = 0; }   // mudou de etapa: começa do alto
  if (pixTela) return renderPix();
  if (!cart.length) {
    checkout = false;
    body.innerHTML = `<div class="empty-cart">${ICON.bag}<p><b>Seu carrinho está vazio</b></p><p>Escolha suas calças favoritas.</p></div>`;
    foot.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><a class="btn btn-dark" href="#/feminino">Feminino</a><a class="btn btn-dark" href="#/masculino">Masculino</a></div>`;
    return;
  }
  if (checkout) return renderCheckout();
  body.innerHTML = cart.map((i, idx) => {
    const p = byId(i.id), off = !p.tam.includes(i.tam) || p.esgotado, mx = estMax(p, i.tam), alem = !off && i.q > mx;
    return `<div class="ci"><img src="${esc(foto(p.img, 160))}" alt=""><div>${off ? '<div class="warn">Tamanho indisponível no momento. Remova para continuar.</div>' : alem ? `<div class="warn">Só temos ${unid(mx)} desse tamanho. Diminua a quantidade.</div>` : ''}
      <div class="t">${esc(p.nome)}</div><div class="m">Cód. ${esc(p.cod)} · Tam. ${i.tam}</div>
      <div class="ci-r"><div class="qty"><button data-dec="${idx}" aria-label="Diminuir">−</button><span>${i.q}</span><button data-inc="${idx}" aria-label="Aumentar">+</button></div>
      <b>${brl(p.preco * i.q)}</b></div><button class="rm" data-rm="${idx}">Remover</button></div></div>`;
  }).join('');
  foot.innerHTML = `<form class="cep" id="cepForm"><label for="cepIn">Calcular frete</label>
      <div><input id="cepIn" inputmode="numeric" placeholder="Seu CEP" maxlength="9" autocomplete="postal-code" value="${esc(ship?.cep || '')}"><button class="btn btn-dark" type="submit">Calcular</button></div>
      <p class="note" id="cepMsg">${shipMsg()}</p></form>
    <div class="ent" id="entBox">${entBoxHTML()}</div>
    ${cupomBox()}
    <div class="tot"><span>Subtotal</span><span>${brl(cartTotal())}</span></div>
    ${descLinhas()}
    <div class="tot"><span>Frete</span><span id="fLbl">${ship ? freteTxt() : '—'}</span></div>
    <div class="tot big"><span>Total</span><b id="tLbl">${brl(totalPedido())}</b></div>
    <p class="note falta" id="faltaGratis">${faltaTxt()}</p>
    <button class="btn btn-gold block" id="goCheckout">Finalizar pedido</button>${auth()?.configured && !me() ? `<a class="btn btn-dark block" id="waDireto" href="${esc(waLink(msgCarrinho()))}" target="_blank" rel="noopener">${ICON.chat} Comprar pelo WhatsApp, sem cadastro</a>` : ''}${selosHTML()}`;
  bindCupom(); bindEntrega(); carregarCotas();
  if ($('#waDireto')) $('#waDireto').onclick = e => {   // compra pela conversa, sem login: o link é montado na hora do toque (CEP e entrega podem ter mudado)
    if (cart.some(i => { const p = byId(i.id); return !p.tam.includes(i.tam) || p.esgotado || i.q > estMax(p, i.tam); })) { e.preventDefault(); toast('Ajuste os itens indisponíveis do carrinho'); return; }
    e.currentTarget.href = waLink(msgCarrinho());
    track('generate_lead', 'Lead', { ga: { currency: 'BRL', value: totalPedido(), items: cart.map(i => trkItem(byId(i.id), i.q)) }, fb: { value: totalPedido(), currency: 'BRL', content_type: 'product', content_ids: cart.map(i => byId(i.id).cod) } });
  };
  $('#cepIn').oninput = e => { e.target.value = maskCep(e.target.value); };
  $('#cepForm').onsubmit = async e => {
    e.preventDefault(); const m = $('#cepMsg'); m.textContent = 'Consultando…';
    const r = await lookupCep($('#cepIn').value);
    if (!r.ok) { ship = null; store.set('clouts.ship', null); m.textContent = r.msg; m.classList.add('bad'); $('#fLbl').textContent = '—'; $('#tLbl').textContent = brl(totalPedido()); $('#entBox').innerHTML = ''; return; }
    ship = { ...ship, ...r.data, ...(ship?.cep !== r.data.cep ? { entrega: null } : {}) }; store.set('clouts.ship', ship);
    atualizarEntrega(); carregarCotas();
  };
  $('#goCheckout').onclick = () => {
    if (cart.some(i => { const p = byId(i.id); return !p.tam.includes(i.tam) || p.esgotado || i.q > estMax(p, i.tam); })) { toast('Ajuste os itens indisponíveis do carrinho'); return; }
    if (auth()?.configured && !me() && !pagBotao()) { openLogin('Entre com sua conta Google para finalizar o pedido.'); return; }   // com pagamento online dá para comprar sem login
    if (!ship || freteValor() == null) { $('#cepMsg').textContent = 'Informe seu CEP para calcular o frete.'; $('#cepMsg').classList.add('bad'); $('#cepIn').focus(); return; }
    checkout = true; renderCart();
  };
}
/* Quanto falta para o frete grátis (só aparece enquanto o CEP não for de fora de Contagem, Betim e BH). */
function faltaTxt() {
  if (CONFIG.freteGratisAcima == null || ship?.local === false) return '';
  const f = CONFIG.freteGratisAcima - cartTotal();
  return f > 0.004 ? `Faltam <b>${brl(f)}</b> para o <b>frete grátis</b> em Contagem, Betim e BH.` : '<b>Frete grátis liberado</b> para Contagem, Betim e BH.';
}
/* Selos de confiança (peça e carrinho). Os de pagamento só aparecem com o pagamento online ligado. */
const selosHTML = () => `<ul class="selos"><li><a href="/trocas.html" target="_blank" rel="noopener">Troca ou devolução em até 7 dias</a></li>${pagBotao() ? '<li>Pix e cartão pelo Mercado Pago</li><li>Compra sem cadastro</li>' : ''}</ul>`;
/* Mensagem do botão "Comprar pelo WhatsApp, sem cadastro". */
function msgCarrinho() {
  const nl = String.fromCharCode(10), v = freteValor();
  const l = ['Olá! Quero comprar pelo WhatsApp.', '', ...cart.map(i => { const p = byId(i.id); return `• ${p.nome}, cód. ${p.cod}, tam. ${i.tam}, ${i.q}x ${brl(p.preco)}`; }), '', `Subtotal: ${brl(cartTotal())}`];
  if (bfObj()) l.push(`Black Friday (${BF.pct}% OFF): − ${brl(descontoBf())}`);
  if (ship) l.push(`CEP: ${ship.cep}${ship.cidade ? ' (' + ship.cidade + ')' : ''}`);
  l.push(v == null ? 'Frete: a combinar' : `Entrega (${ENT_NOME[entTipo()]}): ${v ? brl(v) : 'grátis'}`, `Total${v == null ? ' sem o frete' : ''}: ${brl(totalPedido())}`);
  return l.join(nl);
}
function cupomBox() {
  if (!auth()?.configured) return '';
  const c = cupomObj(), b = bfObj();
  const card = (nome, pct, sub, on, btn) => `<div class="cp${on ? ' on' : ''}"><div><b>${nome} · ${pct}% OFF</b><small>${on ? 'Aplicado ✓ ' : ''}${sub}</small></div>${btn}</div>`;
  const bf = bfVale() ? card('Black Friday', BF.pct, `Em toda a loja, até domingo (${bfFimTxt()}). Soma com o seu cupom.`, true, '') : '';
  let cards = '', extra = '';
  if (!me()) extra = ligado('cupomPrimeira') ? `<button type="button" id="cupomPrim">Entre com o Google e ganhe ${primPct()}% OFF na primeira compra</button>` : `<button type="button" id="cupomLogin">Tem cupom? Entre para usar</button>`;
  else {
    const dis = cupons.filter(x => !x.usado && cupomLigado(x));
    cards = dis.map(x => { const on = !!c && c.codigo === x.codigo; return card(esc(cupNome(x.codigo)), x.percent, x.expira ? restoTxt(x.expira) : 'Vale para todo o pedido, sem o frete.', on, on ? '<button type="button" id="cupomRm">Remover</button>' : `<button type="button" data-resgatar="${esc(x.codigo)}">Resgatar</button>`); }).join('');
    if (c?.camp) cards += card(esc(c.codigo), c.percent, 'Código promocional.', true, '<button type="button" id="cupomRm">Remover</button>');
    if (!dis.length && !c && ligado('cupomAmigo')) extra += '<button type="button" id="cupomShare">Convide amigos e ganhe até 20% OFF</button>';
    if (ligado('campanhas') && !c?.camp) extra += `<form class="cupom-camp" id="campForm"><input id="campIn" maxlength="20" autocomplete="off" autocapitalize="characters" placeholder="Código promocional"><button class="btn btn-dark sm" type="submit">Aplicar</button><p class="note" id="campMsg"></p></form>`;
  }
  const t = (c?.percent || 0) + (b?.percent || 0), soma = c && b ? `<p class="cp-sum">Juntos: <b>${t}% OFF</b> no seu pedido</p>` : '';
  return `${bf || cards ? `<div class="cps"><div class="cps-t">Cupons disponíveis</div>${bf}${cards}${soma}</div>` : ''}${extra ? `<div class="cupom">${extra}</div>` : ''}`;
}
function bindCupom() {
  const on = (id, f) => { const el = $(id); if (el) el.onclick = f; };
  on('#cupomRm', () => { cupomAtivo = null; campAtiva = null; store.set('clouts.cupom', null); store.set('clouts.camp', null); renderCart(); });
  on('#cupomLogin', () => openLogin('Entre com o Google para usar seus cupons.'));
  on('#cupomPrim', () => openLogin('', true));
  on('#cupomShare', () => shareStore());
  $$('[data-resgatar]').forEach(el => el.onclick = () => { cupomAtivo = el.dataset.resgatar; campAtiva = null; store.set('clouts.cupom', cupomAtivo); store.set('clouts.camp', null); renderCart(); toast('Cupom resgatado'); });
  const cf = $('#campForm'); if (cf) cf.onsubmit = async e => {
    e.preventDefault(); const m = $('#campMsg'); m.className = 'note'; m.textContent = 'Validando…';
    const r = await aplicarCampanha($('#campIn').value); if (r.ok) { toast(`Código aplicado: ${r.percent}% OFF`); renderCart(); } else { m.className = 'note bad'; m.textContent = r.msg; }
  };
}
const shipMsg = () => !ship ? 'Entregamos no Brasil todo. Informe seu CEP.'
  : `Entrega em ${ship.cidade}/${ship.uf || 'MG'}${ship.local !== false && ship.bairro ? ' · ' + ship.bairro : ''}${ship.local === false ? ' pelos Correios' : ''}.`;
$('#cartBody').addEventListener('click', e => {
  const t = e.target;
  if (t.dataset.inc != null) { const i = cart[t.dataset.inc], p = byId(i.id), mx = p ? estMax(p, i.tam) : Infinity; if (i.q + 1 > mx) { toast(mx <= 1 ? 'Só temos 1 unidade desse tamanho' : `Só temos ${unid(mx)} desse tamanho`); return; } i.q++; }
  else if (t.dataset.dec != null) { const i = cart[t.dataset.dec]; if (--i.q <= 0) cart.splice(t.dataset.dec, 1); }
  else if (t.dataset.rm != null) cart.splice(t.dataset.rm, 1);
  else return;
  saveCart();
});

function renderCheckout() {
  const saved = store.get('clouts.cliente', {}), u = me();
  const semLogin = !u && !!auth()?.configured && pagBotao();
  $('#cartBody').innerHTML = `<form class="form" id="ckForm" novalidate>
    ${semLogin && ligado('cupomPrimeira') ? `<div class="cupom"><button type="button" id="ckLogin">Entrar com o Google e ganhar ${primPct()}% OFF na primeira compra</button></div><p class="note">Ou preencha abaixo e compre sem login.</p>` : ''}
    ${semLogin ? `<label>E-mail<input name="email" type="email" inputmode="email" autocomplete="email" placeholder="Para receber a confirmação" required value="${esc(saved.email || '')}"></label>` : ''}
    <label>Nome completo<input name="nome" autocomplete="name" required value="${esc(saved.nome || u?.nome || '')}"></label>
    <label>WhatsApp<input name="tel" type="tel" inputmode="tel" autocomplete="tel" placeholder="(31) 90000-0000" required value="${esc(saved.tel || '')}"></label>
    <div class="two"><label>CEP<input name="cep" inputmode="numeric" maxlength="9" required value="${esc(ship.cep)}"></label><label>Cidade<input name="cidade" readonly value="${esc(ship.cidade)}${ship.local === false ? '/' + esc(ship.uf) : ''}"></label></div>
    <div class="two"><label>Rua<input name="rua" autocomplete="street-address" required value="${esc(ship.rua || saved.rua || '')}"></label><label>Número<input name="num" inputmode="numeric" required value="${esc(saved.num || '')}"></label></div>
    <div class="two"><label>Bairro<input name="bairro" required value="${esc(ship.bairro || saved.bairro || '')}"></label><label>Complemento<input name="comp" value="${esc(saved.comp || '')}"></label></div>
    <fieldset class="pay"${pagBotao() ? ' hidden' : ''}><legend>Forma de pagamento</legend>
      <label class="opt"><input type="radio" name="pag" value="Pix" checked><span>${ICON.pix}<b>Pix</b><small>Aprovação imediata. Enviamos a chave/QR Code no WhatsApp.</small></span></label>
      <label class="opt"><input type="radio" name="pag" value="Cartão de crédito"><span>${ICON.card}<b>Cartão de crédito</b><small>Enviamos o link seguro de pagamento no WhatsApp.</small></span></label>
    </fieldset></form>`;
  $('#cartFoot').innerHTML = `<div class="tot"><span>Subtotal</span><span>${brl(cartTotal())}</span></div>
    ${descLinhas()}
    <div class="tot"><span>Frete (${esc(ENT_NOME[entTipo()])})</span><span id="ckFrete">${freteTxt()}</span></div>
    <div class="tot big"><span>Total</span><b id="ckTotal">${brl(totalPedido())}</b></div>
    ${pagBotao() ? `<button class="btn btn-gold block" id="payPix">${ICON.pix} Pagar com Pix</button>
    <button class="btn btn-dark block" id="payMp">${ICON.card} Pagar com cartão</button>
    ${ship.local !== false ? `<button class="btn btn-line block" id="sendWa">${ICON.chat} Prefiro finalizar pelo WhatsApp</button>` : ''}`
      : (ship.local !== false ? `<button class="btn btn-gold block" id="sendWa">${ICON.chat} Enviar pedido no WhatsApp</button>` : '<p class="note bad">Para entregas fora de Contagem, Betim e Belo Horizonte, o pagamento precisa ser online.</p>')}
    <button class="btn block link" id="backCart">← Voltar ao carrinho</button>${selosHTML()}`;
  const f = $('#ckForm');
  f.elements.cep.oninput = e => { e.target.value = maskCep(e.target.value); };
  f.elements.cep.onchange = async e => {
    const r = await lookupCep(e.target.value);
    if (!r.ok) { toast(r.msg); e.target.classList.add('err'); return; }
    e.target.classList.remove('err');
    if (r.data.cep === ship.cep) return;
    ship = { ...ship, ...r.data, entrega: null }; store.set('clouts.ship', ship);   // outro CEP: a entrega e o frete mudam, então volta ao carrinho para conferir
    checkout = false; renderCart(); toast('CEP alterado. Confira a forma de entrega e o frete.');
  };
  $('#backCart').onclick = () => { checkout = false; renderCart(); };
  if ($('#ckLogin')) $('#ckLogin').onclick = () => { guardarCliente(); openLogin('', true); };
  if ($('#sendWa')) $('#sendWa').onclick = sendOrder;
  if ($('#payMp')) $('#payMp').onclick = () => payMp('cartao');
  if ($('#payPix')) $('#payPix').onclick = () => payMp('pix');
}
/* Guarda o que já foi digitado (usado ao pagar e ao sair da tela para entrar com o Google). */
function guardarCliente() {
  const f = $('#ckForm'); if (!f) return;
  const d = Object.fromEntries(new FormData(f)), antes = store.get('clouts.cliente', {});
  store.set('clouts.cliente', { nome: d.nome, tel: d.tel, rua: d.rua, num: d.num, bairro: d.bairro, comp: d.comp, email: d.email ?? antes.email });
}
/* Pagamento online: o servidor (api/checkout.js) recalcula preço, frete e cupom e devolve o link do Mercado Pago. */
let pagando = false;
async function payMp(metodo) {
  const f = $('#ckForm'), d = Object.fromEntries(new FormData(f)); let ok = true;
  ['nome', 'tel', 'cep', 'rua', 'num', 'bairro'].forEach(k => { const el = f.elements[k]; const bad = !String(d[k] || '').trim(); el.classList.toggle('err', bad); if (bad) ok = false; });
  if (!ok) { toast('Preencha os campos obrigatórios'); return; }
  const logado = !!me();
  if (!logado) {
    const em = f.elements.email, ruimEm = !/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(String(d.email || '').trim()), ruimTel = String(d.tel).replace(/\D/g, '').length < 10;
    em?.classList.toggle('err', ruimEm); f.elements.tel.classList.toggle('err', ruimTel);
    if (ruimEm || ruimTel) { toast(ruimEm ? 'Confira o seu e-mail' : 'Informe o WhatsApp com DDD'); (ruimEm ? em : f.elements.tel)?.focus(); return; }
  }
  if (pagando) return;
  const btn = $(metodo === 'pix' ? '#payPix' : '#payMp'), outro = $(metodo === 'pix' ? '#payMp' : '#payPix'), txt = btn.innerHTML; pagando = true; btn.disabled = true; if (outro) outro.disabled = true; btn.textContent = metodo === 'pix' ? 'Gerando o Pix…' : 'Abrindo o pagamento…';
  try {
    const token = logado ? await window.CloutsAuth.token() : null; if (logado && !token) throw new Error('Entre de novo na sua conta Google para pagar.');
    guardarCliente();
    let ref = null; try { ref = localStorage.getItem('clouts.ref'); } catch {}
    const r = await fetch('/api/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify({ metodo, entrega: entTipo(), freteVisto: freteValor(), itens: cart.map(i => ({ id: i.id, tam: i.tam, q: i.q })), cupom: logado ? cupomObj()?.codigo || null : null, bf: !!bfObj(), ref,
        anterior: logado ? undefined : store.get('clouts.convidado', [])[0],
        cliente: { nome: d.nome, tel: d.tel, rua: d.rua, num: d.num, bairro: d.bairro, comp: d.comp, cep: d.cep, email: logado ? undefined : d.email.trim() } })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !(j.url || j.pix)) throw new Error(j.erro || 'Não foi possível abrir o pagamento. Tente de novo ou finalize pelo WhatsApp.');
    if (j.chave) store.set('clouts.convidado', [{ pedido: j.pedido, chave: j.chave }, ...store.get('clouts.convidado', [])].slice(0, 20));   // pedidos feitos sem login neste aparelho
    if (j.pix) { pagando = false; abrirPix(j); return; }
    location.href = j.url;
  } catch (e) { toast(e.message || 'Não foi possível abrir o pagamento.'); pagando = false; btn.disabled = false; if (outro) outro.disabled = false; btn.innerHTML = txt; }
}

/* Pix dentro da loja: mostra o QR Code e o "copia e cola", e confere sozinho se já foi pago (o servidor pergunta ao Mercado Pago). */
let pixTimer = null;
function pararPix() { clearInterval(pixTimer); pixTimer = null; }
function abrirPix(j) {
  pararPix();
  pixTela = { pedido: j.pedido, chave: j.chave || null, total: j.total, codigo: j.pix.codigo, qr: j.pix.qr, fim: Date.now() + j.pix.minutos * 60000, estado: 'espera' };
  renderCart();
  let n = 0;
  pixTimer = setInterval(async () => {
    if (!pixTela) return pararPix();
    const falta = pixTela.fim - Date.now(), el = $('#pixTempo');
    if (el) el.textContent = falta > 0 ? `${String(Math.floor(falta / 60000)).padStart(2, '0')}:${String(Math.floor(falta / 1000) % 60).padStart(2, '0')}` : '00:00';
    if (falta <= -20000 && pixTela.estado === 'espera') { pixTela.estado = 'expirou'; pararPix(); renderCart(); return; }
    if (++n % 4 !== 0) return;   // confere o pagamento a cada ~4 s
    try {
      const chave = pixTela.chave, token = chave ? null : await window.CloutsAuth.token(); if (!pixTela || (!token && !chave)) return;
      const r = await fetch('/api/checkout?pedido=' + encodeURIComponent(pixTela.pedido), { headers: token ? { Authorization: 'Bearer ' + token } : { 'x-pedido-chave': chave }, cache: 'no-store' });
      const s = await r.json().catch(() => ({}));
      if (s.status === 'pago' || s.status === 'divergente') pixPago();
      else if (s.status === 'recusado' || s.status === 'cancelado') { pixTela.estado = 'expirou'; pararPix(); renderCart(); }
    } catch { /* tenta de novo no próximo ciclo */ }
  }, 1000);
}
function pixPago() {
  pararPix(); if (!pixTela) return;
  pixTela.estado = 'pago';
  cart = []; cupomAtivo = null; campAtiva = null; store.set('clouts.cart', []); store.set('clouts.cupom', null); store.set('clouts.camp', null); updateBadges(); renderCart();
}
function renderPix() {
  const body = $('#cartBody'), foot = $('#cartFoot'), p = pixTela;
  $('#cartQtyLbl').textContent = '';
  if (p.estado === 'pago') {
    body.innerHTML = `<div class="pix-ok"><div class="pix-check">✓</div><h2>Pagamento recebido!</h2><p class="note">Obrigado pela compra, ${brl(p.total)} confirmados. Vamos preparar seu pedido e falar com você no WhatsApp para combinar a entrega.</p></div>`;
    foot.innerHTML = `<a class="btn btn-gold block" href="${waLink('Olá! Acabei de pagar meu pedido pelo Pix.')}" target="_blank" rel="noopener">${ICON.chat} Falar no WhatsApp</a><button class="btn btn-line block" id="pixPedidos" type="button">Ver meus pedidos</button><button class="btn block link" id="pixFim">Continuar comprando</button>`;
    $('#pixPedidos').onclick = () => { pixTela = null; meusPed = null; closeAll(); renderCart(); if (location.hash === '#/pedidos') viewPedidos(); else location.hash = '#/pedidos'; };
    $('#pixFim').onclick = () => { pixTela = null; closeAll(); renderCart(); };
    return;
  }
  if (p.estado === 'expirou') {
    body.innerHTML = `<div class="pix-ok"><h2>Esse Pix expirou</h2><p class="note">Nada foi cobrado. Seu carrinho continua salvo: gere um novo Pix para pagar.</p></div>`;
    foot.innerHTML = `<button class="btn btn-gold block" id="pixNovo">Gerar novo Pix</button><button class="btn block link" id="pixVolta">← Voltar</button>`;
    $('#pixNovo').onclick = () => { pixTela = null; checkout = true; renderCart(); };
    $('#pixVolta').onclick = () => { pixTela = null; checkout = false; renderCart(); };
    return;
  }
  body.innerHTML = `<div class="pix">
    <p class="pix-tot">Pague <b>${brl(p.total)}</b> com Pix</p>
    ${p.qr ? `<img class="pix-qr" alt="QR Code do Pix" width="250" height="250" src="data:image/png;base64,${p.qr}">` : ''}
    <ol class="pix-pass"><li>Abra o app do seu banco e escolha <b>Pix</b></li><li>Leia o QR Code <b>ou</b> use o <b>Pix copia e cola</b></li><li>Confirme o valor. A confirmação aqui é automática</li></ol>
    <div class="pix-cod"><input id="pixCod" readonly value="${esc(p.codigo)}" aria-label="Código Pix copia e cola"><button class="btn btn-dark" id="pixCopia" type="button">Copiar código</button></div>
    <p class="pix-st"><span class="pix-dot"></span>Aguardando o pagamento · expira em <b id="pixTempo">--:--</b></p></div>`;
  foot.innerHTML = `<button class="btn btn-line block" id="pixVolta">← Escolher outra forma de pagamento</button>`;
  $('#pixCopia').onclick = async () => {
    const b = $('#pixCopia'), c = $('#pixCod');
    try { await navigator.clipboard.writeText(p.codigo); } catch { c.select(); try { document.execCommand('copy'); } catch {} }
    b.textContent = 'Código copiado!'; setTimeout(() => { if ($('#pixCopia')) $('#pixCopia').textContent = 'Copiar código'; }, 2500);
  };
  $('#pixCod').onclick = e => e.target.select();
  $('#pixVolta').onclick = () => { if (!confirm('Voltar? Se você já pagou este Pix, o pagamento ainda será confirmado.')) return; pararPix(); pixTela = null; checkout = true; renderCart(); };
}
/* Volta do Mercado Pago: ?pedido=...&s=ok|pendente|falha (só mensagem; quem confirma o pagamento é o servidor). */
function voltaDoPagamento() {
  let q; try { q = new URLSearchParams(location.search); } catch { return; }
  const s = q.get('s'); if (!q.get('pedido') || !s) return;
  history.replaceState(null, '', location.pathname + location.hash);
  if (s === 'ok' || s === 'pendente') { cart = []; cupomAtivo = null; store.set('clouts.cart', []); store.set('clouts.cupom', null); renderCart(); updateBadges(); }
  const msg = s === 'ok' ? ['Pagamento recebido!', 'Obrigado pela compra. Vamos preparar seu pedido e falar com você no WhatsApp para combinar a entrega.']
    : s === 'pendente' ? ['Pagamento em análise', 'Assim que o Pix ou o cartão for confirmado, seu pedido segue. Se tiver dúvidas, chame no WhatsApp.']
    : ['Pagamento não concluído', 'Nada foi cobrado. Seu carrinho continua salvo; tente de novo ou finalize pelo WhatsApp.'];
  showSheet(`<div class="avisos"><h2>${msg[0]}</h2><p class="note" style="margin:10px 0 16px">${msg[1]}</p><a class="btn btn-gold block" href="${waLink('Olá! Tenho uma dúvida sobre meu pedido.')}" target="_blank" rel="noopener">Falar no WhatsApp</a><a class="btn btn-line block" href="#/pedidos" style="margin-top:8px">Ver meus pedidos</a></div>`);
}
function sendOrder() {
  if (ship.local === false || freteValor() == null) { toast('Para essa entrega, pague online.'); return; }
  const f = $('#ckForm'), d = Object.fromEntries(new FormData(f)); let ok = true;
  ['nome', 'tel', 'cep', 'rua', 'num', 'bairro'].forEach(k => { const el = f.elements[k]; const bad = !String(d[k] || '').trim(); el.classList.toggle('err', bad); if (bad) ok = false; });
  if (!ok) { toast('Preencha os campos obrigatórios'); return; }
  store.set('clouts.cliente', { nome: d.nome, tel: d.tel, rua: d.rua, num: d.num, bairro: d.bairro, comp: d.comp });
  const frete = freteValor(), desc = descontoValor(), total = totalPedido(), cp = cupomObj();
  const linhas = cart.map(i => { const p = byId(i.id); return `• ${p.nome} — Cód. ${p.cod} — Tam. ${i.tam} — ${i.q}x ${brl(p.preco)}`; });
  const u = me();
  const msg = `*Novo pedido — CLOUTS*\n\n${linhas.join('\n')}\n\n*Subtotal:* ${brl(cartTotal())}${cp ? `\n*Cupom ${cupNome(cp.codigo)} (${cp.percent}% OFF):* − ${brl(descontoCupom())}` : ''}${bfObj() ? `\n*Black Friday (${BF.pct}% OFF):* − ${brl(descontoBf())}` : ''}\n*Entrega (${ENT_NOME[entTipo()]}):* ${brl(frete)}\n*Total:* ${brl(total)}\n*Pagamento:* ${d.pag}\n\n*Cliente:* ${d.nome}${u?.email ? '\n*E-mail:* ' + u.email : ''}\n*WhatsApp:* ${d.tel}\n*Entrega:* ${d.rua}, ${d.num}${d.comp ? ' — ' + d.comp : ''} — ${d.bairro}, ${ship.cidade} — CEP ${d.cep}`;
  window.open(waLink(msg), '_blank', 'noopener');
  track('generate_lead', 'Lead', { ga: { currency: 'BRL', value: total, items: cart.map(i => trkItem(byId(i.id), i.q)) }, fb: { value: total, currency: 'BRL', content_type: 'product', content_ids: cart.map(i => byId(i.id).cod) } });
  // Registra o pedido para o dono ver no painel (dashboard); a venda só conta depois que ele confirma o pagamento.
  if (u) CloutsDB.registrarPedido({ uid: u.uid, email: u.email || '', cliente: { nome: d.nome, tel: d.tel, rua: d.rua, num: d.num, bairro: d.bairro, comp: d.comp || '', cep: d.cep },
    itens: cart.map(i => { const p = byId(i.id); return { id: p.id, cod: String(p.cod), nome: String(p.nome).slice(0, 140), tam: String(i.tam), q: i.q, preco: p.preco }; }),
    subtotal: cartTotal(), desconto: desc, frete, total, cupom: cp ? cp.codigo : (bfObj() ? 'BLACKFRIDAY' : null), percent: cp ? cp.percent : (bfObj() ? BF.pct : 0), cidade: ship.cidade }).then(id => { clearTimeout(cartTm); CloutsDB.email({ acao: 'pedido', pedidoId: id }); CloutsDB.email({ acao: 'carrinho', itens: [] }); }).catch(e => console.warn('Pedido não registrado', e));
  if (cp && u) { if (!cp.camp && cp.codigo !== 'PRIMEIRA') CloutsDB.usarCupom(u.uid, cp.codigo).catch(() => {}); cupomAtivo = null; campAtiva = null; store.set('clouts.cupom', null); store.set('clouts.camp', null); }
}

/* ---------- Init ---------- */
function hideSplash() {
  const el = $('#splash'); if (!el) return;
  // Primeira abertura da sessão: mostra a marca por ~1,8 s (a animação da logo e do nome termina em ~1,1 s). Nas próximas, 0,6 s.
  let visto = false; try { visto = sessionStorage.getItem('clouts.splash') === '1'; sessionStorage.setItem('clouts.splash', '1'); } catch {}
  setTimeout(() => { el.classList.add('off'); setTimeout(() => el.remove(), 600); }, Math.max(0, (visto ? 600 : 1800) - performance.now()));
}
function fatal() {
  app.innerHTML = `<div class="fatal"><img src="img/logo.png" alt=""><h1>Algo deu errado</h1><p>Não conseguimos carregar a loja agora. Verifique sua conexão e tente de novo.</p><button class="btn btn-gold" id="fatalRetry">Tentar de novo</button></div>`;
  $('#fatalRetry').onclick = () => location.reload();
}
const idle = f => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 2500 }) : setTimeout(f, 1200));
// Endereço próprio da peça (/p/ID): abre a peça e volta para o endereço normal da loja.
let pecaInicial = (location.pathname.match(/^\/p\/([\w.-]+)\/?$/) || [])[1] || null;
const abrirPecaInicial = () => { if (pecaInicial && byId(pecaInicial)) { const id = pecaInicial; pecaInicial = null; history.replaceState(null, '', '/' + location.hash); openSheet(id); } };
try {
  setHH(); bfBanner(); updateBadges(); renderCart(); route(); abrirPecaInicial();
  setTimeout(showPromo, 10000);
  setTimeout(() => { barOk = true; renderPcBar(); if (bfVale()) { if (!me() && !$('#sheet').classList.contains('open') && !$('#cartDrawer').classList.contains('open') && !$('#promo') && Date.now() - store.get('clouts.ofertaHide', 0) > 24 * 3600 * 1000) { store.set('clouts.ofertaHide', Date.now()); ofertaBf(); } } else if (!me() && !dentroApp() && auth()?.configured && ligado('cupomPrimeira') && !$('#sheet').classList.contains('open') && !$('#promo') && Date.now() - store.get('clouts.boasHide', 0) > 24 * 3600 * 1000) { store.set('clouts.boasHide', Date.now()); openLogin('', true); } }, 2600);
} catch (e) { console.error(e); fatal(); }
aplicarConfig(loja);
hideSplash();
voltaDoPagamento();
if (auth()) auth().onChange(onUser);
setTimeout(() => window.CloutsAuth?.start().then(voltaDoLogin), 300);
idle(() => {
  if (window.CloutsDB) CloutsDB.avisos(onAvisos, () => {});
  if (window.CloutsDB) CloutsDB.config(aplicarConfig, () => {});
});
const ouvirCatalogo = () => window.CloutsDB?.watch(docs => {
  if (!applyCatalog(docs)) return;
  precosOk = true;
  try { localStorage.setItem('clouts.catalogo', JSON.stringify(docs)); } catch {}
  refreshCatalog(); trazerCarrinho(); abrirPecaInicial();
}, e => { console.warn('Catálogo online indisponível, usando o catálogo local.', e); precosOk = true; refreshCatalog(); });
trazerCarrinho();
if (precosOk) idle(ouvirCatalogo); else ouvirCatalogo();   // primeira visita: busca os preços na hora
addEventListener('offline', () => toast('Você está sem internet. Continue navegando; o carrinho fica salvo.'));
addEventListener('online', () => toast('Conexão restabelecida.'));
if ('serviceWorker' in navigator && location.protocol === 'https:') addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
