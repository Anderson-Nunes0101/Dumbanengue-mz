# Guia Completo do Usuário — Dumbanengue-mz

Este documento explica como utilizar o Dumbanengue-mz como comprador, vendedor ou utilizador de fretes. As instruções refletem as funcionalidades disponíveis no site.

## 1. Visão geral

O Dumbanengue-mz é um marketplace em Moçambique para:

- descobrir produtos;
- contratar serviços;
- abrir e visitar lojas virtuais;
- solicitar entregas e fretes;
- acompanhar pedidos por código de rastreio;
- receber notificações sobre compras, solicitações e entregas.

A plataforma distingue dois tipos principais de conta:

- **Cliente:** pesquisa, compra produtos, solicita serviços e solicita fretes.
- **Vendedor:** publica produtos e serviços, gere uma loja, recebe pedidos aprovados e pode transmitir localização durante entregas.

A conta **Admin** é usada pela equipa responsável pela moderação e aprovação.

## 2. Acesso ao site

As páginas principais são:

| Página | Para que serve |
|---|---|
| Marketplace | Pesquisar produtos, serviços e lojas |
| Carrinho | Conferir produtos, quantidade, taxas e frete |
| Rastreio | Consultar um código ou solicitar um frete |
| Dashboard | Gerir perfil, pedidos, vendas e publicações |
| Loja | Visualizar o catálogo de uma loja |
| Produto | Ver detalhes e adicionar um produto ao carrinho |
| Serviço | Ler detalhes e enviar uma solicitação |
| Painel Admin | Aprovar pedidos e gerir a plataforma |

No telefone ou computador, permita o acesso ao GPS apenas quando desejar informar uma localização. Pode também selecionar uma zona ou clicar no mapa.

## 3. Criar conta

1. Abra **Criar conta**.
2. Preencha nome completo, género, telefone e email.
3. Crie uma senha com pelo menos 6 caracteres.
4. Escolha **Cliente** ou **Vendedor**.
5. Confirme o cadastro.

O sistema cria automaticamente o perfil e, para vendedores, um código de convite.

Se chegou ao site por um link ou código de convite, o convite pode ser associado ao cadastro.

### Entrar e recuperar a senha

- Em **Entrar**, informe email e senha.
- Contas sem sessão podem navegar pelo marketplace, mas precisam entrar para comprar, solicitar serviços, gerir vendas ou ver pedidos pessoais.
- Em **Esqueci minha senha**, informe o email cadastrado. O Supabase enviará instruções de redefinição, se a conta existir.

## 4. Dashboard

Após entrar, abra **Dashboard**. As opções disponíveis dependem do tipo de conta.

### Perfil

No perfil pode consultar:

- nome, email e telefone;
- tipo da conta;
- estado das subscrições;
- datas de expiração;
- código e link de convite do vendedor.

### Notificações

O sistema apresenta avisos sobre pedidos, aprovações, mudanças de estado e rastreio. Pode marcar todas as notificações como lidas.

## 5. Guia para compradores

### 5.1 Pesquisar produtos e serviços

No marketplace pode:

1. procurar por nome ou palavra-chave;
2. selecionar uma categoria;
3. filtrar entre **Todos**, **Serviços** e **Produtos**;
4. abrir a página do produto ou serviço;
5. visitar a loja associada ao item.

As sugestões de pesquisa aparecem enquanto digita.

### 5.2 Comprar um produto

1. Abra o produto.
2. Confirme nome, fotos, descrição, preço, vendedor e loja.
3. Selecione **Adicionar ao carrinho**.
4. Repita para outros produtos, se desejar.
5. Abra **Carrinho**.

O carrinho permite:

- aumentar ou diminuir a quantidade;
- remover itens;
- separar automaticamente itens de vendedores diferentes;
- ativar ou desativar o frete;
- escolher uma zona ou informar um endereço;
- usar GPS ou ajustar o destino no mapa.

O resumo apresenta:

- subtotal dos itens;
- taxa configurada da plataforma;
- valor do frete;
- total a pagar.

A taxa padrão da plataforma é 10%, mas o valor pode ser alterado pelo Admin nas configurações do sistema.

### 5.3 Finalizar a compra

1. Confirme endereço e quantidade.
2. Clique em **Finalizar Pedido & Gerar Rastreio**.
3. Entre na conta, caso ainda não tenha iniciado sessão.
4. Guarde os códigos gerados.

O carrinho pode criar pedidos separados quando os itens pertencem a vendedores diferentes. Cada pedido recebe seu próprio código de rastreio.

Se o frete estiver ativo, o pedido pode incluir um código adicional de frete. A plataforma usa, por padrão, estes parâmetros:

- origem fixa: Benfica — George Dimitrov, Maputo;
- valor mínimo: 75 mzn;
- tarifa: 15 mzn por quilómetro;
- meio de entrega inicial: moto.

Esses parâmetros podem depender das configurações do sistema.

### 5.4 Solicitar um serviço

1. Abra **Serviço** no marketplace.
2. Leia descrição, preço, localização e prestador.
3. Informe endereço ou ponto de referência.
4. Opcionalmente, use o GPS.
5. Escreva observações, como data desejada ou detalhes.
6. Selecione **Solicitar Serviço com Rastreio**.

