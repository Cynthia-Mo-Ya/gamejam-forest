// The same drawings scale with the translated captions. Keep pen widths in
// CSS pixels so a long tip doesn't turn its side strokes into thick bars.
export function installHudInk(root){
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
  paint('tab',104,46,`
    <path d="M4 4 Q42 2 85 3 L99 2 Q102 3 101 9 L102 39 Q102 43 96 43 L38 42 7 44 Q2 44 3 38 L2 9 Q2 4 5 4Z"
      fill="#fff2d1" stroke="#463223" stroke-width="1.8" vector-effect="non-scaling-stroke"/>
    ${line('M6 14 L6 7 39 6 M66 39 L97 40 98 29 M8 39 L13 39','#ae783f99',1)}`);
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
  paint('coin',80,80,`
    <path d="M4 5 75 3 77 76 5 74 3 6 8 4" fill="#fff9e5" stroke="#211812" stroke-width="4"/>
    <path d="M38 10C78 7 83 69 42 71S-2 14 38 10Z" fill="#da8c20" stroke="#7e4617" stroke-width="2.5"/>
    <path d="M37 11C73 7 79 63 42 66S0 16 37 11Z" fill="#ffca4e" stroke="#ffe69b" stroke-width="2"/>
    <g stroke="#a35d14" stroke-width="2.8" fill="#ffc850">
      <path d="M27 37Q12 27 21 46L30 51M53 37Q68 28 59 46L50 51M30 51 26 58 36 55M49 50 53 57 43 55"/>
      <path d="M28 37C25 11 52 11 53 36S27 62 28 37Z" fill="#ffde79"/>
      <path d="M35 27V30M45 26V29M33 35Q39 41 47 34" fill="none"/>
    </g>
    <path stroke="#fff6bf" stroke-width="3" d="M17 29Q20 20 30 17M52 61 58 57"/>`);
  // The player's persistent health display is separate from the bear hit.
  for(let hp=0;hp<=3;hp++){
    const hearts=[-6,5,-3].map((tilt,i)=>`<g transform="translate(${12+24*i} 12) rotate(${tilt})">
      <path d="M0-4 C-6-13 -14-5 -8 2 L0 10 Q10 4 10-3 C10-9 4-10 0-4Z" stroke="#842f23" stroke-width="1.9" fill="${i<hp?'#ed5b48':'none'}"/>
      ${i<hp?'<path d="M-6 1 L-2 -4 M-3 4 L6 -4 M0 6 L7 0" stroke="#af2f29" stroke-width="1.6"/><path d="M-7 -3 L-5 -5" stroke="white" stroke-width="2"/>':''}
    </g>`).join('');
    paint('hp'+hp,72,24,hearts);
  }
}
