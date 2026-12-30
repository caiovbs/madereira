// Teste de integração via HTTP (API + banco rodando): node scripts/smoke.mjs
// Usa um tipo/produto próprio ("ZZ Teste") para não mexer nos dados reais.
// Como a API não tem DELETE, as vendas/compras de teste ficam no histórico.
import { API, USUARIO, get, post, patch, call, must, isoDay } from './lib.mjs';

let falhas = 0;
let total = 0;
function check(nome, cond, detalhe = '') {
  total++;
  if (cond) console.log(`  ok   ${nome}`);
  else { falhas++; console.log(`  FALHA ${nome} ${detalhe}`); }
}
const rejeita = async (nome, promise, status, trecho) => {
  const r = await promise;
  check(nome, r.status === status && (!trecho || JSON.stringify(r.body).includes(trecho)),
    `(recebido ${r.status}: ${JSON.stringify(r.body)})`);
};
const prod = async (id) => (await must(get(`/produtos/${id}`), 'produto'));
const caixa = async () => (await must(get('/financeiro/caixa'), 'caixa'));

console.log('Preparação');
let tipo = (await must(get('/tipos-madeira?search=ZZ Teste'), 'tipos')).find((t) => t.nome === 'ZZ Teste');
tipo ??= await must(post('/tipos-madeira', { nome: 'ZZ Teste' }), 'tipo');
let p = (await must(get(`/produtos?tipoId=${tipo.id}`), 'produtos'))[0];
p ??= await must(post('/produtos', {
  tipoId: tipo.id, estado: 'bruta', espessuraCm: 5, larguraCm: 10, comprimentoEstoqueM: 3,
  custo: 10, preco: 20, estoqueMinimo: 5,
}), 'produto');
const base = (await prod(p.id)).qtdAtual;

console.log('Validação de entrada');
await rejeita('produto sem tipoId é recusado', post('/produtos', { preco: 1 }), 400);
await rejeita('cliente sem nome é recusado', post('/clientes', { telefone: '1' }), 400);
await rejeita('venda com quantidade 0 é recusada', post('/vendas', { itens: [{ produtoId: p.id, quantidade: 0 }] }), 400);
await rejeita('GET de id inexistente dá 404', get('/produtos/00000000-0000-4000-8000-000000000000'), 404);
await rejeita('tipo duplicado é recusado', post('/tipos-madeira', { nome: 'ZZ Teste' }), 409);

console.log('Login');
const semSessao = (path, init) => fetch(API + path, init);
check('sem token é recusado', (await semSessao('/clientes')).status === 401);
check('token inválido é recusado', (await semSessao('/clientes', { headers: { Authorization: 'Bearer invalido' } })).status === 401);
check('senha errada é recusada', (await semSessao('/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ usuario: USUARIO, senha: 'senha errada' }),
})).status === 401);
check('health é público', (await semSessao('/health')).ok);
// O que uma página de outra origem consegue enviar sem passar pelo CORS.
const formulario = await semSessao('/clientes', {
  method: 'POST',
  headers: { Origin: 'http://malicioso.example' },
  body: new URLSearchParams({ nome: 'ZZ Teste Formulário' }),
});
check('formulário de outra origem é recusado', [401, 415].includes(formulario.status), `(recebido ${formulario.status})`);
check('formulário de outra origem não gravou', (await must(get('/clientes?search=ZZ Teste Formul'), 'clientes')).length === 0);

console.log('CORS');
const outraOrigem = await fetch(`${API}/health`, { headers: { Origin: 'http://malicioso.example' } });
check('outra origem não é liberada', outraOrigem.ok && !outraOrigem.headers.has('access-control-allow-origin'),
  `(recebido ${outraOrigem.status}: ${outraOrigem.headers.get('access-control-allow-origin')})`);

