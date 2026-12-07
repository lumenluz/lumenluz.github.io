// Relays are an optional transport, never a prerequisite for local validation.
export function networkOptIn(store){
  try{
    if(store.get('lumen.net.v')!=='3'){
      // Version 2 cannot distinguish automatic opt-in from consent.
      // Fail closed if storage is unavailable; the chain remains usable offline.
      store.set('lumen.net.on','0');store.set('lumen.net.v','3');return false;
    }
    return store.get('lumen.net.on')==='1';
  }catch{return false;}
}
