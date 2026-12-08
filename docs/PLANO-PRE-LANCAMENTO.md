# Plano de verificação pré-lançamento do LUMEN

Este roteiro complementa os [critérios de lançamento comercial](RELEASE-GATES.md) e a [carta de autonomia](AUTONOMY-CHARTER.md). A operação atual é a rede `teste-1`, com evidências de cada build e ambiente. Cada condição abaixo precisa de um responsável, artefato reproduzível e resultado antes de liberar a rede principal.

## Conferência da lista do projeto

| Pedido | Situação e evidência |
| --- | --- |
| Corrigir a primeira tela antiga que ficava em “Acendendo a cadeia…” | Publicado. O Chromium reproduziu o bloqueio do IndexedDB, orientou a fechar a aba antiga e retomou a abertura. Ainda falta conferir os navegadores e aparelhos do relato. |
| Exigir login e limpar a sessão ao sair | A reabertura exige PIN. Em carteiras existentes o teclado aparece enquanto a cadeia é conferida. A carteira fica disponível quando a verificação termina. O cache offline guarda os arquivos públicos. A carteira cifrada e a cadeia são persistentes. O histórico geral pertence ao navegador. |
| Endereço, segredo, envio e recebimento na carteira | O fluxo de carteira exige desbloqueio e as ações sensíveis exigem PIN. A cobertura exata de todos os canais ainda depende de Bluetooth e da entrega por endereço via internet. |
| Rádio interestadual, QR e som no envio e recebimento | QR, som e estação de rádio com equipamento externo estão publicados. Rádio foi validado por WAV e áudio virtual. Distância, cobertura, latência e retransmissão física ainda precisam de bancada e campo. |
| Bluetooth no envio e recebimento | Pendente. O compartilhamento de um arquivo pelo sistema operacional pode oferecer Bluetooth. O pagamento bidirecional pela PWA ainda precisa de protocolo e testes com aparelhos compatíveis. |
| Envio e recebimento pela internet por endereço de carteira | Parcial. A sincronização opt-in propaga dados assinados por relays. O fluxo dedicado de entrega e confirmação por endereço ainda precisa de implementação e testes. |
| Antena amarela sem sincronização e botão para desligar internet | A entrega de conectividade adiciona o interruptor no Universo e o indicador de ponta verificada. Uma conexão aberta ou um WAV importado não deixam verde o indicador geral. Os cenários de conexão e desligamento são exercitados com relays simulados. |
| Sucesso minimalista e intuitivo | O comprovante terminal mostra símbolo, valor exato e estado. Identificador e evidências ficam em detalhes. A mesma apresentação é testada por som, QR, texto, gravação e rádio. A compreensão dos símbolos ainda precisa de ensaio com pessoas. |
| Pagamento em modo avião, com meta de cerca de dez segundos | O fluxo padrão agenda o primeiro sinal cerca de dois segundos após o toque e conserva o protocolo rápido nas tentativas seguintes. O ensaio com receptor atrasado mede o atraso inicial e a recuperação. Tempo total, cobertura e envelhecimento do hardware seguem na homologação física. [Evidências de pagamento offline](OFFLINE-PAYMENT.md) |
| Tradução e globo no topo | Pendente. Falta catálogo multilíngue, seleção persistente, revisão de termos financeiros e testes de idiomas com leitura da direita para a esquerda. |
| Mineração democrática para celulares básicos e avançados | A mineração local e o ajuste de dificuldade estão implementados. Faltam medições de participação, desempenho, consumo, temperatura e concentração de recompensas em aparelhos de diferentes capacidades. |
| Quantidade minerada e quanto resta no Scan público | Publicado. A consulta identifica rede, altura e hash. Teste com um bloco que criou 17 LMN confirmou a emissão efetiva. A consulta reflete os blocos verificados localmente ou por arquivo. |
| Revisão do projeto, milhares de cenários e segurança contra IA e computação quântica | Parcial. Há milhares de cenários reproduzíveis de comunicação e testes defensivos de transações e armazenamento. A revisão integral, a análise criptográfica independente e a verificação das hipóteses pós-quânticas ainda são condições de lançamento. |
| Bilhões minerando e milhões de carteiras ressincronizando | Parcial. O ensaio de reconexão em memória fez 256 nós de três ramos convergirem com perda e repetição de respostas. Faltam o simulador calibrado de escala e as medições com conexões reais em homologação distribuída. |
| Ambientes adversos, apagões e requisitos rigorosos de lançamento | O roteiro e os critérios de aceitação existem. Faltam exercícios de recuperação com equipamentos e operadores independentes, inclusive sob perda parcial de comunicação, energia e reconexões em rajada. |