console.log('Compra → estoque, custo e a pagar');
const compra = await must(post('/compras', { itens: [{ produtoId: p.id, quantidade: 100, custoUnit: 12 }] }), 'compra');
check('compra nasce como pedido', compra.status === 'pedido');
check('pedido ainda não mexe no estoque', (await prod(p.id)).qtdAtual === base);
await rejeita('receber a prazo exige vencimento', post(`/compras/${compra.id}/receber`, { formaPagamento: 'prazo' }), 422);
const saldoAntes = await caixa();
const recebida = await must(post(`/compras/${compra.id}/receber`, { formaPagamento: 'prazo', vencimento: isoDay(10) }), 'receber');
check('compra recebida', recebida.status === 'recebida');
check('estoque somou 100', (await prod(p.id)).qtdAtual === base + 100);
check('custo do produto atualizou para 12', (await prod(p.id)).custo === 12);
check('compra a prazo não mexe no caixa realizado', (await caixa()).saldo === saldoAntes.saldo);
const aPagar = await must(get('/financeiro/lancamentos?origemTipo=compra&situacao=previsto'), 'lançamentos');
check('gerou conta a pagar de R$ 1.200', aPagar.some((l) => l.compraId === compra.id && l.valor === 1200 && l.sentido === 'saida'));
await rejeita('receber duas vezes é recusado', post(`/compras/${compra.id}/receber`, { formaPagamento: 'pix' }), 422);
const pedido2 = await must(post('/compras', { itens: [{ produtoId: p.id, quantidade: 1, custoUnit: 1 }] }), 'compra2');
check('pedido pode ser cancelado', (await must(post(`/compras/${pedido2.id}/cancelar`), 'cancelar')).status === 'cancelada');
await rejeita('compra recebida não pode ser cancelada', post(`/compras/${compra.id}/cancelar`), 422);

console.log('Venda → orçamento');
const orc = await must(post('/vendas', {
  obraRef: 'smoke test', tipoEntrega: 'entrega', frete: 30, desconto: 10,
  itens: [{ produtoId: p.id, quantidade: 10, cortarParaM: 1.5 }],
}), 'orçamento');
check('orçamento: subtotal 10×20 = 200 e total 220', orc.subtotal === 200 && orc.total === 220, JSON.stringify(orc));
check('orçamento não baixa estoque', (await prod(p.id)).qtdAtual === base + 100);
const edit = await must(patch(`/vendas/${orc.id}`, { itens: [{ produtoId: p.id, quantidade: 15, cortarParaM: 1.5 }] }), 'editar');
check('editar itens recalcula (15×20 + 30 − 10 = 320)', edit.total === 320, `total=${edit.total}`);
const cancelavel = await must(post('/vendas', { itens: [{ produtoId: p.id, quantidade: 1 }] }), 'orc2');
check('orçamento pode ser cancelado', (await must(post(`/vendas/${cancelavel.id}/cancelar`), 'cancelar')).status === 'cancelada');

console.log('Venda → estoque insuficiente');
const grande = await must(post('/vendas', { itens: [{ produtoId: p.id, quantidade: 999999 }] }), 'orc grande');
await rejeita('fechar acima do estoque é recusado', post(`/vendas/${grande.id}/fechar`, { formaPagamento: 'pix' }), 422, 'Estoque insuficiente');
check('estoque intacto após recusa', (await prod(p.id)).qtdAtual === base + 100);
await must(post(`/vendas/${grande.id}/cancelar`), 'cancelar grande');

console.log('Venda → fechar (cascata)');
await rejeita('fechar a prazo exige vencimento', post(`/vendas/${orc.id}/fechar`, { formaPagamento: 'prazo' }), 422);
const caixaAntes = await caixa();
const fechada = await must(post(`/vendas/${orc.id}/fechar`, { formaPagamento: 'pix' }), 'fechar');
check('venda fechada e paga', fechada.status === 'fechada' && fechada.statusPagamento === 'pago');
check('baixou 15 do estoque', (await prod(p.id)).qtdAtual === base + 85);
check('caixa subiu R$ 320', (await caixa()).saldo === caixaAntes.saldo + 320);
const tarefas = await must(get(`/patio/tarefas?vendaId=${orc.id}`), 'tarefas');
check('pátio: 1 separar + 1 preparar (corte)', tarefas.length === 2 &&
  tarefas.some((t) => t.tipo === 'separar') && tarefas.some((t) => t.tipo === 'preparar'), JSON.stringify(tarefas.map((t) => t.tipo)));
