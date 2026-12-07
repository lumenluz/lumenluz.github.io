# LUMEN — índice mestre de evolução
Última revisão: 2026-12-06 (horário do Brasil). Rede teste-1. Este índice é um mapa de evidências, não uma certificação.
Leia antes de propor alterações. Identificadores são permanentes; novas evidências complementam, não apagam resultados anteriores. O histórico detalhado permanece em [QA-UNIVERSE.md](QA-UNIVERSE.md); [PROTOCOL.md](PROTOCOL.md) documenta consenso, [RELEASE-GATES.md](RELEASE-GATES.md) define bloqueadores e [AUTONOMY-CHARTER.md](AUTONOMY-CHARTER.md) define soberania.

## Situação e evidências
| ID | Assunto | Evidência / situação |
|---|---|---|
| MON-001 | Cadeia, UTXO, maturação, oferta, gastos concorrentes | tests/chain.test.mjs; regressões automáticas aprovadas; revisão criptográfica e reconciliação física ainda pendentes |
| AUT-001 | Internet por consentimento; fundador sem autoridade | PR 20 incorporada via PR 21; tests/net-preference.test.mjs; requisitos de lançamento ainda abertos |
| UX-001 | Universo, setas, mineração central, sem blocos em repouso | PR 21; testes de interface; publicado em cfe87243 |
| AC-001 | FSK original e rádio/K7 | tests/modem.test.mjs, acoustic-lab.mjs, archive-lab.mjs; falha intermitente em fita +3% no run 47724764382 tentativa 1, tentativa 2 aprovada; causa não demonstrada, sementes de testes posteriores registráveis |
| AC-002 | GGWave | PR 18, comparativo de testes; integração experimental não incorporada, problema observado em 44,1 kHz; não repetir sem novas hipóteses |
| AC-003 | Aicodix OFDM descoberta | PR 19 incorporada via PR 21; tests/ofdm-lab.mjs, ofdm-discovery-browser-codec.mjs; binários fixados; auditoria de procedência/rebuild independente pendente |
| AC-004 | OFDM integral pagamento/recuperação/ACK | PR 23, publicação e28fae9, opt-in ?codec=ofdm-full; run 47726745302 falhou, 47727876139 v2 passou/v1 falhou, 47729268594 e 47729268597 aprovados; pagamento físico não comprovado |
| AC-005 | Redundância GF(256) | tests/erasure-wire-lab.mjs; run 47729268594 job 146334635767: 114 recuperações de uma perda, 158 de duas, 272 corrupções rejeitadas, 27 cenários insuficientes; protótipo apenas, 50% de redundância por grupo completo |
| UX-002 | Ondas reais de emissão | PR 22 incorporada via PR 23; testes de PCM virtual, publicação e28fae9 |
| FIELD-001 | Falhas físicas recorrentes | relato do operador em 2026-12-06: celular/celular, celular/notebook, offline/online, pagamentos não concluídos. Sem logs anexados; causa e versão exata de cada tentativa não confirmadas. Bloqueador prioritário |
| FIELD-002 | Diagnóstico local exportável | PR 24 head e1800153; QA 47732211986 e P2P 47732211928 aprovados; publicado via 66d34fc, Pages 47733043524; não é correção de pagamento |
| FIELD-003 | Bancada acústica web | PR 26, publicação c986c17 / Pages 47734200398; 40/40 quadros digitais em quatro combinações de sample rate; ver FIELD-005 para evidência física |
| FIELD-004 | Variante direta FSK | PR 27, CI 47734137861 e 47734137820 aprovados; não publicada; comparação virtual com padrões de perda diferentes |
| FIELD-005 | Primeiros logs físicos cruzados | [FIELD-005.md](FIELD-005.md); OFDM decodificado nos dois sentidos, 202 B exatos, sequência incompleta; reinícios de escuta confundem medição, pagamento físico ainda não comprovado |
| FIELD-006 | Sequência OFDM física íntegra | [FIELD-006.md](FIELD-006.md); mesmo build, 7/7 quadros exatos em 23,578 s, uma sessão contínua de escuta, sem duplicatas; teste unidirecional sintético, não pagamento |
| FIELD-007 | Pagamento físico OFDM integral, validação pendente | [FIELD-007.md](FIELD-007.md); receptor 23/23, SHA-256 íntegro, 3612 B, chainHeight 740, status pendente, sem ACK; aguarda diagnóstico do emissor |
| RES-001 | Pesquisa científica e mudança de metodologia | [FIELD-RESEARCH.md](FIELD-RESEARCH.md); pendente de execução física |

## Registro de pesquisa: não confundir referência com adoção
| ID | Referências | Estado |
|---|---|---|
| R-001 | Bitcoin, Minima, SonoCoin, Mochimo, QRL, Locha Mesh, Lapis | levantamento prévio; nenhum novo código adotado por esta linha |
| R-002 | GGWave, Wave Share, Quiet.js, Aicodix OFDM/Rattlegram, FreeDV | GGWave comparado; Aicodix incorporado; demais referências sem integração validada |
| R-003 | Reticulum, Meshtastic, Blockstream Satellite, Briar, DTN7, LTP RFC 5326 | pesquisa de transporte alternativo, pendente |
| R-004 | Blockchain Commons UR, RaptorQ, Wirehair, TXQR, Libcimbar, Decimen | referências de recuperação/óptica; GF(256) independente é apenas laboratório, não implementação dessas bibliotecas |
| R-005 | Minisketch, Utreexo, Minima MMR | compactação e reconciliação: pendente |
| R-006 | QRL XMSS, Mochimo WOTS+, noble-post-quantum, NIST FIPS 204/205 | revisão criptográfica pendente; não alterar consenso informalmente |
| R-007 | BIS Polaris/Leap/Tourbillon | estudo de pagamentos offline, risco e criptografia; sem dependência central incorporada |
| R-008 | Sonance, Cyrinx, solst-ice/chirp, SoniTalk | candidatos de pesquisa; não importados nem benchmarkados no LUMEN; verificar licença, pin, build e condições físicas |
| R-009 | Putz et al., Darmstadt, DOI 10.1145/3779439, Zenodo 17661991 | estudo consultado; dataset ainda não importado nem reproduzido |
| R-010 | PriWhisper, Lee et al., Nearby, Gonçalves et al., HRCSS | referências avaliadas por R-009; não incorporadas; diferenças de faixa, velocidade e confiabilidade |

## Política de antirregressão
1. Cada mudança: ID, hipótese, escopo, compatibilidade, arquivos, commit, teste, resultado e limitações.
2. Testes antigos permanecem, com novas verificações específicas quando a causa é diferente. Reexecutar uma regressão é obrigatório; repetir investigação sem consultar este índice é desperdício.
3. Separar prova unitária, PCM sintético, navegador com microfone virtual, áudio físico gravado e transferência física completa. Não promover uma categoria a outra.
4. Registrar falhas, sementes, equipamento, sistema, build e condições; nunca incluir chaves, PIN, endereços ou dados privados. Áudio de ensaio somente sinal sintético dedicado e consentido.
5. Não introduzir dependências de servidor, nem mudar consenso para resolver transporte. Comparar candidatos numa branch/laboratório; verificar licença/procedência/reprodutibilidade antes de integrar.
6. Toda versão pública: identificar SHA e build, vincular CI e Pages, listar riscos remanescentes. Testnet não é aprovação comercial. FIELD-001 permanece aberto até evidência física repetida.
