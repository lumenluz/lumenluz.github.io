# Estação de rádio LUMEN

A estação tem uma entrada pela antena no Universo e pelo botão **Rádio** em **Transferir** e **Receber**. Ela troca pacotes públicos LUMEN pela entrada e saída de áudio de um equipamento externo e importa gravações ou arquivos `.lumen`. A autorização do pagamento ocorre no aparelho do remetente com o PIN da carteira.

## Sincronizar duas estações

1. Conecte a entrada e a saída de áudio de cada aparelho ao equipamento de rádio. Na estação que responderá, ative **Escutar rádio**.
2. Na estação que precisa dos blocos, escolha **Pedir blocos** e toque em **Tocar** para emitir. Ative a escuta para receber a resposta.
3. Na estação que recebeu o pedido, escolha **Preparar resposta ao pedido** e transmita. A mesma troca funciona com arquivos `.lumen` ou gravações WAV.
4. Se a ponta local ainda diferir da anunciada, peça outro lote. A resposta de áudio é limitada a 1.800 bytes. Para um bloco individual maior, use o pacote `.lumen` com um equipamento ou meio que aceite dados binários.

Quando as cadeias divergem, o pedido seguinte retoma do último bloco recebido desse ramo. A ponta local só muda quando a regra de trabalho acumulado e as validações do protocolo aprovam a troca. O localizador conserva a gênese e pontos da cadeia local para voltar a pedir blocos se a estação que responde tiver outra cadeia.

**Recebendo sinal** indica que o modem detectou um preâmbulo. **Dados de rádio recebidos** indica um pacote decodificado na entrada de áudio. **Sincronizado com a ponta anunciada** exige que a altura e o hash completo da ponta local coincidam com os anunciados pela estação, após validar os blocos. A antena no Universo fica verde por até 45 segundos após uma conferência bem-sucedida pela entrada de áudio. Uma gravação importada pode confirmar o histórico dentro da estação. O navegador controla a entrada de áudio. A propagação e a indicação de portadora RF pertencem ao equipamento.

## Enviar a uma pessoa distante

O destinatário prepara seu código de recebimento e o envia por áudio, arquivo ou texto. Na estação do remetente, o código preenche o destino. Um endereço `lm1…` também pode ser colado. O remetente informa o valor, confere o destino, autoriza com o PIN e transmite ou baixa o pacote. Se a saída usada ainda for desconhecida no destino, os dados recebidos ficam guardados para revalidação quando os blocos chegarem. A estação apresenta o resultado local. Esta primeira versão não implementa recibo de volta por rádio.

Um caminho interestadual precisa de um enlace físico entre os pontos. HF é uma opção para distâncias grandes. O alcance depende da frequência, propagação, antenas, potência e condições locais. Uma rede de retransmissores também pode transportar os mesmos arquivos. A PWA cuida do pacote, da assinatura e da validação. O transceptor, modem externo ou rede de estações cuida da cobertura e do transporte RF. [Método da UIT para previsão de enlaces HF](https://www.itu.int/rec/R-REC-P.533/en)

## Aceitação em bancada

No Chromium, a estação detectou o sinal de um microfone virtual, decodificou a resposta da estação, verificou a ponta e liberou a captura. A entrada por WAV também passou. No laboratório acústico, a semente `454029774` executou 2.643 cenários de sinal, fragmentação, rejeição e pagamento. O perfil de arquivo passou por cinco modelos simulados, incluindo rádio e PTT.

- Verificar pedido, resposta e correspondência de hash com aparelhos independentes, incluindo cadeias que divergem temporariamente.
- Registrar transação com entrada desconhecida, importar os blocos necessários, verificar crédito e repetir o mesmo pacote para conferir idempotência.
- Exercitar primeiro com cabo ou microfones virtuais e registrar a identificação do build. Na bancada física, medir tempo, alcance, perda, direção, latência de PTT e capacidade do equipamento. O enlace interestadual depende dessa verificação.
