# Avisos de terceiros

O LUMEN embute (vendoriza) duas bibliotecas, sem buscá-las na internet:

| Arquivo | Projeto | Licença | Uso |
|---|---|---|---|
| `src/vendor/qrcode.js` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 — © 2009 Kazuhiko Arase | MIT (cabeçalho no arquivo) | gerar QR Codes |
| `src/vendor/jsQR.js` | [jsQR](https://github.com/cozmo/jsQR) 1.4.0 — © Cosmo Wolfe | Apache-2.0 (`src/vendor/LICENSE-jsQR.txt`) | ler QR Codes quando o navegador não tem `BarcodeDetector` |
| `src/vendor/noble-schnorr.js` | [noble-curves](https://github.com/paulmillr/noble-curves) 2.4.0 (só Schnorr secp256k1, BIP-340) — © Paul Miller | MIT (`src/vendor/LICENSE-noble.txt`) | assinar eventos de transporte Nostr |

"QR Code" é marca registrada da DENSO WAVE INCORPORATED.

## GGWave (experimental test-only dependency)
Georgi Gerganov, MIT License. Upstream: https://github.com/ggerganov/ggwave ; upstream JavaScript binding blob `b9ca22672b85ebe916ec7baa344bde983421751c`. Unmodified copy under `tests/vendor/ggwave.cjs` with full license in `tests/vendor/ggwave.LICENSE`. Not included in the LUMEN application build.

Experimental branch also includes the identical upstream blob under `src/vendor/ggwave.js` for an opt-in browser discovery experiment. MIT license as above; not approved for release. No network dependency.