await rejeita('fechar de novo é recusado', post(`/vendas/${orc.id}/fechar`, { formaPagamento: 'pix' }), 422);
await rejeita('fechada não pode ser cancelada', post(`/vendas/${orc.id}/cancelar`), 422);

console.log('Entrega → trava do pátio e fluxo de status');
const entrega = (await must(get(`/entregas?vendaId=${orc.id}`), 'entrega'))[0];
check('entrega criada em a_carregar', entrega?.status === 'a_carregar');
await rejeita('não avança com pátio pendente', post(`/entregas/${entrega.id}/avancar`), 422, 'pendente');
for (const t of tarefas) await must(post(`/patio/tarefas/${t.id}/concluir`), 'concluir');
await rejeita('tarefa concluída não conclui de novo', post(`/patio/tarefas/${tarefas[0].id}/concluir`), 422);
const mot = (await must(get('/funcionarios?funcao=motorista'), 'motoristas'))[0];
const cam = (await must(get('/caminhoes'), 'caminhões'))[0];
await must(patch(`/entregas/${entrega.id}`, { motoristaId: mot?.id, caminhaoId: cam?.id, dataAgendada: isoDay(1), turno: 'tarde' }), 'agendar');
const seq = [];
for (let i = 0; i < 3; i++) seq.push((await must(post(`/entregas/${entrega.id}/avancar`), 'avançar')).status);
check('a_carregar → carregado → em_rota → entregue', seq.join('>') === 'carregado>em_rota>entregue', seq.join('>'));
await rejeita('entrega concluída não avança', post(`/entregas/${entrega.id}/avancar`), 422);

console.log('Financeiro');
const aPrazo = await must(post('/vendas', { itens: [{ produtoId: p.id, quantidade: 2 }] }), 'venda prazo');
await must(post(`/vendas/${aPrazo.id}/fechar`, { formaPagamento: 'prazo', vencimento: isoDay(20) }), 'fechar prazo');
const aReceber = (await must(get('/financeiro/lancamentos?origemTipo=venda&situacao=previsto'), 'a receber'))
  .find((l) => l.vendaId === aPrazo.id);
check('venda a prazo gera conta a receber prevista', aReceber?.valor === 40);
const c0 = await caixa();
await must(post(`/financeiro/lancamentos/${aReceber.id}/realizar`), 'realizar');
check('realizar recebimento soma no caixa', (await caixa()).saldo === c0.saldo + 40);
await rejeita('realizar duas vezes é recusado', post(`/financeiro/lancamentos/${aReceber.id}/realizar`), 422);
await rejeita('despesa avulsa com valor negativo é recusada',
  post('/financeiro/lancamentos', { sentido: 'saida', descricao: 'x', valor: -5 }), 400);

