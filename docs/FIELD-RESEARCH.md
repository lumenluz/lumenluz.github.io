# RES-001 — Pesquisa aplicada à comunicação física
Data 2026-12-06. Objetivo: resolver FIELD-001, não maximizar velocidade nominal. Nenhum código de terceiros importado nesta pesquisa.

## Evidência científica
Putz et al., Evaluating Acoustic Data Transmission Schemes for Ad-Hoc Communication Between Nearby Smart Devices, ACM TIOT 7(1), fevereiro 2026, DOI 10.1145/3779439.
- Texto: https://arxiv.org/html/2602.02249v1 (seções 6–7, tabelas 2 e 4).
- Replicação: https://zenodo.org/records/17661991 (11.900 WAV, dados e implementações).
- Conclusões: nenhum esquema universal entre os avaliados. Hardware e propagação multipercurso degradam desempenho. Ganho de velocidade pode aumentar erros. Para pagamento, integridade tem prioridade. Estudar PriWhisper e Lee et al. para robustez; Gonçalves et al. para OFDM de curta distância, GGWave como referência já comparada. HRCSS não teve desempenho confiável na implementação avaliada. Não extrapolar um resultado para o LUMEN nem tratar taxas nominais como entrega real.
- O trabalho recomenda usar som curto como gatilho para um canal de maior capacidade em muitos casos. Para LUMEN, considerar QR/arquivo/direto local opcional; manter pagamento exclusivamente acústico como requisito separado, sem internet obrigatória.
- Dataset ainda não baixado ou executado. Verificar licenças dos dados/implementações. WAVs de outros modems não são vetores de validação direta do modem LUMEN; usar análise de canal/decodificadores correspondentes e elaborar corpus LUMEN próprio.

## Hipóteses de plataforma (não confirmadas nos aparelhos do operador)
- WebKit: problemas de roteamento/volume ao abrir microfone: https://bugs.webkit.org/show_bug.cgi?id=218012 e https://bugs.webkit.org/show_bug.cgi?id=282939 . Não presumir que todos os iPhones ou versões apresentam o bug.
- Web Audio Session: https://www.w3.org/TR/audio-session/ ; configurações reais de captura: https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getSettings .
- Android nativo: https://developer.android.com/reference/android/media/MediaRecorder.AudioSource (UNPROCESSED se disponível); iOS nativo: https://developer.apple.com/documentation/avfaudio/avaudiosession/mode-swift.struct/measurement e https://developer.apple.com/documentation/avfaudio/avaudiosession/categoryoptions-swift.struct/defaulttospeaker .
- A captura nativa pode permitir controle adicional, mas não garante ausência de processamento. Avaliar apenas adaptador de I/O sem bifurcar consenso. PWA e arquivo offline permanecem.

## Plano de bancada (ainda não executado)
F1: publicar diagnóstico local após CI. Verificar mesma versão, codec efetivo, sample rate, áudio ativo, erros, número de fragmentos, aceitação local e ACK em ambos os lados. Sem testar com valor real.
F2: modo laboratório separado da carteira, payloads sintéticos conhecidos (12, 46, 160, 202, 360, 1000 bytes via fragmentação), emissão unidirecional e decodificação sem pareamento; somente áudio de ensaio, consentimento explícito se gravar. Comparar volume/roteamento com microfone aberto/fechado, 44,1/48 kHz e taxas não suportadas, níveis de clipping e perdas. Isolar DSP de fluxo financeiro.
F3: validar transação assinada por texto/QR entre cadeias sincronizadas e não sincronizadas, sem som. Diferenciar validação, ausência de prova e recepção. Testar retorno/retomada da mesma transação, sem nova assinatura.
F4: teste A/B de PWA e I/O nativo Android/iOS em bancada real, mesma versão do codec e mesmo payload. Só investir em adaptador se houver evidência de benefício.
F5: testar duplex alternado com guarda e fim de emissão; perda de qualquer mensagem e fragmento final, ACK perdido, reenvio idempotente, estado terminal e nenhuma afirmação falsa de entrega. Priorizar bomput (bytes corretos por tempo total), p50/p95 de duração, taxa de conclusão e erros falsos.
F6: matriz física conforme RELEASE-GATES; registrar aparelhos, versões, volume, distância, ambiente, canal e direção. Meta provisória de engenharia: >=95% conclusão em cada combinação principal em ambiente normal, zero aceitação falsa, reportar toda falha; amostra exploratória de 10 por combinação não prova confiabilidade de produção. Qualquer lançamento comercial requer requisitos mais rigorosos e auditoria independente.

## Limites
Sem acesso a microfones/alto-falantes do operador nem logs retroativos. Testes virtuais não comprovam hardware. Não corrigir por tentativa cega nem aumentar só tempos de espera. Prioridade: descobrir a primeira etapa que falha. O ACK atual é não autenticado e não prova finalidade global. Preservar autonomia, chaves, regras monetárias e testes existentes.
