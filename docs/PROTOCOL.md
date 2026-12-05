# LUMEN — Protocolo v2 (Cadeia de Luz, rede `teste-1`)

Inteiros em **big-endian**. `H(x)` = SHA-256. `T(tag, …)` = `H(utf8(tag) ‖ …)`. `trunc_k` = primeiros k bytes.
Parâmetros em `src/core/params.js`; mudar qualquer um cria outra rede.

## 1. Semente e chaves

```
semente   = 16 bytes aleatórios → frase de 9 proquints (8 + checksum trunc_2(H(semente)))
mestra    = PBKDF2-HMAC-SHA256(semente, "lumen/seed/v1", 210000, 32 bytes)
pubSeed_i = trunc_16(T("lumen/pubseed", mestra ‖ u32(i)))
sk_i,j    = trunc_16(T("lumen/sk", mestra ‖ u32(i) ‖ u8(j)))      j = 0..17
```

## 2. W-OTS+ (n = 16, w = 256, 18 cadeias)

```
F(seed, j, s, x) = trunc_16(H(0x01 ‖ seed ‖ u8(j) ‖ u8(s) ‖ x))
dígitos(d)       = d[0..15] ‖ c>>8 ‖ c&255,   c = Σ(255 − d[i])
pk_j             = F aplicada 255 vezes sobre sk_j
endereço         = trunc_20(T("lumen/addr", pubSeed ‖ pk_0 ‖ … ‖ pk_17))
assinatura       = pubSeed ‖ σ_0 … σ_17   (304 B),  σ_j = F^dígitos[j](sk_j)
texto            = "lm1" ‖ base32(endereço ‖ trunc_4(T("lumen/addrcheck", endereço)))
```

Cada chave assina **uma** mensagem.

## 3. Transações (UTXO)

```
TX       = versão u8 (=1) | nEntradas u8 | entradas | nSaídas u8 | saídas
entrada  = txid anterior(32) | índice u8 | assinatura(304)
saída    = valor u64 (fótons; 1 LMN = 10^8) | endereço(20)
coinbase = nEntradas = 0, depois altura u32 | tamanho u8 | texto (≤ 64 B)
txid     = H(TX sem as assinaturas)
sighash  = trunc_16(T("lumen/sighash/v1", txid ‖ u8(índice da entrada)))
```

## 4. Blocos

```
CABEÇALHO (81 B) = versão u8 (=1) | anterior(32) | merkle(32) | tempo u32 | alvo compacto u32 | nonce(8)
hash             = H(cabeçalho); válido se hash (número big-endian) ≤ alvo
merkle           = árvore de H(a ‖ b) sobre os txids; ímpar repete o último
BLOCO            = cabeçalho | nTx u16 | (tamanho u16 | TX) × nTx      (≤ 64 KB)
alvo compacto    = formato nBits do Bitcoin: mantissa(3 B) × 256^(expoente − 3)
```

**Gênese `teste-1`:** anterior = zeros, tempo 1796428800 (05/12/2026 00:00 UTC), alvo = limite, nonce = zeros,
coinbase de altura 0 com o texto `LUMEN teste-1 · 05/12/2026 · Fase 1 da Cadeia de Luz` e uma saída de 0 para o endereço zero.

## 5. Regras de consenso

1. O bloco anterior é conhecido e válido.
2. `alvo` = LWMA do pai: para os últimos n = min(60, altura) blocos, `st_i = clamp(t_i − t_{i−1}, 1, 6T)`,
   `próximo = média(alvos) × Σ(i·st_i) / (n(n+1)/2 · T)`, limitado ao alvo máximo (16 bits zero na rede de teste). `T` = 60 s.
3. `hash ≤ alvo`; `tempo > mediana dos últimos 11`; `tempo ≤ agora + 2 h`.
4. 1ª transação = coinbase com altura = altura do pai + 1; nenhuma outra coinbase.
5. Toda entrada gasta saída existente e não gasta, com assinatura válida; recompensa só após 10 blocos.
6. Σ saídas ≤ Σ entradas; coinbase ≤ recompensa(altura) + taxas.
7. `recompensa(h) = ⌊50 LMN / 2^⌊(h−1)/210000⌋⌋`.
8. **Vale a cadeia válida com maior trabalho acumulado** (`trabalho = 2^256 / (alvo + 1)`); empate: a primeira recebida.

## 6. Pacotes (som, luz, texto, arquivo)

```
"LM" | versão u8 (=2) | tipo u8 | corpo
  0x02 CÓDIGO DE RECEBER: n u8 | endereços(20)
  0x10 TRANSAÇÃO:         TX
  0x11 MEU PONTO:         n u8 | trunc_8(hash) dos blocos nas alturas h, h−1, … (10 seguidos, depois saltos dobrando) … 0
  0x12 BLOCOS:            n u16 | (tamanho u32 | BLOCO) × n
```

Quem recebe "meu ponto" encontra o primeiro hash que está na sua cadeia principal e responde com os blocos seguintes.

## 7. Transporte acústico e óptico

```
tons     f_i = 1000 × 1.065^i Hz, i = 0..16;  diferencial: tom_k = (tom_{k−1} + 1 + nibble) mod 17
quadro   = u16(len) ‖ dados ‖ CRC-32;  portadora (tom 8) ‖ sync 0,16,0,16,5,11 ‖ nibbles ‖ cauda
perfis   rápido 25 ms/símbolo · normal 40 ms · robusto 80 ms  (o receptor decodifica todos ao mesmo tempo)
QR       "LQ:" ‖ base64(índice u8 ‖ total u8 ‖ CRC-32(pacote) ‖ fatia ≤ 120 B)
texto    "lumen:" ‖ base64(pacote ‖ CRC-32)
```

## 8. Internet opcional (Nostr, NIP-01)

```
kind 4747 BLOCO      tags ["t","lumen-teste-1"], ["x", hash do bloco], ["h", altura]   content = base64(BLOCO)
kind 4748 TRANSAÇÃO  tags ["t","lumen-teste-1"], ["x", txid]                           content = base64(TX)
assinar   id = H(JSON [0, pubkey, created_at, kind, tags, content]); sig = Schnorr BIP-340 (chave só de transporte)
receber   REQ {kinds:[4747,4748], "#t":["lumen-teste-1"], limit:500}; bloco sem pai → REQ {kinds:[4747], "#t":[…], "#x":[hash do pai]}
```
Ao terminar a resposta inicial (EOSE), o aparelho publica os últimos 30 blocos da sua cadeia principal que ainda não publicou.