Só é permitida uma solicitação ativa por cliente e por serviço. O sistema informa quando já existe uma solicitação pendente ou em andamento.

### 5.5 Solicitar frete avulso

1. Abra **Rastreio**.
2. Selecione **Solicitar Frete**.
3. Escolha uma zona ou marque o destino no mapa.
4. Opcionalmente, use o GPS.
5. Confira distância, tempo estimado e valor.
6. Confirme a solicitação.

O frete começa em Benfica — George Dimitrov. Após o registo, o sistema cria uma página de rastreio e abre a opção de conversar com o Admin no WhatsApp.

### 5.6 Rastrear pedidos

Há dois modos:

- informar o código em **Rastrear Código**;
- abrir **Meus Pedidos & Rastreios**, disponível depois de entrar.

Os códigos podem começar por:

- `DMB-` para compras;
- `SRV-` para serviços;
- `FRT-` para fretes.

A página mostra estado atual, linha do tempo, histórico e, quando disponível, mapa em tempo real.

Principais estados:

| Estado | Significado |
|---|---|
| Aguardando aprovação | Pedido criado, mas ainda não liberado pelo Admin |
| Aprovado | Pedido aprovado e enviado ao vendedor |
| Em preparação | Vendedor está preparando o produto |
| Aceite pelo vendedor | Prestador aceitou o serviço |
| Em execução / A caminho | Prestador iniciou o atendimento |
| Em trânsito | Pedido está a caminho |
| Entregue / Concluído | Pedido ou serviço concluído |
| Recusada / Cancelado | Pedido não foi aprovado ou foi recusado |

### 5.7 Conferir compras e solicitarções

No dashboard, a secção **Compras & Pedidos** permite:

- ver pedidos próprios;
- verificar estado;
- abrir o rastreio;
- ver itens e total.

A secção **Solicitações** permite:

- acompanhar solicitações de serviço;
- confirmar uma solicitação já aceita ou em andamento;
- avaliar um serviço concluído;
- abrir o rastreio.

Cada serviço concluído pode ser avaliado uma vez pelo cliente. A avaliação inclui estrelas e comentário.

## 6. Guia para vendedores

### 6.1 Requisitos iniciais

Para publicar produtos ou serviços, a conta deve ser do tipo **Vendedor** e ter a **subscrição de vendedor ativa**.

As subscrições são solicitadas no dashboard e aprovadas pelo Admin.

O plano vendedor padrão é de 75 mzn por mês. A plataforma pode apresentar ou configurar outro valor pelo painel Admin.

### 6.2 Solicitar a subscrição

1. Abra **Dashboard**.
2. Selecione **Subscrição**.
3. Clique em **Solicitar Subscrição Vendedor**.
4. Aguarde aprovação.
5. Confirme o estado ativo no perfil.

A subscrição pode expirar automaticamente. O sistema verifica a expiração ao carregar o perfil.

### 6.3 Publicar um serviço

1. Abra **Dashboard > Publicar Serviço**.
2. Informe título e descrição.
3. Informe preço ou deixe vazio para combinar.
4. Selecione categoria.
5. Adicione até 5 fotos(sem nenhuma informaçao de contacto como numeros e emails).
6. Informe endereço ou capture o GPS.
7. Publique.

O anúncio pode ser aberto ou eliminado em **Meus Serviços**.

Uma boa publicação deve incluir:

- título claro;
- descrição completa;
- preço ou condição clara;
- local de atendimento;
- horários e requisitos;
- fotos representativas.

### 6.4 Publicar um produto

1. Abra **Dashboard > Publicar Produto**.
2. Preencha nome e descrição.
3. Informe preço.
4. Selecione entrega imediata ou encomenda.
5. Selecione categoria.
6. Associe o produto a uma loja aprovada, se existir.
7. Adicione fotos.
8. Publique.

Os produtos podem ser vistos em **Meus Produtos**. Essa secção permite abrir a página pública ou eliminar o anúncio.

### 6.5 Criar uma loja

O vendedor pode solicitar uma loja em **Dashboard > Minha Loja**.

Informe:

- tipo da loja;
- nome;
- cor temática;
- descrição;
- horário;
- telefone ou WhatsApp;
- endereço;
- coordenadas GPS.

A subscrição de loja deve estar ativa antes da criação. O plano padrão apresentado pela plataforma é de 100 mzn por mês.

Depois do pedido:

1. a loja fica pendente;
2. o Admin analisa e aprova;
3. a loja aprovada aparece nas vitrines;
4. os produtos associados podem ser encontrados na página da loja.

Pode usar **Copiar link** para partilhar a loja e **Abrir Vitrine** para verificar o catálogo público.

### 6.6 Receber pedidos de produtos

Em **Compras & Pedidos**, o vendedor só vê pedidos depois da aprovação do Admin.

Quando uma compra aprovada chega:

1. Abra o pedido.
2. Confirme cliente, itens, endereço e total.
3. Selecione **Preparar Pedido**.
4. Depois da preparação, selecione **Enviar / Em Trânsito**.
5. Ao entregar, selecione **Confirmar Entrega**.

