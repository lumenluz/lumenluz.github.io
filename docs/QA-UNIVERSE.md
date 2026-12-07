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


### PROD-021 — comunicação sensível, mineração como exploração e comandos físicos
**Não confundir laboratório e hardware.** A experiência física relatada reprovou a revisão anterior, independentemente do resultado virtual.
- Dois botões vizinhos, encaixe complementar, movimento vertical do cap quando pressionado, foco acessível. Mineração em controle próprio. Matéria mineral texturizada, iluminação progressiva metafórica durante trabalho real; apenas resultado aceito na cadeia se torna bloco em órbita.
- Descoberta LD v1, nonce aleatório de 8 bytes, PROBE → REPLY → OFFER → ACCEPT → READY; CRC existente, nonce não autentica identidade. Valor somente após READY. Repetição limitada, janelas de fala/escuta, guarda de 900 ms, perfil robusto após falha; não tocar anúncio durante pagamento. Não alterar consenso ou saldos.
- Medir amostras reais antes de declarar microfone ativo. Pausar decodificação da própria emissão. Registrar taxa, nível dBFS, configuração solicitada/efetiva quando disponível, perfil decodificado, erros e pacotes; exportação local sem áudio, endereço, PIN ou frase. Reenvio preserva assinatura.
- 1.500 simulações de sessões com perdas e atraso (100% de recuperação de uma única mensagem perdida, ≥98% moderado); 1.200 modelos PCM com ruído independente, filtro, AGC, recorte inicial, eco, chunk jitter (≥99% cenário limpo, ≥95% moderado após tentativa robusta; falhas severas publicadas). Zero destino incorreto ou payload falso. Reexecutar matriz original 2.643 casos. Navegadores com perda intencional de PROBE, ACCEPT, READY e fragmento, verificar estados e entrega; regressão das quatro resoluções.
- Aceitação física separada, ainda NÃO executada: iPhone/Safari ↔ iPhone/Safari; Android/Chrome ↔ Android/Chrome; iOS ↔ Android nos dois sentidos. Três volumes, três distâncias (10, 30, 100 cm), silêncio/ruído doméstico, microfone concedido/negado, retorno de segundo plano, primeiro acesso, ambos iniciando em ordens diferentes, caixa de som Bluetooth presente/ausente. Fazer no mínimo 10 tentativas por combinação principal, registrar modelo/OS/browser, tempo para detectar e concluir, falhas e retries, sem identidade ou chaves. Meta preliminar ≥95% de descoberta em até 30 s nas condições normais (10–30 cm, volume audível); zero resultado falso; não esconder falhas nem declarar compatibilidade física sem evidência. Casos difíceis: reportar taxa, não prometer sucesso.
- Revisão não pode ser declarada pronta para uso físico com base em microfones virtuais. Publicação só após CI e conferência visual; testes físicos requerem laboratório de aparelhos/operador independente, não transferir obrigação de QA ao usuário.

### PROD-022 — bloqueio de sessão e lançamento comercial
- Falha reproduzida no browser-link 47704951745: ambos os aparelhos estavam na tela de senha antes da entrega, após o tempo de inatividade. PR #13 permanece bloqueado. Mitigação de testnet: transferência iniciada por gesto local tem prazo absoluto de até 15 min em foreground, sem renovação por pacotes; bloqueio manual, inatividade fora da transferência e limite de segundo plano preservados. Teste unitário de prazo e novo browser-link sem toques artificiais. Cofre separado do transporte é requisito comercial.
- Matriz física, segurança pós-quântica, reconciliação, auditorias e requisitos de corretoras em [RELEASE-GATES.md](RELEASE-GATES.md). Nenhum lançamento monetário autorizado por aprovação de CI. Toda nova alegação de suporte precisa de evidência física independente.

### PROD-023 — transporte assíncrono sem retorno
- Revisão #13 ainda bloqueada. No browser-link 47706722120, a primeira falha foi a condição de corrida: READY ainda tocava e o indicador de par já estava true por tentativa anterior. Corrigir estado e aguardar 1,2 s antes de transmitir; testar o estado real, não um flag antigo. Bloqueio de sessão anterior passou nos unitários.
- Exportação WAV multipart, PCM mono 12 kHz, duas passagens, limite provisório 2 KB de payload, cancelamento; importação via Outros meios → Receber gravação. WAV transporta transação pública assinada, não segredos; sem recibo automático para arquivo. Duração real mostrada e entrega não confirmada. Não confundir exportar com pagar.
- Teste archive-lab: cinco pagamentos assinados, duas carteiras independentes, prova de blocos quando necessária; perda do primeiro fragmento, recuperação somente pela segunda passagem, validação exata e duplicata sem crédito novo. Modelos digitais de rádio, PTT, telefonia, K7 e PCM limpo. NÃO são gravações captadas de equipamentos físicos. Avaliar taxa de falha e latência; nenhuma alegação comercial antes de bancada física.

