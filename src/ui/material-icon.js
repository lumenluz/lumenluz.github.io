// Solid, layered material symbols; no dependencies, images or external fonts.
let serial=0;
const geometry={
 send:'M23 12H49Q53 12 53 16V42Q53 46 49 46Q45 46 45 42V26L17 54Q14 57 11 54Q8 51 11 48L39 20H23Q19 20 19 16Q19 12 23 12Z',
 receive:'M23 12H49Q53 12 53 16V42Q53 46 49 46Q45 46 45 42V26L17 54Q14 57 11 54Q8 51 11 48L39 20H23Q19 20 19 16Q19 12 23 12Z',
 mine:'M32 5L56 18V45L32 59L8 45V18Z',
 wallet:'M8 12Q8 7 14 7H44L49 13H53Q57 13 57 19V26H44Q36 26 36 34Q36 42 44 42H57V48Q57 54 51 54H13Q7 54 7 48V19Q7 15 8 12Z M44 29H59V39H44Q39 39 39 34Q39 29 44 29Z',
 universe:'M32 4L37 25L58 32L37 39L32 60L27 39L6 32L27 25Z',
 menu:'M12 13H25V26H12Z M39 13H52V26H39Z M12 38H25V51H12Z M39 38H52V51H39Z',
 explore:'M32 5A27 27 0 1 0 32 59A27 27 0 1 0 32 5Z M43 21L36 36L21 43L28 28Z',
 mic:'M23 14Q23 5 32 5Q41 5 41 14V33Q41 42 32 42Q23 42 23 33Z M15 29H20V34Q20 46 32 46Q44 46 44 34V29H49V34Q49 49 35 51V56H43V60H21V56H29V51Q15 49 15 34Z',
 sound:'M8 26H14V38H8Z M20 17H26V47H20Z M32 7H38V57H32Z M44 20H50V44H44Z M56 27H60V37H56Z',
 light:'M7 7H27V27H7Z M37 7H57V27H37Z M7 37H27V57H7Z M37 37H45V45H37Z M49 49H57V57H49Z M49 33H57V41H49Z',
 camera:'M7 18H20L25 10H40L45 18H57V53H7Z M32 23A13 13 0 1 0 32 49A13 13 0 1 0 32 23Z',
 text:'M12 12H52V18H12Z M12 29H44V35H12Z M12 46H52V52H12Z',
 file:'M15 5H39L51 17V59H15Z M39 8V20H49Z M24 37H42V42H24Z',
 check:'M7 32L15 24L27 36L49 12L57 20L27 51Z',
 shield:'M32 5L54 13V30Q54 48 32 59Q10 48 10 30V13Z M18 31L25 38L44 20L48 25L25 47L13 35Z',
 network:'M4 21Q32 -2 60 21L54 28Q32 10 10 28Z M14 34Q32 19 50 34L44 41Q32 31 20 41Z M25 48A7 7 0 1 0 39 48A7 7 0 1 0 25 48Z',
 shareapp:'M5 10H24V54H5Z M10 15V45H19V15Z M40 10H59V54H40Z M45 15V45H54V15Z M26 28H34V22L41 32L34 42V36H26Z',
 stats:'M9 42H19V55H9Z M27 26H37V55H27Z M45 9H55V55H45Z'
};
export function materialIcon(name,size=40){
 const id='lm-metal-'+(++serial),path=geometry[name]||geometry.menu;
 const facets=name==='mine'?`<path d="M32 5L56 18L32 32L8 18Z" fill="#e2d6be"/><path d="M8 18L32 32V59L8 45Z" fill="#7b7466"/><path d="M32 32L56 18V45L32 59Z" fill="#423f39"/><path d="M32 5L43 19L32 25L21 19Z" fill="#faf2dd" opacity=".55"/><path d="M32 32L56 18L50 35L32 46Z" fill="#b5a58a" opacity=".55"/>` : '';
 const shape=name==='receive'?'rotate(180 32 32)':'';
 const el=document.createElement('span');el.className='material-glyph';el.setAttribute('aria-hidden','true');
 el.innerHTML=`<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false"><defs>
 <linearGradient id="${id}-face" x1="8" y1="4" x2="53" y2="59" gradientUnits="userSpaceOnUse"><stop stop-color="#e5dece"/><stop offset=".29" stop-color="#c4b79a"/><stop offset=".62" stop-color="#908675"/><stop offset="1" stop-color="#c0b7a5"/></linearGradient>
 <linearGradient id="${id}-edge" x1="4" y1="4" x2="52" y2="60" gradientUnits="userSpaceOnUse"><stop stop-color="#827766"/><stop offset="1" stop-color="#36342f"/></linearGradient>
 </defs><g transform="${shape}"><path d="${path}" transform="translate(0 3)" fill="#191a1a" fill-rule="evenodd"/><path d="${path}" transform="translate(0 1.6)" fill="url(#${id}-edge)" fill-rule="evenodd"/><path d="${path}" fill="url(#${id}-face)" fill-rule="evenodd"/>${facets}</g></svg>`;
 return el;
}
