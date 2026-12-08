import { fmtLMN } from '../core/params.js';

const SIGNED = ['signed', 'Entrega a confirmar', 'send', 'Pagamento assinado · entrega ainda não confirmada'];
const OUTGOING = {
  'pending-session': ['waiting', 'Entregue para validação', 'clock', 'Recibo da sessão · validação pendente no destino'],
  'validated-session': ['validated', 'Validado no destino', 'check', 'Recibo da sessão · validado no destino'],
  'pending-signal': ['signal-pending', 'Validação pendente sinalizada', 'sound', 'Sinal de recebimento não autenticado · validação pendente no destino'],
  signal: ['signal', 'Recebimento sinalizado', 'sound', 'Sinal de recebimento não autenticado'],
  history: ['history', 'Registro de envio', 'send', 'Registro local · entrega não comprovada'],
};

export function confirmationLabel(chain, txid) {
  const height = chain.txLoc.get(txid);
  const count = height === undefined ? 0 : chain.height - height + 1;
  return count === 1 ? '1 confirmação' : `${count.toLocaleString('pt-BR')} confirmações`;
}

export function describePaymentRecord(record, chain, published = false) {
  const height = chain.txLoc.get(record.txid);
  const included = height !== undefined;
  const validated = included || chain.mempool.has(record.txid);
  const pending = !validated && chain.pendingTx.has(record.txid);
  const ledger = included ? `Incluído no bloco local #${height}`
    : validated ? 'Aguardando inclusão em bloco local'
    : pending ? 'Aguardando dados da cadeia' : 'Fora da cadeia local atual';
  const outgoing = record.kind === 'enviado';
  if (record.receipt === 'internet' || record.channel === 'internet') {
    const amount = `${outgoing ? '−' : validated ? '+' : ''}${fmtLMN(record.value)} LMN`;
    const conf = confirmationLabel(chain, record.txid);
    if (included) return { status: 'included', title: conf, icon: 'check', amount, evidence: 'Validado neste aparelho', ledger };
    if (outgoing && published && validated) return { status: 'published', title: 'Publicado', icon: 'send', amount, evidence: 'Recebido por um relay', ledger: conf, confirmation: conf };
    if (outgoing && validated) return { status: 'queued', title: 'Aguardando publicação', icon: 'clock', amount, evidence: 'Pagamento assinado', ledger: conf };
    if (validated) return { status: 'received', title: conf, icon: 'clock', amount, evidence: 'Pagamento recebido', ledger };
    return { status: 'review', title: pending ? 'Aguardando validação' : 'Fora da cadeia atual', icon: 'clock', amount,
      evidence: outgoing ? 'Registro de envio' : 'Registro de recebimento', ledger };
  }
  const [status, title, icon, evidence] = outgoing
    ? OUTGOING[record.receipt] ?? SIGNED
    : included ? ['included', 'Incluído em bloco', 'check', 'Assinatura validada neste aparelho']
      : validated ? ['received', 'Pagamento recebido', 'check', 'Assinatura validada neste aparelho']
        : pending ? ['waiting', 'Aguardando validação', 'clock', 'Dados guardados · valor indisponível']
          : ['rejected', 'Validação recusada', 'close', 'Valor indisponível'];
  const sign = outgoing ? '−' : validated ? '+' : '';
  const acoustic = record.channel === 'som';
  return { status, title, icon, ledger, amount: `${sign}${fmtLMN(record.value)} LMN`,
    evidence: record.receipt === 'receipt-unanswered' ? `${evidence} · recibo sem retorno` : evidence,
    confirmation: acoustic && (validated || pending) ? `${confirmationLabel(chain, record.txid)} na cadeia local` : '' };
}
