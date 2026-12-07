import assert from 'node:assert/strict';
import { describePaymentRecord } from '../src/ui/payment-record.js';

const txid = '9'.repeat(64);
const chain = { txLoc: new Map(), mempool: new Set(), pendingTx: new Set() };
const incoming = { txid, kind: 'recebido', value: 1, receipt: 'pending-local' };
const outgoing = { ...incoming, kind: 'enviado' };

assert.equal(describePaymentRecord(incoming, chain).status, 'rejected');
chain.pendingTx.add(txid);
const waiting = describePaymentRecord(incoming, chain);
assert.deepEqual(waiting, {
  status: 'waiting', title: 'Aguardando validação', icon: 'clock', evidence: 'Dados guardados · valor indisponível',
  ledger: 'Aguardando dados da cadeia', amount: '0,00000001 LMN',
});
chain.pendingTx.delete(txid);
chain.mempool.add(txid);
const received = describePaymentRecord(incoming, chain);
assert.equal(received.status, 'received');
assert.equal(received.amount, '+0,00000001 LMN');
assert.equal(received.title, 'Pagamento recebido');
chain.mempool.delete(txid);
chain.txLoc.set(txid, 42);
assert.equal(describePaymentRecord(incoming, chain).status, 'included');
assert.equal(describePaymentRecord(incoming, chain).ledger, 'Incluído no bloco local #42');

const cases = [
  ['pending-session', 'waiting', 'clock', 'validação pendente no destino'],
  ['validated-session', 'validated', 'check', 'validado no destino'],
  ['pending-signal', 'signal-pending', 'sound', 'não autenticado'],
  ['signal', 'signal', 'sound', 'não autenticado'],
  ['history', 'history', 'send', 'entrega não comprovada'],
  ['unknown', 'signed', 'send', 'entrega ainda não confirmada'],
];
for (const [receipt, status, icon, evidence] of cases) {
  const result = describePaymentRecord({ ...outgoing, receipt }, chain);
  assert.equal(result.status, status);
  assert.equal(result.icon, icon);
  assert.ok(result.evidence.includes(evidence));
  assert.equal(result.ledger, 'Incluído no bloco local #42');
  assert.equal(result.amount, '−0,00000001 LMN');
}

chain.txLoc.clear();
chain.pendingTx.add(txid);
assert.deepEqual(describePaymentRecord(incoming, chain), waiting, 'a receipt must show pending again after a reorganization');
console.log('✓ Payment records distinguish authenticated delivery, pending validation and local inclusion.');
