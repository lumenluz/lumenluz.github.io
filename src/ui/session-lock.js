// Testnet policy. Production must isolate the key vault from long-running public transport.
// No incoming packet, acoustic signal, mining event or remote peer may renew this deadline.
export const IDLE_LIMIT=5*60_000;
export const HIDDEN_LIMIT=60_000;
export const TRANSFER_LIMIT=15*60_000;
export function transferDeadline(route,now,localGesture){
  return localGesture&&(route==='enviar'||route==='receber')?now+TRANSFER_LIMIT:0;
}
export function shouldLock({now,lastTouch,hiddenAt=0,deadline=0,route,visible=true}){
  if(hiddenAt&&now-hiddenAt>=HIDDEN_LIMIT)return true;
  const transfer=route==='enviar'||route==='receber';
  if(transfer&&deadline&&now>=deadline)return true;
  if(transfer&&visible&&deadline>now)return false;
  return now-lastTouch>=IDLE_LIMIT;
}
