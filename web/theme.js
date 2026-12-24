/* Theme: Light (default) or Dark. Colour values come only from docs/UI_THEME.json, which build_html.py
   inlines as window.TB_PALETTE. Callers pass role names ('accent', 'signal', 's1'..'s5', 'faint', ...);
   hex strings pass through unchanged. No font files. */
(function(root){'use strict';
 const key='turboblade.ui.theme.v1',MODES=['light','dark'];
 const P=root.TB_PALETTE||{schemes:{light:{},dark:{}},series:{light:[],dark:[]},scalar:['#000000','#FFFFFF']};
 let selected='light';try{const v=localStorage.getItem(key);if(MODES.includes(v))selected=v}catch(e){}
 const mode=()=>selected;
 const tokens=()=>P.schemes[mode()];
 // Role name -> hex for the current theme. 's1'..'s5' are the plot series colours.
 function color(c){const s=String(c);if(s[0]==='#')return s;const m=/^s([1-9])$/.exec(s);if(m){const list=P.series[mode()]||[];return list[(Number(m[1])-1)%Math.max(1,list.length)]||s}return tokens()[s]||s}
 const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
 // WebGL colours: arrays (for example the neutral steel) stay as they are; role names resolve to the theme.
 function rgb(c){if(Array.isArray(c))return c;const h=color(c);return /^#[0-9a-fA-F]{6}$/.test(h)?hex(h):[.6,.6,.6]}
 function apply(notify=true){const m=mode(),de=document.documentElement;de.dataset.theme=m;de.style.colorScheme=m;const s=document.getElementById('themeSwitch');if(s){const dark=m==='dark';s.textContent=dark?'☀ Light':'☾ Dark';s.dataset.args=JSON.stringify({mode:dark?'light':'dark'})}if(notify)root.dispatchEvent(new Event('tb-themechange'))}
 function set(value){if(!MODES.includes(value))throw Error('Theme must be light or dark');selected=value;try{localStorage.setItem(key,value)}catch(e){}apply()}
 // SVG markup may name roles in fill="..." and stroke="..."; they become hex for the current theme.
 const svg=s=>s.replace(/(fill|stroke)="([#\w-]+)"/g,(_,a,c)=>a+'="'+color(c)+'"');
 // Sequential colour scale for contour plots (0..1).
 function scalar(t){const st=P.scalar,n=st.length-1;t=Math.min(1,Math.max(0,t))*n;const i=Math.min(n-1,Math.floor(t)),v=t-i,a=hex(st[i]),b=hex(st[i+1]);return 'rgb('+a.map((x,j)=>Math.round(255*((1-v)*x+v*b[j]))).join(',')+')'}
 root.TBTheme={scalar,set,mode,preference:()=>selected,tokens,color,rgb,svg,modes:MODES.slice()};
 apply(false);
})(window);