### PROD-024 — integridade monetária e reconciliação
- Evidência 6f02c1f: CI 47707399921 e 47707399899 aprovadas, cinco arquivos de pagamento recuperados sem retorno (PCM, rádio, PTT, telefone, K7 modelados), transferência virtual recuperou quatro perdas sem toque artificial. Tempos WAV 189,2–454,48 s; isso não atende uma promessa de velocidade. 70 falhas nas matrizes severas permanecem registradas. Nenhum hardware físico validado.
- Nova revisão: entradas repetidas e bytes extras recusados; saídas já gastas em cadeia local não entram como desconhecidas; limites inteiros de valor; revalidação de assinaturas ao restaurar blocos do disco; não persistir bloco imediatamente inválido. Carteira exclui saídas já consumidas e chaves queimadas; não assina duas entradas com a mesma chave WOTS. Minerador aposenta endereço de recompensa antes de notificar ouvintes da cadeia.
- Casos novos: entradas duplicadas, conflito após confirmação, troco pendente gasto, armazenamento adulterado, três ilhas com tempos e ramos independentes reconciliando UTXO completo. Não confundir convergência de teste com finalidade offline; restauração/clonagem WOTS, histórico de reversões, resistência a DoS e seleção de criptografia de produção continuam bloqueadores. Não publicar sem novas suítes completas.

### PROD-026 — mineração minimalista e encerramento de transferências
- Retira o desenho mineral; buraco negro original permanece estável, pequenos recortes da textura do bloco são absorvidos em espiral apenas durante trabalho real, sem percentual fictício. Blocos realmente minerados continuam na órbita.
- Perfil rápido de pagamento no fluxo guiado; estimativa inclui fragmentos. Se exceder 45 s não iniciar automaticamente: apresentar QR ou áudio prolongado explícito, sem descartar prova da cadeia. Uma rodada de recuperação automática; descoberta/espera limitadas e possibilidade de reenvio sem nova assinatura. Um ACK curto emitido no receptor, sem escutar novamente; ambos seguem ao registro do txid e encerram mídia. Sem ACK, remetente não pode afirmar entrega. Recibo permanece não autenticado; não é finalidade global.
- Browser E2E precisa validar perdas, registros do mesmo txid, apenas um ACK, ausência de som após término. Testes físicos e avaliação da experiência real continuam pendentes. Não declarar velocidade instantânea; medir separadamente descoberta, pagamento e retorno.

### UX-FIN 01 — experimental, revisão pendente
- Setas sem carcaças; fluxo visual de blocos inteiros durante mineração, sem representar blocos recém-validados.
- Transferência conectada preservada em memória ao retornar ao universo; retomar ou encerrar explicitamente. Descoberta não conectada é encerrada ao sair. Tranca encerra a mídia; sem promessa de continuidade após recarregar, fechar ou suspender o app. Sem operações concorrentes.
- Registro mostra saldo disponível, pendente e maturação; sinal acústico não é autenticação. Retry de descoberta tenta manter a sessão enquanto válida. Testes de browser devem verificar navegação, saldo e encerramento de canais. Hardware real ainda não validado. Não lançar mainnet.
- Protege opções de segurança enquanto uma sessão está aberta; a câmera QR não permanece ativa quando a tela é abandonada. A trajetória visual tem teste independente de surgimento, aproximação, desaparecimento e reinício.

### Discovery research — GGWave, test only
- Compare the official MIT binding against normal/robust LUMEN with identical ASCII payloads (12/46 bytes), clean PCM, low volume, reverberation, clipping and voice-band filtering. These are simulated scenarios, not phone or radio certification; no silent switch of codecs and no consensus/key/packet change. Measure time, complete payload and wrong decoding. Candidate must first pass clean round-trip and physical tests. Preserve archival radio/K7 modem.
- PR 17 browser run 47717153122 failed because the fixed universe intercepted clicks on Retomar. Move notice inside universe stacking context; rerun actual click, not a forced click.

