// Original paper cutouts. The cabin and the two beans live in the page SVG sprite.
export const Camp = () => (
<svg aria-hidden="true" className="rg-lan-camp" viewBox="0 0 250 219" fill="none">
  <g transform="translate(0 22) scale(.87)">
    <g className="rg-lan-flag">
      <path fill="#744127" d="M122 20Q124 17 126 20V70H122Z"/>
      <path fill="#e56548" d="M126 22C145 12 157 29 176 21L166 34L175 46C155 53 145 37 126 46Z"/>
    </g>
    <use href="#paper-cabin"/>
  </g>
  <path fill="#91b47e" d="M220 203L219 191L225 195L231 185L233 196L240 191L238 203Z"/>
  <g transform="translate(177 155) scale(.88)">
    <path fill="#bd5341" d="M-18-34Q-42-28-45-5L-40-4Q-37-23-17-28Z"/>
    <circle fill="#bd5341" cx="-43" cy="-5" r="6"/>
    <use href="#paper-bean" fill="#e96a51"/>
    <path fill="#fbe8c8" d="M9-37Q42-21 51-56L60-52Q49-11 8-25L7-29L8-35Z"/>
    <path fill="#e96a51" d="M8-35Q43-19 53-56L58-54Q46-13 7-29Z"/>
    <circle fill="#e96a51" cx="56" cy="-56" r="6.5"/>
  </g>
  <path fill="#e8a144" d="M220 93L214 82L218 81L223 92Z M230 93L233 79L237 81L233 94Z M238 98L247 90L249 94L240 101Z"/>
</svg>
);

export const Scout = () => (
<svg aria-hidden="true" className="rg-lan-scout" viewBox="0 0 145 94" fill="none">
  <path fill="#91b47e" d="M52 87L51 80L55 83L58 76L60 83L64 81L63 87Z M126 89L125 81L130 85L134 77L135 84L139 81L138 89Z"/>
  <path fill="#436e9b" d="M90 39Q76 47 64 24L61 26Q72 51 92 42Z"/>
  <use href="#paper-bean" transform="translate(99 57) scale(-.59 .59)" fill="#629add"/>
  <g transform="rotate(6 94 21)">
    <path fill="#b16b38" d="M68 16H96V26H68Z"/>
    <path fill="#edb154" d="M37 9L74 14V28L37 33Z"/>
    <path fill="#d48442" d="M36 7H46V35H36Z M68 13H75V29H68Z"/>
    <ellipse cx="36" cy="21" rx="5" ry="14" fill="#6eada5"/>
  </g>
  <circle fill="#436e9b" cx="62" cy="25" r="3.6"/>
  <path fill="#fbe8c8" d="M100 34Q83 44 76 24L70 26Q77 51 102 40L102 38L101 35Z"/>
  <path fill="#629add" d="M101 35Q83 46 74 24L71 25Q79 50 102 38Z"/>
  <circle fill="#629add" cx="72" cy="24" r="3.7"/>
  <path fill="#efae42" d="M15 18Q16 27 23 28Q16 29 15 38Q14 30 7 28Q14 27 15 18Z M31 39Q32 45 37 46Q32 47 31 53Q30 47 25 46Q30 45 31 39Z"/>
</svg>
);

export const Bean = ({color}: {color: string}) => (
<svg style={{color}} className="rg-lan-bean" aria-hidden="true" viewBox="0 0 36 34" stroke="#412719" strokeWidth="2.3" strokeLinecap="round">
  <path fill="currentColor" d="M4 23C3 8 9 3 18 3Q32 3 32 23C32 34 4 35 4 23Z"/>
  <path d="M9 13Q11 8 15 8" stroke="#fff3bb"/>
  <path d="M14 16V18M23 15V17M16 22Q19 25 22 21" fill="none"/>
</svg>
);

export const Star = () => (
<svg className="rg-lan-star" aria-hidden="true" viewBox="0 0 24 24" strokeLinejoin="round">
  <path fill="#ffbf3f" stroke="#784318" strokeWidth="2" d="M12 1 15 9 23 9 17 14 19 22 12 18 4 22 7 14 1 8 9 8Z"/>
</svg>
);

export const Cabin = () => (
<svg className="rg-lan-cabin" aria-hidden="true" viewBox="0 0 80 68" fill="none" stroke="#452b19" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round">
  <path fill="#ffd36c" stroke="none" d="M15 35C9 1 64-8 63 29L58 55 23 57Z"/>
  <path fill="#34745a" d="M18 6 6 26 11 25 2 40 9 39 1 53 31 52 27 37 32 39 24 25 28 26Z"/>
  <path d="M16 52V60M10 34 15 28M12 46 18 39" stroke="#503621"/>
  <path fill="#c78346" d="M55 23 55 10 63 11 64 26M21 39 44 22 69 38 69 58 21 60Z"/>
  <path fill="#f7c979" d="M23 38 41 20 58 38 58 60 23 60Z"/>
  <path fill="#d76431" d="M14 39 38 13 59 15 76 40 57 41 40 23 20 44Z"/>
  <path stroke="#ffba68" d="M24 34 39 18 48 19"/>
  <path d="M31 59 31 43 42 42 43 60" fill="#7c4327"/>
  <path d="M47 45 54 44 53 51 46 52Z" fill="#fff1af"/>
  <path d="M6 61 32 60 48 61 75 59M26 65 56 64M62 47H68M62 53H67"/>
</svg>
);
