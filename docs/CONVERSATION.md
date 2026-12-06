# LUMEN fase 4 — conversa acústica automática (experimental)

## Caminho principal
- Enviar: abre escuta no perfil Sala; capta o código de recebimento, transmite um aviso de pareamento, mostra o código da sessão para conferência visual e permite digitar valor e autorizar com PIN. Após assinatura e validação local, tenta ouvir e transmitir automaticamente. Reparo seletivo reaproveita os bytes originais. A interface diferencia recibo de sessão, sinal antigo não autenticado e inclusão em bloco.
- Receber: abre escuta no perfil Sala e anuncia o código, até quatro anúncios com intervalo de 12 s; pausa anúncios durante recepção e após aviso de pareamento. Após validar a transação, emite o recibo e, se assinado, repete-o uma vez. O usuário não precisa escolher um canal no caminho acústico.
- Tela estável com status, barra de progresso, valor, código de sessão e opções recolhidas. QR, texto, gravação, perfis manuais e reenvio de transação assinada continuam acessíveis. O modo antigo permanece explícito.
- Em caso de ausência de recibo, no máximo uma repetição automática de pagamento pequeno em sessão, após 60 s sem resposta e quando o canal está livre. Não cria outro pagamento. Se houver bloqueio, oferece intervenção manual.
- O aviso de pareamento LC v1 tem 20 bytes: LC, versão 1, tipo 1, SHA-256 do anúncio truncado a 16 bytes. Não é autenticado e apenas suspende anúncios; não autoriza pagamento nem prova identidade. Pode ser forjado por quem conhece o anúncio; Tentar novamente reinicia a descoberta.
- A comparação visual do código LS continua necessária para evitar substituição ativa do destinatário. Recibo LS usa P-256, não é pós-quântico nem prova liquidação.

## Critérios de aceitação física
1. Em dois celulares com a mesma versão e carteiras distintas, abrir Enviar e Receber em qualquer ordem; conceder microfone quando solicitado; verificar anúncio e escuta sem botões adicionais.
2. Conferir código visual, digitar 1 LMN de teste e autorizar uma vez; verificar envio e recibo automático, sem pressionar reprodução.
3. Interromper brevemente um fragmento, observar reparo seletivo; verificar que o txid não muda e não há crédito duplicado.
4. Negar permissão, mudar de tela durante prompt, reabrir, verificar que microfone é liberado e opção manual continua disponível.
5. Alternar QR/texto e compatibilidade antiga; conferir que uma resposta antiga não se torna recibo autenticado.
6. Repetir três vezes; observar temperatura, cliques, duração, falhas e estabilidade da interface. Nunca apagar carteira ou usar valores reais.
7. Repetir com ambos sem internet e com cadeias divergentes. Se faltarem provas além do limite do pacote, sincronização manual ainda pode ser necessária.
8. Verificar bloqueio de autoplay em iOS/Android: um gesto extra pode ser obrigatório pelo navegador.

Os testes unitários simulam o protocolo e o ciclo de descoberta; não certificam o comportamento físico de alto-falantes, microfones, permissões, latência, consumo ou resistência a ataques. Não usar com valor real.
