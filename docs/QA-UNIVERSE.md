# LUMEN Universo — critérios e checklist
Branch independente baseada em main (5dacbd1). O PR de comunicação acústica #4 continua separado e tem verificações pendentes. Nenhuma mudança de consenso, saldo, chaves, envio ou recebimento neste PR.

| ID | Critério | Estado inicial |
|---|---|---|
| UNI-001 | Canvas de ponta a ponta sem moldura, 320×568, 390×844, 844×390, 1440×900 | Teste automatizado criado |
| UNI-002 | Zoom procedural profundo, pan, toque, teclado, centralizar | Teste de modelo e zoom criado; gestos físicos pendentes |
| UNI-003 | Textura fosca por hash, contraste discreto, sem linhas ligando blocos | Implementado; revisão visual pendente |
| UNI-004 | Blocos exibidos vêm da cadeia local, não de números simulados | Testes de modelo e gênese real criados |
| UNI-005 | Candidato só aparece com template atual e workers ativos; não inventar % | Teste de modelo criado |
| UNI-006 | Reorg remove candidato antigo e atualiza ponta | Teste de modelo criado |
| UNI-007 | Navegação offline e retorno à carteira original | Teste de navegador criado |
| UNI-008 | Cache limitado, máximo de pixels, redução adaptativa, pausa em segundo plano | Implementado; medições físicas pendentes |
| UNI-009 | Preservar carteira, PIN, saldo e todas as opções de pagamento | Testes existentes + onboarding real em Chromium; E2E físico pendente |
| UNI-010 | Nenhum deploy enquanto CI não estiver aprovado e visual não for revisado | PR draft |
| UNI-011 | Comparar fidelidade com protótipo V3, legibilidade e materialidade | Revisão visual pendente |
| UNI-012 | Safari/iOS, Firefox, Android físico, CPU, bateria e temperatura | Pendente |

Evidências: Actions "Universo ao vivo — QA"; artefato universo-evidencias contém capturas quando disponíveis; artefato lumen-universo-ao-vivo só é criado depois do sucesso dos testes. Consultar SHA exato. Não tratar emulação de viewport como dispositivo real. Escala procedural possui limites numéricos de segurança; nenhuma promessa de infinito literal.

## Regressão UNI-013 — 2026-12-06
Versão pública cab9925: captura do proprietário 1902×857 com faixas verticais e nenhum bloco visível, durante mineração. Análise da região do fundo: diferença média vertical de pixels = 0, horizontal > 0. O teste anterior usou movimento reduzido, mediu caixa CSS e redimensionou antes de capturar; não validou o buffer inicial nem os pixels. Causa provável: ancestral transformado durante animação de entrada, altura degenerada no primeiro frame. Correção: sem animação nesse ancestral, ResizeObserver e verificação de dimensões, sem buffer degenerado. Novo teste obrigatório: entrada inicial 1902×857, movimento normal, sem resize, razão de aspecto do buffer e variação horizontal/vertical de pixels; repetir após resize e retorno offline. Estado: aguardando CI. Esses critérios detectam o estiramento relatado, não garantem qualidade artística. Revisão visual humana e aparelhos físicos ainda necessários.


