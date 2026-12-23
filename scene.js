/* Cielo · original procedural pixel landscape. No external images or dependencies. */
const W = 384;
const H = 252;
const WATER = 158;
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = a => `rgb(${a[0]},${a[1]},${a[2]})`;
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const blend = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, mix(a[k], b[k], t)]));
const palette = colors => Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, hex(v)]));
const PALETTES = {
  day: palette({sky:'#348f9e', horizon:'#a8d7b2', glow:'#fff1be', cloud:'#fff0c4', cloudShade:'#b5d3b2', far:'#77b7a5', mountain:'#468d91', mountainShade:'#226e7e', mountainLight:'#7cc1b2', snow:'#e4e6bd', forest:'#20616a', tree:'#164c59', dark:'#123f4a', lake:'#358a91', wave:'#84c7b1', light:'#e6edbf', house:'#efdfb3', roof:'#275c66', window:'#ffeab2', earth:'#719979'}),
  dawn: palette({sky:'#ae6575', horizon:'#f1b07e', glow:'#ffebae', cloud:'#f5c29a', cloudShade:'#ca8790', far:'#c58b88', mountain:'#a87787', mountainShade:'#655f7d', mountainLight:'#db9b8e', snow:'#f9c49b', forest:'#685e75', tree:'#434c65', dark:'#263e53', lake:'#b98189', wave:'#e4a393', light:'#ffdda1', house:'#f6c19a', roof:'#694e6c', window:'#ffdf9a', earth:'#b98786'}),
  sunset: palette({sky:'#a85559', horizon:'#efad61', glow:'#ffe6a0', cloud:'#fac17d', cloudShade:'#cb8071', far:'#c67b6e', mountain:'#ac6870', mountainShade:'#704f66', mountainLight:'#d98d70', snow:'#ffc67e', forest:'#695569', tree:'#444658', dark:'#2c3548', lake:'#b07970', wave:'#e6aa76', light:'#ffe29b', house:'#edb784', roof:'#69495c', window:'#ffdfa0', earth:'#a77b6c'}),
  night: palette({sky:'#112c45', horizon:'#38657b', glow:'#e6e9bf', cloud:'#567b86', cloudShade:'#35566e', far:'#376278', mountain:'#2d526d', mountainShade:'#1e3d59', mountainLight:'#436f83', snow:'#779a9e', forest:'#153c50', tree:'#103246', dark:'#0c293b', lake:'#234c64', wave:'#537d8d', light:'#bdd2b3', house:'#749498', roof:'#1a3b50', window:'#efd58f', earth:'#355e6c'}),
  rain: palette({sky:'#3e6673', horizon:'#9ab0ab', glow:'#c7cdbc', cloud:'#8da5a2', cloudShade:'#607f89', far:'#6d9294', mountain:'#577e87', mountainShade:'#355c6c', mountainLight:'#829f9f', snow:'#b4bdb0', forest:'#315966', tree:'#234653', dark:'#173746', lake:'#49717b', wave:'#83a3a2', light:'#b7c8b7', house:'#b3c0ac', roof:'#345461', window:'#e7d59b', earth:'#6a8583'})
};