console.log('Rota do dia (mapa e ordem das paradas)');
const dia = isoDay(60 + Math.floor(Math.random() * 3000)); // dia futuro aleatório: isolado, não mexe na rota de hoje
// Usa clientes com endereço em Jundiaí (ex.: os do seed após agendar-hoje.mjs); num banco vazio, como o do CI,
// cria os próprios clientes de teste ("ZZ Teste Rota N") para não depender de nenhum outro script.
const ENDERECOS_ROTA = [
  'Avenida Jundiaí, 1200 - Anhangabaú, Jundiaí - SP',
  'Rua Barão de Jundiaí, 85 - Centro, Jundiaí - SP',
  'Avenida Nove de Julho, 560 - Vila Rio Branco, Jundiaí - SP',
];
let comEndereco = (await must(get('/clientes'), 'clientes')).filter((c) => c.endereco && /Jundiaí/.test(c.endereco)).slice(0, 3);
for (let i = comEndereco.length; i < ENDERECOS_ROTA.length; i++) {
  const endereco = ENDERECOS_ROTA[i];
  const nome = `ZZ Teste Rota ${i + 1}`;
  const existente = (await must(get(`/clientes?search=${encodeURIComponent(nome)}`), 'cliente rota')).find((c) => c.nome === nome);
  comEndereco = [...comEndereco, existente ?? (await must(post('/clientes', { nome, endereco }), 'cliente rota'))];
}
const criadas = [];
let qtdRota = 0;
for (const [i, c] of comEndereco.entries()) {
  const qtd = i === 1 ? 40 : 1; // a 2ª é uma entrega grande: deve levar mais tempo para descarregar
  qtdRota += qtd;
  const v = await must(post('/vendas', { clienteId: c.id, tipoEntrega: 'entrega', itens: [{ produtoId: p.id, quantidade: qtd }] }), 'venda rota');
  await must(post(`/vendas/${v.id}/fechar`, { formaPagamento: 'pix' }), 'fechar rota');
  const e = (await must(get(`/entregas?vendaId=${v.id}`), 'entrega rota'))[0];
  await must(patch(`/entregas/${e.id}`, { dataAgendada: dia, turno: i === 0 ? 'tarde' : 'manha' }), 'agendar rota');
  criadas.push(e.id);
}
const semEnd = await must(post('/vendas', { tipoEntrega: 'entrega', itens: [{ produtoId: p.id, quantidade: 1 }] }), 'venda sem endereço');
await must(post(`/vendas/${semEnd.id}/fechar`, { formaPagamento: 'pix' }), 'fechar sem endereço');
const eSem = (await must(get(`/entregas?vendaId=${semEnd.id}`), 'entrega sem'))[0];
await must(patch(`/entregas/${eSem.id}`, { dataAgendada: dia }), 'agendar sem');

const rota = await must(get(`/entregas/rota?data=${dia}`), 'rota');
check('rota tem as 3 paradas localizadas', rota.paradas.length === 3 && criadas.every((id) => rota.paradas.some((x) => x.entregaId === id)), `paradas=${rota.paradas.length}`);
check('1ª chamada sugere ordem (ainda não salva)', rota.origemOrdem === 'otimizada');
check('turno é regra: a parada da tarde fica por último', rota.paradas.at(-1).entregaId === criadas[0], rota.paradas.map((x) => x.turno).join('>'));
check('ordem numerada 1..n', rota.paradas.every((x, i) => x.ordem === i + 1));
check('distância, tempo e retorno à madeireira calculados', rota.total.distanciaKm > 0 && rota.total.duracaoMin > 0 && rota.retorno.distanciaKm > 0);
check('traçado pelas ruas tem muitos pontos', rota.geometria.length > 10 || rota.aproximado);
const hm = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const paradaGrande = rota.paradas.find((x) => x.entregaId === criadas[1]);
const pequenas = rota.paradas.filter((x) => x.entregaId !== criadas[1]);
check('descarga é proporcional ao tamanho da entrega', pequenas.every((x) => x.descargaMin > 0 && x.descargaMin < paradaGrande.descargaMin), `grande=${paradaGrande.descargaMin} pequenas=${pequenas.map((x) => x.descargaMin)}`);
check('a entrega só conclui depois de descarregar (fim = chegada + descarga)', rota.paradas.every((x) => hm(x.fimPrevisto) - hm(x.chegadaPrevista) === x.descargaMin));
check('a descarga empurra as paradas seguintes', rota.paradas.every((x, i) => i === 0 || hm(x.chegadaPrevista) >= hm(rota.paradas[i - 1].fimPrevisto) + x.duracaoMin));
check('parada da tarde não chega antes das 13:00', hm(rota.paradas.at(-1).chegadaPrevista) >= 13 * 60);
check('jornada = viagem + descarga + espera + retorno', rota.total.jornadaMin === rota.paradas.reduce((s, x) => s + x.duracaoMin + x.descargaMin + x.esperaMin, 0) + rota.retorno.duracaoMin);
check('horário de saída é respeitado', (await must(get(`/entregas/rota?data=${dia}&saida=07:00`), 'saida')).paradas[0].chegadaPrevista < rota.paradas[0].chegadaPrevista);
await rejeita('horário de saída inválido é recusado', get(`/entregas/rota?data=${dia}&saida=25:99`), 400);
check('entrega sem endereço vai para "sem localização"', rota.semLocalizacao.some((x) => x.entregaId === eSem.id && x.motivo.includes('Sem endereço')));
check('parada fica perto da madeireira (geocodificação sã)', rota.paradas.every((x) => Math.abs(x.latitude - rota.deposito.latitude) < 0.5 && Math.abs(x.longitude - rota.deposito.longitude) < 0.5));