A luz do Universo indica evidência recente de uma ponta coincidente. Por internet, ela usa um bloco idêntico ao da ponta validada e um evento recente assinado por outra identidade Nostr, recebido de um relay ainda conectado. Por rádio, ela usa uma ponta verificada por escuta recente. O indicador amarelo significa que falta evidência atual. Desligar a internet do LUMEN fecha as conexões de relay e preserva a operação offline.

Se o aparelho que envia ficar sem resposta por som, o ícone de repetir reutiliza o pedido da mesma sessão. O destinatário pode responder de novo se já estava escutando e a primeira resposta se perdeu. Os testes de navegador incluem destinatário que começa depois e respostas que se perdem antes do pareamento.

## Próxima entrega de interface e privacidade

| Requisito | Evidência necessária |
| --- | --- |
| Corrigir a tela presa em “Acendendo a cadeia…” | Reproduzir com perfis limpos e antigos em Chrome, Edge, Firefox, Android e Safari. Medir versão servida, `serviceWorker`, erro de inicialização e bloqueio do IndexedDB. Exercitar duas abas com versões antigas, atualização interrompida, primeira abertura offline e recuperação sem apagar chaves ou blocos. |
| Exigir PIN ao reabrir e bloquear ao sair | Testar recarga, reabertura, fechamento da PWA, tela em segundo plano e bloqueio voluntário. Limpar estado de sessão, buffers de mídia e dados temporários do app. Chaves cifradas e cadeia persistem para que a carteira continue utilizável. O histórico geral é controlado pelo navegador. |
| Política de cache por tipo de dado | Inspecionar Cache Storage e armazenamento local em perfis de QA. Só os arquivos públicos da PWA precisam de cache para reentrada em modo avião. Verificar que segredos, PIN e respostas sensíveis não aparecem em cache HTTP, diagnóstico ou telemetria. Exercitar a preferência de limpeza dos dados temporários do app sem excluir a carteira. |
| Operações dentro da carteira | Exibir endereço, QR, modos de envio e recebimento e ações da chave apenas na carteira desbloqueada. PIN para assinar ou revelar a recuperação. O código que circula nos canais carrega dados públicos de destino e de transação. |
| Tela de conclusão mínima | Símbolo, quantidade e estado da operação visíveis. Validar compreensão de recebido, pendente, validado e confirmado com pessoal que não conhece blockchain. Manter o identificador verificável nos detalhes. |
| Indicador de sincronização e internet | Verde exige evidência de ponta de cadeia verificada. Amarelo indica falta de comprovação atual por rádio ou internet. Testar botão de internet, fechamento das conexões ao desligar e recuperação offline. A conexão de áudio ou de relay, sozinha, não comprova sincronização. |
| Globo e idiomas | Definir a lista de idiomas de maior alcance e de uso regional com dados versionados. Separar traduções, manter revisão humana de termos financeiros e testar árabe e urdu em RTL, plural, número, decimal, teclado, leitor de tela, zoom e fallback. A escolha funciona offline. |
| LUMEN Scan público | Exibir LMN minerados e LMN restantes com altura, rede e fórmula verificáveis. Comparar soma efetivamente emitida e teto do consenso em vetores de gênese, redução de recompensa, reorganização e bloco que não usa toda a recompensa permitida. Reproduzir o total por verificador independente. |

**Migração e reabertura da carteira.** Uma aba antiga pode manter o IndexedDB aberto durante a migração. O LUMEN exibe instruções e continua quando a conexão antiga fecha. Em caso de erro de acesso no navegador, a tela permite repetir a abertura. O teste `node tests/startup-browser.mjs` cobre bases antigas v1 e v2, preservação de registros, PIN após recarga e retorno pelo navegador, limpeza de diagnóstico e reabertura offline. A causa nos aparelhos do relato ainda precisa de diagnóstico.

