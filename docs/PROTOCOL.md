# LUMEN — Especificação do protocolo v1

Todos os inteiros são **big-endian**. `H(x)` = SHA-256. `T(tag, ...)` = `H(utf8(tag) ‖ ...)`. `trunc_k(x)` = primeiros k bytes.

## 1. Semente e chaves

```
semente      = 16 bytes aleatórios
frase        = 9 proquints: 8 × 16 bits da semente + trunc_2(H(semente))
mestra       = PBKDF2-HMAC-SHA256(semente, sal = "lumen/seed/v1", 210000 iterações, 32 bytes)
pubSeed_i    = trunc_16(T("lumen/pubseed", mestra ‖ u32(i)))
sk_i,j       = trunc_16(T("lumen/sk", mestra ‖ u32(i) ‖ u8(j)))         j = 0..17
```

Proquint de 16 bits `b`: `C[b>>12] V[(b>>10)&3] C[(b>>6)&15] V[(b>>4)&3] C[b&15]`, com
`C = "bdfghjklmnprstvz"` e `V = "aiou"`.

## 2. W-OTS+ (n = 16, w = 256, len = 18)

```
F(seed, j, s, x) = trunc_16(H(0x01 ‖ seed(16) ‖ u8(j) ‖ u8(s) ‖ x(16)))
cadeia(x, a, k, seed, j) = aplica F nos passos s = a, a+1, …, a+k-1

dígitos(d)   = d[0..15] ‖ (c >> 8) ‖ (c & 255),   c = Σ (255 − d[i])
pk_j         = cadeia(sk_j, 0, 255)
endereço     = trunc_20(T("lumen/addr", pubSeed ‖ pk_0 ‖ … ‖ pk_17))
assinatura   = pubSeed ‖ σ_0 ‖ … ‖ σ_17,   σ_j = cadeia(sk_j, 0, dígitos[j])          (304 bytes)
verificação  : pk'_j = cadeia(σ_j, dígitos[j], 255 − dígitos[j]);  aceita se endereço(pk') = dono
```

Endereço textual: `"lm1" ‖ base32_rfc4648_minúsculo(endereço ‖ trunc_4(T("lumen/addrcheck", endereço)))`.

## 3. Notas

```
GÊNESE (33 B)  = minerador(20) ‖ tempo u32 (s Unix) ‖ bits u8 ‖ nonce(8)
id             = H(GÊNESE)                         -- deve ter ≥ bits zeros à esquerda, 16 ≤ bits ≤ 40
valor          = 2^(bits − 16) LMN
SALTO (324 B)  = destino(20) ‖ assinatura(304)
mensagem_k     = trunc_16(T("lumen/tx/v1", id ‖ u8(k) ‖ destino_k))
NOTA           = GÊNESE ‖ nSaltos u8 ‖ SALTO_0 ‖ … ‖ SALTO_{n−1}
```

Verificação: PoW de `id`; `dono_0 = minerador`; para cada k, a assinatura do salto k sobre
`mensagem_k` deve reconstruir `dono_k`; então `dono_{k+1} = destino_k`.

## 4. Pacotes

```
PACOTE = "LM" ‖ versão u8 (=1) ‖ tipo u8 ‖ n u8 ‖ corpo
  tipo 1 (NOTAS)              : n notas concatenadas, cada uma para um endereço distinto
  tipo 2 (CÓDIGO DE RECEBER)  : n endereços de 20 bytes
```

## 5. Regras do ledger

Para uma nota recebida já conhecida, compara-se o maior prefixo comum `p` de saltos:

| Situação | Resultado |
|---|---|
| idênticas | duplicada (ignorada) |
| nova é prefixo da conhecida | **antiga** — rejeitada (recibo já consumido) |
| conhecida é prefixo da nova | aceita (a nota avançou) |
| divergem no salto `p` | **fraude** — `dono_p` assinou duas mensagens; a primeira versão vista prevalece |

## 6. Transporte acústico

```
tons      f_i = 1000 × 1.065^i Hz,  i = 0..16
quadro    = u16(len) ‖ dados ‖ u32(CRC-32/IEEE(u16(len) ‖ dados))
símbolos  = portadora(tom 8, ≥ lead) ‖ 0,16,0,16,5,11 ‖ nibbles(alto primeiro) diferenciais ‖ cauda(2)
diferencial: tom_k = (tom_{k−1} + 1 + nibble_k) mod 17   (nibble 0..15; diferença 16 = inválido)
```

| Perfil | Símbolo | Janela RX | Portadora |
|---|---|---|---|
| rápido | 25 ms | 15 ms | 0,2 s |
| normal | 40 ms | 25 ms | 0,3 s |
| robusto | 80 ms | 50 ms | 0,7 s |

O receptor não depende do perfil para decodificar: a segmentação é feita por mudança de tom.

## 7. Transporte óptico e texto

```
quadro QR = "LQ:" ‖ base64( u8(índice) ‖ u8(total) ‖ u32(CRC-32(pacote)) ‖ fatia(≤120 B) )
texto     = "lumen:" ‖ base64( pacote ‖ u32(CRC-32(pacote)) )
```
