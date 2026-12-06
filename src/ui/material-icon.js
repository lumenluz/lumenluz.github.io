// Solid, layered material symbols; no dependencies, images or external fonts.
let serial=0;
const geometry={
 send:'M30 8H54V32H44V25L17 52L8 43L35 16H30Z',
 receive:'M30 8H54V32H44V25L17 52L8 43L35 16H30Z',
 mine:'M10 12Q30 2 48 17L57 29L49 33Q42 22 35 18L15 53Q12 57 7 53L5 51Q3 48 7 44L27 15Q17 13 10 20Z',
 wallet:'M8 12Q8 7 14 7H44L49 13H53Q57 13 57 19V26H44Q36 26 36 34Q36 42 44 42H57V48Q57 54 51 54H13Q7 54 7 48V19Q7 15 8 12Z M44 29H59V39H44Q39 39 39 34Q39 29 44 29Z',
 universe:'M32 4L37 25L58 32L37 39L32 60L27 39L6 32L27 25Z',
 menu:'M12 13H25V26H12Z M39 13H52V26H39Z M12 38H25V51H12Z M39 38H52V51H39Z',
 explore:'M32 5A27 27 0 1 0 32 59A27 27 0 1 0 32 5Z M43 21L36 36L21 43L28 28Z',
 stats:'M9 42H19V55H9Z M27 26H37V55H27Z M45 9H55V55H45Z'
};
export function materialIcon(name,size=40){
 const id='lm-metal-'+(++serial),path=geometry[name]||geometry.menu;
 const shape=name==='receive'?'rotate(180 32 32)':'';
 const el=document.createElement('span');el.className='material-glyph';el.setAttribute('aria-hidden','true');
 el.innerHTML=`<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false"><defs>
 <linearGradient id="${id}-face" x1="8" y1="4" x2="53" y2="59" gradientUnits="userSpaceOnUse"><stop stop-color="#e5dece"/><stop offset=".29" stop-color="#c4b79a"/><stop offset=".62" stop-color="#908675"/><stop offset="1" stop-color="#c0b7a5"/></linearGradient>
 <linearGradient id="${id}-edge" x1="4" y1="4" x2="52" y2="60" gradientUnits="userSpaceOnUse"><stop stop-color="#827766"/><stop offset="1" stop-color="#36342f"/></linearGradient>
 </defs><g transform="${shape}"><path d="${path}" transform="translate(0 3)" fill="#191a1a" fill-rule="evenodd"/><path d="${path}" transform="translate(0 1.6)" fill="url(#${id}-edge)" fill-rule="evenodd"/><path d="${path}" fill="url(#${id}-face)" fill-rule="evenodd"/></g></svg>`;
 return el;
}