Com a migração mantida bloqueada por 1,8 s, três reaberturas por versão mediram a chegada do teclado PIN. As medianas do Chromium foram de 1,98 s para 0,15 s no perfil desktop e de 2,22 s para 0,46 s no perfil móvel com CPU emulada a 4× de lentidão. A verificação da cadeia acontece em paralelo ao PIN. O ensaio usa um servidor local e o perfil móvel usa emulação de navegador.

**Cache offline.** O service worker guarda três arquivos públicos de uma versão validada e usa o cache dessa versão se a abertura online falhar. Respostas de navegação e endereços com parâmetros ficam fora do cache do app. O diagnóstico passa a durar apenas pela sessão e é limpo ao trancar. Endereços compartilhados, arquivos exportados e histórico geral dependem do navegador e do sistema operacional.

**Abertura e carga no aparelho.** O progresso da verificação local fica visível e uma abertura sem avanço oferece nova tentativa. O PIN continua sem liberar operações até a cadeia ser conferida. A mineração começa por toque na picareta, com um trabalhador em lotes intercalados por pausas. Trancar, colocar em segundo plano ou abrir uma transferência interrompe o trabalho. Pagamentos aguardam um bloco de um minerador voluntário. O laboratório mede atividades do processo e mensagens entregues. Temperatura, bateria e áudio pelo ar exigem medição em aparelhos físicos.

## Conferência pública da emissão

O Scan em `/#scan` abre a consulta pública da emissão sem desbloquear a carteira. A altura e o hash identificam a cadeia que o navegador conferiu. Um arquivo `.lumen` exportado de **Sincronizar blocos** pode ser verificado nessa tela. Os blocos importados ficam apenas na sessão da consulta pública. A emissão de cada bloco é o maior valor entre zero e a diferença entre a coinbase e as taxas. O restante a minerar é a soma das recompensas futuras válidas pela programação de consenso.

O número de blocos minerados corresponde à altura da cadeia ativa, com zero na gênese. O Universo reserva os cubos para blocos aceitos e representa o trabalho em andamento por pontos de luz. A regressão compara a contagem com o arquivo da cadeia exportado e com o Scan público após importação.

## Canais de envio e recebimento

- Rádio, QR, Bluetooth, internet e som devem usar a mesma transação assinada e passar pela mesma validação. Conferir endereço e rede antes da autorização. Confirmar que troca de meio e reenvio mantêm a assinatura e não criam crédito duplicado.
- Bluetooth exige matriz de navegadores e periféricos. A edição PWA deve reconhecer os pares e acessórios que realmente oferecem um canal bidirecional. Testar descoberta, permissão, fragmentação, perda de conexão e recuperação em Android e iOS nos caminhos compatíveis.
- Pela internet, definir como os dados assinados chegam ao destino por endereço com consentimento explícito. Auditar a publicação opcional e a recuperação de dados via relays, inclusive conexões falhas, relays lentos, atraso e cadeias divergentes. Um endereço identifica o destino financeiro. A entrega e a disponibilidade dos dados de cadeia precisam de um canal.
- Pelo rádio, usar duas estações autorizadas e confirmar o alcance em bancada e campo. Ensaiar falta de retorno, arquivo assíncrono, pacote repetido, incompatibilidade de áudio e reentrada a partir de um histórico parcial.

## Perguntas para revisão criptográfica e de engenharia quântica

