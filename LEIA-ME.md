# CLOUTS — loja online

Abra `index.html` para ver a loja (funciona direto no computador; o login Google só funciona depois de publicada, veja abaixo).

## Arquivos
- `index.html`, `style.css`, `app.js` — a loja
- `products.js` — produtos, códigos, preços (`preco: 0`) e a lista `MAIS_VENDIDOS`
- `auth.js` — login com Google (Firebase)
- `img/` — logo (`logo.png`, original sem alteração) e fotos dos produtos
- `_originais/` — imagens brutas extraídas dos catálogos (não são usadas pelo site)

## O que editar
| O quê | Onde |
|---|---|
| Preço de uma peça | `products.js` → `preco` |
| WhatsApp / Instagram | `app.js` → `CONFIG.whatsapp`, `CONFIG.instagram` (hoje 55 31 99245-2756 e @clouts.oficial) |
| Valor do frete por cidade | `app.js` → `CONFIG.frete` (hoje R$ 0,00) |
| Frete grátis acima de X | `app.js` → `CONFIG.freteGratisAcima` |
| Mais vendidos | `products.js` → `MAIS_VENDIDOS` |

## Ativar o login com Google (falta você fazer)
1. Acesse https://console.firebase.google.com e crie um projeto (ex.: `clouts`).
2. **Authentication → Método de login → Google → Ativar.**
3. **Configurações do projeto → Seus apps → Web (`</>`)**, registre o app e copie o `firebaseConfig`.
4. Cole em `auth.js` no lugar de `const FIREBASE_CONFIG = null;`.
5. **Authentication → Configurações → Domínios autorizados:** adicione o domínio onde o site ficar.
Sem isso o botão mostra um aviso e o site funciona sem login. Depois de ativado, o cliente precisa entrar com o Google para finalizar o pedido.

## Frete
Ao informar o CEP, o site consulta o ViaCEP, confirma se é Contagem, Betim ou Belo Horizonte e calcula o frete pelos Correios (veja a seção do frete dos Correios, mais abaixo).

## Pagamento (Pix e cartão)
Enquanto `CONFIG.pagamentoOnline` (em `app.js`) for `false`, o pedido vai por WhatsApp. O pagamento online com **Mercado Pago (Pix e cartão)** já está programado em `api/checkout.js` e `api/webhook.js`: o servidor recalcula preço, estoque, cupom e frete (o navegador não consegue alterar valores), cria o link de pagamento e só marca o pedido como pago quando o Mercado Pago confirma. Para ligar:

1. **Preços:** defina os preços no painel (hoje são R$ 0; o servidor recusa peça sem preço) e o frete em `api/_lib.js` (`FRETE`) e em `CONFIG.frete`.
2. **Mercado Pago:** painel de desenvolvedores → Suas integrações → criar aplicação (Checkout Pro) → credenciais de **produção** → copiar o *Access Token*. Em Webhooks, configurar a URL `https://SEU-SITE/api/webhook` (evento "Pagamentos") e copiar a *Assinatura secreta*.
3. **Firebase:** Configurações do projeto → Contas de serviço → "Gerar nova chave privada" (baixa um .json).
4. **Vercel → Settings → Environment Variables** (nunca no GitHub): `MP_ACCESS_TOKEN`, `FIREBASE_SERVICE_ACCOUNT` (conteúdo inteiro do .json), `SITE_URL` (ex.: `https://clouts-loja.vercel.app`) e `MP_WEBHOOK_SECRET`. Depois, Redeploy.
5. **Regras do Firestore** (indicação só após compra paga): em `firestore.rules`, no bloco `match /referrals/{refUid}`, apague os `allow create` e `allow update` e o `allow create` de `convidados` (deixe só os `allow read`); o servidor passa a gravar. Publique.
6. Em `app.js`, mude `pagamentoOnline` para `true`, faça uma compra de teste de valor baixo e confira em Firebase → `pedidos` o status `pago`.

Antes de ligar, teste com as credenciais de **teste** do Mercado Pago.