const invertida = [...rota.paradas].reverse().map((x) => x.entregaId);
check('salvar ordem manual', (await must(call('PUT', '/entregas/rota/ordem', { ids: invertida }), 'salvar ordem')).salvas === 3);
const salva = await must(get(`/entregas/rota?data=${dia}`), 'rota salva');
check('ordem salva é respeitada', salva.origemOrdem === 'salva' && salva.paradas.map((x) => x.entregaId).join() === invertida.join());
const sug = await must(get(`/entregas/rota?data=${dia}&otimizar=true`), 'rota otimizar');
check('otimizar=true ignora a salva e não grava', sug.origemOrdem === 'otimizada' &&
  (await must(get(`/entregas/rota?data=${dia}`), 'de novo')).paradas.map((x) => x.entregaId).join() === invertida.join());

const alvo = rota.paradas[0];
await must(patch(`/entregas/${alvo.entregaId}`, { latitude: -23.2, longitude: -46.9 }), 'mover pino');
const movida = (await must(get(`/entregas/rota?data=${dia}`), 'rota movida')).paradas.find((x) => x.entregaId === alvo.entregaId);
check('arrastar o pino grava a nova posição sem perder a ordem salva', movida.latitude === -23.2 && movida.longitude === -46.9);
await must(patch(`/entregas/${alvo.entregaId}`, { endereco: 'Avenida Jundiaí, 1200 - Jundiaí - SP' }), 'novo endereço');
const regeo = (await must(get(`/entregas/rota?data=${dia}`), 'rota regeo')).paradas.find((x) => x.entregaId === alvo.entregaId);
check('mudar o endereço refaz a geocodificação', regeo && regeo.latitude !== -23.2);
await rejeita('data inválida é recusada', get('/entregas/rota?data=amanha'), 400);
await rejeita('salvar ordem com entrega inexistente é recusado', call('PUT', '/entregas/rota/ordem', { ids: ['00000000-0000-4000-8000-000000000000'] }), 422);
const vazio = await must(get('/entregas/rota?data=2099-01-01'), 'rota vazia');
check('dia sem entregas devolve rota vazia', vazio.paradas.length === 0 && vazio.total.paradas === 0);

