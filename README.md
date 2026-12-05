<div align="center">

# ◉ LUMEN

**Dinheiro que viaja em som e luz.**

Protocolo monetário P2P, 100% open source, *offline-first*, com assinaturas pós-quânticas baseadas em hash.
Carteiras, mineração e transferências entre aparelhos em **modo avião**, por alto-falante, rádio, walkie-talkie, fita K7 ou QR Code animado.

`HTML + CSS + JavaScript puro` · `Web Crypto API` · `Web Audio API` · `zero servidores` · `um único arquivo HTML`

</div>

> ⚠️ **MVP experimental.** O código não foi auditado. Use só com moedas de teste. Leia a seção [Limites honestos](#limites-honestos) antes de qualquer coisa.

---

## A visão

Todo sistema de pagamento digital hoje depende de três coisas que podem ser desligadas: **internet**, **servidores** e **intermediários**. O LUMEN parte da pergunta oposta: *qual é o mínimo necessário para dois aparelhos trocarem valor de forma verificável?*

A resposta deste protótipo: **um canal analógico qualquer + matemática de hash.**

- Se dá para ouvir, dá para pagar: alto-falante → microfone, rádio AM/FM, walkie-talkie, ligação telefônica, mensagem de voz, fita cassete.
- Se dá para ver, dá para pagar: QR animado tela → câmera.
- Se dá para escrever, dá para pagar: o pacote também vira texto (`lumen:…`) para SMS, papel ou ditado.
- Quem recebe verifica **tudo sozinho, na hora, sem rede**: a prova de trabalho que criou a nota e cada assinatura de cada dono anterior.

## Testar agora (computador)

Requisito: [Node.js 20+](https://nodejs.org). Não há `npm install`: o projeto não tem dependências.

```bash
git clone https://github.com/bjotamusic-svg/lumen.git
cd lumen
npm test           # testes da criptografia e do modem (canal com ruído, eco, fita K7)
npm run build      # gera dist/lumen.html (arquivo único) + versão PWA
npm run dev        # servidor local em http://localhost:5173 (modo desenvolvimento)
```

Ou simplesmente: **dê duplo clique em `dist/lumen.html`.** Ele roda direto do disco (`file://`), sem servidor.

### Teste rápido num computador só (duas janelas)

1. Abra `dist/lumen.html` em **dois navegadores diferentes** (ex.: Chrome e Edge, ou uma janela anônima) — cada um vira uma carteira.
2. Em ambos, toque na luz central: **acender**. Anote as 9 palavras.
3. Carteira A → **Minerar** → toque na luz. Em segundos nasce uma estrela de 1 LMN.
4. Carteira B → **Receber** → código em **Texto** → copie.
5. Carteira A → **Enviar** → **Texto** → cole → escolha a estrela → **assinar**.
6. A → **Som** → toque o círculo âmbar. B → **Receber → Som** → toque o microfone. A luz atravessa o ar.
7. B → **Cadeia** → toque na nota: veja o bloco gênese, os zeros da prova acesos e cada elo assinado, verificados na hora.

### Teste real em modo avião (dois aparelhos)

| Caminho | Como |
|---|---|
| **Computadores (mais simples)** | Copie `dist/lumen.html` para os dois por pen drive. Ative o modo avião. Abra com duplo clique. Chrome, Edge e Firefox liberam microfone, câmera e Web Crypto em `file://`. |
| **Celulares** | Navegadores de celular costumam bloquear microfone e Web Crypto em arquivos locais. Use a versão PWA: publique no GitHub Pages (abaixo), abra o link **uma vez**, toque em *Adicionar à tela inicial*. O service worker guarda o app inteiro no aparelho: daí em diante ele abre e funciona **em modo avião**. |
| **Rádio / walkie-talkie** | No emissor, perfil **Robusto** (tem portadora longa que aciona o VOX). Aproxime o rádio do alto-falante do emissor e o outro rádio do microfone do receptor. |
| **Fita K7** | *Baixar .wav* (perfil Robusto) → grave na fita → reproduza perto do microfone, ou digitalize e abra em **Receber → Gravação**. O modem rastreia variação de velocidade de até ~3%. |

### Publicar no GitHub (com GitHub Pages)

1. Crie o repositório e faça o push (`main`).
2. Em **Settings → Pages → Source**, escolha **GitHub Actions**.
3. O workflow `.github/workflows/pages.yml` roda os testes, gera o build e publica. O link fica em `https://bjotamusic-svg.github.io/lumen/`.

## A interface: "Infinito"

Cinco telas, quase nenhuma palavra:

| Tela | O que é |
|---|---|
| **Luz** | Seu saldo e sua **constelação**: cada nota é uma estrela (brilho = valor, posição = ID). Toque numa estrela para ver seus dados. |
| **Enviar** | destino → estrelas → emitir. Três passos. |
| **Receber** | Mostre seu código; receba por som, luz, gravação ou texto. |
| **Minerar** | Uma luz. Toque nela. Os hashes passam na tela; quando os zeros batem, nasce uma estrela. |
| **Cadeia** | A **cadeia de luz** de cada nota: bloco 0 (gênese com prova de trabalho) → elo 1 → elo 2… Tudo reverificado no aparelho. |

## Como funciona

```
┌──────────────── NAVEGADOR (offline, client-side) ────────────────┐
│                                                                  │
│  Interface (5 abas)   Carteira · Enviar · Receber · Minerar · Auditoria
│        │                                                         │
│  ┌─────▼──────┐   ┌──────────────┐   ┌────────────────────────┐  │
│  │  Carteira  │──▶│  W-OTS+ (n=16)│   │ Ledger local           │  │
│  │  semente   │   │  SHA-256 nativo│  │ localStorage           │  │
│  │  PBKDF2    │   │  Web Crypto    │  │ anti-recibo-antigo     │  │
│  └─────┬──────┘   └──────────────┘   │ prova de gasto duplo   │  │
│        │                              └────────────────────────┘  │
│  ┌─────▼──────────────────────────┐   ┌────────────────────────┐  │
│  │ Pacote binário (363 B/1 nota)  │   │ Minerador PoW          │  │
│  └──┬──────────────┬───────────┬──┘   │ Web Workers (Blob)     │  │
│     │              │           │      └────────────────────────┘  │
│  ┌──▼────────┐ ┌───▼───────┐ ┌─▼─────┐                            │
│  │ Modem FSK │ │ QR animado│ │ Texto │                            │
│  │ Web Audio │ │ câmera    │ │ CRC32 │                            │
│  └──┬────────┘ └───┬───────┘ └─┬─────┘                            │
└─────┼──────────────┼───────────┼─────────────────────────────────┘
      ▼              ▼           ▼
  ar · rádio · fita   tela→câmera   SMS · papel · voz
```

### 1. Carteira e frase-semente
- 128 bits aleatórios (`crypto.getRandomValues`) → **9 palavras** no formato [proquint](https://arxiv.org/html/0901.4016) (8 palavras + 1 de checksum). Pronunciáveis e fáceis de ditar por rádio, sem precisar embutir uma lista de palavras.
- Chave-mestra = **PBKDF2-SHA256, 210.000 iterações** (nativo da Web Crypto).
- Cada nota recebida ou minerada usa uma **chave nova** derivada da mestra (`SHA-256(tag ‖ mestra ‖ índice)`).

### 2. Assinatura pós-quântica baseada em hash (W-OTS+)
Pediu-se "Lamport simplificada". Lamport puro gera assinaturas de **~8 KB** — mais de 6 minutos de áudio. O LUMEN usa **Winternitz (W-OTS+)**, a generalização direta de Lamport, com a mesma suposição única de segurança (SHA-256 é de mão única):

| Parâmetro | Valor |
|---|---|
| n (tamanho do hash) | 16 bytes — mesmo do **SPHINCS+-128** (nível 1 do NIST pós-quântico) |
| w (base de Winternitz) | 256 → 16 dígitos de mensagem + 2 de checksum = 18 cadeias |
| Assinatura | **304 bytes** (pubSeed 16 B + 18 × 16 B) |
| Endereço | 20 bytes = `SHA-256("lumen/addr" ‖ pubSeed ‖ pk)`; texto `lm1…` com checksum |
| Função de cadeia | *tweakable*: `SHA-256(0x01 ‖ pubSeed ‖ cadeia ‖ passo ‖ x)` (evita ataques multi-alvo) |

A chave pública **não viaja**: o verificador a reconstrói a partir da assinatura e compara o hash com o endereço do dono. **Cada chave assina uma única vez** — a carteira impõe isso (marca a chave como usada *antes* de assinar).

### 3. Notas (moedas)
Modelo de **cédula ao portador assinada**:
- **Gênese** (33 B) = minerador ‖ tempo ‖ dificuldade ‖ nonce. ID da nota = `SHA-256(gênese)`, que precisa ter ≥ `bits` zeros à esquerda.
- **Valor = 2^(bits − 16) LMN**: proporcional ao trabalho esperado. 16 bits = 1 LMN, 20 bits = 16 LMN.
- **Cada transferência** acrescenta um salto `{ destino, assinatura do dono atual }` sobre `H(id ‖ posição ‖ destino)`.
- Notas são **indivisíveis** (não há troco), como cédulas físicas.

### 4. Modem acústico (17-FSK diferencial)
- **17 tons** de 1,0 a 2,7 kHz, espaçados 6,5% em escala logarítmica — cabem na banda de voz de qualquer rádio/telefone/fita.
- **Codificação diferencial:** `tom = (anterior + 1 + nibble) mod 17`. Dois símbolos seguidos nunca usam o mesmo tom, então o receptor **não precisa de relógio** — só detecta "o tom mudou". Isso o torna imune a fita que acelera ou freia.
- **Receptor:** FFT com janela de Hann → frequência do pico com interpolação parabólica → classificação na escala log, com **rastreamento contínuo do desvio de velocidade**. Roda os 3 perfis em paralelo (não importa qual o emissor usou).
- **Quadro:** portadora (aciona VOX) + sincronismo `0,16,0,16,5,11` + tamanho + dados + **CRC-32**.
- **Perfis:** Rápido 160 bit/s (~19 s por pagamento), Normal 100 bit/s (~30 s), Robusto 50 bit/s (~61 s).
- Microfone aberto com `echoCancellation`, `noiseSuppression` e `autoGainControl` **desligados** (eles destroem os tons).

Resultados da suíte de testes (`npm test`), pacote real de 363 bytes, 48 kHz → 44,1 kHz:

| Canal simulado | Rápido | Normal | Robusto |
|---|:-:|:-:|:-:|
| Ruído branco, SNR 6 dB | ✓ | ✓ | ✓ |
| Volume −40 dB | ✓ | ✓ | ✓ |
| Eco de sala (30 ms) | — | ✓ | ✓ |
| Fita 3% mais rápida | ✓ | ✓ | ✓ |
| Fita 2% mais lenta + wow 0,5% | ✓ | ✓ | ✓ |

### 5. Canal óptico (QR animado)
O pacote é fatiado em quadros de 120 bytes (QR versão ~9, fácil de ler), exibidos em carrossel. O receptor junta os quadros em qualquer ordem e confere o CRC-32. Leitura com o `BarcodeDetector` nativo quando o navegador tem; senão com o jsQR embutido.

### 6. Mineração justa
Prova de trabalho SHA-256 em **Web Workers** (criados a partir de Blob, então funcionam até no HTML único). Sem pré-mineração, sem chave de administrador: qualquer aparelho minera, e o valor da nota é exatamente proporcional ao trabalho provado.

### 7. Ledger local e gasto duplo
O ledger guarda o histórico completo de cada nota já vista e, ao receber:
- **Recibo antigo** (versão mais curta de uma nota que já avançou) → rejeitado.
- **Recibo repetido** → ignorado.
- **Divergência** (duas cadeias diferentes a partir do mesmo dono) → **prova de fraude**: as duas assinaturas do mesmo endereço sobre mensagens diferentes ficam registradas, apontando o culpado.
- **Sincronização por fofoca:** exporte/importe o ledger (pen drive, Bluetooth, QR) para cruzar históricos entre aparelhos.

## Cada nota é uma pequena blockchain

Não existe um livro central. **Cada nota carrega a própria cadeia**: o bloco 0 é a gênese minerada (prova de trabalho SHA-256), e cada transferência é um elo assinado com W-OTS+ que aponta para o anterior pelo ID da nota e pela posição. Alterar qualquer byte de qualquer elo invalida a cadeia inteira — e qualquer aparelho percebe isso sozinho, offline.

O que isso garante:
- **Falsificar** uma nota exige refazer a prova de trabalho. **Roubar** exige quebrar SHA-256 (inclusive com computador quântico, até o nível 1 do NIST).
- **Copiar** os bytes de uma nota não dá posse: só a chave do último elo pode assinar o próximo.

O que **não** garante (e nenhum sistema 100% offline garante): que o dono não tente gastar a mesma nota duas vezes em lugares que nunca se falam. Isso é detectado e provado, não impedido — veja abaixo.

## Limites honestos

Estes não são detalhes de implementação — são **limites físicos ou de projeto** que qualquer pessoa usando o LUMEN precisa entender:

1. **Gasto duplo offline não pode ser impedido, só detectado.** Sem internet, sem servidor e sem hardware seguro, nada impede alguém de restaurar um backup antigo e pagar duas pessoas diferentes com a mesma nota. O LUMEN detecta isso **quando as duas versões se encontram** num mesmo aparelho (direto ou via fofoca) e gera a prova criptográfica contra o culpado. É o mesmo limite de qualquer dinheiro digital offline.
2. **Não há consenso global nem teto de emissão.** Cada aparelho minera localmente. A nota vale pelo **trabalho provado**, não por escassez. Uma rede maior exigiria um mecanismo de consenso (o que reintroduz conectividade em algum momento).
3. **Segurança nível 1 pós-quântico.** n = 16 bytes dá ~128 bits contra computadores clássicos e ~64 bits contra a busca de Grover — o mesmo nível do SPHINCS+-128, que o NIST classifica como nível 1. Para nível 3/5, aumente `WOTS_N` para 24/32 (assinaturas de ~624/1088 bytes, transmissões mais longas).
4. **A semente fica sem criptografia no `localStorage`.** Quem tiver acesso ao navegador desbloqueado tem acesso à carteira.
5. **Notas são dados ao portador.** A frase recupera as **chaves**, mas não as notas. Apagou os dados do navegador sem backup = perdeu as notas. Exporte o backup.
6. **Privacidade limitada.** O histórico inteiro viaja com a nota: quem recebe vê todos os endereços anteriores (endereços são de uso único, mas o grafo é visível).
7. **A nota cresce 324 bytes por salto.** Depois de ~10 transferências, uma nota leva ~3 minutos no perfil Rápido.
8. **Não auditado.** Protótipo educacional. Não guarde valor real.

## Próximos passos (roadmap)

- [ ] Senha opcional para cifrar a semente (AES-GCM via Web Crypto).
- [ ] Correção de erros (Reed-Solomon) no modem, para dispensar retransmissões.
- [ ] Modo "alta segurança" com n = 32 (nível 5 pós-quântico).
- [ ] Notas compostas (pagamentos com troco) via assinatura conjunta.
- [ ] Compactação de histórico (checkpoints) para notas com muitos saltos.
- [ ] Modem multiportadora para dobrar a taxa no canal alto-falante → microfone.

## Estrutura

```
lumen/
├── index.html                  # entrada (modo desenvolvimento)
├── src/
│   ├── main.js                 # inicialização e navegação
│   ├── styles.css              # tema "observatório" (alto contraste)
│   ├── core/                   # protocolo (sem UI, testável no Node)
│   │   ├── bytes.js            # hex, base32, base64, CRC-32, PoW
│   │   ├── hash.js             # SHA-256 via Web Crypto
│   │   ├── seed.js             # frase proquint + PBKDF2
│   │   ├── wots.js             # assinatura W-OTS+ pós-quântica
│   │   ├── address.js          # endereços lm1… com checksum
│   │   ├── note.js             # formato de notas/pacotes e verificação
│   │   ├── wallet.js           # carteira + ledger + gasto duplo
│   │   └── miner.js            # PoW em Web Workers
│   ├── transport/
│   │   ├── modem.js            # modem 17-FSK diferencial (puro)
│   │   ├── audio.js            # Web Audio: tocar, gravar, WAV, microfone
│   │   └── optical.js          # QR animado + canal de texto
│   ├── ui/                     # interface (DOM puro, sem framework)
│   └── vendor/                 # qrcode-generator (MIT) e jsQR (Apache-2.0)
├── scripts/
│   ├── build-standalone.mjs    # empacotador → dist/lumen.html + PWA
│   └── serve.mjs               # servidor local de desenvolvimento
├── tests/                      # testes de criptografia e de canal acústico
├── docs/PROTOCOL.md            # especificação byte a byte
└── .github/workflows/pages.yml # CI + GitHub Pages
```

## Auditoria

Tudo é verificável:
- `npm run build` imprime o **SHA-256** do `lumen.html`. Builds do mesmo commit geram o mesmo hash.
- O HTML declara `Content-Security-Policy: connect-src 'none'` — o navegador **proíbe** o app de fazer qualquer requisição de rede.
- A aba **Auditoria** refaz, na sua frente, a verificação de cada nota: hash da gênese, zeros da PoW e cada assinatura da cadeia.
- O formato está especificado em [`docs/PROTOCOL.md`](docs/PROTOCOL.md) para implementações independentes.

## Licença

[MIT](LICENSE). Bibliotecas de terceiros embutidas: veja [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
