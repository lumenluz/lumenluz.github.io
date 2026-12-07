# LUMEN Orbital / Shield — projeto experimental
Status 2026-12-07: pesquisa e ensaio de transporte em memória; não é conexão real a rádio/satélite. Rede teste-1 sem valor. Nenhuma alteração de consenso, nenhuma infraestrutura adicional obrigatória.

## Arquitetura
Rádio terrestre, satélite e internet voluntária são transportes de pacotes, não validadores privilegiados. Estações independentes podem receber, armazenar e retransmitir blocos e transações por meios permitidos. Usar envelopes existentes PKT.BLOCKS / PAYMENT, verificação integral de blocos e transações e hash de fragmentos. A estação não tem chaves dos usuários, não pode emitir saldo nem declarar finalização. Projetar fila limitada, deduplicação por hash, pedido de pais ausentes e recuperação de perdas. Descida orbital não fornece subida: investigar rádio terrestre autorizado ou serviço satelital bidirecional. Não impor fornecedor único nem hardware nativo no telefone. Cada nó valida localmente; ocultar ou atrasar dados continua possível.

## Fases
1. Ensaio em memória de reordenação, corrupção, replay, pais ausentes e convergência de UTXO. Modelo adversarial de carteira clonada: aceitação local em partições e conflito quando a segunda transação chega. Demonstra limite, não proteção contra clone.
2. Bancada cabeada/áudio, depois rádio terrestre permitido com operador e equipamento apropriado.
3. Adaptador de estação SDR/TNC independente; Web Serial/WebUSB opcionais apenas onde suportados, arquivo e QR como ponte offline para celulares. Navegador não controla diretamente a antena RF comum do telefone.
4. Piloto com operador satelital e autorização de espectro: medir cobertura, janelas, banda, perda, custo, latência, autonomia e retorno. Não usar serviço amador para tráfego financeiro comercial. Não há acesso a satélite, contrato ou equipamentos confirmados.
5. Múltiplos operadores e estações, sincronização oportunista. Recebimento local não equivale a finalização global.

## Shield
Já existente: validação integral, WOTS+ de uso único no estado normal, checagem UTXO, maturação, conflito local. PAY-001 compacta o envelope quando moedas compartilhadas bastam (PR29). Pendências: recibo autenticado vinculado à sessão e txid; proteção contra rollback sem prometer impossibilidade de clonagem em navegador puro; persistência de pagamentos pendentes; reconciliação automática e limites de exposição. Reserva com garantia e provas compactas de estado exigem análise formal de consenso, inclusive sobrecolateralização, reorg e ataques de partição. Não implementar como garantia absoluta nem emitir valor novo. Não substituir WOTS sem plano de migração e auditoria.

## Referências
- Blockstream Satellite: https://blockstream.github.io/satellite/ e https://blockstream.github.io/satellite/doc/api.html (recepção broadcast, FEC, uplink por serviço).
- Anatel Resolução 777/2025: https://informacoes.anatel.gov.br/legislacao/resolucoes/2025/2022-resolucao- (radioamador sem finalidade pecuniária/comercial; avaliar autorização apropriada).
- BIS Project Polaris: https://www.bis.org/publications/project-polaris-high-level-design-guide-offline-payments
- Federal Reserve: https://www.federalreserve.gov/econres/feds/a-robust-risk-framework-for-offline-payments.htm