### OFDM and erasure recovery — isolated research
- Aicodix modem, Copyright 2021 Ahmet Inan, permissive license: https://github.com/aicodix/modem/blob/8fb4ea7c6db4c68af25fc715d5119ecf91fab2ff/LICENSE . CI checks out a pinned public snapshot only, and verifies the Git blob hashes of the four WASM binaries. Upstream docs identify the binaries' source snapshot as e756208; review dependencies and provenance before redistribution or production use. Compare binary payloads under clean, quiet, and room simulation at 44.1/48 kHz, against native LUMEN. No dependency in app build.
- Prototype XOR single erasure recovery in groups of four, inspired by the general forward-error-correction approach of Blockchain Commons UR. No external UR code copied, not UR-compatible. Current test reconstructs from known header metadata in a fixture; real wire framing and adversarial validation are future work. Full existing packet SHA-256 validation stays mandatory. No change to transport, blockchain, monetary rules, or keys in the published app.

### OFDM browser integration, experimental
- Opt-in ?codec=ofdm only. QPSK short/normal, native modules at 44.1/48 kHz; dual receive with native FSK and native fallback on retry/unsupported WASM or sample rate. Existing discovery frames with CRC and nonce checks. Native signed payments, ACKs, archive and QR unchanged. Offline single HTML embeds all modules; no external requests. CSP permits WASM compilation only, not general unsafe-eval. Require exact binary round trips at both rates and evidence of both peers decoding OFDM in the browser fault-injection test. Physical phones and dependency provenance remain open. Not approved for public deployment.

### Channel selection / combined testnet candidate
Four accessible symbols before media activation. Receiver shows receive code before scan/import. OFDM first on supported rates, native fallback; ?codec=fsk preserves original path. Bluetooth/IR not shipped. Camera cancellation invalidates pending permission results. Includes autonomy v3. Full regressions and physical validation required; no mainnet authorization.

### Reference arrows and central mining gesture
Independent rounded diagonal arrow keys with matte dark finish and warm thin rim, no inner button. Mining removed from bottom dock: central scene target revealed on canvas contact, desktop hover or keyboard focus, otherwise transparent. Pointer gestures stay on canvas; only a stationary central tap toggles mining; drag/pinch/cancel never toggles. Keyboard button is accessible. Tests use real pointer coordinates and verify drag does not start mining. Wait for actual Minerando status during worker startup rather than sampling a transient inter-block state. No consensus changes.

- Resting universe: no historical/decorative block geometry or floating labels are drawn before mining or after stop. Mining renders moving accretion blocks (reduced-motion accessibility retained); the explicit block list and Scan retain real history. Browser assertions cover idle, active, and stopped rendering. No chain data deleted.

### Outbound waveform
Experimental visual parity: actual outgoing PCM at current playback time feeds the same 17-band material spectrum renderer used by receive. No extra audio graph, microphone, transmission or receipt; stop/cleanup clears the visualization. Browser tests require actual nonzero waveform during discovery and payment. No monetary or wire changes.

### Publication gate observation
The initial Pages build for cfe87243ef5562e9964052cff13311841af173a8 (run 47724764382, attempt 1) failed on one randomized legacy FSK fast case: 3% tape speedup, 15 dB SNR. PR 21 had passed the same randomized suite earlier; the failure seed was not logged by that version. Do not claim it is fixed by a passing rerun. New test fixture logs a reproducible uint32 seed and preserves randomized payload/noise and the original pass thresholds. Record failures and investigate with reproducible vectors; physical tape/radio testing remains required.

### Full OFDM payment (opt-in experimental)
User reports discovery improved physically but no successful payment. Version 2 OFDM envelope is explicit opt-in (?codec=ofdm-full on both peers); old clients ignore v2, and legacy discovery can fall back to v1 or native. Sender uses full transport only after v2 READY. Existing SHA-256 fragmentation, CRC, signature and chain validation unchanged. Payment, repair and ACK use bounded OFDM frames; native fallback remains selectable. Sender receipt window 70s exceeds receiver 45s repair delay; absolute timer budget includes repair. ACK is not authenticated or proof of finality. Require exact frame round trips and full browser payment with lost frames; physical testing pending. Not yet published.

### Full OFDM discovery recovery follow-up
Run 47726745302 / job 146326673084: binary fragment/ACK round trips passed at both rates, but the full browser flow failed before the amount input. The dropped first v2 probe immediately selected v1, so the intended full transport could not be negotiated; further accepts were missed. Root cause of individual missed physical/virtual frames is not proven. Retry v2 up to three times before bounded fallback, add a longer v2 acoustic turnaround and space acceptance retry after offer retry. Deterministic scheduler tests cover each dropped link frame, two lost probes, the browser's combined loss pattern and older peer fallback. Browser requires explicit negotiated v2 plus the existing full-payment/ACK duration checks; no relaxation of fault injection, signing or consensus tests. Still experimental.