## Painel do cliente (`/painel/`)
Entra com a **conta Google do administrador** (sem senha própria do painel), então vale a verificação em duas etapas da conta Google: myaccount.google.com → Segurança → Verificação em duas etapas (de preferência com chave de acesso/passkey ou app autenticador). Só o e-mail listado em `firestore.rules` e em `painel/painel.js` (`ADMINS`) altera o catálogo.
Depois de entrar pelo Google com sucesso, desligue o login por e-mail/senha: Firebase → Authentication → Método de login → E-mail/senha → Desativar (e apague o usuário de senha em Usuários).

## Segurança
- **Regras do Firestore** (`firestore.rules`): leitura pública só do catálogo; escrita só do administrador, com validação de formato; cada cliente lê apenas os próprios cupons. Ao mudar o arquivo, cole o conteúdo em Firestore Database → Regras → Publicar.
- **Painel:** sessão termina ao fechar a aba e após 20 min parado; só a conta Google do administrador (e-mail verificado) entra; qualquer outra conta é desconectada.
- **Cabeçalhos** (`vercel.json`): loja e painel têm Content-Security-Policy (só scripts do próprio site, Firebase/Google e ViaCEP), HSTS, sem iframe e sem sniffing; o painel ainda não usa cache nem é indexado. Se um dia adicionar um serviço externo (ex.: Mercado Pago no navegador), libere o endereço dele na CSP.
- **Sair da conta:** apaga do aparelho o carrinho, o endereço e os dados do cliente.
- **Cupom de indicação:** as regras limitam a um cupom por conta, com degrau 5/10/20% conforme os amigos contados. Contas Google falsas ainda podem inflar a contagem; o fechamento definitivo é contar o amigo só depois da primeira compra paga (exige o pagamento integrado, veja `api/` e a seção Pagamento).
- **App Check (recomendado):** Firebase → App Check → Apps → registrar o app web com reCAPTCHA Enterprise (Fraud Defense) → copiar a chave do site para `APPCHECK_SITE_KEY` em `auth.js` e `painel/painel.js` → publicar → só então clicar em "Impor" (Enforce) para Firestore e Authentication.
- **Chave da API (recomendado):** no Google Cloud Console (projeto clouts-409b7) → APIs e serviços → Credenciais → chave "Browser key" → Restrições de aplicativo → Sites (referenciadores HTTP): `https://clouts-loja.vercel.app/*`, `https://clouts-409b7.firebaseapp.com/*` e, se usar, `http://localhost:5173/*` e o domínio próprio. Em "Restrições de API", deixe só as APIs do Firebase usadas (Identity Toolkit, Token Service, Cloud Firestore, Firebase App Check).

## E-mails automáticos (boas-vindas, pedido, carrinho abandonado)

Rotas: `api/email.js` (disparos), `api/cron.js` (lembrete de carrinho, 1x por dia), `api/descadastrar.js` (link "parar de receber"). Modelos visuais em `api/_mail.js`.
Variáveis na Vercel (Settings → Environment Variables), depois **Redeploy**:
- `FIREBASE_SERVICE_ACCOUNT` e `SITE_URL` (as mesmas do pagamento)
- Envio, UMA das opções: Gmail (`GMAIL_USER` + `GMAIL_APP_PASSWORD`, senha de app de 16 letras) **ou** Resend (`RESEND_API_KEY` + `MAIL_FROM`, exige domínio verificado)
- `CRON_SECRET` (texto aleatório longo)
Sem essas variáveis os e-mails simplesmente não saem e a loja funciona normal.

## Cupom de primeira compra e convite de amigos

- Cupom **Primeira compra** (padrão 10%, 7 dias): criado para quem entra com o Google, vale só para quem nunca comprou. Liga/desliga e valor/validade no painel (aba Cupons). Exige as regras do Firestore mais recentes publicadas.
- Tela de boas-vindas e faixa dourada no topo para quem ainda não entrou; lembrete de 3 dias na tela e por e-mail (rotina diária /api/cron).
- **Convide amigos** só aparece depois da primeira compra paga (pedido com status "pago"). Ao detectar a compra, o cliente vê "Novo cupom desbloqueado".

## Fotos, SEO, medição e preços em massa (painel)