console.log('Integridade: vendas');
// Produto próprio, para não interferir nas contas de estoque do produto acima.
const GIGANTE = 3_000_000_000; // não cabe no Int do Postgres
const ID_LIVRE = '00000000-0000-4000-8000-000000000000';
let tipoInt = (await must(get('/tipos-madeira?search=ZZ Integridade'), 'tipos')).find((t) => t.nome === 'ZZ Integridade');
tipoInt ??= await must(post('/tipos-madeira', { nome: 'ZZ Integridade' }), 'tipo integridade');
let pi = (await must(get(`/produtos?tipoId=${tipoInt.id}`), 'produtos'))[0];
pi ??= await must(post('/produtos', {
  tipoId: tipoInt.id, estado: 'bruta', espessuraCm: 5, larguraCm: 10, comprimentoEstoqueM: 3, custo: 10, preco: 20,
}), 'produto integridade');
const pix = { formaPagamento: 'pix' };
const itens = (...quantidades) => quantidades.map((quantidade) => ({ produtoId: pi.id, quantidade }));
const estoque = async () => (await prod(pi.id)).qtdAtual;
const orcar = (dados) => must(post('/vendas', { itens: itens(1), ...dados }), 'orçar');
const comprar = (quantidade) => must(post('/compras', { itens: [{ produtoId: pi.id, quantidade, custoUnit: 10 }] }), 'comprar');
const repor = async (quantidade) => must(post(`/compras/${(await comprar(quantidade)).id}/receber`, pix), 'repor');
const lancamentosDe = async (campo, id) =>
  (await must(get(`/financeiro/lancamentos?origemTipo=${campo === 'vendaId' ? 'venda' : 'compra'}`), 'lançamentos')).filter((l) => l[campo] === id);
const aoMesmoTempo = async (n, fn) => (await Promise.all(Array.from({ length: n }, (_, i) => fn(i)))).map((r) => r.status);
const soUmPassa = (status) => status.filter((s) => s === 201).length === 1 && status.every((s) => s === 201 || s === 422);

await repor(10);
let antes = await estoque();
let quase = antes - 2; // cabe uma vez no estoque, não duas
const repetido = await orcar({ itens: itens(quase, quase) });
await rejeita('mesmo produto em duas linhas: vale a soma', post(`/vendas/${repetido.id}/fechar`, pix), 422, 'Estoque insuficiente');
check('estoque intacto após recusar a soma', (await estoque()) === antes, `antes=${antes} qtd=${await estoque()}`);
antes = await estoque();
await repor(12);
const cabem = await orcar({ itens: itens(5, 5) });
await must(post(`/vendas/${cabem.id}/fechar`, pix), 'fechar duas linhas');
check('duas linhas que cabem no estoque baixam a soma', (await estoque()) === antes + 2, `antes=${antes} qtd=${await estoque()}`);

await repor(Math.max(0, 10 - (await estoque())) + 10);
antes = await estoque();
quase = antes - 2;
const disputa = await Promise.all([1, 2, 3].map(() => orcar({ itens: itens(quase) })));
let status = await aoMesmoTempo(3, (i) => post(`/vendas/${disputa[i].id}/fechar`, pix));
check('3 vendas disputando o mesmo estoque: só uma fecha', soUmPassa(status), `(recebido ${status})`);
check('a disputa não deixa o estoque negativo', (await estoque()) === 2, `qtd=${await estoque()}`);

await repor(100);
for (const tipoEntrega of ['entrega', 'retirada']) {
  antes = await estoque();
  const v = await orcar({ tipoEntrega });
  status = await aoMesmoTempo(5, () => post(`/vendas/${v.id}/fechar`, pix));
  check(`fechar a mesma venda 5x ao mesmo tempo (${tipoEntrega}): uma passa, o resto dá 422`, soUmPassa(status), `(recebido ${status})`);
  check(`  ... com uma baixa e um lançamento (${tipoEntrega})`,
    (await estoque()) === antes - 1 && (await lancamentosDe('vendaId', v.id)).length === 1, `antes=${antes} qtd=${await estoque()}`);
}

