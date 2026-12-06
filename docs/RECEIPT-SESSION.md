# LUMEN — sessão de recibo LS v1 (experimental)

O protocolo monetário, rede teste-1, endereços e assinaturas WOTS existentes não mudam. LS é apenas uma camada adicional de autenticação do recibo de entrega. Não equivale a consenso, irreversibilidade ou prova de posse da chave monetária.

- Ao abrir Receber, gera-se uma chave efêmera ECDSA P-256 não extraível (Web Crypto), nonce aleatório de 128 bits e o código LM v2 de recebimento.
- HELLO: LS | v1 | 01 | nonce16 | chave pública SEC1 não comprimida65 | comprimento u16 BE | código LM v2 com um endereço.
- RECEIPT: LS | v1 | 02 | nonce16 | txid32 | assinatura64 (r||s).
- A assinatura cobre domínio LUMEN/receipt/session/v1, SHA-256 do HELLO integral e txid. O pagador verifica com a chave anunciada, o nonce e o txid esperado.
- Somente uma transação por sessão; repetir o mesmo recibo devolve os mesmos bytes. A chave e o recibo vivem na memória, não são chaves de saldo. Sessão expira localmente após 30 minutos.
- O código visual de 40 bits (10 hex) permite comparar as duas telas. Ele não substitui uma identidade previamente confiável; o pareamento acústico por si só é vulnerável à substituição ativa de HELLO/endereço. Sem comparação por canal confiável, não afirmar autenticação de identidade.
- P-256 é criptografia clássica, NÃO pós-quântica. Usada temporariamente para autenticar a sessão de entrega; não enfraquece nem fortalece as assinaturas monetárias. A migração para assinaturas de sessão pós-quânticas padronizadas e auditadas continua pendente.
- Recibos LM v2 sem assinatura são rotulados como não autenticados, inclusive no modo de compatibilidade antiga. Nunca interrompem a recuperação seletiva nem garantem a inclusão em bloco.
- Um recibo LS válido comprova a assinatura pela chave anunciada naquela sessão, não que um dispositivo adversário verificou honestamente a cadeia. O aplicativo emite recibos de sessão apenas para pagamentos aceitos/duplicados/confirmados localmente que contêm uma saída positiva para o endereço anunciado.
- Ainda não persistimos a sessão após fechar o app, nem negociamos automaticamente provas de cadeia ausentes. O limite acústico de tempo e a interferência física continuam válidos.

## Teste físico
Com versões LS compatíveis, compare o código de sessão de ambas as telas antes de pagar. Confirme que apenas o recibo assinado para o txid esperado recebe o estado "recibo da sessão verificado"; a inclusão no bloco é exibida separadamente. Repita com a opção de compatibilidade antiga. Nenhum teste usa moeda real.