- **Fotos no Cloudinary**: crie a conta gratuita em cloudinary.com, copie o *Cloud name* e crie um *Upload preset* do tipo **Unsigned** (Settings → Upload → Upload presets). Cole os dois no painel em **Site → Fotos (Cloudinary)**. Fotos novas já vão para lá; para as antigas, na aba **Peças** aparece o botão "Mover fotos para o Cloudinary".
- **Medição**: no painel em **Site → Medição e anúncios**, cole o ID do Google Analytics (G-XXXX) e/ou o ID do Pixel da Meta. A loja pede consentimento de cookies e só mede quem aceitar.
- **Guia de medidas**: em **Site → Guia de medidas** (uma linha por tamanho, colunas separadas por vírgula). Some da loja se ficar vazio.
- **Preços em massa**: aba **Preços** (reajuste em %, preço fixo, "De/Por", custo e margem, localizar/substituir nos nomes).
- **SEO**: cada peça tem endereço próprio `/p/ID` (com título, descrição, foto de compartilhamento e dados de produto). `/sitemap.xml` e `/robots.txt` são gerados sozinhos e acompanham o domínio. O domínio próprio (https://www.cloutsoficial.com.br) já está ligado e aplicado no `index.html`. Falta cadastrar o domínio no Google Search Console e enviar o sitemap.
- **App Check**: Firebase → App Check → Apps → registrar o app web com reCAPTCHA Enterprise (Fraud Defense), colar a *chave do site* em `APPCHECK_SITE_KEY` (auth.js e painel/painel.js), publicar e só então ativar "Impor".
- Regras do Firestore novas (campos `estoque`, `custo` e as chaves de configuração): **republique o `firestore.rules`**.

## Estoque em tempo real
- Cada peça guarda `estoque` por tamanho (ex.: `{ "38": 1, "40": 2 }`). No painel (aba **Peças**) cada tamanho tem um campo de unidades; 0 = indisponível. Para peças antigas, o botão **Ativar controle de estoque** cria 1 unidade por tamanho disponível.
- **A peça só sai do estoque quando a venda é confirmada**, nunca por carrinho, tela de pagamento ou pedido enviado: no pagamento online, quando o Mercado Pago aprova (webhook); no WhatsApp, quando você clica em **Confirmar venda** no painel (`/api/estoque`, ação `baixar`). Se faltar estoque nessa hora, o painel avisa e você decide se confirma mesmo assim.
- O checkout online só confere se ainda há estoque antes de abrir o pagamento. Se duas pessoas pagarem a última unidade, a 2ª aprovação fica marcada **Estoque insuficiente** no pedido para você resolver (trocar ou reembolsar).
- Pedido **cancelado** depois de baixado devolve as peças (`liberar`). Pedidos antigos que ficaram com peça reservada (testes de antes desta regra) têm dois botões: **Cancelar e devolver a peça** e **Cancelar (já repus o estoque)**.
- **Atualizar pagamento:** nos pedidos online aguardando, o botão **Atualizar pagamento** (aba Pedidos) pergunta direto ao Mercado Pago como está o pagamento daquele pedido e atualiza a loja (pago + estoque + e-mail, ou recusado). É a reserva caso um aviso do Mercado Pago (webhook) falhe. A lógica fica em `api/_pagamento.js`, usada também pelo webhook.
- **Pedidos parados:** o link de pagamento do Mercado Pago vale 24 h (só Pix e cartão, sem boleto); a rotina diária cancela pedidos online ainda aguardando depois de 26 h. Pedidos do WhatsApp aguardando há mais de 2 dias ganham a marca **Parado há N dias** para você decidir (confirmar ou cancelar).
- **Frete:** preço de tabela dos Correios (PAC/Sedex) pelo CEP; frete grátis (serviço mais barato dos Correios) a partir de R$ 300 em Contagem, Betim e BH (`freteGratisAcima` em `app.js` e `FRETE_GRATIS_ACIMA` em `api/_lib.js`: mantenha os dois iguais).
- **Testar o pagamento sem ligar para todos:** abra a loja com `?testepag=1` (só aquele navegador vê o botão "Pagar com Pix ou cartão"); `?testepag=0` desliga. Para ligar de vez, mude `pagamentoOnline` para `true` em `app.js`.

## Segurança (o que já está protegendo a loja)
- **Segredos só na Vercel** (tokens do Mercado Pago, chave do Firebase, senha do Gmail). Nada disso está no código nem no GitHub (varredura do código e do histórico limpa). `.gitignore` bloqueia dumps, chaves e `cacador-vps/`.
- **Arquivos internos não vão ao site** (`.vercelignore`: LEIA-ME, regras do banco, scripts locais).
- **Banco (Firestore)**: tudo fechado por padrão; só o administrador (conta Google verificada) grava catálogo/cupons/avisos; pedido do WhatsApp só aceita o e-mail da própria conta.
- **Servidor**: toda rota exige login (token do Firebase) ou segredo (cron); preço, frete, cupom e estoque são sempre calculados no servidor; o aviso do Mercado Pago nunca é confiado (o pagamento é consultado direto no Mercado Pago); e-mails só saem para o e-mail da conta Google do dono do pedido; freios contra pedidos em massa e gravações repetidas.
- **Navegador**: Content-Security-Policy (só scripts do próprio site, Firebase/Google, Analytics e Meta), HSTS, sem iframe, sem sniffing, política de permissões fechada.
- **Dependências**: `npm audit` sem falha alta. Restam avisos moderados em bibliotecas internas do `firebase-admin` (não exploráveis no nosso uso); atualizar o `firebase-admin` numa próxima manutenção.
- **Faça você** (não dá para o código fazer): verificação em duas etapas em Google (conta da loja), Vercel, GitHub, Mercado Pago e Cloudinary; App Check (chave reCAPTCHA); e rodar a limpeza de pedidos de teste.

## Solicitar peça e visitas do site
- **Solicitar peça:** na página de cada peça, quando falta o tamanho do cliente (ou a peça esgotou), aparece o botão "Solicitar peça". O cliente entra com o Google, escolhe o tamanho (e, se quiser, deixa o WhatsApp). O pedido vai para a aba **Solicitações** do painel, agrupado por peça + tamanho, como lista de compra para o fornecedor (com CSV). Fluxo: *aberta* → **Marcar como comprada** → **Chegou! Avisar os clientes** (envia e-mail com o link da peça, `api/email` ação `solicitacao`) → *avisada*. Um pedido por cliente/peça/tamanho (o código do documento é `uid_peça_tamanho`). Regras novas em `firestore.rules` (coleção `solicitacoes`).
- **Peças novas:** é só cadastrar na aba Peças (preço, tamanhos com unidades, fotos). O pagamento não precisa de nenhum vínculo: o servidor lê o preço no Firestore e monta o pagamento na hora. Confira o **Tipo de numeração** (números ou letras) em peças que não são calça, como conjuntos.
- **Visitas no dashboard (Google Analytics):** `api/analytics.js` lê o GA4 com a conta de serviço do Firebase. Falta, uma vez: (1) ativar a *Google Analytics Data API* no Google Cloud (projeto clouts-409b7); (2) no GA4 → Administrador → Gerenciamento de acesso da propriedade, adicionar o e-mail da conta de serviço como **Leitor**; (3) no painel → Site → *ID da propriedade do Analytics* (número). Enquanto isso não for feito, o painel mostra o passo a passo no lugar do gráfico.

## Cupons: como o uso único é garantido
- **Pagamento online:** o servidor refaz tudo no checkout. Primeira compra: conta com até N dias, sem pedido anterior pago ou em andamento, e **outra conta com o mesmo WhatsApp não ganha o cupom de novo**. Um link de pagamento aberto e não pago não gasta o cupom (o cliente pode voltar e tentar de novo); ao criar um pedido novo, os links antigos não pagos do cliente são cancelados e expiram. AMIGO e BEMVINDO queimam quando o pagamento é aprovado; códigos promocionais valem uma vez por cliente. Se, mesmo assim, dois links forem pagos, o pedido ganha a etiqueta **Cupom repetido: confira**.
- **Pedido do WhatsApp:** nasce no celular do cliente, então o servidor **confere antes de você confirmar a venda** (preço do catálogo, frete, desconto máximo do cupom, validade e se ele já usou o cupom ou o WhatsApp). Se achar algo, mostra um aviso com os motivos e você decide. As regras do banco também exigem que as contas do pedido fechem (subtotal − desconto + frete = total).
- **Solicitar peça:** quando um tamanho volta ao estoque (aba Peças), o painel pergunta se quer avisar por e-mail quem pediu.

## Configurações que não podem se perder
- O **código do Google Analytics** (`G-VQ23DQ3JFY`, em `app.js`) e o **ID da propriedade** (`564189763`, em `api/analytics.js`) estão embutidos no código como valores padrão. O painel (Site) só serve para trocar por outros; se ficar vazio, a loja mede do mesmo jeito.
- Os formulários da aba **Site** e **Cupons** não são mais redesenhados enquanto há texto digitado e não salvo (antes, uma atualização em tempo real podia apagar o que você acabou de colar).

## Administradores do painel
- Lista de e-mails autorizados em **três lugares** (têm que ser iguais): `ADMINS` em `api/_lib.js`, `ADMINS` em `painel/painel.js` e `isAdmin()` em `firestore.rules` (depois **republicar as regras**). Cada pessoa entra com a própria conta Google (e o próprio 2FA).
- Na tela de login do painel há **"Manter conectado neste aparelho"** (sessão de até 8 h sem uso, em vez de 20 min). Só para aparelho próprio.

## Check-up de 17/11/2026 (segurança e correção)
- Sem segredos no código nem no histórico do Git; arquivos públicos só têm chaves públicas (Firebase, App Check, Analytics).
- Banco: sem login só dá para ler catálogo, avisos e configurações; 9 coleções negadas e 6 escritas sem login negadas (testado ao vivo).
- Rotas do servidor: exigem login/segredo, não vazam detalhes de erro; aviso de webhook com corpo quebrado vira 400.
- 40 páginas de peça com título, canonical, dados estruturados e foto de compartilhamento; sitemap válido; links das páginas institucionais ok.
- Código: análise estática sem variável indefinida; testes automáticos (estoque, pagamento, cupons, solicitações, Analytics) passando.
- Privacidade: política atualizada (Analytics, reCAPTCHA, Cloudinary, e-mails, pedidos de peça); a lista de administradores no código público do painel agora é só impressão digital (SHA-256).
- Página inicial ganhou título principal (h1) para Google e leitores de tela.

## Pix dentro da loja (17/11/2026)
- Botão **Pagar com Pix**: `api/checkout.js` (`metodo: "pix"`) cria o pedido e gera o Pix pela API de pagamentos do Mercado Pago (`POST /v1/payments`, `payment_method_id: pix`, validade de 30 min). A loja mostra o QR Code e o "copia e cola" no próprio carrinho, sem sair do site.
- A confirmação é automática: o webhook (`api/webhook.js`) e também a conferência da própria tela (`GET /api/checkout?pedido=ID`, a cada ~4 s, feita só pelo dono do pedido) perguntam ao Mercado Pago e aplicam o pagamento pelo mesmo `aplicarPagamento` (pedido pago, estoque baixa, cupom queimado, e-mail).
- O botão **Pagar com cartão** continua abrindo o Mercado Pago, agora só com cartão (Pix e transferência excluídos da página deles).
- Um Pix pendente é cancelado no Mercado Pago quando o cliente gera um novo pedido.

## Estabilidade, backup e como voltar atrás (17/11/2026)
- **Rotina diária** (`api/cron.js` + `api/_saude.js`, Vercel Cron): (1) confere pedidos Pix/cartão "aguardando" dos últimos 3 dias direto no Mercado Pago e confirma os que foram pagos mas cujo aviso se perdeu; (2) testa Mercado Pago e banco de dados, e **avisa por e-mail a loja** se algo falhar; (3) **toda segunda-feira** envia o **backup** (produtos, pedidos, cupons, avisos, campanhas, solicitações e configurações, em `.json.gz`) para o e-mail da loja. Guarde esses e-mails (Drive).
- **Código**: tudo fica no GitHub (cada mudança é um commit). Para desfazer uma mudança ruim: Vercel → Deployments → versão boa → "Instant Rollback" (volta em segundos) e, depois, `git revert` do commit.
- **Marcos estáveis**: tags `estavel-AAAA-MM-DD` no Git (ex.: `git checkout estavel-2026-11-17`).
- **Login**: no celular usa redirecionamento (a janelinha falha); erro mostra o código (ex.: `auth/...`). No iPhone, se falhar, abrir no Chrome.
- **Celular**: campos com 16 px (sem zoom do iPhone) e `overflow-x: clip` na página.

## Black Friday automática (todo ano, +5% em toda a loja)
- **Quando:** da **segunda da semana da Black Friday até o domingo da semana seguinte (23h59)**: duas semanas. Black Friday = sexta depois da 4ª quinta de novembro. 2026: **23/11 a 06/12**; 2027: 22/11 a 05/12; 2028: 20/11 a 03/12. Fora da semana, tudo volta ao normal sozinho (faixa, preços "de/por" e desconto somem). Não precisa programar nada a cada ano.
- **Como aparece:** faixa preta no topo, preço "de R$ X por R$ Y (-5%)" nos cartões e na ficha da peça, e o cartão "Cupons disponíveis" no carrinho. O desconto é automático e **soma com o cupom** (Primeira compra 10% + Black Friday 5% = 15%). A Black Friday vale em toda compra da semana; o cupom de primeira compra continua valendo uma vez só.
- **Onde mudar:** percentual e regra de datas em dois lugares que devem ficar iguais: `api/_lib.js` (`BF_PCT`, `bfJanela`, o servidor decide valor e datas) e `app.js` (`BF`, `bfJanela`).
- **Pedido:** `cupom` guarda o cupom principal (ou `BLACKFRIDAY` quando é só ela), `percent` o percentual desse cupom e `bf` o extra (pedidos online). A conferência dos pedidos do WhatsApp (`api/_conferencia.js`) só aceita os descontos possíveis e recusa desconto sem cupom válido.

## Frete dos Correios e formas de entrega (Brasil todo)

- **Como funciona:** o frete de **todo pedido** é o preço aproximado de balcão dos Correios (PAC e Sedex), calculado pelo CEP da cliente no **Melhor Envio** (o Melhor Envio só informa o preço com desconto da conta dele; multiplicamos por `FATOR_BALCAO` (por serviço e região) em `api/_frete.js` para chegar perto do balcão: reconfira de tempos em tempos no site dos Correios) (`/api/frete`, arquivos `api/_frete.js` e `api/frete.js`). Não existe mais tabela fixa por cidade. O servidor recalcula o frete no pagamento; se o valor mudou desde o carrinho, a cliente confere de novo.
- **Embalagem de uma calça** (a maior, tam. 46): 29 × 27,5 × 4,5 cm e 575 g (`PACOTE` em `api/_frete.js`). Mais peças somam a altura e o peso. CEP de saída: 32280-620 (`ORIGEM`).
- **Chave:** variável `MELHORENVIO_TOKEN` na Vercel (permissão `shipping-calculate`). O token vence em **24/11/2027**: gere outro no Melhor Envio (Integrações → Tokens) e troque na Vercel antes disso. A rotina diária testa o token e avisa por e-mail se falhar. Se o token falhar, o carrinho avisa que o frete dos Correios não está disponível.
- **Cidades vizinhas** (Ribeirão das Neves, Santa Luzia, Ibirité, Sabará, Vespasiano e Nova Lima): o frete usa o mesmo cálculo de balcão de BH, **sem** retirada, motoboy nem frete grátis (`VIZINHAS` em `api/_lib.js`).
- **Em Contagem, Betim e BH** a cliente também pode escolher retirar com a loja ou motoboy/Uber (sem frete; combinam pelo WhatsApp). O **serviço dos Correios mais barato é grátis a partir de R$ 300** nessas três cidades (`FRETE_GRATIS_ACIMA` em `api/_lib.js` e `freteGratisAcima` em `app.js`). Em CEPs onde os Correios não oferecem PAC (como parte de Contagem), é o Sedex que fica grátis; o outro serviço é sempre cobrado.
- **Pagamento:** fora de Contagem, Betim e BH só com pagamento online (Pix ou cartão). Nessas três cidades continua existindo o pedido pelo WhatsApp.