function seeded(seed) {
  let state = seed >>> 0;
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
}
function surface() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
  return [c, x];
}
function polygon(c, points, color) {
  c.fillStyle = color; c.beginPath();
  points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.closePath(); c.fill();
}
function pixelCircle(c, x, y, r, color) {
  c.fillStyle = color;
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.floor(Math.sqrt(r * r - dy * dy));
    c.fillRect(Math.round(x) - dx, Math.round(y) + dy, dx * 2 + 1, 1);
  }
}
function rect(c, x, y, w, h, color) {
  c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function tree(c, x, bottom, height, color, accent) {
  const top = bottom - height;
  rect(c, x, top, 1, height, color);
  for (let k = 0; k < height - 3; k += 3) {
    const half = Math.max(1, Math.floor(k * .23));
    rect(c, x - half, top + k + 1, half * 2 + 1, 2, color);
    rect(c, x - half - 1, top + k + 3, half * 2 + 3, 1, color);
    if (accent && k > 8 && k % 9 === 0) rect(c, x - half, top + k + 1, Math.max(1, half - 1), 1, accent);
  }
  rect(c, x, bottom - 6, 2, 8, color);
}
function cloud(c, x, y, scale, p, opacity = 1) {
  c.save(); c.globalAlpha = opacity;
  const shapes = [[0,5,13],[15,0,16],[32,5,11],[43,9,10]];
  shapes.forEach(([dx,dy,r]) => pixelCircle(c, x + dx * scale, y + dy * scale, Math.round(r * scale), rgb(p.cloud)));
  rect(c, x - 11 * scale, y + 9 * scale, 63 * scale, 8 * scale, rgb(p.cloud));
  rect(c, x - 7 * scale, y + 15 * scale, 56 * scale, 2 * scale, rgb(p.cloudShade));
  rect(c, x + 7 * scale, y + 12 * scale, 15 * scale, scale, rgb(p.cloudShade));
  rect(c, x + 32 * scale, y + 9 * scale, 10 * scale, scale, rgb(p.cloudShade));
  c.restore();
}

export class PixelScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', {alpha:false});
    canvas.width = W; canvas.height = H;
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.lineWidth = 1;
    this.weather = {hour:12, code:0, sunrise:7, sunset:17, cloudCover:15, windSpeed:8};
    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.paused = false;
    this.reduced = this.motionQuery.matches;
    this.frame = 0;
    this.time = 0;
    this.last = 0;
    this.dead = false;
    this.p = PALETTES.day;
    [this.terrain, this.tc] = surface();
    [this.foreground, this.fc] = surface();
    [this.sky, this.sc] = surface();
    [this.previousFrame, this.pc] = surface();
    this.transitionStart = 0;
    this.hasRendered = false;
    const random = seeded(832541);
    this.stars = Array.from({length:110}, () => ({x:random()*W, y:random()*130, a:random(), r:random()}));
    this.waterLines = Array.from({length:420}, () => ({x:random()*W, y:WATER+3+random()*(H-WATER-3), l:1+random()*11, a:random(), s:random()*TAU}));
    this.drops = Array.from({length:115}, () => ({x:random()*W, y:random()*H, a:.4+random()*.6, s:random(), l:3+random()*6}));
    this.ripples = Array.from({length:28}, () => ({x:12+random()*(W-24), y:WATER+7+random()*75, t:random()*TAU}));
    this.onVisibility = () => { if (!document.hidden) {this.last = 0; this.schedule();} };
    this.onMotion = () => {this.reduced = this.motionQuery.matches || !!this.weather.reducedMotion; this.render(); this.schedule();};
    document.addEventListener('visibilitychange', this.onVisibility);
    this.motionQuery.addEventListener?.('change', this.onMotion);
    this.setWeather(this.weather);
  }

  setWeather(next = {}) {
    if (this.hasRendered && !this.reduced && !this.paused && !next.reducedMotion) {
      this.pc.drawImage(this.canvas, 0, 0);
      this.transitionStart = performance.now();
    } else this.transitionStart = 0;
    this.weather = {...this.weather, ...next};
    this.reduced = this.motionQuery.matches || !!this.weather.reducedMotion;
    const w = this.weather;
    const hour = Number.isFinite(w.hour) ? clamp(w.hour, 0, 24) : 12;
    const sunrise = Number.isFinite(w.sunrise) ? w.sunrise : null;
    const sunset = Number.isFinite(w.sunset) ? w.sunset : null;
    const hasSolarEvents = sunrise !== null && sunset !== null && sunrise >= 0 && sunset <= 24 && sunrise < sunset;
    const dayFlag = w.isDay === 1 || w.isDay === true ? true : w.isDay === 0 || w.isDay === false ? false : null;
    const solarDay = hasSolarEvents ? hour >= sunrise && hour < sunset : null;
    // A provider's day/night flag is authoritative, also during polar day/night.
    // Missing or contradictory solar events must never silently become 00:00.
    const useSolarCycle = hasSolarEvents && (dayFlag === null || dayFlag === solarDay);
    this.night = dayFlag !== null ? !dayFlag : hasSolarEvents ? !solarDay : hour < 7 || hour >= 17;
    this.unknownWeather = !Number.isFinite(w.code) || ![0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,97,99].includes(w.code);
    const code = this.unknownWeather ? 3 : w.code;
    this.rain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
    this.snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
    this.fog = code === 45 || code === 48;
    this.thunder = code >= 95;
    this.cloudCoverage = this.unknownWeather ? .8 : Number.isFinite(w.cloudCover) ? clamp(w.cloudCover / 100) : code === 3 ? 1 : code === 2 ? .6 : code === 1 ? .25 : this.rain || this.snow || this.fog ? .9 : .08;
    const skyTransmission = Math.pow(1 - this.cloudCoverage, 1.8);
    this.celestialVisibility = this.unknownWeather ? 0 : skyTransmission * (this.rain ? .12 : this.snow ? .2 : this.fog ? .25 : 1);
    // The local sunrise and sunset control the changing light, including twilight.
    let p;
    if (!useSolarCycle) p = this.night ? PALETTES.night : PALETTES.day;
    else if (hour < sunrise - 1 || hour > sunset + 1) p = PALETTES.night;
    else if (hour < sunrise) p = blend(PALETTES.night, PALETTES.dawn, clamp(hour - sunrise + 1));
    else if (hour < sunrise + 1.8) p = blend(PALETTES.dawn, PALETTES.day, clamp((hour-sunrise)/1.8));
    else if (hour < sunset - 1.7) p = PALETTES.day;
    else if (hour < sunset) p = blend(PALETTES.day, PALETTES.sunset, clamp((hour-sunset+1.7)/1.7));
    else p = blend(PALETTES.sunset, PALETTES.night, clamp(hour-sunset));
    const wet = this.rain ? .82 : this.snow ? .66 : this.fog ? .62 : code === 3 ? .45 : 0;
    if (wet) p = blend(p, this.night ? blend(PALETTES.rain, PALETTES.night, .8) : PALETTES.rain, wet);
    if (this.thunder) p = blend(p, PALETTES.night, .28);
    this.p = p;
    // With no usable solar events this remains an illustrative daytime position,
    // without fabricating a dawn or sunset.
    this.sunProgress = useSolarCycle ? clamp((hour-sunrise)/Math.max(1,sunset-sunrise)) : .5;
    this.sunX = 53 + this.sunProgress * 264;
    this.sunY = 143 - Math.sin(Math.PI * this.sunProgress) * 65;
    this.nightAmount = useSolarCycle ? hour < sunrise ? clamp((sunrise-hour)/1.1) : clamp((hour-sunset)/1.1) : this.night ? 1 : 0;
    this.buildSky(); this.buildTerrain(); this.buildForeground();
    this.render(); this.schedule();
  }

  buildSky() {
    const c = this.sc, p = this.p;
    c.clearRect(0,0,W,H);
    for (let y=0;y<WATER;y++) {
      const t = Math.pow(y/WATER,.85);
      rect(c,0,y,W,1,rgb(mix(p.sky,p.horizon,Math.floor(t*24)/24)));
    }
    const r = seeded(938);
    for (let i=0;i<3200;i++) {
      const x = Math.floor(r()*W), y = Math.floor(r()*WATER);
      if (y < 32 && r() > .15) continue;
      const t = y/WATER;
      c.globalAlpha = .1 + r()*.13;
      rect(c,x,y,1,1,rgb(mix(p.sky,p.horizon,clamp(t+(r()-.5)*.24))));
    }
    c.globalAlpha = 1;
  }

  buildTerrain() {
    const c = this.tc, p = this.p;
    c.clearRect(0,0,W,H);
    // Broken distant ridges avoid the flat geometry of vector mountain icons.
    polygon(c,[[0,133],[22,119],[34,121],[48,109],[58,115],[71,101],[86,111],[101,96],[118,108],[128,113],[145,97],[165,116],[188,111],[205,122],[224,116],[242,125],[260,114],[273,119],[294,99],[312,111],[328,108],[351,127],[370,119],[384,125],[384,164],[0,164]],rgb(p.far));
    const main = [[57,158],[69,145],[76,143],[82,132],[89,128],[93,117],[100,113],[105,106],[111,102],[116,92],[121,87],[126,78],[130,80],[134,69],[138,76],[141,77],[144,85],[148,89],[151,96],[156,98],[162,108],[165,109],[168,117],[173,122],[178,126],[187,140],[194,145],[203,158]];
    polygon(c,main,rgb(p.mountain));
    polygon(c,[[134,69],[141,77],[144,85],[151,96],[156,98],[162,108],[168,117],[178,126],[194,145],[203,158],[133,158],[127,145],[132,132],[127,121],[135,108],[131,99],[138,90]],rgb(p.mountainShade));
    polygon(c,[[134,69],[129,82],[126,82],[123,92],[116,96],[111,109],[106,113],[101,125],[109,119],[113,118],[117,107],[121,106],[126,97],[126,103],[131,97],[133,90],[139,94],[142,103],[145,103],[146,110],[151,113],[149,102],[144,90],[141,85]],rgb(p.snow));
    polygon(c,[[115,108],[110,119],[105,121],[102,132],[96,136],[98,138],[108,132],[113,126],[119,122],[124,110],[122,109]],rgb(p.mountainLight));
    polygon(c,[[132,109],[128,120],[131,127],[126,139],[129,143],[137,137],[137,126],[141,119]],rgb(p.mountainLight));
    polygon(c,[[184,157],[192,145],[202,135],[209,130],[213,121],[220,118],[226,108],[232,118],[236,122],[241,134],[250,141],[267,159]],rgb(p.mountain));
    polygon(c,[[226,108],[232,118],[236,122],[241,134],[250,141],[267,159],[226,159],[221,144],[227,137],[224,127],[229,122]],rgb(p.mountainShade));
    polygon(c,[[226,108],[220,118],[215,124],[219,126],[223,123],[225,128],[228,125],[232,129],[230,117]],rgb(p.mountainLight));
    // Fixed grain, scree and snow pixels clipped to the main ridge.
    c.save(); c.beginPath(); main.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y)); c.closePath(); c.clip();
    const r = seeded(4269);
    for (let i=0;i<1250;i++) {
      const x=60+r()*145, y=75+r()*87;
      c.globalAlpha = .24+r()*.24;
      rect(c,x,y,1,r()>.8?2:1,rgb(r()>.58?p.mountainLight:p.mountainShade));
    }
    c.restore();
    // A forest along the far bank, increasingly distinct toward the foreground.
    const forest = seeded(66);
    for(let x=-3;x<W+4;x+=3+Math.floor(forest()*4)) {
      const h=7+forest()*16;
      tree(c,x,157,h,rgb(p.forest));
    }
    rect(c,0,156,W,3,rgb(p.tree));
    rect(c,0,159,W,1,rgb(p.earth));
    for(let x=0;x<W;x+=9) rect(c,x,158,3+(x%7),1,rgb(p.wave));
    // House with a visible gable, tiled roof, chimney, warm windows and a jetty.
    const hx=272, hy=137;
    rect(c,hx+2,hy+1,50,18,rgb(p.house));
    polygon(c,[[hx-2,hy+3],[hx+10,hy-12],[hx+24,hy+3]],rgb(p.house));
    polygon(c,[[hx+10,hy-13],[hx+48,hy-13],[hx+61,hy+2],[hx+23,hy+2]],rgb(p.roof));
    rect(c,hx+43,hy-20,4,10,rgb(p.roof));
    rect(c,hx+42,hy-21,6,2,rgb(p.dark));
    polygon(c,[[hx-4,hy+3],[hx+9,hy-14],[hx+12,hy-14],[hx+26,hy+3],[hx+23,hy+3],[hx+10,hy-10],[hx-1,hy+3]],rgb(p.roof));
    for(let y=hy-10;y<hy;y+=3) {
      const indent=(y-(hy-13))*.8;
      rect(c,hx+13+indent,y,35,1,rgb(p.mountainLight));
      for(let x=hx+17+indent;x<hx+47+indent;x+=7) rect(c,x,y-2,1,2,rgb(p.forest));
    }
    rect(c,hx+3,hy+14,52,2,rgb(p.earth));
    rect(c,hx+7,hy+7,5,11,rgb(p.roof));
    rect(c,hx+9,hy-5,3,4,rgb(p.window));
    [[19,6],[31,6],[43,6]].forEach(([x,y])=>{
      rect(c,hx+x-1,hy+y-1,7,8,rgb(p.roof));
      rect(c,hx+x,hy+y,5,6,rgb(p.window));
      rect(c,hx+x+2,hy+y,1,6,rgb(p.roof));
      rect(c,hx+x,hy+y+3,5,1,rgb(p.roof));
    });
    rect(c,hx-6,hy+18,75,3,rgb(p.earth));
    rect(c,hx-10,hy+21,88,2,rgb(p.dark));
    [hx-7,hx+18,hx+49,hx+75].forEach(x=>rect(c,x,hy+23,2,6,rgb(p.dark)));
    for(let x=hx-8;x<hx+76;x+=9) rect(c,x,hy+20,1,2,rgb(p.house));
    // Framing firs at the right and a small cluster on the left.
    [[335,158,34],[348,158,48],[360,158,65],[374,158,52],[382,159,70],[34,157,27],[45,157,21],[14,158,37],[5,158,29]].forEach(([x,y,h])=>tree(c,x,y,h,rgb(p.tree),rgb(p.forest)));
    if(this.snow) {
      rect(c,hx+15,hy-13,33,1,rgb(p.snow));
      rect(c,hx-6,hy+18,72,1,rgb(p.snow));
      [[348,114],[360,98],[374,109]].forEach(([x,y])=>rect(c,x-2,y,4,1,rgb(p.snow)));
    }
  }

  buildForeground() {
    const c=this.fc,p=this.p,r=seeded(304);
    c.clearRect(0,0,W,H);
    polygon(c,[[0,212],[13,219],[25,222],[35,231],[51,232],[62,239],[79,242],[100,247],[128,248],[145,252],[0,252]],rgb(p.dark));
    polygon(c,[[275,252],[292,247],[311,244],[330,237],[349,235],[365,226],[375,220],[384,217],[384,252]],rgb(p.dark));
    for(let i=0;i<250;i++) {
      const side=r()>.5;
      const x=side?W-r()*105:r()*110;
      const base=216+Math.min(x,W-x)*.31+r()*9;
      const h=2+r()*13;
      rect(c,x,base-h,1,h+3,rgb(r()>.15?p.dark:p.tree));
      if(r()>.6) rect(c,x+(side?-1:1),base-h-2,1,3,rgb(p.dark));
    }
    [[11,229,36],[23,231,29],[30,235,48],[44,239,24],[365,232,34],[375,230,41],[353,241,25]].forEach(([x,y,h],i)=>{
      rect(c,x,y-h,1,h,rgb(p.dark));
      rect(c,x-1,y-h-5,3,9,rgb(p.dark));
      for(let j=0;j<9;j++) rect(c,x+(i%2?j:-j),y-6-j*2,1,3,rgb(p.dark));
    });
    for(let x=0;x<W;x+=2) {
      const h=1+Math.floor(r()*4);
      rect(c,x,H-h,2,h,rgb(p.dark));
    }
  }

  drawSky(c,t) {
    const p=this.p;
    c.drawImage(this.sky,0,0);
    if(this.nightAmount>.14 && this.celestialVisibility>.02) {
      for(const s of this.stars) {
        c.globalAlpha=this.nightAmount*this.celestialVisibility*(.28+s.a*.5+Math.sin(t*.8+s.x)*.14);
        rect(c,s.x,s.y,1,1,rgb(p.light));
        if(s.r>.965) {rect(c,s.x-1,s.y,3,1,rgb(p.light));rect(c,s.x,s.y-1,1,3,rgb(p.light));}
      }
      c.globalAlpha=1;
    }
    if(this.night) {
      if(this.nightAmount>.1 && this.celestialVisibility>.01) {
        const mx=86+Math.sin(this.weather.hour/24*TAU)*10,my=80;
        c.globalAlpha=this.celestialVisibility;
        pixelCircle(c,mx,my,15,rgb(p.glow));
        [[-5,-4,3],[6,0,4],[-3,7,2],[5,-7,2]].forEach(([x,y,r])=>pixelCircle(c,mx+x,my+y,r,rgb(mix(p.glow,p.sky,.28))));
        c.globalAlpha=1;
      }
    } else {
      c.globalAlpha=this.celestialVisibility;
      pixelCircle(c,this.sunX,this.sunY,19,rgb(p.glow));
      c.globalAlpha=1;
    }
    const coverage=this.cloudCoverage;
    const cloudCount=this.rain||this.snow?8:Math.max(2,Math.round(coverage*7));
    const speed=.7+Math.min(50,Number(this.weather.windSpeed)||0)*.05;
    for(let i=0;i<cloudCount;i++) {
      const x=((i*91+22+t*speed)% (W+115))-55;
      const y=76+(i%3)*16+(this.rain?-19:0);
      cloud(c,x,y,.36+(i%3)*.17,p,this.rain?.7:.8);
    }
    if(this.rain||this.fog||this.snow) {
      c.globalAlpha=this.fog?.14:.18;
      for(let i=0;i<4;i++) cloud(c,(i*126+t*.9)%(W+150)-50,46+i%2*13,1.3,p,.65);
      c.globalAlpha=1;
    }
  }

  drawWater(c,t) {
    const p=this.p;
    for(let y=WATER;y<H;y++) rect(c,0,y,W,1,rgb(mix(p.lake,p.dark,clamp((y-WATER)/(H-WATER))*.34)));
    // Mirrored far shore, mountain and cabin, broken into short shimmering bands.
    c.save(); c.beginPath(); c.rect(0,WATER,W,H-WATER); c.clip();
    c.globalAlpha=.32;
    c.translate(0,WATER*2+1);c.scale(1,-1);
    c.drawImage(this.terrain,0,0);
    c.restore();
    const sx=this.night?86+Math.sin(this.weather.hour/24*TAU)*10:this.sunX;
    const reflectionStrength=(this.night?.65:.85)*this.celestialVisibility;
    const rr=seeded(334);
    for(let y=WATER+3;y<243;y+=2) {
      const distance=y-WATER;
      const width=6+distance*.36;
      const wobble=Math.sin(y*.8+t*1.25)*4+Math.sin(y*.32-t*.7)*3;
      const x=sx+wobble-width*.5;
      c.globalAlpha=reflectionStrength*(.35+rr()*.55)*(1-distance/125);
      rect(c,x,y,width*(.4+rr()*.8),1,rgb(p.light));
      if(y%4===0) rect(c,x-width*.5,y+1,width*.28,1,rgb(p.wave));
    }
    for(const l of this.waterLines) {
      const drift=Math.sin(t*.7+l.s)*2.5;
      c.globalAlpha=.18+l.a*.38;
      rect(c,l.x+drift,l.y,l.l*(.7+Math.sin(t*.6+l.s)*.3),1,rgb(l.a>.72?p.light:p.wave));
    }
    c.globalAlpha=1;
    // A little moored rowing boat; a one-pixel bob is enough to bring it to life.
    const bx=145+Math.sin(t*.22)*2,by=183+Math.round(Math.sin(t*.9)*.7);
    rect(c,bx-11,by+5,23,1,rgb(p.mountainShade));
    polygon(c,[[bx-12,by],[bx+13,by],[bx+9,by+4],[bx-7,by+4]],rgb(p.roof));
    rect(c,bx-12,by,25,1,rgb(p.house));
    rect(c,bx-6,by+1,15,1,rgb(p.earth));
    rect(c,bx-1,by-1,1,3,rgb(p.tree));
    rect(c,bx+4,by-2,10,1,rgb(p.house));
    if(this.rain) {
      for(const r of this.ripples) {
        const phase=(t*1.2+r.t)%1;
        const width=2+phase*7;
        c.globalAlpha=(1-phase)*.55;
        rect(c,r.x-width,r.y,width*2,1,rgb(p.light));
        rect(c,r.x-width-1,r.y-1,1,1,rgb(p.wave));
        rect(c,r.x+width,r.y-1,1,1,rgb(p.wave));
      }
      c.globalAlpha=1;
    }
  }

  drawAtmosphere(c,t) {
    const p=this.p;
    if(this.fog) {
      c.globalAlpha=.14;
      for(let i=0;i<8;i++) {
        const y=119+i*10;
        rect(c,Math.sin(t*.18+i)*20-20,y,W+40,4+(i%3)*2,rgb(p.cloud));
      }
      c.globalAlpha=1;
    }
    if(this.rain) {
      const count=this.thunder?110:this.weather.code>=63?85:55;
      for(let i=0;i<count;i++) {
        const d=this.drops[i];
        const x=(d.x-t*(31+d.s*13))%W;
        const y=(d.y+t*(92+d.s*70))%H;
        c.globalAlpha=d.a*.58;
        for(let k=0;k<d.l;k++) rect(c,(x+W)%W-k*.28,y+k,1,1,rgb(p.light));
      }
      c.globalAlpha=1;
    }
    if(this.snow) {
      this.drops.slice(0,66).forEach(d=>{
        const y=(d.y+t*(10+d.s*14))%H;
        const x=(d.x+Math.sin(t*.6+d.y)*7+t*3)%W;
        c.globalAlpha=.5+d.s*.4;
        rect(c,x,y,d.s>.8?2:1,d.s>.8?2:1,rgb(p.snow));
      });
      c.globalAlpha=1;
    }
    if(!this.rain&&!this.snow&&!this.night) {
      c.globalAlpha=.8;
      for(let i=0;i<3;i++) {
        const x=(t*2.7+184+i*10)%(W+70)-25;
        const y=85+Math.sin(t*.3+i)*3+i*5;
        const flap=Math.sin(t*3+i)>.2?-1:0;
        rect(c,x,y,1,1,rgb(p.tree));rect(c,x-2,y+flap-1,2,1,rgb(p.tree));rect(c,x+1,y+flap-1,2,1,rgb(p.tree));
      }
      c.globalAlpha=1;
    }
  }

  render() {
    if(this.dead)return;
    const c=this.ctx,t=this.time;
    c.globalAlpha=1;
    this.drawSky(c,t);
    this.drawWater(c,t);
    c.drawImage(this.terrain,0,0);
    this.drawAtmosphere(c,t);
    c.drawImage(this.foreground,0,0);
    if(this.transitionStart && !this.reduced && !this.paused) {
      const progress=clamp((performance.now()-this.transitionStart)/280);
      if(progress<1) {
        c.globalAlpha=1-progress;
        c.drawImage(this.previousFrame,0,0);
        c.globalAlpha=1;
      } else this.transitionStart=0;
    }
    this.hasRendered=true;
  }

  schedule() {
    if(this.frame||this.dead||this.paused||this.reduced||document.hidden)return;
    this.frame=requestAnimationFrame(now=>{
      this.frame=0;
      if(this.dead||this.paused||this.reduced||document.hidden)return;
      if(!this.last)this.last=now;
      const elapsed=now-this.last;
      if(elapsed>=1000/18) {
        this.time+=Math.min(elapsed,120)/1000;
        this.last=now;
        this.render();
      }
      this.schedule();
    });
  }

  setPaused(paused) {
    this.paused=!!paused;
    if(this.paused&&this.frame){cancelAnimationFrame(this.frame);this.frame=0;}
    if(this.paused){this.transitionStart=0;this.render();}
    if(!this.paused){this.last=0;this.schedule();}
  }

  destroy() {
    this.dead=true;
    cancelAnimationFrame(this.frame);
    document.removeEventListener('visibilitychange',this.onVisibility);
    this.motionQuery.removeEventListener?.('change',this.onMotion);
  }
}
