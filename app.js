function clamp(n, min, max){ return Math.min(max, Math.max(min, n)); }

// HEX <-> RGB
function hexToRgb(hex){
  const h = hex.replace('#','').trim();
  const full = h.length === 3 ? h.split('').map(c=>c+c).join('') : h;
  const num = parseInt(full, 16);
  return { r: (num>>16)&255, g: (num>>8)&255, b: num&255 };
}
function rgbToHex(r,g,b){
  const to = (v)=> v.toString(16).padStart(2,'0');
  return `#${to(clamp(Math.round(r),0,255))}${to(clamp(Math.round(g),0,255))}${to(clamp(Math.round(b),0,255))}`.toUpperCase();
}

// RGB <-> HSL
function rgbToHsl(r,g,b){
  r/=255; g/=255; b/=255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b);
  let h=0, s=0;
  const l = (max+min)/2;
  const d = max-min;

  if(d!==0){
    s = d / (1 - Math.abs(2*l - 1));
    switch(max){
      case r: h = ((g-b)/d) % 6; break;
      case g: h = (b-r)/d + 2; break;
      case b: h = (r-g)/d + 4; break;
    }
    h = Math.round(h*60);
    if(h<0) h+=360;
  }
  return { h, s: s*100, l: l*100 };
}
function hslToRgb(h,s,l){
  s/=100; l/=100;
  const c = (1 - Math.abs(2*l - 1))*s;
  const x = c*(1 - Math.abs(((h/60)%2) - 1));
  const m = l - c/2;
  let r1=0,g1=0,b1=0;

  if(0<=h && h<60){ r1=c; g1=x; b1=0; }
  else if(60<=h && h<120){ r1=x; g1=c; b1=0; }
  else if(120<=h && h<180){ r1=0; g1=c; b1=x; }
  else if(180<=h && h<240){ r1=0; g1=x; b1=c; }
  else if(240<=h && h<300){ r1=x; g1=0; b1=c; }
  else { r1=c; g1=0; b1=x; }

  return { r:(r1+m)*255, g:(g1+m)*255, b:(b1+m)*255 };
}
function hslToHex(h,s,l){
  const hh = (h%360+360)%360;
  const {r,g,b} = hslToRgb(hh, clamp(s,0,100), clamp(l,0,100));
  return rgbToHex(r,g,b);
}

// Contraste WCAG
function luminance({r,g,b}){
  const srgb = [r,g,b].map(v=>{
    v/=255;
    return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4);
  });
  return 0.2126*srgb[0] + 0.7152*srgb[1] + 0.0722*srgb[2];
}
function contrastRatio(hex1, hex2){
  const L1 = luminance(hexToRgb(hex1));
  const L2 = luminance(hexToRgb(hex2));
  const [a,b] = L1 > L2 ? [L1,L2] : [L2,L1];
  return (a + 0.05) / (b + 0.05);
}
function bestTextColor(bgHex){
  const cWhite = contrastRatio(bgHex, "#FFFFFF");
  const cBlack = contrastRatio(bgHex, "#000000");
  return cWhite >= cBlack ? "#FFFFFF" : "#000000";
}

// Tonos del mismo color
function genTones(baseHex, count, intensity="normal"){
  const {h, s, l} = rgbToHsl(...Object.values(hexToRgb(baseHex)));
  const n = clamp(count, 5, 12);

  const satBase =
    intensity === "soft" ? clamp(s - 18, 12, 85) :
    intensity === "vivid" ? clamp(s + 12, 25, 100) :
    clamp(s, 15, 95);

  const presetL = [92, 86, 76, 66, 56, 46, 36, 26, 16, 10, 8, 6].slice(0, n);

  // incluir color base: reemplaza el L más cercano
  let closestIdx = 0, best = Infinity;
  presetL.forEach((L, idx)=>{
    const d = Math.abs(L - l);
    if(d < best){ best = d; closestIdx = idx; }
  });
  presetL[closestIdx] = clamp(l, 6, 92);

  const out = presetL.map(L=>{
    let S = satBase;
    if(L >= 85) S = clamp(satBase - 10, 10, 90);
    if(L <= 18) S = clamp(satBase + 6, 15, 100);
    return hslToHex(h, S, L);
  });

  // claro -> oscuro
  return out
    .map(hex => ({ hex, ll: rgbToHsl(...Object.values(hexToRgb(hex))).l }))
    .sort((a,b)=> b.ll - a.ll)
    .map(x=>x.hex);
}

