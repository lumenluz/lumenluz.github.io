import { fmtLMN } from '../core/params.js';

const SIGNED = ['signed', 'Entrega a confirmar', 'send', 'Pagamento assinado · entrega ainda não confirmada'];
const OUTGOING = {
  'pending-session': ['waiting', 'Entregue para validação', 'clock', 'Recibo da sessão · validação pendente no destino'],
  'validated-session': ['validated', 'Validado no destino', 'check', 'Recibo da sessão · validado no destino'],
  'pending-signal': ['signal-pending', 'Validação pendente sinalizada', 'sound', 'Sinal de recebimento não autenticado · validação pendente no destino'],
  signal: ['signal', 'Recebimento sinalizado', 'sound', 'Sinal de recebimento não autenticado'],
  history: ['history', 'Registro de envio', 'send', 'Registro local · entrega não comprovada'],
};

export function describePaymentRecord(record, chain) {
  const height = chain.txLoc.get(record.txid);
  const included = height !== undefined;
  const validated = included || chain.mempool.has(record.txid);
  const pending = !validated && chain.pendingTx.has(record.txid);
  const ledger = included ? `Incluído no bloco local #${height}`
    : validated ? 'Aguardando inclusão em bloco local'
    : pending ? 'Aguardando dados da cadeia' : 'Fora da cadeia local atual';
  const outgoing = record.kind === 'enviado';
  const [status, title, icon, evidence] = outgoing
    ? OUTGOING[record.receipt] ?? SIGNED
    : included ? ['included', 'Incluído em bloco', 'check', 'Assinatura validada neste aparelho']
      : validated ? ['received', 'Pagamento recebido', 'check', 'Assinatura validada neste aparelho']
        : pending ? ['waiting', 'Aguardando validação', 'clock', 'Dados guardados · valor indisponível']
          : ['rejected', 'Validação recusada', 'close', 'Valor indisponível'];
  const sign = outgoing ? '−' : validated ? '+' : '';
  return { status, title, icon, evidence, ledger, amount: `${sign}${fmtLMN(record.value)} LMN` };
}
