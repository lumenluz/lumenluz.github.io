# LUMEN — critérios obrigatórios de lançamento comercial

**Status: NÃO APROVADO.** Rede teste-1, LMN de teste sem valor monetário. Publicar uma PWA de testes não equivale a lançar um ativo. Não anunciar segurança absoluta, invulnerabilidade futura, funcionamento universal ou confirmação global offline.

Os requisitos adicionais de soberania do fundador, distribuição autocontida e atualização voluntária estão em [AUTONOMY-CHARTER.md](AUTONOMY-CHARTER.md). São bloqueadores de lançamento, não certificação de segurança.

## Arquitetura alvo

A mesma transação assinada é transportável por áudio, luz, arquivo, texto, rádio ou rede IP. Os meios de transporte são substituíveis, não são autoridades de consenso. Atualmente existe uma cadeia própria de maior trabalho acumulado e sincronização opcional via relays Nostr; não é integração já implementada com cadeias externas. Interoperabilidade externa exige especificação, auditoria de pontes e análise da segurança da outra cadeia. Não depender de uma corretora, relay ou URL para restaurar uma carteira.

Partições de rede permitem gastos conflitantes que cada ilha não consegue conhecer. Assinatura válida, recebido localmente, incluído em bloco local, sincronizado e confirmação após reconciliação são estados diferentes. Testar divergência, reorg, gasto duplo, pagamentos encadeados, eclipse, relógios errados, indisponibilidade e recuperação. Estabelecer limites de risco offline, não prometer liquidação global sem comunicação. Queda total de energia, ausência de dispositivos compatíveis ou bloqueio de todos os canais impossibilitam transferência naquele momento.

## Segurança e evolução criptográfica — bloqueadores

- Revisão independente do consenso, da implementação WOTS de uso único, derivação de chaves, índices, falhas de gravação, recuperação de backup, clonagem, reutilização de endereço/chave e assinaturas em partições. WOTS atual tem elementos de 128 bits e digest truncado; não confundir com conformidade SLH-DSA. Proteger contra reutilização após restauração/rollback e diferentes dispositivos.
- Frase atual de 128 bits, PIN de seis dígitos e armazenamento cifrado AES-GCM/PBKDF2 precisam de revisão contra brute force offline, comprometimento do dispositivo, scripts maliciosos, vazamento de memória e backups. Avaliar entropia de 256 bits e KDF adequada, sem invalidar carteiras de teste silenciosamente.
- Avaliar algoritmos padronizados NIST FIPS 204 (ML-DSA) e FIPS 205 (SLH-DSA), segurança, tamanho, tempo e impacto no áudio. Não escolher primitiva própria apenas por ser compacta. Identificar versões de algoritmos e domínios no consenso; especificar migração autenticada, compatibilidade, rotação e desativação de algoritmos inseguros; testes de downgrade, replay e migração offline. Nostr usa Schnorr secp256k1 no transporte, não declarar esse canal pós-quântico. Avaliar alternativas de transporte autenticado.
- Pareamento LD v1 e recibo ACK ainda não autenticam a contraparte. Validar destino antes da assinatura, testar substituição de endereço, replay e ACK falso; autenticação de sessão e recibos verificáveis obrigatórios para produção. CRC e hash de fragmento não substituem assinatura. Não publicar material secreto em diagnósticos.
- Isolar cofre/assinatura de processos de transporte; assinaturas já autorizadas e validação pública não precisam de chave mestra desbloqueada. Sessão limitada de foreground de até 15 minutos nesta rede de teste é mitigação temporária; não deve ser confundida com arquitetura comercial final.
- Fuzzing dos decodificadores, vetores oficiais de primitivas escolhidas, testes diferenciais independentes, limites de recursos, resistência a DoS, builds reproduzíveis e distribuição assinada/offline, SBOM, análise de dependências e cadeia de fornecimento. IA não é adversário especial invencível: avaliar capacidades e ameaças concretas. Auditores externos e red team independentes; nenhuma vulnerabilidade crítica ou alta aberta.
- Documentar confiança, atualização de protocolo, governança, resposta a incidentes e migração antes de estabelecer valor. Não garantir que futuros computadores jamais quebrarão criptografia.

## Matriz física — NÃO EXECUTADA