## Produto integrado — 2026-12-06
Referência visual: conceitos de Carteira, Conectar, Transferir, Receber, Mineração e Confirmações. Não confundir mockup com implementação.
| ID | Critério | Estado |
|---|---|---|
| PROD-001 | Navegação real e consistente para todas as rotas | Código + E2E criado; CI pendente |
| PROD-002 | Carteira e mineração preservam controles existentes e dados reais | Código + E2E criado; CI pendente |
| PROD-003 | Conectar direciona à operação escolhida, sem inventar pareamento | Código + E2E criado; CI pendente |
| PROD-004 | Confirmações usam histórico local, detalhes e TXID reais; sem valores fiat fictícios | Código criado; E2E vazio criado, casos com transações pendentes |
| PROD-005 | Quatro formatos de tela, screenshots de todas as rotas e ausência de overflow | E2E criado; revisão das capturas pendente |
| PROD-006 | Cofre protegido, navegação indisponível enquanto trancado | Código + teste de frase oculta; teste de lock completo pendente |
| PROD-007 | Efeitos de ondas vinculados ao hardware e aos estados reais de sessão | Pendente; ilustração estática de conexão é decorativa; espectro original mantido |
| PROD-008 | Pagamento acústico automático e recibo de sessão autenticado | Pendente de integração e validação do PR #4 |
| PROD-009 | Fidelidade artística aos conceitos e revisão de todos os screenshots | Pendente; não publicar sem revisão |
A revisão de UI não integra o protocolo experimental de pagamento; confirmações acústicas legadas não são apresentadas como autenticadas. Preservar rede de teste e nenhuma promessa pós-quântica não auditada.

### Interação contextual
- PROD-010: repouso com dois comandos financeiros; menu Operações fechado inicialmente, abertura explícita, fechamento ao escolher rota ou Esc. Testes criados, ainda sem aprovação CI.
- PROD-011: regressão em Transferir 320px detectada na execução 47685394649. CSS ajustado para largura intrínseca, quebra de controles e campos; teste original preservado com diagnóstico e captura antes da asserção. Aguardando nova execução.
- Diretriz: reduzir textos e controles permanentes, sem esconder autorização, estado de hardware, falhas, saldo disponível ou natureza provisória de uma confirmação local. Visual decorativo não demonstra conexão.

### Universo como início — UNI-015 / PROD-012
- Após criar ou desbloquear carteira, abrir diretamente o universo de borda a borda. A carteira detalhada continua disponível; não há contêiner retangular para o canvas. Transferir/Receber e menu contextual sobrepostos. Saldo disponível separado de maturação/pendências; backup e trancar preservados.
- CI 47685831171: renderização e mineração passaram; navegação falhou porque canvas da carteira interceptava Transferir. Corrigida contenção do canvas antigo e sobreposição. Não aceitar apenas pixels aprovados.
- Novas asserções: entrada inicial, ações diretas no universo, menu fechado, abrir/fechar com teclado em quatro viewports, lock sem comandos expostos; capturas de evidência. Estado: aguardando CI e inspeção visual. Outras operações usam fundo compartilhado estático para preservar recursos; áudio automático e ondas reativas ainda pendentes. Zoom procedural com limite numérico, não infinito literal.

### Interações reais — PROD-013 a PROD-016
- Evidência anterior: CI 47686322528, SHA 6c728e8, aprovado no conjunto universo/mineração/navegação/lock; não cobre alterações posteriores de áudio.
- PROD-013: mineração usa disco de acreção original e textura compartilhada por hash; somente blocos aceitos geram novas peças na órbita; cache máximo 7, renderização 30fps, pausa de desenho oculto. Pendente revisão visual da nova compilação.
- PROD-014: ondas baseadas nos níveis do modem, desaparecem após sinal ausente, sem fingir recepção; progresso de emissão vem do player, não de animação independente. Pendente verificação visual e hardware.
- PROD-015: tentativa automática de escuta no envio/recebimento, anúncio de endereço, entrega curta após assinatura explícita, ACK legado automático quando recebido por som. API de áudio com cancelamento e feedback. Teste Chromium com dispositivo virtual criado, aguardando CI.
- PROD-016: preservar autenticação financeira, impedir reautorização concorrente na UI, não exibir ACK legado como autenticado. Canal longo ainda tem limite de duração do protocolo anterior; QR/texto preservados. Não integra reparo fragmentado nem recibos de sessão do PR #4, cuja última execução falhou. Aguardar testes ponta a ponta e revisão antes de publicar. Nenhuma garantia de funcionamento físico ou segurança absoluta.

