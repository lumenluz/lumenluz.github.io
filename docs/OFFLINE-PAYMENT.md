# Pagamento offline por som

## Evidência e base do trabalho

- `28867c8` validou em dois navegadores isolados o envio de blocos junto do pagamento. O registro físico posterior no `2621a24` documenta 3.612 bytes e 23 fragmentos íntegros em 75 s. A transação ficou pendente por falta de uma saída de origem na cadeia ativa do destinatário. Os dados do emissor faltam para determinar se a causa específica foi prova parcial, divergência ou outra dependência. [Registro de campo](https://github.com/lumenluz/lumenluz.github.io/blob/2621a24/docs/FIELD-007.md)
- `b9239c7` orientava os dois aparelhos a selecionar o mesmo perfil FSK. `9614eba` testou OFDM na descoberta. A base publicada `3f34af4` conserva os localizadores esparsos e as provas mínimas aproveitadas pelos outros canais.
- No PR 34, a emissão automática direta aparecia nos testes de descoberta em que se esperava a sessão legada. A reprodução do teste OFDM integral chegou ao formulário de valor, mas expirou esperando a fase `connected` no destinatário, que estava na fase `direct`. A verificação de interface também expirou na etapa de áudio. [PR 34](https://github.com/lumenluz/lumenluz.github.io/pull/34) · [Laboratório](https://github.com/lumenluz/lumenluz.github.io/actions/runs/47754914296) · [Interface](https://github.com/lumenluz/lumenluz.github.io/actions/runs/47754914253)

## Fluxo e garantias

O remetente solicita conexão. O destinatário escuta até a solicitação e responde com o endereço, um localizador reduzido e uma chave efêmera de recibo. Após valor e PIN, o remetente transmite a transação assinada e eventuais dependências não confirmadas. A descoberta, os fragmentos, a recuperação e os recibos da opção **Som** usam a mesma versão do OFDM. Um pagamento acima do orçamento de som abre a entrega por QR com a mesma transação assinada. Modos antigos exigem `lab=transport` com um perfil explícito. A estação de rádio e a opção **Gravação** usam seus formatos próprios. A escuta encerra no resultado ou no cancelamento. Uma tentativa curta sem recibo provoca um reenvio automático da mesma transação em quadros menores, que podem ser recuperados seletivamente.

| Estado | Evidência |
| --- | --- |
| Assinado | Transação W-OTS+ registrada na carteira do remetente |
| Entregue para validação | Destinatário gravou os dados no IndexedDB e assinou o recibo pendente |
| Validado localmente | Saídas de origem, maturação, valores e assinaturas validados pela cadeia local |
| Incluído | Transação encontrada em bloco da cadeia ativa local |
| Reconciliado | Importação de blocos válidos e eventual mudança de cadeia pela regra de trabalho acumulado |

Receber dados com entradas desconhecidas gera uma fila durável, fora do saldo e da mempool. A chegada de blocos ou de transações-pai suficientes aciona a revalidação. O PWA ainda precisa de uma via para obter os dados ausentes, como a sincronização opcional existente ou um arquivo de cadeia. Uma partição sem fonte dos blocos não pode validar a moeda nem estabelecer liquidação global.

Na sessão rápida, o recibo usa Schnorr BIP-340 com separação de domínio e vincula o desafio, o endereço, o identificador da transação e o estado da validação. Isso permite verificar que saiu da chave anunciada na sessão. A emissão OFDM inclui duas cópias do mesmo recibo na mesma reprodução. O destinatário encerra a escuta assim que registra o pagamento. A chave de sessão é recebida pelo mesmo canal acústico e não estabelece a identidade da pessoa ou uma identidade independente para o endereço. O fluxo legado continua a apresentar os sinais de recebimento como não autenticados. As regras de seleção da cadeia e as assinaturas monetárias continuam nas rotinas existentes.

## Modems e caminhos de rádio

- O quadro comum de 400 bytes cabe em 3,233 s no OFDM vendorizado. Com solicitação, oferta limitada a seis hashes e duas cópias do recibo, a emissão regular soma 9,607 s de PCM a 44,1 e 48 kHz. Essa medição exclui guardas, assinatura, entrada do PIN, processamento e retransmissões de pagamento. [Aicodix modem](https://github.com/aicodix/modem/tree/8fb4ea7c6db4c68af25fc715d5119ecf91fab2ff)
- No comparativo do repositório, 46 bytes levaram 3,627 s com ggwave Fast e 5,300 s no FSK Normal do LUMEN. Os quatro perfis passaram os dez casos sintéticos do comparativo, que usa mensagens curtas. A escolha do OFDM para o fluxo rápido reaproveita o caminho binário já integrado e medido para 400 bytes. As medições de Putz et al. mostram que aparelho, distância e ambiente influenciam a taxa de entrega em bancada. [ggwave](https://github.com/ggerganov/ggwave) · [Pesquisa e dados](https://arxiv.org/html/2602.02249v1)
- Rádio/K7 usa modulação de áudio. Um transceptor AM/FM, um walkie-talkie com VOX/PTT ou um modem digital externo pode transportar o sinal por RF. Os ensaios atuais passam modelos digitais de voz, rádio, PTT, telefone e fita. Os arquivos completos de ensaio duraram 189,2–454,48 s, próprios para transporte assíncrono. A interação com rádio real exige um caminho de áudio e medição de níveis, latência de PTT e perdas.
- Web Bluetooth em navegadores compatíveis atua como cliente GATT. Um periférico BLE, Web Serial ou USB suportado pode ligar a PWA a um modem externo. Essas interfaces não expõem controle direto do rádio AM/FM, LoRa ou satélite interno de um celular. [Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth) · [Web Serial](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API)
- Wi-Fi local permite estudar WebRTC DataChannels com sinalização por QR ou por um serviço local, sem internet. LoRa e redes mesh exigem rádios e interfaces externas, pacotes pequenos, segmentação e retransmissão tolerante a atraso. Em uma ponte de rádio ou satélite, o nó pode guardar e repassar pacotes assinados, e o destinatário valida quando reunir a prova necessária. O hardware, a capacidade do meio e uma política clara para agendamento e cancelamento precisam ser ensaiados antes de vincular o transporte à carteira. [RTCDataChannel](https://www.w3.org/TR/webrtc/#rtcdatachannel) · [Meshtastic](https://github.com/meshtastic/firmware)

## Validação

- `LUMEN_QA_CODEC_CASES=1000000 node tests/quick-transport-lab.mjs` verificou um milhão de pares de quadros digitais, intactos e com alteração de um bit. O ensaio mede a integridade do formato, antes do áudio e da validação de pagamentos.
- `node tests/ofdm-discovery-browser-codec.mjs` verificou 256 reproduções digitais dos quatro quadros da sessão rápida. Os testes combinam 44,1 e 48 kHz na emissão e recepção, sinal limpo, volume baixo e dois modelos de ruído e eco. O decodificador padrão recusa a descoberta antiga. Microfones, caixas de som e propagação física ainda precisam de bancada.

O job `offline-payment` usa a interface compilada, duas carteiras independentes, rede desativada e PCM por canais virtuais de microfone. Cobre pagamento com origem compartilhada, pagamento pendente com reabertura do PWA, reconciliação por dados importados, interrupção e reenvio. O intervalo de ponta a ponta no teste soma descoberta e autorização até registro, descontando o tempo de digitação humana. Os contadores de CPU e heap são do renderizador Chromium. Ensaios de latência, aquecimento e confiabilidade com dois aparelhos físicos em modo avião seguem como condição de liberação para campo.

| Ensaio local de referência, antes da segunda cópia do recibo | Resultado |
| --- | --- |
| Moedas compartilhadas, primeira tentativa | 11,76 s de ponta a ponta, 8,01 s de áudio, 4 quadros |
| Reenvio após interrupção | 12,39 s de ponta a ponta, mesma transação registrada, 8,01 s de áudio entregue pela bancada |
| Perda do quadro do pagamento e de um fragmento | 38,25 s de ponta a ponta, 19,31 s de áudio entregue pela bancada, recuperação seletiva e conciliação após reabrir |
| Renderizador no ensaio sem perda | 1,16 s de tarefas no remetente e 0,90 s no destinatário. Heap JS ao concluir de 8,3 e 10,5 MiB |
| PWA | Atualização da versão publicada com blocos e chaves mantidos no IndexedDB e localStorage. Reabertura offline e liberação de câmera verificadas |
| Núcleo e matriz PCM | 22 verificações do núcleo e 1.200 casos PCM corretos na matriz da semente `454029774` |

As execuções virtuais também perderam quadros sem perda injetada. No CI do PR 35, um recibo perdido deixou o remetente sem confirmação mesmo com o pagamento registrado. A reprodução do mesmo recibo em duas cópias cobre esse caso mantendo a escuta do destinatário desligada. O ensaio de reenvio remove a primeira cópia do recibo. Os resultados acima são medições de casos individuais. A variação de fita de +3% no FSK rápido falhou na semente `2445513261`, tanto na base publicada quanto na implementação desta branch. Com a semente `1208109478`, a suíte `npm test` passou.
