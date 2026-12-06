# LUMEN — Checklist vivo de qualidade e evolução

**Rede de teste; não usar dinheiro real.** Este documento é a fonte versionada de requisitos, evidências e lacunas. Não é uma certificação. Status: **PASSOU** = execução comprovada no commit indicado; **EM CI** = implementado, aguardando execução; **PARCIAL** = só uma camada comprovada; **PENDENTE** = ainda não demonstrado; **LIMITE** = não pode ser garantido universalmente. Cada regressão ganha ID, caso reproduzível e evidência. Não apagar casos para obter CI verde.

## Evidências já verificadas — 2026-12-06
- [CI 47676176291](https://github.com/lumenluz/lumenluz.github.io/actions/runs/47676176291), commit 2aefb47: sintaxe, testes existentes, build e APIs de mídia em Chromium aprovados; não inclui a nova matriz visual.
- [CI 47673989892](https://github.com/lumenluz/lumenluz.github.io/actions/runs/47673989892), commit 42f70a9: fase 4 compilada; teste físico posterior do proprietário falhou, portanto NÃO é aceitação de produto.
- [CI 47675795832](https://github.com/lumenluz/lumenluz.github.io/actions/runs/47675795832): instalação do Playwright falhou em Ubuntu 26.04; corrigido fixando Ubuntu 24.04, ver CI 47676176291.
- [CI 47670601975](https://github.com/lumenluz/lumenluz.github.io/actions/runs/47670601975): falha intermitente em perfil rápido, fita +3%; resultados posteriores verdes não encerram a investigação estatística.
- Últimas alterações: QR estrito, texto limitado, cancelamento de câmera e 10.000 casos de fuzzing óptico. Aguardam CI.
- A partir da inclusão do relatório automático, consultar artefato qa-run-report no Actions: cada execução registra SHA, run ID, status de cada portão, incluindo pulados e falhas. Capturas em qa-visual-evidence.

## Checklist (status por cenário, não por mera existência de código)

| ID | Cenário / critério de aceitação | Estado | Evidência / próxima verificação |
|---|---|---|---|
| QA-001 | Sintaxe JS e build autocontido | PASSOU | CI 47676176291 |
| QA-002 | Portão de publicação executa testes no SHA publicado | EM CI | workflow Pages atualizado; ainda não implantado |
| QA-003 | Relatório de evidência por execução | EM CI | artefato qa-run-report |
| QA-004 | Regressão reproduzível, sem ocultar erros | PARCIAL | AGENTS.md; aplicar a cada bug |
| MON-001 | Oferta, recompensa, maturidade, halving | PASSOU | tests/chain.test.mjs, CI 47676176291 |
| MON-002 | Pagamento, troco e saldo de teste | PASSOU | teste de integração de cadeia, não UI |
| MON-003 | Gasto duplo, convergência e reorg | PASSOU | integração de cadeia; finalização isolada não garantida |
| MON-004 | PoW falsa e recompensa inflada recusadas | PASSOU | cadeia |
| MON-005 | Entradas duplicadas, truncamento, bytes extras | PASSOU | cadeia/pacotes |
| MON-006 | Carteira restaurada e cadeia reaberta | PASSOU | testes de integração |
| MON-007 | Duplo pagamento concorrente na mesma instância | PASSOU | chave de uso único |
| MON-008 | Concorrência em duas abas/dispositivos, rollback de backup | PENDENTE | exclusão mútua persistente e testes de crash |
| MON-009 | Crash entre assinatura, reserva de chave e persistência | PENDENTE | diário atômico, recuperação sem nova assinatura |
| MON-010 | PIN errado/cancelado, toque duplo e troca de destino na UI | PARCIAL | teste criptográfico de PIN; E2E da UI pendente |
| MON-011 | Reenviar pagamento assinado após reinício, sem débito extra | PARCIAL | replay local; cenário UI completo pendente |
| MON-012 | Auditoria monetária independente e fuzzing de consenso | PENDENTE | invariantes, propriedades e auditoria externa |
| AUD-001 | Enviar solicita mic no toque | PASSOU | Chromium, CI 47676176291 |
| AUD-002 | Receber solicita mic e começa som sozinho | PASSOU | Chromium, CI 47676176291 |
| AUD-003 | Negar microfone não impede alto-falante | PASSOU | Chromium |
| AUD-004 | Encerrar captura libera mídia | PASSOU | Chromium |
| AUD-005 | Som não termina falsamente quando cancelado | PARCIAL | implementação; teste dedicado pendente |
| AUD-006 | Reamostragem 48k → 44,1k, volume baixo, ruído e eco | PASSOU | modem simulado; perfil rápido sem eco |
| AUD-007 | Fita +3%, repetibilidade em múltiplas sementes | PARCIAL | falha intermitente conhecida; ampliar estatística |
| AUD-008 | Fragmento perdido, fora de ordem, duplicado, adulterado | PASSOU | fragments.test.mjs |
| AUD-009 | Reparos seletivos, limites e expiração | PASSOU | protocolo simulado |
| AUD-010 | Dois navegadores ponta a ponta: pagamento e recibo | PENDENTE | canal virtual bidirecional com sinal PCM real |
| AUD-011 | Autoplay bloqueado, permissão revogada, microfone ocupado | PARCIAL | feedback implementado; cenários completos pendentes |
| AUD-012 | Rádio AM/FM, K7, alto-falantes e microfones antigos | PENDENTE | simulação de banda e teste em bancada |
| AUD-013 | Bluetooth, fone, rota de áudio, chamadas, bloqueio de tela | PENDENTE | aparelhos físicos |
| AUD-014 | Interferência simultânea, múltiplos pagadores e colisões | PENDENTE | scheduler e canal virtual |
| AUD-015 | Pagamento acústico offline completo em celulares | PENDENTE | falha de campo anterior; não declarar aprovado |
| OPT-001 | QR fora de ordem, duplicado, tamanhos-limite | EM CI | optical.test.mjs |
| OPT-002 | QR inválido, índice fora de faixa, conflito, fuzz 10.000 | EM CI | optical.test.mjs |
| OPT-003 | Texto com CRC errado, excesso de tamanho | EM CI | optical.test.mjs |
| OPT-004 | Cancelar câmera durante permissão | EM CI | teste simulado de ciclo de vida |
| OPT-005 | QR com desfoque, reflexo, perspectiva, baixa luz | PENDENTE | pipeline de imagem e câmera física |
| OPT-006 | Papel, impressão, leitura manual e mídia removível | PENDENTE | prova de restauração e entrega |
| SES-001 | Recibo de sessão válido; adulteração e replay cruzado | PASSOU | session.test.mjs |
| SES-002 | Recibo legado não vira prova de sessão | PASSOU | teste criptográfico; UI E2E pendente |
| SES-003 | Expiração e assinatura única de recibo | PASSOU | session.test.mjs |
| SES-004 | Aviso de pareamento e limite de anúncios | PASSOU | conversation.test.mjs |
| SES-005 | Pareamento autenticado contra substituição ativa | PARCIAL | comparação visual; não garante identidade |
| SES-006 | Negociação automática de provas ausentes | PENDENTE | protocolo de sincronização |
| UI-001 | Cinco viewports, sem overflow, botões de erro visíveis | EM CI | visual-offline.mjs; screenshots, não inspeção humana |
| UI-002 | Teclado, zoom, acessibilidade, navegação por toque | PENDENTE | testes dedicados e avaliação visual |
| UI-003 | Fluxo completo com uma autorização e sem clique extra | PARCIAL | início testado; pagamento E2E pendente |
| UI-004 | WebKit/Firefox e navegador antigo | PENDENTE | matriz de motores e limites documentados |
| UI-005 | Comparação visual por versão, revisão de screenshots | PENDENTE | capturas implementadas; baseline/revisão pendente |
| OFF-001 | PWA cacheada reabre offline | EM CI | visual-offline.mjs |
| OFF-002 | Três redes isoladas convergem quando conectadas | PASSOU | cadeia/Nostr simulados |
| OFF-003 | Pagamento com moedas mineradas offline leva prova | PASSOU | integração de cadeia |
| OFF-004 | Relay mente, perde pais, limita taxa | PASSOU | Nostr simulado |
| OFF-005 | Queda de energia/armazenamento cheio/evicção de cache | PENDENTE | testes de falhas de persistência |
| OFF-006 | Distribuição offline verificável e atualização compatível | PARCIAL | HTML autocontido; teste de versões e assinatura de release pendente |
| PERF-001 | Limites de filas e fragmentos | PASSOU | integração |
| PERF-002 | Pausa da mineração automática durante áudio | PARCIAL | código implementado; teste dedicado pendente |
| PERF-003 | CPU/memória em sessões longas, aparelhos modestos | PENDENTE | orçamento e medições |
| PERF-004 | Temperatura, bateria, consumo energético | PENDENTE | bancada física |
| SEC-001 | Corrupção de assinatura salva é recusada | PASSOU | cadeia |
| SEC-002 | Segurança de parser em todas as entradas | PARCIAL | testes existentes e fuzz óptico; expandir |
| SEC-003 | Criptografia monetária pós-quântica padronizada/auditada | PENDENTE | WOTS customizado não certificável sem análise |
| SEC-004 | Recibos pós-quânticos | PENDENTE | P-256 atual é clássico |
| SEC-005 | Migração criptográfica sem regressão/rollback | PENDENTE | projeto, testes e revisão independente |
| SEC-006 | Resistência a ataques automatizados, DoS e exaustão | PARCIAL | limites iniciais; fuzzing, CPU/memória pendentes |
| SEC-007 | Auditoria de dependências, cadeia de build, release assinada | PENDENTE | SBOM, verificação de procedência e chaves |
| SEC-008 | Segurança contra qualquer tecnologia futura | LIMITE | não demonstrável; agilidade criptográfica e auditorias contínuas |
| RES-001 | Suporte universal a eletrônicos antigos/futuros | LIMITE | definir requisitos mínimos; canais/bridges adaptáveis |
| RES-002 | Finalidade de pagamento sem comunicação entre partições | LIMITE | risco de gasto duplo; mostrar estado local/provisório |
| RES-003 | Sobrevivência física a EMP/energia indisponível | LIMITE | software não protege hardware; estratégias de redundância |
| RES-004 | Recuperação por múltiplos meios e baixa energia | PENDENTE | testes de rádio, óptico, papel e equipamentos de bancada |

## Procedimento de atualização
A cada alteração: acrescentar IDs novos; atualizar estado somente após examinar log da execução correspondente; guardar SHA, run, ambiente e artefato; incluir falhas, regressões e limitações. Uma execução verde não elimina a falha física anterior. O arquivo AGENTS.md define o portão. Não publicar valor real sem auditoria independente.