- PROD-015 regression: CI 47687109319 failed at tests/universe-browser.mjs:167 (automatic microphone activation in Transferir). Previous navigation/render/lock checks completed. Failure did not establish whether the track was unavailable or the modem changed the status string before assertion. Added independent hardware lifecycle state, explicit audio-blocked feedback and diagnostic snapshot (track state, permission request count, status, secure context, screenshot) on failure. Still requires live track, real API request and active state; no disabled tests. Pending CI. Do not merge or deploy on this evidence.

- CI 47687563236: PROD-015 falhou com requests=1, tracks=[], hardware=error, status="Not supported", secure=true, activation=true. Solicitação automática chegou à API, mas não houve captura. O harness anterior aprovado no PR #4 usava --use-fake-device-for-media-stream e --use-fake-ui-for-media-stream; nesta suíte faltava a segunda opção. Adicionada configuração equivalente e preflight independente do LUMEN exigindo uma faixa real do dispositivo virtual. Diagnósticos registram nome/mensagem do erro original. Interface traduz NotSupportedError/OverconstrainedError. Causa ainda não confirmada até repetição do teste; nenhuma simulação de sucesso de getUserMedia. Pendente CI e teste físico.

### PROD-017 — ícones prioritários
- Home: três comandos sem texto, Transferir (diagonal ascendente), Mineração (picareta central menor), Receber (diagonal descendente). Carteira no canto superior direito; operações, exploração e indicadores acessíveis por símbolos. Saldo, aviso de rede de teste, pendências e backup continuam visíveis quando pertinentes. Nomes acessíveis preservados; menus expandidos e autorização conservam texto necessário.
- Glifos vetoriais preenchidos com faces/chanfros e sombras, sem dependência externa. Não são renderização física 3D. Teste exige ordem, ausência de rótulos visíveis, alvos >=44 px, carteira no alto e painéis recolhidos nas quatro resoluções. Mantém testes anteriores de mineração, PIN e áudio. Revisão visual e teste físico pendentes; não alterar protocolo nesta revisão.

- PROD-018: substituição da picareta por bloco facetado e vetores de fluxo; glifos compartilhados nas operações, canais sem rótulos permanentes e nomes acessíveis, perfis acústicos em painel contextual, mineração com diagnóstico recolhido, conexão com dois comandos. Alertas de falha, montante, destino, autorização, estados de hardware e distinção de confirmação local permanecem. Ilustração de conexão não comprova handshake. Pendente CI e inspeção visual; glifos são vetoriais com facetas, não objetos 3D físicos.

### PROD-019 — universo persistente
- Carteira, cofre e mineração não são mais páginas: carteira abre no próprio canvas, frase só entra no DOM após PIN e sai ao fechar; mineração inicia/pausa diretamente. Animação de blocos só com workers ativos, respeita movimento reduzido. Scan reúne blocos e confirmações; opções técnicas recolhidas. Transferências permanecem independentes; só retorno pelo cabeçalho.
- Testes de identidade do canvas, 9 palavras protegidas sem captura de segredo, mineração offline real, cancelamento de rodadas, quatro resoluções e caminho acústico completo adaptado. Base: revisão acústica 92696b7 (matriz e dois browsers aprovados). Nova composição requer execução de todas as suítes; nenhum teste físico alegado.

### PROD-020 — comunicação como conversa
- Emissão, espera/escuta, valor, envio, resposta e resultado se substituem no mesmo ambiente. Apenas o painel da etapa atual aparece; microfone/estado de fragmentos podem continuar em segundo plano quando o protocolo exige. Reenvio não assina novamente. Recibo acústico não autenticado não equivale a confirmação de pagamento/finalidade. Alternativas e erros contextuais, sem TX/RX simultâneos visíveis.
- Mineração: núcleo transforma em candidato facetado somente com template/worker real; bloco aceito sai para a órbita e recebe indicação de altura. Pausa cancela atividade, respeita movimento reduzido.
- Testes E2E verificam estados e exclusividade visual em dois browsers com perda de anúncio e fragmento, e a regressão verifica mineração ativa/pausada. Sem teste físico ou promessa de duração instantânea.
