# LUMEN QA LAB — regras de engenharia obrigatórias
Escopo: rede de teste, sem fundos reais. Este arquivo instrui agentes de desenvolvimento neste repositório. Não substituir verificações por afirmações de que o código parece correto.

## Antes de modificar
- Reproduzir a falha com teste que falha na versão anterior, quando viável.
- Definir o comportamento observável, invariantes monetárias, compatibilidade, riscos e critérios de aceitação.
- Preservar as rotas manuais existentes, formato de carteira, consentimento explícito de pagamento e distinção entre recibo e consenso.
- Não ocultar falhas com timeouts infinitos, retries sem limite, mock que contorna código sob teste ou redução de asserts.

## Portões de publicação
- Sintaxe, testes unitários e integração, build standalone, teste de APIs de navegador, matriz visual e teste de instalação offline.
- Qualquer falha ou teste obrigatório pulado bloqueia a publicação. Não aceitar apenas build verde.
- Executar o mesmo conjunto de verificações no commit exato a publicar; preservar artefatos de evidência.
- Separar testes de protocolo, interface, APIs simuladas e dispositivos físicos. Não alegar que emulação de viewport é um iPhone/Android real.
- Não fazer deploy de uma branch em andamento para a URL oficial sem passar os portões e verificar compatibilidade de armazenamento.
- Registrar limites, casos não executados, evidências, regressões conhecidas e commit testado no PR.

## Matriz de riscos
- Pagamento: destinatário correto, saldo, PIN errado/cancelado, duplo clique, retorno à tela, mudança de destino, assinatura única, duplicação, recibo falso, reorg, conflito, cadeia divergente, restaurar carteira, perda de estado, transação interrompida.
- Áudio: permissão concedida/negada/revogada, contexto suspenso, bloqueio de autoplay, mic ausente/ocupado, captura interrompida, troca de rota, eco, ruído, velocidade de fita, amplitude, resampling, colisão, perda de fragmentos, reparo e reenvio, dois pagadores, repetição de recibo, mudança de tela, bloqueio de tela.
- UI: telas pequenas e largas, zoom, teclado, retrato/paisagem, textos longos, sem rolagem horizontal, foco, acessibilidade, status verdadeiro, nenhum controle essencial oculto em erro, layout estável, toque duplo, toque rápido.
- Offline: carregar PWA, desconectar depois de cache pronto, reabrir, transações, prova de cadeia, reconciliação, armazenamento persistente, arquivo HTML em ambiente sem permissão.
- Recursos: uso de memória e CPU, tarefas canceladas, timers e mídias liberados, mineração concorrente, longas sessões, limites contra dados malformados.
- Segurança: corrupção, mensagens fora de ordem, replay, autenticidade, troca de destinatário, entradas inválidas, overflow, gasto duplo, armazenamento adulterado, chaves de uso único, fuzzing e limites de recursos. Nunca anunciar resistência quântica sem demonstração/auditoria apropriada.

## Ambientes
Chromium com mídia virtual testa chamadas reais de navegador; WebKit/Firefox e perfis de viewport testam compatibilidade visual. Emulação não reproduz hardware, permissões de OS, roteamento Bluetooth, microfones reais, aquecimento, bateria ou resistência a interferência física. Testes físicos de aceitação continuam necessários. Matriz deve crescer conforme bugs encontrados, sem apagar casos anteriores.

## Registro vivo
Antes de começar, consultar `docs/QA-CHECKLIST.md`. Para cada bug novo, incluir ID e teste reproduzível; atualizar a evidência somente após verificar o resultado no SHA exato. Cada CI registra `qa-run-report` e capturas disponíveis; nenhum resultado histórico vale como aprovação de uma revisão posterior. Não marcar como aprovado um cenário físico não realizado.
