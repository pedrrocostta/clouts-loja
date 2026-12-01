/* "Meus pedidos" do cliente (usado por api/checkout.js): lista os pedidos dele e cancela.
 * Dono do pedido: a conta Google (uid) ou, na compra sem login, quem tem a chave secreta do pedido.
 *   • pedido ainda não pago → cancela na hora (antes confere no Mercado Pago se não foi pago);
 *   • pedido pago           → registra o pedido de cancelamento e avisa a loja, que devolve o dinheiro no Mercado Pago. */
const { admin, mp, erro, configurado, ADMINS } = require('./_lib');
const { planejarLiberacao, aplicar } = require('./_estoque');
const { aplicarPagamento } = require('./_pagamento');
const { emailConfigurado, enviar } = require('./_mail');

const ID = /^[A-Za-z0-9]{10,40}$/;
const publico = (id, o) => ({
  id, criado: o.criadoEm?.toMillis?.() || null, status: o.status, andamento: o.andamento || 'novo', origem: o.origem || null,
  itens: (o.itens || []).map(i => ({ nome: i.nome, cod: i.cod, tam: i.tam, q: i.q, preco: i.preco })),
  subtotal: o.subtotal, desconto: o.desconto || 0, frete: o.frete || 0, total: o.total, entrega: o.entrega?.nome || null,
  pediuCancelar: !!o.pedidoCancelamento, reembolsado: !!o.reembolsadoEm
});
/* Tentativas de pagamento que a própria loja cancelou (a pessoa gerou outro Pix, por exemplo) não aparecem para o cliente. */
const escondido = o => o.origem !== 'whatsapp' && o.status === 'cancelado' && !o.canceladoPor && !o.reembolsadoEm;

async function listar(fs, u, guardados, chaveOk) {
  const achados = new Map();
  if (u) (await fs.collection('pedidos').where('uid', '==', u.uid).get()).docs.forEach(d => achados.set(d.id, d.data()));
  for (const g of (Array.isArray(guardados) ? guardados : []).slice(0, 20)) {
    const id = String(g?.pedido || ''); if (!ID.test(id) || achados.has(id)) continue;
    const s = await fs.collection('pedidos').doc(id).get();
    if (s.exists && chaveOk(s.data(), g.chave)) achados.set(id, s.data());
  }
  if (!u && !(Array.isArray(guardados) && guardados.length)) throw erro(401, 'Entre com sua conta Google.');
  return [...achados].filter(([, o]) => !escondido(o)).map(([id, o]) => publico(id, o)).sort((a, b) => (b.criado || 0) - (a.criado || 0)).slice(0, 30);
}

async function avisarLoja(id, o) {
  if (!emailConfigurado()) return;
  const cod = id.slice(0, 6).toUpperCase(), c = o.cliente || {};
  const texto = `O cliente ${c.nome || ''} (WhatsApp ${c.tel || '-'}) pediu o cancelamento do pedido ${cod}, de R$ ${Number(o.total).toFixed(2).replace('.', ',')}. Fale com o cliente e, se for o caso, devolva o valor no Mercado Pago. O pedido aparece marcado no painel.`;
  try { await enviar({ para: ADMINS[0], assunto: `Pedido de cancelamento: ${cod}`, texto, html: `<p>${texto.replace(/[&<>]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[x]))}</p>` }); }
  catch (e) { console.error('aviso de cancelamento:', e.message); }
}

async function cancelar(fs, u, b, chaveOk) {
  const id = String(b.pedido || ''); if (!ID.test(id)) throw erro(400, 'Pedido inválido.');
  const ref = fs.collection('pedidos').doc(id), ler = async () => (await ref.get()).data();
  const s = await ref.get();
  if (!s.exists || !((u && s.data().uid === u.uid) || chaveOk(s.data(), b.chave))) throw erro(404, 'Pedido não encontrado.');
  let o = s.data(), emAnalise = false;

  if (o.status === 'aguardando' && o.origem !== 'whatsapp') {
    if (!configurado()) throw erro(503, 'Não foi possível cancelar agora. Chame a loja no WhatsApp.');
    const lista = (await mp(`/v1/payments/search?external_reference=${id}&limit=20`)).results || [];
    const pago = lista.find(x => x.status === 'approved');
    if (pago) { await aplicarPagamento(pago); o = await ler(); }
    else if (lista.some(x => ['in_process', 'authorized'].includes(x.status))) emAnalise = true;
    else {   // nada pago: invalida o Pix e o link do cartão para não serem pagos depois
      if (o.pixPagamento) await mp(`/v1/payments/${o.pixPagamento}`, { method: 'PUT', body: JSON.stringify({ status: 'cancelled' }) }).catch(() => {});
      if (o.mpPreference) await mp(`/checkout/preferences/${o.mpPreference}`, { method: 'PUT', body: JSON.stringify({ expires: true, expiration_date_to: new Date().toISOString() }) }).catch(() => {});
    }
  }

  if (o.status === 'aguardando' && !emAnalise) {
    const cancelou = await fs.runTransaction(async t => {
      const x = (await t.get(ref)).data();
      if (x.status !== 'aguardando' && !(x.status === 'recusado' && x.origem !== 'whatsapp')) return false;   // o aviso do Mercado Pago pode chegar no meio
      const devolver = x.estoqueReservado === true ? await planejarLiberacao(t, fs, x.estoqueItens) : null;
      if (devolver) aplicar(t, devolver);
      t.update(ref, { status: 'cancelado', canceladoPor: 'cliente', canceladoEm: admin.firestore.FieldValue.serverTimestamp(), ...(devolver ? { estoqueReservado: false, estoqueDevolvido: true } : {}) });
      return true;
    });
    o = await ler();
    if (cancelou) return { resultado: 'cancelado', pedido: publico(id, o) };
  }

  if (['pago', 'divergente'].includes(o.status) || emAnalise) {
    if (o.andamento === 'entregue') throw erro(409, 'Pedido já entregue. Para troca ou devolução, chame a loja no WhatsApp.');
    if (!o.pedidoCancelamento) {
      await ref.update({ pedidoCancelamento: admin.firestore.FieldValue.serverTimestamp() });
      await avisarLoja(id, o);
    }
    return { resultado: 'solicitado', pedido: publico(id, await ler()) };
  }
  throw erro(409, 'Este pedido não pode mais ser cancelado.');
}

module.exports = { listar, cancelar };