Cada mudança atualiza o rastreio e envia uma notificação ao cliente.

### 6.7 Atender solicitações de serviços

Em **Solicitações**, o vendedor só vê pedidos liberados pelo Admin.

Para um pedido aprovado:

1. reveja cliente, telefone, endereço e observações;
2. selecione **Aceitar Serviço**;
3. selecione **Iniciar / A Caminho**;
4. após realizar o serviço, selecione **Concluir Serviço**.

O vendedor também pode recusar uma solicitação ainda aprovada pelo Admin.

Cada ação atualiza o código de rastreio e notifica o cliente.

### 6.8 Gerir fretes e transmissão GPS

O vendedor pode acompanhar fretes em **Fretes ao Vivo**, mas a transmissão GPS fica disponível apenas para fretes aprovados pelo Admin.

Para transmitir:

1. Abra o frete aprovado.
2. Selecione **Transmitir GPS ao Vivo**.
3. Permita o acesso à localização no navegador.
4. Mantenha a página aberta durante o trajeto.
5. Selecione **Parar GPS ao Vivo** ao terminar.

O cliente verá a posição atualizada no mapa, quando o rastreio estiver associado ao frete.

Se o navegador bloquear o GPS em uma pré-visualização incorporada, abra o site numa nova aba e permita a localização no cadeado do endereço.

### 6.9 Estatísticas e convites

**Estatísticas** apresenta:

- quantidade de serviços;
- quantidade de produtos;
- solicitações recebidas;
- média de avaliação.

**Meu Perfil** mostra o código de convite e permite copiar um link de cadastro. O contador indica quantas contas foram registadas usando o convite.

## 7. Aprovação e administração

Quando a configuração permite, pedidos podem ser aprovados automaticamente. Caso contrário, passam pela Central de Aprovações do Admin.

O Admin pode:

- aprovar ou recusar compras;
- aprovar ou recusar solicitações de serviço;
- aprovar ou recusar fretes;
- aprovar lojas;
- aprovar ou expirar subscrições;
- gerir utilizadores;
- gerir categorias;
- consultar pedidos, avaliações e logs;
- configurar taxas, preços e automações.

Enquanto uma compra ou solicitação estiver pendente, o vendedor não deve vê-la como pedido disponível.

O WhatsApp do Admin é usado para encaminhamento de avisos após criar pedidos, publicar anúncios ou solicitar serviços, lojas e subscrições.

## 8. Segurança e boas práticas

### Para compradores

- confira descrições, fotos e preço antes de pagar;
- informe um endereço correto;
- guarde o código de rastreio;
- não confirme entrega antes de receber;
- use o botão de aviso ao Admin se houver divergência;
- não publique dados sensíveis em observações públicas.

### Para vendedores

- use informações reais e fotos próprias;
- mantenha preço e descrição atualizados;
- não publique conteúdo ofensivo, falso, duplicado ou spam;
- confirme quantidades antes do envio;
- mantenha o estado do pedido correto;
- só atualize o GPS ou o estado quando a entrega estiver ocorrendo;
- atualize a subscrição antes da expiração.

## 9. Problemas comuns

### Não consigo entrar

- confirme email e senha;
- use a opção de redefinição;
- confirme que o cadastro terminou antes de entrar.

### GPS não aparece

- permita localização no navegador;
- use HTTPS ou abra o site numa nova aba;
- aguarde o sinal GPS;
- como alternativa, use o mapa ou selecione uma zona.

### Pedido não aparece para o vendedor

- o pedido pode ainda estar aguardando aprovação do Admin;
- confirme o estado em Compras & Pedidos;
- atualize a página após a aprovação.

### Código de rastreio não encontrado

- confirme que não há espaços extras;
- utilize apenas o código completo;
- aguarde a criação e confirmação do pedido;
- entre na conta para consultar os pedidos próprios.

### Produto não aparece no feed

- confirme categoria e filtros ativos;
- confirme que a publicação está ativa;
- limpe texto da pesquisa;
- confirme que a loja está aprovada, caso tenha sido publicado nela.

### Subscrição não ativa

- confirme o pedido no dashboard;
- aguarde aprovação do Admin;
- consulte a data de expiração no perfil.

## 10. Resumo rápido

### Fluxo completo de compra

1. pesquisar;
2. abrir produto;
3. adicionar ao carrinho;
4. definir frete;
5. finalizar pedido;
6. aguardar ou receber aprovação;
7. acompanhar o rastreio;
8. confirmar entrega.

### Fluxo completo de serviço

1. pesquisar serviço;
2. indicar endereço;
3. enviar solicitação;
4. aguardar aprovação do Admin;
5. vendedor aceitar;
6. acompanhar execução;
7. confirmar conclusão;
8. avaliar o serviço.

### Fluxo completo de venda

1. cadastrar como vendedor;
2. solicitar subscrição;
3. aguardar aprovação;
4. publicar produtos ou serviços;
5. criar loja, se necessário;
6. aguardar aprovação dos pedidos;
7. atualizar estado;
8. concluir entrega ou serviço.