const fecharCancelar = [];
const fecharEditar = [];
for (let i = 0; i < 5; i++) {
  const c = await orcar();
  fecharCancelar.push(await aoMesmoTempo(2, (j) => (j ? post(`/vendas/${c.id}/cancelar`) : post(`/vendas/${c.id}/fechar`, pix))));
  const e = await orcar();
  antes = await estoque();
  await Promise.all([post(`/vendas/${e.id}/fechar`, pix), patch(`/vendas/${e.id}`, { itens: itens(3) })]);
  const depois = await must(get(`/vendas/${e.id}`), 'venda editada');
  const [lanc] = await lancamentosDe('vendaId', e.id);
  fecharEditar.push(antes - (await estoque()) === depois.itens[0].quantidade && lanc?.valor === depois.total);
}
check('fechar e cancelar ao mesmo tempo: só um vale', fecharCancelar.every(soUmPassa), JSON.stringify(fecharCancelar));
check('editar durante o fechamento não descasa itens, estoque e caixa', fecharEditar.every(Boolean), JSON.stringify(fecharEditar));

await rejeita('quantidade gigante na venda é recusada', post('/vendas', { itens: itens(GIGANTE) }), 400);
const rascunho = await orcar({ itens: [] });
await rejeita('quantidade gigante ao editar a venda é recusada', patch(`/vendas/${rascunho.id}`, { itens: itens(GIGANTE) }), 400);
await rejeita('orçamento vazio é salvo, mas não fecha', post(`/vendas/${rascunho.id}/fechar`, pix), 422, 'sem itens');
await rejeita('desconto maior que subtotal + frete é recusado', post('/vendas', { frete: 5, desconto: 25.01, itens: itens(1) }), 422, 'Desconto');
const gratis = await orcar({ frete: 5, desconto: 25 });
check('desconto igual a subtotal + frete é aceito (total 0)', gratis.total === 0);
await rejeita('aumentar o desconto além do total é recusado', patch(`/vendas/${gratis.id}`, { desconto: 26 }), 422, 'Desconto');
await rejeita('trocar os itens deixando o total negativo é recusado', patch(`/vendas/${gratis.id}`, { itens: [] }), 422, 'Desconto');
await rejeita('fechar venda inexistente dá 404', post(`/vendas/${ID_LIVRE}/fechar`, pix), 404);

console.log('Integridade: retirada');
const retirada = await orcar({ tipoEntrega: 'retirada', itens: [{ produtoId: pi.id, quantidade: 1, aparelhar: true }] });
await must(post(`/vendas/${retirada.id}/fechar`, pix), 'fechar retirada');
check('retirada não cria entrega', (await must(get(`/entregas?vendaId=${retirada.id}`), 'entregas')).length === 0);
const doPatio = await must(get(`/patio/tarefas?vendaId=${retirada.id}`), 'tarefas');
const separar = doPatio.find((t) => t.tipo === 'separar');
const preparar = doPatio.find((t) => t.tipo === 'preparar');
await rejeita('retirada não é separada com preparo pendente', post(`/patio/tarefas/${separar.id}/concluir`), 422, 'pendente');
await must(post(`/patio/tarefas/${preparar.id}/concluir`), 'concluir preparo');
const liberada = await post(`/patio/tarefas/${separar.id}/concluir`);
check('com o preparo concluído, a retirada é separada', liberada.data?.status === 'concluida', JSON.stringify(liberada.body));

console.log('Integridade: compras e financeiro');
antes = await estoque();
const paralela = await comprar(50);
status = await aoMesmoTempo(5, () => post(`/compras/${paralela.id}/receber`, pix));
check('receber a mesma compra 5x ao mesmo tempo: uma passa, o resto dá 422', soUmPassa(status), `(recebido ${status})`);
check('  ... com uma entrada e um lançamento',
  (await estoque()) === antes + 50 && (await lancamentosDe('compraId', paralela.id)).length === 1, `antes=${antes} qtd=${await estoque()}`);
