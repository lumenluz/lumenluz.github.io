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
