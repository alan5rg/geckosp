// geckoarcadesnd.js — Motor de audio unificado Gecko Arcade 🦎🕹🔊
// El juego comunica eventos; el motor decide cómo suenan.

// geckoarcadesnd.01.2312A by Llamita Encendida / Aceitado by Llamita Encendida / Limpieza de Fosiles by Chaman

(function(){
"use strict";
let ctx=null, master=null, sfxGain=null, musicGain=null, noiseBuffer=null;
let recetas={}, ultimoSonido={}, voces=[];
const MAX_VOCES=8;
let musicaActual=null, musicaRaiz=1, musicaTimer=null, musicaIndice=0, musicaPausada=false;
let musicaHabilitada=true, efectosHabilitados=true;
// Escalera de reintentos : el motor recuerda cómo viene la pelea. / by Llamita Encendida for [2312A]
let gestosConAudioDormido=0, ultimoErrorAudio="";
function anotarErrorAudio(e){ ultimoErrorAudio=String((e&&e.message)||e); }
function pedirDespertar(){
  try{
    const promesa=ctx.resume();
    if(promesa&&promesa.catch) promesa.catch(anotarErrorAudio);
  }catch(e){ anotarErrorAudio(e); }
}
// nacer con el gesto y escalar / by Llamita Encendida for [2312A]
function despertar(esGesto){
  try{
    if(!ctx){
      if(!esGesto) return false; // sin gesto no se nace: se espera
      const AC=window.AudioContext||window.webkitAudioContext;
      if(!AC){ anotarErrorAudio("sin AudioContext");return false;}
      ctx=new AC();
      master=ctx.createGain();master.gain.value=0.9;
      const comp=ctx.createDynamicsCompressor();
      master.connect(comp);comp.connect(ctx.destination);
      sfxGain=ctx.createGain();sfxGain.connect(master);
      musicGain=ctx.createGain();musicGain.gain.value=0.8;musicGain.connect(master);
      const n=Math.floor(ctx.sampleRate*0.4);
      noiseBuffer=ctx.createBuffer(1,n,ctx.sampleRate);
      const d=noiseBuffer.getChannelData(0);
      for(let i=0;i<n;i++) d[i]=(Math.random()*2-1)*(1-i/n);
      // Idea rescatada de Ei2: si el audio despierta, la música espera y arranca.
      ctx.onstatechange=()=>{
        if(ctx&&ctx.state==="running"){
          gestosConAudioDormido=0;
          if(musicaActual&&!musicaTimer&&!musicaPausada) programarMusica();
        }
      };
    }
    if(ctx.state==="suspended"){
      if(!esGesto) return false; // entre rounds no se cabecea
      gestosConAudioDormido++;
      if(gestosConAudioDormido>=3){
        // Nació muerto: se tira y se crea uno limpio en este mismo gesto.
        try{if(ctx.close) ctx.close();}catch(e){}
        ctx=null; gestosConAudioDormido=0;
        return despertar(true);
      }
      pedirDespertar();
      return false;
    }
    if(ctx.state==="running"){
      gestosConAudioDormido=0;
      if(musicaActual&&!musicaTimer&&!musicaPausada) programarMusica();
      return true;
    }
    return false;
  }catch(e){
    anotarErrorAudio(e);
    ctx=null; // el próximo gesto intenta de cero
    return false;
  }
}
["pointerdown","touchstart","keydown"].forEach(ev=>addEventListener(ev,()=>despertar(true),{capture:true,passive:true}));
// Pestaña que se esconde y vuelve: al esconderse el audio duerme, al volver pide despertar. Todo blindado.
// by Llamita Encendida for [2312A]
document.addEventListener("visibilitychange",()=>{
  if(!ctx) return;
  if(document.hidden){
    detenerProgramadorMusica();
    voces.slice().forEach(cortarVoz);    
    try{
      const promesa=ctx.suspend();
      if(promesa&&promesa.catch) promesa.catch(anotarErrorAudio);
    }catch(e){anotarErrorAudio(e);}
  }else{
    pedirDespertar();
    if(musicaActual&&!musicaPausada) programarMusica();
  }
});

function cortarVoz(voz){
  const i=voces.indexOf(voz); if(i>=0) voces.splice(i,1);
  try{
    const t=ctx.currentTime;
    voz.gain.gain.cancelScheduledValues(t);
    voz.gain.gain.setTargetAtTime(0.0001,t,0.015);
    voz.fuentes.forEach(f=>{try{f.stop(t+0.06);}catch(e){}});
  }catch(e){}
}
function registrarVoz(voz){
  voces.push(voz);
  const ms=Math.max(0,(voz.fin-ctx.currentTime)*1000)+80;
  setTimeout(()=>{const i=voces.indexOf(voz);if(i>=0)voces.splice(i,1);},ms);
}
function pedirLugar(prioridad){
  voces=voces.filter(v=>v.fin>ctx.currentTime);
  if(voces.length<MAX_VOCES) return true;
  let debil=voces[0];
  for(const v of voces) if(v.prioridad<debil.prioridad) debil=v;
  if(prioridad>debil.prioridad){ cortarVoz(debil); return true; }
  return false;
}
function envolvente(gain,vol,t,dur){
  gain.gain.setValueAtTime(0.0001,t);
  gain.gain.exponentialRampToValueAtTime(Math.max(vol,0.0002),t+0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001,t+dur);
}
function tono(r,t,destino,fuentes){
  const o=ctx.createOscillator(), g=ctx.createGain();
  o.type=r.onda||"square";
  o.frequency.setValueAtTime(r.desde||440,t);
  if(r.pico){
    o.frequency.exponentialRampToValueAtTime(r.pico,t+r.dur/2);
    o.frequency.exponentialRampToValueAtTime(r.hasta||r.desde||440,t+r.dur);
  }else if(r.hasta){
    o.frequency.exponentialRampToValueAtTime(r.hasta,t+r.dur);
  }
  envolvente(g,r.vol??0.18,t,r.dur);
  o.connect(g); g.connect(destino);
  o.start(t); o.stop(t+r.dur+0.02);
  fuentes.push(o);
  return g;
}
function sonar(nombre,yaReintento){ // by Llamita Encendida for [2312A]
  const r=recetas[nombre];
  if(!r||!efectosHabilitados||document.hidden) return;
  if(!despertar(false)||ctx.state!=="running"){ // by Llamita Encendida for [2312A]
    // Ceremonia que llega mientras el audio despierta: espera y reintenta una vez.    
    if(ctx&&ctx.state==="suspended"&&!yaReintento&&(r.prioridad||1)>=9){
      setTimeout(()=>{try{sonar(nombre,true);}catch(e){anotarErrorAudio(e);}},200);
    }
    return;
  }
  const ahora=performance.now();
  if(r.espera && ahora-(ultimoSonido[nombre]||0)<r.espera) return;
  const prioridad=r.prioridad||1;
  if(r.cortaTodo) voces.slice().filter(v=>v.prioridad<prioridad).forEach(cortarVoz);
  if(!pedirLugar(prioridad)) return;
  ultimoSonido[nombre]=ahora;
  const t=ctx.currentTime, fuentes=[];
  let gain=null, dur=r.dur||0.15;
  if(r.tipo==="ruido"){
    const src=ctx.createBufferSource(); src.buffer=noiseBuffer;
    gain=ctx.createGain(); envolvente(gain,r.vol??0.4,t,dur);
    src.connect(gain); gain.connect(sfxGain);
    src.start(t); src.stop(t+dur+0.02); fuentes.push(src);
  }else if(r.tipo==="secuencia"){
    const paso=r.paso||0.09; dur=paso*r.notas.length;
    gain=ctx.createGain(); gain.gain.value=1; gain.connect(sfxGain);
    r.notas.forEach((f,i)=>{
      if(f>0) tono({onda:r.onda,desde:f,dur:paso*1.8,vol:r.vol??0.18},t+i*paso,gain,fuentes);
    });
  }else{
    gain=tono(r,t,sfxGain,fuentes);
  }
  registrarVoz({gain,fuentes,prioridad,fin:t+dur});
}
function detenerProgramadorMusica(){
  if(musicaTimer){clearTimeout(musicaTimer);musicaTimer=null;}
}
function programarMusica(){
  detenerProgramadorMusica();
  if(!musicaActual||!musicaHabilitada||musicaPausada||!ctx||ctx.state!=="running") return;
  const r=recetas[musicaActual];
  if(!r||r.tipo!=="musica") return;
  const paso=(r.paso||0.24)*1000;
  const tick=()=>{
    if(!musicaActual||musicaPausada||document.hidden){ musicaTimer=null; return; }
    const f=r.notas[musicaIndice%r.notas.length]*musicaRaiz;
    musicaIndice++;
    if(f>0){
      const fuentes=[];
      tono({onda:r.onda||"triangle",desde:f,dur:(r.paso||0.24)*1.9,vol:r.vol??0.05},
           ctx.currentTime,musicGain,fuentes);
    }
    musicaTimer=setTimeout(tick,paso);
  };
  tick();
}
function musica(nombre,raiz){
  musicaActual=nombre; musicaRaiz=raiz||1; musicaIndice=0;
  detenerProgramadorMusica();    
  if(nombre) despertar(false); // by Llamita Encendida for [2312A]
}
function pausarMusica(pausa){
  musicaPausada=!!pausa;
  if(musicaPausada) detenerProgramadorMusica();      
  else despertar(false); // by Llamita Encendida for [2312A]
}

// ------------------------------------------------------------ //
// La puerta del motor: cada orden del juego entra blindada.
// Si algo explota adentro, muere adentro y se anota.
// by Llamita Encendida // formateado por el chaman for [2312A]
window.GeckoArcadeSnd={
  registrar(tabla){Object.assign(recetas,tabla||{});},
  sonar(nombre){try{sonar(nombre);}catch(e){anotarErrorAudio(e);}},
  musica(nombre,raiz){try{musica(nombre,raiz);}catch(e){anotarErrorAudio(e);}},
  pausarMusica(pausa){try{pausarMusica(pausa);}catch(e){anotarErrorAudio(e);}},
  despertar(){return despertar(false);},
  volumen(v){if(master) master.gain.value=Math.max(0,Math.min(1,v));},
  volumenMusica(v){if(musicGain) musicGain.gain.value=Math.max(0,Math.min(1,v));},
  habilitarMusica(si){musicaHabilitada=!!si;if(si) despertar(false);else detenerProgramadorMusica();},
  habilitarEfectos(si){efectosHabilitados=!!si;}
};
// ------------------------------------------------------------ //

})();
