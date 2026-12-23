/* Desenhos em SVG usados no quadro. [largura, altura, conteúdo] */
const L = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const RING = 'M150 14C70 6 12 48 14 112C16 180 84 214 158 208C236 202 292 160 286 98C280 36 200 8 112 24';
const ARROW = 'M10 14C70 20 108 50 112 128M88 104L113 132L132 100';

const ART = {
  faca: { nome: 'Faca', w: 250, h: 64, svg: `
    <path d="M4 34C40 14 84 10 128 14L128 42C80 46 40 44 4 34Z" fill="#e6eaec" stroke="#8b949a" stroke-width="1.5"/>
    <path d="M4 34C44 27 86 26 128 28L128 42C80 46 40 44 4 34Z" fill="#b4bdc3"/>
    <rect x="125" y="5" width="11" height="46" rx="4" fill="#c49a4a" stroke="#8a6a2c"/>
    <path d="M136 14C170 10 206 12 230 18L230 42C206 48 170 47 136 43Z" fill="#1c1c1f"/>
    <path d="M136 19C170 15 206 17 230 22L230 26C206 22 170 20 136 24Z" fill="#45454b"/>
    <path d="M228 16Q246 18 246 30T228 44Z" fill="#c49a4a" stroke="#8a6a2c"/>
    <g fill="#d9b566"><circle cx="156" cy="30" r="3.5"/><circle cx="184" cy="30" r="3.5"/><circle cx="212" cy="31" r="3.5"/></g>` },
  pistola: { nome: 'Pistola', w: 200, h: 136, svg: `
    <path d="M8 22H176L188 30V52H172L166 58H8Z" fill="#2c2d31"/>
    <path d="M8 22H176L182 26V34H8Z" fill="#4b4d53"/>
    <path d="M128 56H176C174 82 184 108 192 128H146C142 104 136 82 128 74Z" fill="#1d1d20"/>
    <path d="M86 58H134V66C130 88 118 92 104 90C92 88 88 76 86 58ZM95 64C97 78 102 82 110 82C118 82 122 76 124 64Z" fill="#2c2d31" fill-rule="evenodd"/>
    <path d="M108 62Q104 72 110 78" fill="none" stroke="#1d1d20" stroke-width="5"/>
    <path d="M14 16H24V22H14ZM160 15H174V22H160Z" fill="#2c2d31"/>
    <path d="M138 26V44M146 26V44M154 26V44M162 26V44" stroke="#1d1d20" stroke-width="3"/>
    <path d="M150 80L172 76M153 92L175 88M156 104L179 100" stroke="#3b3c41" stroke-width="3"/>` },
  drogas: { nome: 'Drogas', w: 130, h: 150, svg: `
    <path d="M14 22H116L122 142Q65 150 8 142Z" fill="#eef3f5cc" stroke="#93a0a7" stroke-width="2"/>
    <path d="M12 82Q40 66 66 80T118 76L121 138Q65 146 9 138Z" fill="#fff" stroke="#d0d8dc"/>
    <path d="M10 12H120V28H10Z" fill="#c62f2f"/><path d="M10 19H120" stroke="#8e1d1d" stroke-width="2"/>
    <path d="M28 40L24 74M38 38L37 60" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
    <g fill="#d5dde1"><circle cx="40" cy="100" r="3"/><circle cx="70" cy="112" r="4"/><circle cx="92" cy="96" r="3"/><circle cx="54" cy="126" r="3"/></g>` },
  celular: { nome: 'Celular', w: 84, h: 160, svg: `
    <rect x="3" y="3" width="78" height="154" rx="13" fill="#1b1b1e" stroke="#3f4046" stroke-width="3"/>
    <rect x="10" y="15" width="64" height="130" rx="4" fill="#2f5d7c"/>
    <path d="M10 104L74 40V141Q74 145 70 145H14Q10 145 10 141Z" fill="#284f6a"/>
    <rect x="17" y="34" width="38" height="17" rx="6" fill="#e9eef1"/><rect x="29" y="58" width="38" height="17" rx="6" fill="#7fc48a"/><rect x="17" y="82" width="30" height="17" rx="6" fill="#e9eef1"/>
    <rect x="31" y="8" width="22" height="3" rx="1.5" fill="#4b4c52"/>` },
  veiculo: { nome: 'Veículo', w: 100, h: 200, svg: `
    <g fill="#111"><rect x="2" y="34" width="12" height="34" rx="4"/><rect x="86" y="34" width="12" height="34" rx="4"/><rect x="2" y="134" width="12" height="34" rx="4"/><rect x="86" y="134" width="12" height="34" rx="4"/></g>
    <path d="M22 8Q50 -2 78 8Q92 16 92 44V160Q92 188 80 194Q50 201 20 194Q8 188 8 160V44Q8 16 22 8Z" fill="#8e1e22" stroke="#5e1114" stroke-width="2"/>
    <path d="M18 66Q50 48 82 66L75 88Q50 80 25 88Z" fill="#1f2a31"/><path d="M25 154Q50 162 75 154L81 172Q50 184 19 172Z" fill="#1f2a31"/>
    <path d="M17 74L23 94V148L17 164ZM83 74L77 94V148L83 164Z" fill="#1f2a31"/><path d="M27 92Q50 85 73 92V149Q50 156 27 149Z" fill="#a5272c"/>
    <path d="M30 12L34 52M70 12L66 52" stroke="#6d1518" stroke-width="2"/>
    <path d="M16 18L28 11V18L17 27ZM84 18L72 11V18L83 27Z" fill="#fff3c4"/><path d="M15 184L28 190V184L15 176ZM85 184L72 190V184L85 176Z" fill="#ff5c4d"/>` },
  local: { nome: 'Local', w: 300, h: 176, stroke: true, svg: `
    <g ${L} stroke-width="2.5"><path d="M10 8L78 4L82 58L12 64ZM22 20L66 16L69 48L24 52Z"/><path d="M98 3L190 6L188 52L100 57ZM114 16L174 18L173 42L116 45Z"/><path d="M6 112L120 106L124 164L8 170ZM20 124L108 119L111 152L22 158Z"/><path d="M140 106L204 104L206 164L142 168ZM154 118L192 117L193 152L155 154Z"/><path d="M222 104L292 100L294 160L224 165ZM232 114L284 111L285 148L233 153Z"/></g>
    <path d="M250 124L266 140M267 123L249 141" fill="none" stroke="#b3202a" stroke-width="4" stroke-linecap="round"/>`,
    hit: 'M8 60H290M8 90H290M8 120H290M8 150H290M8 30H190' },
  circulo: { nome: 'Círculo', w: 300, h: 222, stroke: true, cor: '#a8232c', svg: `<path d="${RING}" ${L} stroke-width="5"/>`, hit: RING },
  seta: { nome: 'Seta', w: 142, h: 142, stroke: true, svg: `<path d="${ARROW}" ${L} stroke-width="4"/>`, hit: ARROW },
};