### 2026-12-06: full payment passed, legacy OFDM regression still open
Run 47727876139 / job 146330218910: nine simulated handshake recoveries passed; actual compiled browser full v2 transfer passed with lost PROBE, ACCEPT, READY and payment fragment; 3.233 s data frame and 1.593 s ACK. Job 146330218925 v1 failed because fallback to FSK violated explicit OFDM criterion. Extend the v2 turnaround/retry policy to v1, retain FSK-only timings and add two v1 scheduler tests. For full OFDM only, request repair after 9 s silence rather than 45 s when the final shard is missing, and 12 s after a repair request. No legacy timing changes. Separate erasure lab inspired by fountain/erasure coding research: two GF(256) parity equations per four data fragments, derive metadata from received headers rather than missing originals, verify reconstructed data through real SHA-256 FragmentReceiver. 50% overhead for full groups; no runtime import, not RaptorQ, no wire-format or consensus changes. Compare before adoption. Physical device measurements still pending.

### Field diagnostic follow-up (user report, 2026-12-06)
User reports repeated unsuccessful physical payments phone↔phone and phone↔notebook, online/offline, after publication e28fae9 / Pages 47730069262. Physical success remains unverified despite CI 47729268594/47729268597 passing. No remote access to field logs; existing receiver snapshot is transient. Add bounded local-only structured journal with deterministic build fingerprint, actual codec/fallback, frame types/lengths, capture RMS/rate, state transitions, repairs, validation status and receipt matching. No audio, secret material, payload, identifiers or raw exceptions; user explicitly exports or clears via Operations. Tests cover schema allowlist, 600-event bound, reload, clear, storage denial. No network/consensus change. Do not claim communication fixed by diagnostic feature.

### FIELD-003 — web-only acoustic bench
Operator rejects native detour; keep browser architecture. Concrete observations: full OFDM flag is URL-only while PWA start_url is './'; codec only supports 44.1/48 kHz; decoder initialization errors were silent in public revision, now journaled in PR24. These are code facts, not a demonstrated physical cause. Add compiled ?lab=audio entry that never initializes wallet/chain and never accepts a transaction: public deterministic 12-byte probe, offer, 202-byte shard and seven-shard sequence. Actual production playPacket/MicReceiver, compare exact expected bytes, report mismatches/codec/rate and export user-controlled logs. Cross-rate synthetic PCM regression 44.1↔48, not physical proof. No automatic network or audio recording. No change to production transport or monetary rules. Native research deferred explicitly by operator.

### FIELD-008 — divergent chains and direct OFDM experiment
Operator requires one destination announcement, amount/PIN, payment, one short receipt. Two new local journals: A height743 sent 23778 B with 147 blocks /149 fragments, emission interrupted; B height32 sent 5847 B with 32 blocks /37 fragments, A received 37/37 SHA-256 correct but pending at height744, no receipt. Difference in active-chain tip/height and missing inputs; no assumption of shared ancestry or cumulative work. Four-hash locator and proof cap cannot guarantee reconciliation. This branch combines PR27 direct flow with tested full OFDM, 34-byte receive code containing receiver tip and 36-byte receipt, one explicit announcement (no five-message exchange), keeps microphone running and pauses decode while emitting. Conservative preflight before PIN and signing rejects unknown receiver tip or incomplete block proof; offline Scan sync remains possible, not a solution to arbitrary forks. Existing long-proof consent, signature, input validation, no false ACK, selective repair and default paths retained. Unit checks same short waveform, preflight states, compiled browser with dropped fragment. No physical result for this branch; no publish until checked. Does not promise seconds for arbitrary chain distances.

### QA — confirmação assíncrona Nostr
Run 47740737111, job 146371090308: npm test failed in unchanged Nostr rate-limit test (nostr.test.mjs:186, published actual 8 expected 9 after recipient tip converged). Convergence and publisher OK handler are separate asynchronous conditions; code permits independent event processing. Correct test to await actual confirmation count, retaining exact 9 and per-block published membership checks. No modification to Nostr runtime, no retries masking failures. Root cause hypothesis is test timing; new CI must confirm, and a missing OK still fails. Prior failed run remains recorded.