// Paleta base
const FLAT_COLORS = [
  "#3498DB", "#2980B9", "#34495E",
  "#2ECC71", "#27AE60", "#1ABC9C",
  "#F1C40F", "#F39C12", "#E67E22",
  "#E74C3C", "#C0392B", "#9B59B6",
  "#ECF0F1", "#BDC3C7", "#95A5A6",
];

// UI refs
const paletteEl = document.getElementById("palette");
const recEl = document.getElementById("recommendations");
const pickerEl = document.getElementById("colorPicker");
const countEl = document.getElementById("count");
const intensityEl = document.getElementById("intensity");
const toastEl = document.getElementById("toast");
const selectedBoxEl = document.getElementById("selectedBox");
const wcagInfoEl = document.getElementById("wcagInfo");
const randomBtn = document.getElementById("randomBtn");

function toast(msg){
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastEl._t);
  toastEl._t = setTimeout(()=> toastEl.classList.remove("show"), 1100);
}

async function copyToClipboard(text){
  try{
    await navigator.clipboard.writeText(text);
    toast(`Copiado: ${text}`);
  }catch{
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta);
    ta.select(); document.execCommand("copy");
    document.body.removeChild(ta);
    toast(`Copiado: ${text}`);
  }
}

function makeCard(hex, badgeText){
  const card = document.createElement("div");
  card.className = "colorCard";

  const textColor = bestTextColor(hex);

  card.innerHTML = `
    <div class="swatch" style="background:${hex};">
      ${badgeText ? `<span class="badge">${badgeText}</span>` : ""}
      <span class="hexCenter" style="color:${textColor}; border-color: rgba(255,255,255,.22);">
        ${hex}
      </span>
    </div>
  `;

  card.addEventListener("click", ()=>{
    pickerEl.value = hex;
    renderSelected(hex);
    renderRecommendations();
    copyToClipboard(hex);
  });

  return card;
}

function renderPalette(){
  paletteEl.innerHTML = "";
  FLAT_COLORS.forEach(hex => paletteEl.appendChild(makeCard(hex)));
}

function renderSelected(hex){
  const text = bestTextColor(hex);
  selectedBoxEl.innerHTML = `
    <div style="display:flex; flex-direction:column; width:100%;">
      <div class="selectedSwatch" style="background:${hex};">
        <span class="hexCenter" style="color:${text};">${hex}</span>
      </div>
      <div class="selectedMeta">
        <p class="title">Color base</p>
        <p class="value">${hex}</p>
      </div>
    </div>
  `;

  const crW = contrastRatio(hex, "#FFFFFF").toFixed(2);
  const crB = contrastRatio(hex, "#000000").toFixed(2);
  wcagInfoEl.textContent = `Contraste con blanco: ${crW} — con negro: ${crB}`;
}

function renderRecommendations(){
  const baseHex = pickerEl.value.toUpperCase();
  const count = parseInt(countEl.value, 10) || 9;
  const intensity = intensityEl.value || "normal";

  const tones = genTones(baseHex, count, intensity);

  recEl.innerHTML = "";
  tones.forEach((hex, idx)=>{
    const badge = idx===0 ? "Más claro" : (idx===tones.length-1 ? "Más oscuro" : "Tono");
    recEl.appendChild(makeCard(hex, badge));
  });
}

function randomHex(){
  const r = Math.floor(Math.random()*256);
  const g = Math.floor(Math.random()*256);
  const b = Math.floor(Math.random()*256);
  return rgbToHex(r,g,b);
}

// Eventos
pickerEl.addEventListener("input", ()=>{
  renderSelected(pickerEl.value.toUpperCase());
  renderRecommendations();
});
countEl.addEventListener("change", renderRecommendations);
intensityEl.addEventListener("change", renderRecommendations);
randomBtn.addEventListener("click", ()=>{
  const h = randomHex();
  pickerEl.value = h;
  renderSelected(h);
  renderRecommendations();
});

// Init
renderPalette();
renderSelected(pickerEl.value.toUpperCase());
renderRecommendations();
