// Capas dos artigos: um cenário de samurai com o diagrama do artigo desenhado no céu.
// Uso: node _desenhos/capas/capas.cjs [assunto]   (sem assunto, gera todas; precisa do playwright)
// Saída: assets/images/posts/<assunto>/capa.jpg
//
// Para uma capa nova: escreva o diagrama em D (área de 800x420) e adicione uma linha em CAPAS.
// Cenários: "samurai" (céu à direita), "samurai-espelhado" (céu à esquerda) e "andarilho" (céu à esquerda, mais baixo).
const { chromium } = require('playwright');
const fs = require('fs');
const { join } = require('path');

const CAPAS = {
  // assunto: [diagrama, cenário]
  'linha-e-coluna': ['colunas', 'andarilho'],
  'explain': ['explain', 'samurai'],
  'tipos-de-scan': ['scans', 'samurai-espelhado'],
  'indice-ignorado': ['ignorado', 'samurai'],
  'indice-composto': ['composto', 'samurai-espelhado'],
  'indice-de-cobertura': ['cobertura', 'samurai'],
  'indice-em-producao': ['producao', 'samurai-espelhado'],
  'bloom-filter': ['bloom', 'andarilho'],
};

// peças do desenho a nanquim
const I='#1d1c1b';
const ln=(x1,y1,x2,y2,w=6,d='')=>`<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${I}" stroke-width="${w}" fill="none" stroke-linecap="round" ${d?`stroke-dasharray="${d}"`:''}/>`;
const path=(p,w=6,d='',f='none')=>`<path d="${p}" stroke="${I}" stroke-width="${w}" fill="${f}" stroke-linecap="round" stroke-linejoin="round" ${d?`stroke-dasharray="${d}"`:''}/>`;
const head=(x,y,a,L=22,w=6)=>path(`M${x-L*Math.cos(a-.5)} ${y-L*Math.sin(a-.5)}L${x} ${y}L${x-L*Math.cos(a+.5)} ${y-L*Math.sin(a+.5)}`,w);
const arr=(x1,y1,x2,y2,w=6,d='')=>ln(x1,y1,x2,y2,w,d)+head(x2,y2,Math.atan2(y2-y1,x2-x1),22,w);
const F={dark:'#2a2927',mid:'#8d8880',light:'#e9e3d9',none:'none'};
const node=(x,y,r,f='dark',d='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${F[f]}" stroke="${I}" stroke-width="6" ${d?`stroke-dasharray="${d}"`:''}/>`;
const box=(x,y,w,h,f='light',z=14)=>path(`M${x} ${y}l${z} ${-z}h${w}l${-z} ${z}z`,5,'',f=='dark'?'#4b4844':'#f3eee5')+path(`M${x+w} ${y}l${z} ${-z}v${h}l${-z} ${z}z`,5,'',f=='dark'?'#141312':'#b9b2a7')+path(`M${x} ${y}h${w}v${h}h${-w}z`,5,'',F[f]);
const flat=(x,y,w,h,f='light',d='')=>path(`M${x} ${y}h${w}v${h}h${-w}z`,5,d,F[f]);
const defs=`<defs>
<filter id="ink" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5" result="d"/>
<feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -4 3.75" result="g"/><feComposite in="d" in2="g" operator="in"/></filter></defs>`;

// diagramas, numa área de 800x420
const D={
explain(){const n=[[400,45],[210,195],[590,195],[100,360],[320,360],[480,360],[700,360]];
 let s='';const l=(a,b,w,d)=>s+=ln(...n[a],...n[b],w,d);
 l(0,1,5,'14 14');l(1,3,5,'14 14');l(1,4,5,'14 14');l(0,2,13);l(2,5,13);l(2,6,5,'14 14');
 return s+node(...n[0],36)+node(...n[1],30,'light')+node(...n[2],36)+node(...n[3],26,'light')+node(...n[4],26,'light')+node(...n[5],36)+node(...n[6],26,'light')},
scans(){let s='';const f=[[1,1,1,1,1,1,1,1],[0,0,0,0,0,1,0,0],[0,1,0,1,1,0,0,1]];
 f.forEach((r,j)=>{const y=40+j*145;r.forEach((v,i)=>s+=box(120+i*82,y,60,72,v?'dark':'light'));
 if(j==0)s+=arr(20,y+36,95,y+36,8); if(j==1)s+=path(`M20 ${y+36}C120 ${y-60} 420 ${y-70} 556 ${y-28}`,8)+head(560,y-22,.75,22,8);
 if(j==2)s+=arr(20,y+36,95,y+36,8,'14 14')});return s},
ignorado(){let s='';const n=[[400,40],[290,125],[510,125],[230,205],[350,205],[450,205],[570,205]];
 [[0,1],[0,2],[1,3],[1,4],[2,5],[2,6]].forEach(([a,b])=>s+=ln(...n[a],...n[b],5,'12 13'));n.forEach(p=>s+=node(...p,22,'light','10 9'));
 for(let i=0;i<8;i++)s+=box(70+i*84,310,62,84,'dark');return s+arr(10,275,780,275,9)},
composto(){let s='';for(let g=0;g<3;g++)s+=box(70+g*225,40,205,110,g==1?'dark':'light',22);
 s+=ln(315,150,60,290,5)+ln(480,150,735,290,5);
 for(let i=0;i<6;i++)s+=box(55+i*114,290,96,100,i==3?'dark':'light',18);
 return s+arr(397,-35,397,8,9)},
cobertura(){let s='';const n=[[230,50],[110,190],[350,190]];s+=ln(...n[0],...n[1],5)+ln(...n[0],...n[2],12);
 s+=ln(110,190,110,300,5)+ln(350,190,350,300,12);
 n.forEach((p,i)=>s+=node(...p,32,i==1?'light':'dark'));s+=box(35,300,70,80)+box(105,300,70,80)+box(275,300,75,80,'dark')+box(350,300,75,80,'dark');
 s+=path('M440 330C520 300 520 90 300 50',8)+head(292,48,3.35,24,8);
 for(let i=0;i<3;i++)for(let j=0;j<4;j++)s+=flat(590+i*70,95+j*72,70,72,'none','10 11');return s},
producao(){let s='';for(let i=0;i<5;i++)s+=box(60,320-i*68,210,46,'dark',26);
 s+=arr(-40,60,35,60,9)+arr(-40,196,35,196,9)+arr(-40,332,35,332,9);
 const n=[[590,50],[480,185],[700,185],[420,335],[535,335],[650,335],[760,335]];
 [[0,1,0],[0,2,1],[1,3,0],[1,4,0],[2,5,1],[2,6,1]].forEach(([a,b,g])=>s+=ln(...n[a],...n[b],g?5:9,g?'12 13':''));
 n.forEach((p,i)=>s+=node(...p,30,[0,1,3,4].includes(i)?'dark':'light',[0,1,3,4].includes(i)?'':'10 9'));return s},
bloom(){let s='';const b=[0,0,1,0,0,1,0,0,1,0];b.forEach((v,i)=>s+=box(10+i*78,235,78,86,v?'dark':'light',16));
 s+=ln(400,50,215,200,8)+head(207,207,2.46,24,8)+ln(400,50,585,200,8,'14 14')+head(593,207,0.68,24,8);return s+node(400,50,40,'dark')},
colunas(){let s='';[0,1].forEach(g=>{for(let r=3;r>=0;r--)for(let c=0;c<4;c++){const on=g?c==2:r==1;s+=flat(20+g*420+c*82+(g?c*9:0),40+r*82+(g?0:r*12),82,82,on?'dark':'light')}});return s}
};

const FUNDOS = {
  'samurai': { arquivo: 'samurai.jpg', w: 1672, h: 941, t: 'translate(862 52) scale(.95)' },
  'samurai-espelhado': { arquivo: 'samurai.jpg', w: 1672, h: 941, t: 'translate(52 52) scale(.95)', espelhado: true },
  'andarilho': { arquivo: 'andarilho.jpg', w: 1117, h: 630, t: 'translate(70 34) scale(.66)' },
};

function capa(diagrama, cenario) {
  const f = FUNDOS[cenario];
  const img = fs.readFileSync(join(__dirname, 'fundos', f.arquivo)).toString('base64');
  const espelho = f.espelhado ? `transform="translate(${f.w} 0) scale(-1 1)"` : '';
  return `<body style="margin:0"><svg width="1117" height="630" viewBox="0 0 ${f.w} ${f.h}" preserveAspectRatio="xMidYMid slice" style="display:block">${defs}<image href="data:image/jpeg;base64,${img}" width="${f.w}" height="${f.h}" ${espelho}/><g filter="url(#ink)"><g transform="${f.t}">${D[diagrama]()}</g></g></svg>`;
}

(async () => {
  const pedidas = process.argv[2] ? [process.argv[2]] : Object.keys(CAPAS);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1117, height: 630 } });
  for (const assunto of pedidas) {
    await p.setContent(capa(...CAPAS[assunto]));
    await p.waitForTimeout(300);
    await p.screenshot({ path: join(__dirname, '../../assets/images/posts', assunto, 'capa.jpg'), type: 'jpeg', quality: 88 });
  }
  await b.close();
})();