| Pergunta de auditoria | Teste defensivo com dados sintéticos |
| --- | --- |
| Quais parâmetros de segurança são declarados e quais suposições sustentam cada estimativa sob Grover e Shor? | Comparar parâmetros e formatos com vetores de referência e independentes. Registrar separadamente assinatura monetária, PIN, transporte, criptografia de armazenamento e prova de trabalho. |
| Uma chave W-OTS+ pode ser reutilizada após reimportação, rollback, abas simultâneas, interrupção de gravação ou reorganização? | Gerar carteiras descartáveis e exercitar concorrência, backup e reconciliação. Verificar atomicidade dos índices e que pagamentos repetidos reaproveitam bytes assinados. Exigir auditoria independente dos resultados. |
| Dados públicos, logs ou pacotes incluem algum segredo recuperável? | Inspecionar saídas e armazenamento de sessão com canários conhecidos, instrumentar limites de vida útil e assertar ausência de PIN, semente e chave privada em logs, QR, arquivos e rede. |
| A carteira mantém seu isolamento com origem errada, versão antiga, importação malformada ou atualização interrompida? | Rodar regressões de autorização e validação em ambientes descartáveis com versões fixadas. Exercitar limites de entrada e estados de recuperação por fuzzing restrito a dados sintéticos. |
| Os recibos provam qual estado, e qual é a identidade autenticada de cada contraparte? | Verificar que mudança de sessão, endereço, estado ou transação invalida recibos. Testar a distinção entre entrega, persistência, validação, inclusão local e reconciliação. |
| Como uma futura troca de parâmetros evitará gasto duplo, downgrade e perda de recuperação? | Usar um protocolo experimental em rede isolada, com vetores de migração e compatibilidade, testes diferenciais e recuperação verificada de backups antigos. |
| Onde a IA poderia ampliar volume, adaptação ou engenharia social? | Modelar rajadas, entradas sintéticas fora do formato, cargas de reconexão e cenários de interface confusa. Medir limites de recursos e falsos aceites. Revisar os resultados com equipe independente. |

## Mineração e escala

1. Medir taxa de hash, energia, aquecimento, acessibilidade e participação por classe de celular. A dificuldade de rede e a probabilidade de bloco são coisas distintas. Comparar a concentração do SHA-256 atual e variantes experimentais com orçamentos de memória e energia. Qualquer regra monetária nova entra primeiro numa rede experimental separada.
2. Fazer testes reproduzíveis com nós e carteiras reais em laboratório, depois expandir em infraestrutura distribuída. Medir throughput validado, fila, p50/p95/p99, orçamento por dispositivo, forks, tempo de convergência e custo do pico de sincronização.
3. Para milhões de reconexões e até bilhões de mineradores, usar simulador de eventos com agregação por classes de dispositivo, potência, latência, geografia e partição. Calibrar com nós reais, publicar denominadores e medir sensibilidade às hipóteses. Separar resultados do modelo de execuções com conexões reais.
4. Rodar cenários de apagão, internet parcial, estações desligadas, relógios incorretos, reconexões em rajada, entregas duplicadas e filas persistentes. Verificar segurança sob partição e quais operações voltam a avançar quando energia e comunicação retornam.

O ensaio `node tests/radio-reconnect-lab.mjs` usa os pacotes e a validação de blocos do aplicativo. Com a semente `3119020147`, os 256 nós partiram de três ramos divergentes. Todos convergiram na mesma ponta e no mesmo total emitido após 1.936 pedidos, com 400 respostas descartadas e 295 respostas antigas repetidas. Esse ensaio executa em um único processo, com dificuldade reduzida e dados em memória. As medições de rede, energia e rádio físico fazem parte das fases seguintes.

## Evidências de liberação

- Perfis locais de desenvolvimento, CI com builds fixados e entradas geradas por sementes, bancada móvel e de rádio, rede distribuída de homologação e simulador de escala com resultados distintos.
- Milhares de casos reproduzíveis por gerador de falha, além de vetores de referência e testes de propriedade. Registrar sementes, arquivos esperados, logs sem segredos, build, equipamento e limites. Reexecutar as falhas com o mesmo cenário antes de aumentar o volume de casos.
- Revisão de código e dependências por componente, inventário de ameaças, auditoria independente e encerramento das descobertas críticas e altas. Nenhum resultado pode afirmar invulnerabilidade a IA, computação quântica futura ou funcionamento durante ausência total de energia e comunicação.
- Pilotar e medir com operadores independentes, documentar recuperação de carteiras e atualização voluntária, e cumprir as etapas da [matriz física e dos critérios comerciais](RELEASE-GATES.md).
