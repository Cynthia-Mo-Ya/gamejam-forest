// The same drawings scale with the translated captions. Keep pen widths in
// CSS pixels so a long tip doesn't turn its side strokes into thick bars.
export function installHudInk(root){
  if(root.style.getPropertyValue('--ink-paper'))return;
  const ns=root.querySelector('svg').namespaceURI;
  const paint=(key,w,h,paths)=>{
    const svg=`<svg xmlns="${ns}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" fill="none"
      stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
    root.style.setProperty('--ink-'+key,`url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  };
  const line=(path,color,width)=>`<path d="${path}" stroke="${color}" stroke-width="${width}" vector-effect="non-scaling-stroke"/>`;
  paint('paper',300,100,`
    <path d="M4 6 L67 3 139 4 275 2 298 5 296 36 299 39 297 63 298 95 265 96 201 98 124 96 21 99 3 96 5 68 2 66 4 62 2 18Z" fill="#ffe6ae" stroke="#51351f" stroke-width="1.7" vector-effect="non-scaling-stroke"/>
    <path d="M5 8 L159 5 292 6 289 55 294 91 106 95 6 93Z" fill="#fff0c9"/>
    <path d="M4 6 L23 5 6 25 M298 95 L274 95 298 74" fill="#eab973"/>
    ${line('M11 24 L10 11 27 10 63 9 M281 9 L291 9 292 25 M290 72 L291 90 262 91 149 91 M84 93 L11 92 10 76','#91623baa',1.25)}
    ${line('M14 17 L19 12 M14 21 L22 13 M281 89 L288 82 M276 89 L287 78','#946737a0',1.3)}`);
  // Keep the fold and pencil marks in the margins of the taller room sheet.
  paint('room',360,420,`
    <path d="M5 13 67 5 214 8 335 3 356 11 354 156 358 167 355 300 356 400 337 414 208 411 163 416 19 413 4 403 6 269 3 257 6 226Z" fill="#ffefc8" stroke="#4b3020" stroke-width="2" vector-effect="non-scaling-stroke"/>
    <path fill="#ebc181" d="M6 14 28 11 6 34M335 414 337 395 355 398Z"/>
    ${line('M336 413 337 395 355 398 M11 62 12 25 25 24 M278 14 342 12 345 54 M11 362 12 401 41 402 M280 403 326 402','#a16b3999',1.1)}
    ${line('M6 110 9 76 M37 11 76 6 M317 410 275 408 M348 322 349 291','#7647237a',1.3)}`);
  paint('tab',104,46,`
    <path d="M4 4 Q42 2 85 3 L99 2 Q102 3 101 9 L102 39 Q102 43 96 43 L38 42 7 44 Q2 44 3 38 L2 9 Q2 4 5 4Z"
      fill="#fff2d1" stroke="#463223" stroke-width="1.8" vector-effect="non-scaling-stroke"/>
    ${line('M6 14 L6 7 39 6 M66 39 L97 40 98 29 M8 39 L13 39','#ae783f99',1)}`);
  paint('depart',180,52,`
    <path d="M4 5Q46 2 82 4L157 2 177 4 176 24 178 47 85 48 15 50 3 48 4 27 2 13Z" fill="#ffbf41" stroke="#362414" stroke-width="2.3" vector-effect="non-scaling-stroke"/>
    ${line('M9 12 L10 9 71 7 M146 6 L171 7 171 13','#ffed99',2.3)}
    ${line('M5 37 L7 46 87 45 170 43 173 33 M14 43 L21 38 M24 42 L28 39','#b4602399',1.8)}`);
  paint('round',64,64,`<path d="M31 3 C13 4 3 14 3 33 C3 51 18 62 34 61 C50 60 62 47 61 31 Q59 3 31 3Z"
    fill="#fff2d1" stroke="#463223" stroke-width="1.9" vector-effect="non-scaling-stroke"/>
    ${line('M9 23 Q13 10 28 9 M39 55 Q51 52 55 39','#ae783fa8',1)}`);
  paint('underline',96,10,line('M2 7 Q33 3 94 3 L44 6 75 7','#b85127',1.6));
  // Hand-letter the Out stamp so the wobble and overdraw survive offline.
  paint('out',152,82,`
    <title>Out</title>
    <path d="M8 7 Q37 8 63 6 L114 7 143 5 Q147 5 146 12 L145 36 147 74 Q131 76 101 75 L67 74 9 77 Q5 76 6 66 L5 30 6 7 19 7"
      fill="#fff8ed" fill-opacity=".96" stroke="#65352c" stroke-width="7.5"/>
    <path d="M14 10 L49 7 M82 4 Q113 7 140 5 M143 12 L146 52 M138 73 L90 76 M39 74 L6 77 8 53 M3 38 L5 5 25 4"
      stroke="#884835" stroke-width="2.8" opacity=".76"/>
    <path d="M43 21 C30 18 19 30 20 44 C21 57 28 64 40 62 C53 60 58 48 56 35 Q54 20 40 20 L36 21
      M70 34 Q67 45 70 56 C73 67 91 62 93 45 L94 33 Q92 53 96 61
      M118 19 Q116 37 118 54 Q119 65 132 59 M106 35 Q118 33 133 34"
      stroke="#71372e" stroke-width="8"/>
    <path d="M26 28 Q17 39 23 54 M34 64 Q47 66 54 52 M46 20 Q56 23 58 37 M67 40 Q65 58 75 62 M95 34 L94 55 M120 22 L117 46 M110 33 L128 35"
      stroke="#904839" stroke-width="2.4" opacity=".8"/>`);
  // The player's persistent health display is separate from the bear hit.
  for(let hp=0;hp<=3;hp++){
    const hearts=[-6,5,-3].map((tilt,i)=>`<g transform="translate(${12+24*i} 12) rotate(${tilt})">
      <path d="M0-4 C-6-13 -14-5 -8 2 L0 10 Q10 4 10-3 C10-9 4-10 0-4Z" stroke="#842f23" stroke-width="1.9" fill="${i<hp?'#ed5b48':'none'}"/>
      ${i<hp?'<path d="M-6 1 L-2 -4 M-3 4 L6 -4 M0 6 L7 0" stroke="#af2f29" stroke-width="1.6"/><path d="M-7 -3 L-5 -5" stroke="white" stroke-width="2"/>':''}
    </g>`).join('');
    paint('hp'+hp,72,24,hearts);
  }
}
