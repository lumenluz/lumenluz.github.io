# Avisos de terceiros

O LUMEN embute (vendoriza) duas bibliotecas, sem buscá-las na internet:

| Arquivo | Projeto | Licença | Uso |
|---|---|---|---|
| `src/vendor/qrcode.js` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 — © 2009 Kazuhiko Arase | MIT (cabeçalho no arquivo) | gerar QR Codes |
| `src/vendor/jsQR.js` | [jsQR](https://github.com/cozmo/jsQR) 1.4.0 — © Cosmo Wolfe | Apache-2.0 (`src/vendor/LICENSE-jsQR.txt`) | ler QR Codes quando o navegador não tem `BarcodeDetector` |
| `src/vendor/noble-schnorr.js` | [noble-curves](https://github.com/paulmillr/noble-curves) 2.4.0, com SHA-256 de [noble-hashes](https://github.com/paulmillr/noble-hashes) — © Paul Miller | MIT (`src/vendor/LICENSE-noble.txt`) | assinar eventos de transporte Nostr e verificar assinaturas públicas W-OTS+ |

"QR Code" é marca registrada da DENSO WAVE INCORPORATED.

## GGWave (experimental test-only dependency)
Georgi Gerganov, MIT License. Upstream: https://github.com/ggerganov/ggwave ; upstream JavaScript binding blob `b9ca22672b85ebe916ec7baa344bde983421751c`. Unmodified copy under `tests/vendor/ggwave.cjs` with full license in `tests/vendor/ggwave.LICENSE`. Not included in the LUMEN application build.

## Aicodix OFDM — experimental discovery
Pinned snapshot https://github.com/aicodix/modem/tree/8fb4ea7c6db4c68af25fc715d5119ecf91fab2ff (published WASM source snapshot indicated by upstream docs: e756208). Four byte-identical WASM modules encoded as Base64 in src/vendor/ofdm-*.js; full permissive licenses included inline. Dependency projects: https://github.com/aicodix/dsp and https://github.com/aicodix/code . Exact dependency build revisions not yet independently reproduced; review before release. No external fetch at runtime.
