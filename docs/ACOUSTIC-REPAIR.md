# LUMEN — transporte acústico LF v1 (experimental)

A transação e as regras de consenso permanecem as mesmas. O transporte não cria nem reassina pagamentos. Pacotes LM pequenos ainda usam o formato anterior; os maiores podem ser segmentados em LF. Para estes últimos, os dois aparelhos precisam de uma versão compatível.

## Formato
- Dados: LF (2 bytes), versão 1, tipo 1, SHA-256 do pacote (32), comprimento total (u32 BE), índice (u16 BE), até 160 bytes.
- Recuperação: LF, versão 1, tipo 2, mesmo hash e comprimento, bitmap de índices ausentes (bit 0 do primeiro byte corresponde ao índice 0).
- Cada quadro usa também o CRC do modem existente.
- O receptor só entrega o pacote completo após conferir SHA-256. Índices, comprimentos, duplicatas conflitantes e bits excedentes são validados.
- Limites locais: 128 KiB por pacote, quatro transferências simultâneas, expiração após 20 minutos sem progresso, até três pedidos e três respostas automáticas de reparo por fluxo. Dados incompletos ficam na memória da tela, não persistem após fechamento do app.
- O emissor responde apenas com partes do pacote já escolhido para transmissão. Um pedido não autoriza pagamentos.
- O hash e o CRC verificam integridade, não identidade. Os pedidos de reparo e o ACK LM v2 não são autenticados; um adversário pode perturbar a entrega. Não representam liquidação. A assinatura financeira e a cadeia continuam sendo verificadas separadamente.

## Uso
Com os dois aparelhos no mesmo perfil inicial, o receptor emite o código e começa a escutar. O pagador recebe o código, escolhe o valor e autoriza. Ao tocar no som do pagamento, o emissor tenta ativar o microfone para a resposta. Se faltarem partes, o receptor solicita uma repetição seletiva; se a transação for aceita localmente, tenta emitir ACK. Restrições de permissão e reprodução automática do navegador podem exigir um toque. QR/texto continuam disponíveis. Pacotes grandes podem demorar muitos minutos; não há garantia de velocidade de pagamento.

## Validação física obrigatória antes de produção
1. Android/Android e Android/iOS, sem rede e com o aplicativo já disponível offline.
2. Código de receber, um pagamento pequeno e outro fragmentado; conferir valor e txid.
3. Abafar temporariamente uma parte, recuperar somente os índices ausentes, repetir o pacote e conferir ausência de crédito duplicado.
4. Negar microfone, conceder depois, trocar de tela durante a permissão; confirmar encerramento das pistas de áudio.
5. Fechar e reabrir depois de assinar; recuperar a mesma transação, não criar outra.
6. Medir temperatura, bateria, duração, taxa de perda e sucesso em vários volumes e distâncias.
7. Verificar que um ACK não autenticado não é apresentado como liquidação e que reorgs podem retirar confirmações.
8. Repetir QR e texto para regressões.

Pendências: autenticação de sessão/recibo com chaves apropriadas, sincronização automática de provas quando o receptor está muito atrasado, descoberta inicial de perfil com baixo custo, recuperação persistente de fragmentos, testes de navegador e hardware. A rede teste-1 não possui valor real.