/* Silhueta de giz da vítima */
const CHALK = `<svg viewBox="0 0 210 210" preserveAspectRatio="xMidYMid slice"><path d="M58 28C70 20 84 30 82 44C81 52 76 56 72 58L88 78L122 88L150 66L160 40L172 44L166 74L138 106L146 124L178 138L184 176L170 178L164 150L128 140L104 126L74 142L62 178L30 184L28 172L50 166L58 132L84 108L70 92L34 98L28 86L64 76L58 62C46 58 44 36 58 28Z" fill="none" stroke="#f3f3f3" stroke-width="4.5" stroke-linejoin="round"/><path d="M84 88L104 82L98 98L116 100L96 106L92 118L84 104L70 104Z" fill="#b3202a"/></svg>`;

const PELES = ['#f1cfae', '#e3b48c', '#c08a5e', '#8a5a3a'];
const CABELOS = ['#3d2619', '#1d1a1c', '#d98249', '#e6cb62', '#5c3a22'];
const ROUPAS = ['#dd9bb0', '#9aa3aa', '#7cc0cf', '#e39a52', '#7d9b6a', '#8a7fb8'];

/* Avatar sem rosto, como na referência. g: 'm' ou 'f' */
function avatarSVG({ g, pele, cabelo, roupa }) {
  const corpo = `<path d="M44 210C44 158 62 146 90 142H120C148 146 166 158 166 210Z" fill="${roupa}"/>
    <path d="M90 118H120V142C116 156 94 156 90 142Z" fill="${pele}"/><path d="M90 128Q105 140 120 128V136Q105 147 90 136Z" fill="#0002"/>`;
  const rosto = `<path d="M74 78C74 50 88 42 105 42S136 50 136 78C136 106 122 128 105 128S74 106 74 78Z" fill="${pele}"/>`;
  return `<svg viewBox="0 0 210 210" preserveAspectRatio="xMidYMid slice">` + (g === 'f'
    ? `<path d="M105 24C62 24 60 62 60 92C60 124 50 140 58 158H152C160 140 150 124 150 92C150 62 148 24 105 24Z" fill="${cabelo}"/>${corpo}${rosto}<path d="M70 92C70 58 92 60 118 44C124 58 138 64 140 92C150 60 140 28 105 28S60 58 70 92Z" fill="${cabelo}"/>`
    : `${corpo}<g fill="${pele}"><circle cx="73" cy="84" r="8"/><circle cx="137" cy="84" r="8"/></g>${rosto}<path d="M70 80C62 40 82 24 108 26C138 26 148 48 140 80C136 68 134 62 128 58C112 64 92 62 82 56C76 62 74 70 70 80Z" fill="${cabelo}"/>`) + '</svg>';
}