const receberCancelar = [];
for (let i = 0; i < 5; i++) {
  const c = await comprar(1);
  receberCancelar.push(await aoMesmoTempo(2, (j) => (j ? post(`/compras/${c.id}/cancelar`) : post(`/compras/${c.id}/receber`, pix))));
}
check('receber e cancelar ao mesmo tempo: só um vale', receberCancelar.every(soUmPassa), JSON.stringify(receberCancelar));
await rejeita('quantidade gigante na compra é recusada', post('/compras', { itens: [{ ...itens(GIGANTE)[0], custoUnit: 1 }] }), 400);
const aberto = await comprar(1);
await rejeita('quantidade gigante ao editar a compra é recusada',
  patch(`/compras/${aberto.id}`, { itens: [{ ...itens(GIGANTE)[0], custoUnit: 1 }] }), 400);
await must(post(`/compras/${aberto.id}/cancelar`), 'cancelar pedido');
await rejeita('cancelar compra inexistente dá 404', post(`/compras/${ID_LIVRE}/cancelar`), 404);
const conta = await must(post('/financeiro/lancamentos', { sentido: 'entrada', descricao: 'smoke test', valor: 1 }), 'avulso');
status = await aoMesmoTempo(5, () => post(`/financeiro/lancamentos/${conta.id}/realizar`));
check('realizar o mesmo lançamento 5x ao mesmo tempo: uma passa, o resto dá 422', soUmPassa(status), `(recebido ${status})`);

console.log('Limites de valores');
const CARO = 100_000_000_000; // não cabe no Decimal(12,2)
const itemCompra = (custoUnit, quantidade = 1) => [{ produtoId: pi.id, quantidade, custoUnit }];
const produtoNovo = { tipoId: tipoInt.id, estado: 'bruta', espessuraCm: 1, larguraCm: 1, comprimentoEstoqueM: 1, preco: 1 };
await rejeita('preço gigante é recusado', post('/produtos', { ...produtoNovo, preco: CARO }), 400);
await rejeita('medida gigante é recusada', post('/produtos', { ...produtoNovo, larguraCm: 10_000 }), 400);
await rejeita('custo gigante ao editar o produto é recusado', patch(`/produtos/${pi.id}`, { custo: CARO }), 400);
await rejeita('estoque mínimo gigante é recusado', patch(`/produtos/${pi.id}`, { estoqueMinimo: GIGANTE }), 400);
await rejeita('frete gigante é recusado', post('/vendas', { frete: CARO, itens: itens(1) }), 400);
await rejeita('desconto gigante ao editar a venda é recusado', patch(`/vendas/${gratis.id}`, { desconto: CARO }), 400);
await rejeita('corte gigante é recusado', post('/vendas', { itens: [{ ...itens(1)[0], cortarParaM: 10_000 }] }), 400);
await rejeita('custo unitário gigante é recusado', post('/compras', { itens: itemCompra(CARO) }), 400);
await rejeita('lançamento avulso gigante é recusado', post('/financeiro/lancamentos', { sentido: 'saida', descricao: 'x', valor: CARO }), 400);
await rejeita('total de compra que não cabe no banco é recusado', post('/compras', { itens: itemCompra(1_000_000, 1_000_000) }), 422, 'máximo');
await rejeita('total de venda que não cabe no banco é recusado', post('/vendas', { frete: 9_999_999_999, itens: itens(1) }), 422, 'máximo');
await rejeita('compra sem itens é recusada', post('/compras', { itens: [] }), 400);
const comItem = await comprar(1);
await rejeita('editar a compra para ficar sem itens é recusado', patch(`/compras/${comItem.id}`, { itens: [] }), 400);
await rejeita('editar a compra para um total que não cabe é recusado', patch(`/compras/${comItem.id}`, { itens: itemCompra(1_000_000, 1_000_000) }), 422, 'máximo');
await must(post(`/compras/${comItem.id}/cancelar`), 'cancelar pedido');

console.log('Estoque e movimentos');
const final = await prod(p.id);
check('estoque final = base + 100 − 15 − 2 − (vendas da rota)', final.qtdAtual === base + 83 - qtdRota - 1, `qtd=${final.qtdAtual} base=${base}`);

console.log(`\n${total - falhas}/${total} verificações passaram.`);
process.exit(falhas ? 1 : 0);