Testar produção real do som, captura, decodificação, assinatura, entrega, resposta e reconciliação, sem ponte PCM artificial para estas evidências. Matriz de suporte versionada:
| Meio | Caminho mínimo | Limitações a validar |
|---|---|---|
| Smartphones | Android/Chrome, iOS/Safari, em ambas as direções | AGC, ruído, eco, permissão, volume, distância, interrupção |
| Notebook/desktop | Windows, macOS, Linux, browsers suportados ↔ telefone e computador | drivers, latência, taxa de amostragem, Bluetooth |
| Rádio AM/FM de pilha | transmissor legal/autorizado + rádio receptor + decodificador LUMEN | rádio comum é unidirecional; retorno exige segundo meio |
| Walkie-talkie/PX | dois transceptores legais, PTT, VOX, guarda de fala/escuta | filtros, ocupação, interrupções, perda do início |
| Telefonia | fixo, VoIP, codecs estreitos e largos, terminal analógico com rede compatível | redes analógicas antigas podem não existir; evitar alegar compatibilidade universal |
| Fita K7 | gravação, reprodução, armazenamento e recuperação de áudio | velocidade, flutter, desgaste, reprodução tardia |
| CD/arquivo/TV/caixa de som/megafone | reprodução via equipamento + captura real | compressão, distorção, broadcast, repetição |
| Luz/QR e arquivo | leitura offline, câmera, cópia e importação | luz ambiente, frames perdidos, códigos inválidos |

Testar cada combinação anunciada com vários exemplares/modelos e versões de firmware, volume baixo/médio/alto, ruído, distâncias, primeiras permissões, retorno do segundo plano, ordem de início, repetição, bloqueio de tela, bateria fraca, cancelamento, falha parcial e retomada. Testar transferência de longa duração sem interrupção indevida; bloqueio manual deve funcionar sempre. Ensaios unidirecionais precisam usar modo assinado store-and-forward, sem exigir resposta inexistente. Não prometer transmissão automática em rádio sem canal de retorno. Operar rádio apenas em condições permitidas pela legislação local.

Meta de produto inicial: pelo menos 95% de descoberta em até 30 s em condições normais suportadas (10–30 cm, volume audível), entrega e reconciliação medidas separadamente; objetivo 100% dos casos obrigatórios de conformidade aprovados, não 100% das situações imagináveis. Registrar denominador, falhas, p50/p95, falso aceite (zero), taxa de retries, versão exata, dispositivo e método, operador independente. Usar evidência assinada/hashes sem gravar segredos. Não remover cenários falhos ou relaxar limites para aprovar.

## Corretoras — bloqueado

Rede principal independente, parâmetros e emissão auditados, inicialização pública reprodutível, especificação de nós/depósitos/saques e confirmações, resiliência de nós, distribuição, governança, análise de concentração, liquidez e manipulação, avaliação jurídica/regulatória em cada jurisdição, pareceres e due diligence das corretoras. No Brasil, consultar Banco Central e CVM conforme enquadramento. Nenhuma aprovação/listagem ou valor futuro é garantido. Evitar comercialização baseada em medo ou promessas de valorização/apocalipse.

## Evidência atual

PR #13, execução 47704951745: matriz original 2643 aprovada; descoberta 1495/1500, captura 1135/1200 após retry. Browser ponta a ponta **reprovado**: pareamento recuperou perdas, transmissão iniciada, ambos retornaram à tela de senha durante a janela de operação (timeout de inatividade). Correção de prazo em revisão, precisa repetir teste sem simular atividade humana para contornar bloqueio. Nenhum ensaio de rádio, telefone analógico ou celular físico registrado. Não declarar lançamento pronto.

## Referências normativas
- https://csrc.nist.gov/pubs/fips/204/final
- https://csrc.nist.gov/pubs/fips/205/final
- https://csrc.nist.gov/projects/post-quantum-cryptography/publications
- https://www.bcb.gov.br/detalhenoticia/20918/nota?s=08
- https://conteudo.cvm.gov.br/legislacao/pareceres-orientacao/pare040.html

Aprovação comercial exige revisão independente de todos os bloqueadores e evidências versionadas. Aprovação de CI ou de teste virtual não autoriza lançamento.
