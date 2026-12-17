> **Projeto encerrado — este é o LUMEN, versão de testes.** O projeto virou **Blokun**: site [blokun.org](https://blokun.org) · código [github.com/lumenluz/blokun](https://github.com/lumenluz/blokun). Este repositório fica só para registro histórico.
>
> **Archived — this is LUMEN, the old test version.** The project is now **Blokun**: [blokun.org](https://blokun.org) · [github.com/lumenluz/blokun](https://github.com/lumenluz/blokun).

<div align="center">

# ◉ LUMEN

**Dinheiro que viaja em som e luz.**

Uma blockchain pós-quântica que roda inteira no navegador — mineração, carteira e pagamentos — e sincroniza por alto-falante, rádio, fita K7, QR animado, texto ou pen drive.

`HTML + CSS + JavaScript puro` · `Web Crypto API` · `Web Audio API` · `zero servidores` · `um único arquivo HTML`

**[Abrir o LUMEN](https://lumenluz.github.io/)** · [Plano da v2](https://claude.ai/artifact/DbaFevK9Rr18onNWSCvZpK) · [Protocolo byte a byte](docs/PROTOCOL.md)

</div>

> ⚠️ **Rede de teste (`teste-1`).** As moedas daqui **não valem nada** e morrem no lançamento da rede principal. O código não foi auditado. Leia [Limites honestos](#limites-honestos).

---

## Soberania e autonomia

A [carta técnica de autonomia](docs/AUTONOMY-CHARTER.md) define requisitos de lançamento da rede principal: sem autoridade especial do fundador, sem dependências externas obrigatórias e sem alteração unilateral do protocolo. A rede atual continua experimental.

## Onde estamos

| Fase | O que entrega | Situação |
|---|---|---|
| v0.1 | Notas offline por som e luz (protótipo) | ✅ concluída — commit `207d956` |
| **1 · Cadeia de Luz em teste** | Blocos, troco, emissão com halving, dificuldade LWMA, sincronização por som/luz/texto/arquivo e internet opcional (Nostr) | 🟡 **tudo entregue e portão aprovado nos testes automáticos**; falta confirmar com 3 aparelhos reais |
| 2 · Notas de Luz com caução | Pagamento offline com garantia que indeniza a vítima de gasto duplo | ⏳ |
| 3 · Mineração justa e app | Argon2id (celular compete com GPU), senha na semente | ⏳ |
| 4 · Auditoria e rede de teste pública | Auditoria externa, recompensa por falhas | ⏳ |
| 5 · Lançamento justo | Gênese anunciada, zero pré-mineração | ⏳ |

**Portão da Fase 1** — *"3 aparelhos separados voltam a concordar na mesma cadeia"*: aprovado em `tests/chain.test.mjs` (partição com 3 aparelhos minerando sozinhos, reencontro em ordem qualquer, mesma ponta e mesmo conjunto de moedas nos três).

## Diagnóstico em aparelhos físicos

Em Operações → Exportar histórico de diagnóstico, salve o JSON de ambos os aparelhos após uma falha. O histórico local tem limite de 600 eventos e não contém áudio, PIN, chaves, endereços, IDs de transação nem dados brutos dos pacotes. Nenhum envio automático. Limpar diagnóstico não apaga carteira. Compare a identificação do build e os eventos de emissão/recepção. A aprovação de CI não substitui testes físicos.

## Testar agora

**No navegador:** abra **https://lumenluz.github.io/** (no celular, *Adicionar à tela de início* para usar em modo avião), ou dê duplo clique em `dist/lumen.html`.

**Pelo código** (Node.js 20+, sem `npm install` — não há dependências):

```bash
git clone https://github.com/lumenluz/lumenluz.github.io.git && cd lumenluz.github.io
npm test        # cadeia (inclui o portão da Fase 1) + modem acústico
npm run build   # dist/lumen.html (arquivo único) + versão PWA
npm run dev     # http://localhost:5173
```

### Roteiro com dois aparelhos (ou dois navegadores)

1. **Luz** → toque em *acender* nos dois. Anote as 9 palavras.
2. **A → Minerar** → toque na luz. Cada bloco paga 50 LMN de teste; a recompensa pode ser gasta depois de 10 blocos.
3. **Sincronizar:** **B → Cadeia** mostra *seu ponto* (som, luz ou texto) → **A → Cadeia** recebe e devolve os blocos que faltam → **B** recebe. Agora os dois têm a mesma cadeia.
4. **B → Receber** mostra o endereço → **A → Enviar** capta, digita o valor, *assinar* → emite por som/luz/texto → **B** recebe: *assinatura ✓, entra no próximo bloco*.
5. **B → Minerar** um bloco: o pagamento fica confirmado. A tela **Cadeia** mostra cada bloco, cada transação e cada assinatura.

## A interface

| Tela | O que é |
|---|---|
| **Luz** | Saldo disponível e a constelação: cada moeda sua é uma estrela (apagada = a confirmar). |
| **Enviar** | destino → valor → emitir. Com troco automático. |
| **Receber** | Seu endereço de uso único; recebe por som, luz, gravação ou texto. |
| **Minerar** | Uma luz. Toque nela. A dificuldade é da rede, igual para todos. |
| **Cadeia** | Altura, moedas emitidas, alvo, blocos e transações; sincronização com outros aparelhos. |

## Como funciona

### Cadeia de Luz (consenso)
- **Cabeçalho de 81 bytes** (versão, anterior, raiz de Merkle, tempo, alvo, nonce). Prova de trabalho SHA-256.
- **Vale a cadeia com mais trabalho acumulado.** Cada aparelho valida tudo sozinho e reorganiza quando chega uma cadeia mais pesada.
- **Ajuste de dificuldade LWMA** a cada bloco (média ponderada dos últimos 60), mirando 60 s na rede de teste (600 s na principal).
- **Emissão fixa:** 50 LMN por bloco, cai pela metade a cada 210.000 blocos. Teto: 21 milhões de LMN (8 casas decimais; a menor unidade é o **fóton**).
- **Modelo UTXO com troco.** Recompensas amadurecem em 10 blocos.

### Assinaturas pós-quânticas (W-OTS+)
- Só hash, nenhuma curva elíptica: resistente a computador quântico (n = 16 bytes, nível 1 do NIST, como o SPHINCS+-128).
- Assinatura de 304 bytes. **Cada endereço assina uma única vez**: a carteira cria endereço novo para cada recebimento e cada troco, e se recusa a reassinar.
- `txid` não inclui as assinaturas (sem maleabilidade).

### Sincronização sem internet
- **"Meu ponto"** (localizador de ~100 bytes) vai de B para A por qualquer meio; A responde só com os blocos que B não tem.
- Pacotes viajam por **som** (modem 17-FSK diferencial, até 160 bit/s, tolera fita K7 ±3%), **luz** (QR animado), **texto** ou **arquivo `.lumen`**.
- Transações também viajam sozinhas: quem recebe confere a assinatura na hora e guarda até entrar num bloco.

### Internet opcional (relays Nostr)
- Desligada por padrão. Ligada na tela **Cadeia**, blocos e transações viajam por 3 relays públicos do protocolo [Nostr](https://github.com/nostr-protocol/nips/blob/master/01.md) (`relay.damus.io`, `nos.lol`, `relay.primal.net`).
- **O LUMEN não confia nos relays:** tudo que chega por eles passa pela mesma validação completa. Relay que mente ou some só atrasa a sincronização.
- Blocos sem pai são completados de trás para frente, pedindo o pai pelo hash.
- A assinatura Schnorr (secp256k1) exigida pelo Nostr usa uma chave aleatória só de transporte, sem ligação com a carteira. As moedas continuam protegidas só pelo W-OTS+ pós-quântico.

### Armazenamento e auditoria
- Blocos no **IndexedDB**, chaves no `localStorage`. O HTML só permite conexão com os 3 relays acima (`connect-src`), e só quando você liga a internet. A frase-semente e as chaves nunca saem do aparelho.
- `npm run build` imprime o SHA-256 do `lumen.html` — builds do mesmo commit geram o mesmo hash.

## Limites honestos

1. **Rede de teste.** Moedas sem valor; serão descartadas.
2. **Ataque de 51%.** Com poucos mineradores, quem tiver mais da metade do poder pode reescrever blocos recentes. É a maior fraqueza de qualquer rede nova. Espere várias confirmações.
3. **Pagamento offline ainda não tem garantia.** Uma transação recebida por som só vale quando entra num bloco. A caução que indeniza vítimas de gasto duplo é a Fase 2.
4. **Minerar isolado** por muito tempo forma um galho que perde quando você sincroniza.
5. **Mineração ainda é SHA-256:** GPU e máquinas dedicadas têm vantagem enorme. Argon2id é a Fase 3.
6. **A semente fica sem senha** no navegador (Fase 3). Guarde a frase no papel.
7. **Com a internet ligada, os relays veem seu IP** e os blocos e transações que você publica (que já são públicos por natureza).
8. **Não auditado.**

## Estrutura

```
src/core/      params · bytes · hash · seed · wots · address · tx · block · chain · keys · store · packets · miner
src/transport/ modem (17-FSK) · audio (Web Audio) · optical (QR animado + texto) · nostr (internet opcional)
src/ui/        dom · visual (cosmos, constelação, orbe) · channels · tabs
scripts/       build-standalone (HTML único + PWA) · serve
tests/         chain.test.mjs (inclui o portão da Fase 1) · nostr.test.mjs · modem.test.mjs
docs/          PROTOCOL.md
```

## Licença

[MIT](LICENSE). Bibliotecas embutidas: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
