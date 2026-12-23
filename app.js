import { PixelScene } from './scene.js';
import { DEFAULT_PLACE, searchPlaces, fetchWeather, weatherInfo, localParts, hoursForDay } from './weather.js';

const $ = id => document.getElementById(id);
const STORE = 'cielo:place:v1', RECENTS = 'cielo:recents:v1';
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const scene = new PixelScene($('scene'));
const state = { place: readPlace(), data: null, hours: [], dayOffset: 0, dayIndex: 0, index: 0, nowMode: true, playing: null, paused: reduce.matches, loading: false, result: null };
let weatherController, searchController, searchTimer, loadVersion = 0, searchVersion = 0, geoVersion = 0, announcementTimer;

function safeRead(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function safeWrite(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private browsing may disable storage. */ } }
function validPlace(place) { return place && typeof place.name === 'string' && place.name.length > 0 && place.name.length < 200 && Number.isFinite(place.latitude) && Math.abs(place.latitude) <= 90 && Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180; }
function readPlace() { const place = safeRead(STORE, DEFAULT_PLACE); return validPlace(place) ? place : DEFAULT_PLACE; }
function number(value, decimals = 0) { return Number.isFinite(value) ? new Intl.NumberFormat('it-IT', { maximumFractionDigits: decimals }).format(value) : '—'; }
function icon(name, extra = '') {
  if (name === 'cloud-sun' || name === 'cloud-moon') return `<svg class="icon ${extra}" viewBox="0 0 24 24" aria-hidden="true">${name==='cloud-moon'?'<path d="M13 3a5 5 0 0 1-7 7 6 6 0 0 0 7 4M13 3a5 5 0 0 0 4 7"/>':'<path d="M14 7a4 4 0 1 0-7 3M10 1v2m8 2-2 2M2 7h2M4 2l2 2"/>'}<path d="M6 20a4 4 0 0 1-.7-8A6 6 0 0 1 17 12a4 4 0 1 1 1 8Z"/></svg>`;
  const allowed = ['sun','moon','cloud','rain','snow','storm','fog','pin','play','pause','drop','info'];
  name = name === 'drizzle' ? 'rain' : allowed.includes(name) ? name : 'info';
  return `<svg class="icon ${extra}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}
const digits = {
  '0':['01110','11011','11011','11011','11011','11011','01110'],
  '1':['00100','01100','00100','00100','00100','00100','01110'],
  '2':['01110','11011','00011','00110','01100','11000','11111'],
  '3':['11110','00011','00011','01110','00011','00011','11110'],
  '4':['00011','00111','01111','11011','11111','00011','00011'],
  '5':['11111','11000','11000','11110','00011','11011','01110'],
  '6':['01110','11000','11000','11110','11011','11011','01110'],
  '7':['11111','00011','00010','00110','00100','01100','01100'],
  '8':['01110','11011','11011','01110','11011','11011','01110'],
  '9':['01110','11011','11011','01111','00011','00011','01110'],
  '-':['00000','00000','00000','11111','00000','00000','00000'],
  '—':['00000','00000','00000','11111','00000','00000','00000'],
  '°':['111','101','111','000','000','000','000']
};
function pixelTemperature(temp) {
  let x = 0, blocks = '';
  const str = (Number.isFinite(temp) ? String(Math.round(temp)) : '—') + '°';
  for (const c of str) { const g = digits[c]; for (let y=0;y<g.length;y++) for(let k=0;k<g[y].length;k++) if(g[y][k]==='1') blocks += `<rect x="${x+k}" y="${y}" width="1" height="1"/>`; x += g[0].length + 1; }
  return `<svg viewBox="0 0 ${x-1} 7" xmlns="http://www.w3.org/2000/svg" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">${blocks}</svg>`;
}
function dateLabel(seconds, options = {}) { return new Intl.DateTimeFormat('it-IT', { timeZone: state.data?.timezone || 'Europe/Rome', ...options }).format(new Date(seconds*1000)); }
function parts(seconds) { return localParts(seconds, state.data?.timezone || 'Europe/Rome'); }
function solarHour(value) { if (!Number.isFinite(value)) return null; const p = parts(value); return p.hour + p.minute/60; }
function solarEvents() {
  const d=state.dayIndex, daily=state.data.daily, rise=daily.sunrise?.[d], set=daily.sunset?.[d];
  const valid=Number.isFinite(rise)&&Number.isFinite(set)&&rise<set;
  return valid?{rise,set,sunrise:solarHour(rise),sunset:solarHour(set)}:{rise:null,set:null,sunrise:null,sunset:null};
}
function canUseCurrent() {
  const c=state.data?.current, now=Date.now()/1000;
  return state.dayOffset===0 && !state.result?.stale && Number.isFinite(c?.time)
    && parts(c.time).date===parts(now).date && c.time<=now+300 && now-c.time<=1800;
}
function selectionIsDay(h) {
  if(h.is_day===1)return true;if(h.is_day===0)return false;
  const solar=solarEvents();
  return solar.rise!==null ? h.time>=solar.rise&&h.time<solar.set : undefined;
}
function compass(degrees) { return Number.isFinite(degrees) ? ['N','NE','E','SE','S','SO','O','NO'][Math.round(degrees/45)%8] : ''; }
function showNotice(message = '') { $('notice').textContent = message; $('notice').hidden = !message; }
function remember(place) {
  safeWrite(STORE, place);
  const old = safeRead(RECENTS, []);
  const recent = (Array.isArray(old) ? old : []).filter(validPlace).filter(p => Math.abs(p.latitude-place.latitude)>.005 || Math.abs(p.longitude-place.longitude)>.005);
  safeWrite(RECENTS, [place,...recent].slice(0,5));
}

async function loadWeather(place = state.place, { force = false } = {}) {
  const version = ++loadVersion;
  weatherController?.abort(); weatherController = new AbortController();
  stopPlayback(); state.loading = true;
  $('refresh-button').classList.add('spinning'); $('refresh-button').disabled = true;
  $('weather-card').setAttribute('aria-busy','true');
  showNotice();
  const samePlace = state.data && place.latitude === state.place.latitude && place.longitude === state.place.longitude;
  if (!samePlace) {
    $('loading-label').textContent = `Cerco il cielo di ${place.name}`;
    $('loading-overlay').hidden = false; $('loading-overlay').classList.remove('error');
    $('loading-overlay').querySelector('.retry-button')?.remove();
  }
  try {
    const result = await fetchWeather(place, { signal: weatherController.signal, force });
    if (version !== loadVersion) return;
    state.place = place; state.data = result.data; state.result = result;
    state.dayOffset = 0; state.nowMode = true;
    remember(place);
    $('header-place').textContent = place.name; $('scene-place').textContent = place.name;
    document.title = `Cielo di Biagio Raucci · ${place.name}`;
    $('loading-overlay').hidden = true;
    if (result.stale) showNotice('Connessione non disponibile: stai vedendo le ultime previsioni salvate. L’orario dell’aggiornamento è indicato sotto i dettagli.');
    renderDay();
  } catch (error) {
    if (error.name === 'AbortError' || version !== loadVersion) return;
    if (state.data) {
      state.result={...state.result,stale:true};
      showNotice(`Non riesco ad aggiornare ${place.name}. Restano visibili le ultime previsioni di ${state.place.name}; puoi riprovare con il pulsante di aggiornamento.`);
      $('loading-overlay').hidden = true;
      if(state.nowMode)state.index=nearestIndex(Date.now()/1000);
      renderSelection();
      $('update-status').textContent = `Ultimo recupero riuscito: ${dateLabel(state.result.fetchedAt/1000,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})} · aggiornamento non riuscito`;
    } else {
      $('loading-overlay').classList.add('error'); $('loading-label').textContent = 'Il meteo non è raggiungibile. Controlla la connessione e riprova.';
      if (!$('loading-overlay').querySelector('.retry-button')) {
        const retry = document.createElement('button'); retry.className = 'retry-button'; retry.textContent = 'Riprova'; retry.addEventListener('click',()=>loadWeather(place,{force:true})); $('loading-overlay').append(retry);
      }
      $('condition').textContent = 'Previsioni non disponibili';
      $('details-title').textContent = 'Aspettiamo il cielo.';
      $('day-description').textContent = 'Non è stato possibile recuperare i dati. Puoi riprovare o scegliere un’altra località.';
      $('update-status').textContent = 'Nessun dato meteo disponibile';
    }
  } finally {
    if (version === loadVersion) {
      state.loading = false; $('refresh-button').classList.remove('spinning'); $('refresh-button').disabled = false; $('weather-card').setAttribute('aria-busy','false');
    }
  }
}

function getTodayIndex() {
  const today = parts(Date.now()/1000).date;
  const i = state.data.daily.time.findIndex(t=>parts(t).date===today);
  return i;
}
function renderDay() {
  if (!state.data) return;
  const todayIndex = getTodayIndex();
  if (todayIndex < 0) { showNotice('La giornata è cambiata. Aggiorna per caricare le previsioni di oggi.'); return; }
  const hasTomorrow = Boolean(state.data.daily.time[todayIndex+1]);
  if (!hasTomorrow) state.dayOffset = 0;
  state.dayIndex = todayIndex + state.dayOffset;
  state.hours = hoursForDay(state.data, state.dayIndex);
  if (!state.hours.length) { showNotice('Le previsioni orarie per questa giornata non sono disponibili. Riprova ad aggiornare.'); return; }
  $('day-tomorrow').disabled = !hasTomorrow;
  $('day-today').classList.toggle('active',state.dayOffset===0); $('day-today').setAttribute('aria-pressed',String(state.dayOffset===0));
  $('day-tomorrow').classList.toggle('active',state.dayOffset===1); $('day-tomorrow').setAttribute('aria-pressed',String(state.dayOffset===1));
  const daily = state.data.daily, d = state.dayIndex, dayTime = daily.time[d];
  $('today-date').textContent = dateLabel(dayTime,{weekday:'long',day:'numeric',month:'long'}).toLocaleUpperCase('it-IT');
  $('scene-date').textContent = dateLabel(dayTime,{weekday:'short',day:'numeric',month:'long'});
  $('details-kicker').textContent = state.dayOffset ? 'IL TEMPO DI DOMANI' : 'IL TEMPO DI OGGI';
  $('daily-min').innerHTML = `${number(daily.temperature_2m_min?.[d])}<small>°</small>`;
  $('daily-max').innerHTML = `${number(daily.temperature_2m_max?.[d])}<small>°</small>`;
  const dailyWeather = weatherInfo(daily.weather_code?.[d],true);
  const titles = {clear:'Una giornata di luce.',partly:'Un cielo in movimento.',cloudy:'Nuvole all’orizzonte.',fog:'La luce nella foschia.',drizzle:'Pioggia a piccoli passi.',rain:'La pioggia fa da sfondo.',snow:'Una giornata in bianco.',storm:'Il cielo si fa intenso.',unknown:'Uno sguardo alla giornata.'};
  $('details-title').textContent = titles[dailyWeather.kind] || titles.unknown;
  $('daily-icon').innerHTML = icon(dailyWeather.icon);
  const prob = daily.precipitation_probability_max?.[d], sum = daily.precipitation_sum?.[d];
  $('day-description').textContent = Number.isFinite(prob) ? `${prob <= 10 ? 'Precipitazioni poco probabili' : 'Possibilità di precipitazioni'}: ${prob===0?'0%':`fino al ${number(prob)}%`}.${Number.isFinite(sum) ? ` Totale previsto ${number(sum,1)} mm.` : ''}` : dailyWeather.label + '. Scorri le ore per seguire l’evoluzione.';
  const solar=solarEvents();
  $('sunrise-time').textContent = solar.rise!==null ? parts(solar.rise).time : '—';
  $('sunset-time').textContent = solar.set!==null ? parts(solar.set).time : '—';
  $('sunrise-time').title=solar.rise===null?'Nessun evento solare disponibile per questa giornata':'';
  $('sunset-time').title=solar.set===null?'Nessun evento solare disponibile per questa giornata':'';
  const timezone = state.data.timezone;
  $('hourly-note').textContent = `Ore locali · ${timezone.replaceAll('_',' ')}`;
  $('hour-slider').max = String(state.hours.length-1); $('hour-slider').disabled = false;
  $('timeline-track').style.setProperty('--steps',String(state.hours.length));
  $('now-button').disabled = false; $('play-button').disabled = false;
  const temperatures = state.hours.map(h=>h.temperature_2m).filter(Number.isFinite);
  const min = temperatures.length ? Math.min(...temperatures) : 0, max = temperatures.length ? Math.max(...temperatures) : 0;
  const span = Math.max(4,max-min);
  $('hour-bars').replaceChildren(); $('hourly-list').replaceChildren();
  state.hours.forEach((h,index)=> {
    const bar = document.createElement('span'); bar.className = 'bar';
    bar.style.height = Number.isFinite(h.temperature_2m) ? `${13+((h.temperature_2m-min)/span)*43}px` : '4px';
    if (!Number.isFinite(h.temperature_2m)) bar.style.opacity='.25';
    const w=weatherInfo(h.weather_code,selectionIsDay(h));
    if (['rain','drizzle','storm','snow'].includes(w.kind)) bar.classList.add('rainy');
    $('hour-bars').append(bar);
    const btn = document.createElement('button'); btn.className='hour-tile'; btn.dataset.index=String(index);
    const time=parts(h.time).time;
    btn.innerHTML = `<span class="hour-label">${time}</span>${icon(w.icon)}<strong>${number(h.temperature_2m)}°</strong><span class="prob">${icon('drop')}${number(h.precipitation_probability)}%</span>`;
    btn.setAttribute('aria-label',`${time}, ${w.label}, ${number(h.temperature_2m)} gradi, probabilità precipitazioni ${number(h.precipitation_probability)} per cento`);
    btn.setAttribute('aria-pressed','false');
    btn.addEventListener('click',()=>selectHour(index));
    $('hourly-list').append(btn);
  });
  // Labels are placed at actual timestamps, including 23/25-hour days.
  const labels = document.querySelector('.timeline-labels'); labels.replaceChildren(); labels.style.display='block'; labels.style.position='relative'; labels.style.height='13px';
  state.hours.forEach((h,index)=>{
    const p=parts(h.time);
    if (p.hour%6===0 || index===state.hours.length-1) {
      const el=document.createElement('span'); el.textContent=String(p.hour).padStart(2,'0');el.style.position='absolute';el.style.left=`${(index+.5)/state.hours.length*100}%`;el.style.transform='translateX(-50%)';labels.append(el);
    }
  });
  state.index = state.dayOffset === 0 ? nearestIndex(canUseCurrent()?state.data.current.time:Date.now()/1000) : Math.min(12,state.hours.length-1);
  state.nowMode = state.dayOffset === 0;
  renderSelection();
  const list=$('hourly-list'), selected=list.querySelector('.active');
  if(selected)list.scrollLeft=selected.offsetLeft-list.offsetLeft-(list.clientWidth-selected.clientWidth)/2;
  const label = state.result.stale ? 'Dati salvati' : 'Aggiornato';
  $('update-status').textContent = `${label} ${state.result.stale?dateLabel(state.result.fetchedAt/1000,{day:'numeric',month:'short'})+' ':''}alle ${dateLabel(state.result.fetchedAt/1000,{hour:'2-digit',minute:'2-digit'})} · Open-Meteo`;
}
function nearestIndex(time) { let found=0; for(let i=0;i<state.hours.length;i++) if(state.hours[i].time<=time) found=i; return found; }
function selectHour(index, playback = false) {
  if (!state.data || !state.hours.length) return;
  if (!playback) stopPlayback();
  state.index=Math.min(state.hours.length-1,Math.max(0,Number(index)));state.nowMode=false;renderSelection();
}
function currentSelection() {
  const h=state.hours[state.index];
  if (!h) return null;
  return state.nowMode && canUseCurrent() ? {...h,...state.data.current,precipitation_probability:h.precipitation_probability} : h;
}
function renderSelection() {
  const h=currentSelection(); if(!h)return;
  const isDay=selectionIsDay(h), w=weatherInfo(h.weather_code,isDay), p=parts(h.time), usingCurrent=state.nowMode&&canUseCurrent();
  $('condition').textContent=w.label;
  $('temperature').innerHTML=pixelTemperature(h.temperature_2m);
  $('temperature').setAttribute('aria-label',Number.isFinite(h.temperature_2m)?`${number(h.temperature_2m)} gradi Celsius`:'Temperatura non disponibile');
  $('scene-time').textContent=usingCurrent?`ADESSO · ${p.time}`:`${state.dayOffset?'DOMANI':'OGGI'} · ${p.time}`;
  $('hour-slider').value=String(state.index);
  $('hour-slider').setAttribute('aria-valuetext',`${p.time}, ${number(h.temperature_2m)} gradi, ${w.label}`);
  $('hour-marker').style.left=`${(state.index+.5)/state.hours.length*100}%`;
  $('marker-time').textContent=usingCurrent?'Adesso':p.time;
  $('marker-symbol').innerHTML=icon(w.icon);
  $('marker-symbol').className=`marker-symbol ${w.icon==='sun'?'sun':''}`;
  [...$('hour-bars').children].forEach((el,i)=>{el.classList.toggle('past',i<=state.index);el.classList.toggle('selected',i===state.index);});
  [...$('hourly-list').children].forEach((el,i)=>{el.classList.toggle('active',i===state.index);el.setAttribute('aria-pressed',String(i===state.index));});
  $('detail-hour-label').textContent=usingCurrent?'Condizioni attuali':'Previsione oraria';
  $('detail-hour-time').textContent=p.time;
  $('metric-feels').innerHTML=`${number(h.apparent_temperature)}<small>°C</small>`;
  $('metric-rain').innerHTML=`${number(h.precipitation_probability)}<small>%</small>`;
  $('metric-wind').innerHTML=`${number(h.wind_speed_10m)}<small>km/h ${compass(h.wind_direction_10m)}</small>`;
  $('metric-humidity').innerHTML=`${number(h.relative_humidity_2m)}<small>%</small>`;
  const {sunrise,sunset}=solarEvents();
  scene.setWeather({hour:p.hour+p.minute/60,code:h.weather_code,isDay,sunrise,sunset,cloudCover:h.cloud_cover,windSpeed:h.wind_speed_10m,reducedMotion:reduce.matches});
  applyPalette(p.hour+p.minute/60,w.kind,isDay,sunrise,sunset);
  clearTimeout(announcementTimer);
  if (!state.playing) announcementTimer=setTimeout(()=>{$('selection-announcement').textContent=`${state.place.name}, ${p.time}: ${w.label}, ${number(h.temperature_2m)} gradi.`;},350);
}
function applyPalette(hour, kind, isDay, sunrise, sunset) {
  let palette;
  if (['rain','drizzle','storm','snow','fog'].includes(kind)) palette=['#1b303a','#f0eccb','#8aaeb0','#425b64','#e9dfb9'];
  else if (!isDay) palette=['#102634','#f6e5ad','#7199a6','#354f63','#f9e6aa'];
  else if ((sunrise!==null && hour<sunrise+1.25)||(sunset!==null && hour>sunset-1.6)) palette=['#372c3e','#ffe6ab','#d88e79','#885455','#f7c581'];
  else palette=['#173e46','#fff0c1','#77bbb1','#387c83','#ffe5a0'];
  ['--card-base','--card-ink','--bar','--bar-dim','--chart-active'].forEach((key,i)=>$('weather-card').style.setProperty(key,palette[i]));
}
function stopPlayback() { if(state.playing)clearInterval(state.playing); state.playing=null; $('play-button').innerHTML=icon('play');$('play-button').setAttribute('aria-pressed','false');$('play-button').setAttribute('aria-label','Riproduci la giornata'); }
function togglePlayback() {
  if(state.playing){stopPlayback();return;} if(!state.hours.length)return;
  state.nowMode=false;state.index=0;
  $('play-button').innerHTML=icon('pause');$('play-button').setAttribute('aria-pressed','true');$('play-button').setAttribute('aria-label','Ferma la riproduzione');
  state.playing=setInterval(()=>{
    if(state.index>=state.hours.length-1){stopPlayback();return;}
    selectHour(state.index+1,true);
  },1100); renderSelection();
}
function setMotion(paused) { paused=paused||reduce.matches;state.paused=paused;scene.setPaused(paused);const label=reduce.matches?'Animazioni ridotte nelle preferenze del dispositivo':paused?'Riprendi il paesaggio':'Metti in pausa il paesaggio';$('motion-toggle').disabled=reduce.matches;$('motion-toggle').innerHTML=icon(paused?'play':'pause');$('motion-toggle').setAttribute('aria-pressed',String(paused));$('motion-toggle').setAttribute('aria-label',label);$('motion-toggle').title=label; }

function renderPlaces(places) {
  $('search-results').replaceChildren();
  places.forEach(place=>{
    const btn=document.createElement('button'); btn.className='search-result';
    btn.innerHTML=icon('pin');
    const text=document.createElement('span'), name=document.createElement('strong'), sub=document.createElement('small');
    name.textContent=place.name;sub.textContent=[place.admin1,place.country].filter(Boolean).join(', ') || `${place.latitude.toFixed(3)}, ${place.longitude.toFixed(3)}`;
    text.append(name,sub);btn.append(text);
    btn.addEventListener('click',()=>{$('location-dialog').close();loadWeather(place);});
    $('search-results').append(btn);
  });
}
function showRecents() {
  const recents=safeRead(RECENTS,[]);
  const all=[state.place,...(Array.isArray(recents)?recents:[]),DEFAULT_PLACE].filter(validPlace);
  const seen=new Set(), unique=all.filter(p=>{const key=`${p.latitude.toFixed(3)},${p.longitude.toFixed(3)}`;if(seen.has(key))return false;seen.add(key);return true;}).slice(0,5);
  $('search-status').textContent='Le tue località'; renderPlaces(unique);
}
function openSearch() { stopPlayback();$('location-input').value='';showRecents();$('location-dialog').showModal();requestAnimationFrame(()=>$('location-input').focus()); }
async function runSearch() {
  clearTimeout(searchTimer);searchController?.abort();const version=++searchVersion;
  const q=$('location-input').value.trim();
  if(q.length<2){showRecents();if(q.length)$('search-status').textContent='Scrivi almeno due caratteri.';return;}
  searchController=new AbortController();$('search-status').textContent='Cerco la località…';$('search-results').replaceChildren();
  try{
    const results=await searchPlaces(q,{signal:searchController.signal});
    if(version!==searchVersion)return;
    $('search-status').textContent=results.length?`${results.length} ${results.length===1?'località trovata':'località trovate'}`:'Nessuna località trovata. Prova con un comune vicino o aggiungi il paese.';renderPlaces(results);
  }catch(error){if(error.name==='AbortError'||version!==searchVersion)return;$('search-status').textContent='La ricerca non è disponibile. Controlla la connessione e riprova.';}
}
function geolocate() {
  if(!navigator.geolocation){$('search-status').textContent='La posizione non è supportata da questo browser. Cerca una località per nome.';return;}
  const version=++geoVersion;
  $('geolocate').disabled=true;$('search-status').textContent='Attendo la posizione del dispositivo…';
  navigator.geolocation.getCurrentPosition(position=>{
    if(version!==geoVersion||!$('location-dialog').open)return;
    $('geolocate').disabled=false;$('location-dialog').close();
    loadWeather({name:'La mia posizione',latitude:position.coords.latitude,longitude:position.coords.longitude,country:'',admin1:''});
  },error=>{
    if(version!==geoVersion||!$('location-dialog').open)return;
    $('geolocate').disabled=false;$('search-status').textContent=error.code===1?'Il permesso di posizione non è stato concesso. Puoi cercare la località per nome.':'Non riesco a rilevare la posizione. Riprova o cerca una località per nome.';
  },{enableHighAccuracy:false,timeout:12000,maximumAge:300000});
}

$('open-search').addEventListener('click',openSearch);
$('close-search').addEventListener('click',()=>$('location-dialog').close());
$('location-input').addEventListener('input',()=>{clearTimeout(searchTimer);searchController?.abort();searchVersion++;geoVersion++;$('geolocate').disabled=false;$('search-results').replaceChildren();$('search-status').textContent='Cerco la località…';searchTimer=setTimeout(runSearch,350);});
$('search-form').addEventListener('submit',e=>{e.preventDefault();runSearch();});
$('location-input').addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();$('search-results').querySelector('button')?.focus();}});
$('search-results').addEventListener('keydown',e=>{if(!['ArrowDown','ArrowUp'].includes(e.key))return;e.preventDefault();const buttons=[...$('search-results').querySelectorAll('button')], i=buttons.indexOf(document.activeElement);buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();});
$('location-dialog').addEventListener('close',()=>{clearTimeout(searchTimer);searchController?.abort();searchVersion++;geoVersion++;$('geolocate').disabled=false;});
$('geolocate').addEventListener('click',geolocate);
$('hour-slider').addEventListener('input',e=>selectHour(e.target.value));
$('now-button').addEventListener('click',()=>{stopPlayback();state.dayOffset=0;renderDay();});
$('play-button').addEventListener('click',togglePlayback);
$('motion-toggle').addEventListener('click',()=>setMotion(!state.paused));
$('refresh-button').addEventListener('click',()=>loadWeather(state.place,{force:true}));
$('day-today').addEventListener('click',()=>{stopPlayback();state.dayOffset=0;renderDay();});
$('day-tomorrow').addEventListener('click',()=>{stopPlayback();state.dayOffset=1;renderDay();});
$('about-button').addEventListener('click',()=>$('about-dialog').showModal());
$('close-about').addEventListener('click',()=>$('about-dialog').close());
for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
reduce.addEventListener('change',()=>{setMotion(reduce.matches);if(state.data)renderSelection();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPlayback();else refreshIfNeeded();});
window.addEventListener('online',()=>{if(!state.data||state.result?.stale)loadWeather(state.place,{force:true});});
function refreshIfNeeded(){if(state.loading||!state.data)return;if(getTodayIndex()!==state.dayIndex-state.dayOffset||Date.now()-state.result.fetchedAt>15*60*1000)loadWeather(state.place,{force:true});}
setInterval(()=>{if(!document.hidden)refreshIfNeeded();},60000);
window.addEventListener('pagehide',()=>{stopPlayback();scene.setPaused(true);});
window.addEventListener('pageshow',()=>scene.setPaused(state.paused));

$('header-place').textContent=state.place.name;$('scene-place').textContent=state.place.name;
for(let i=0;i<12;i++){const skeleton=document.createElement('span');skeleton.className='hour-tile empty';skeleton.setAttribute('aria-hidden','true');$('hourly-list').append(skeleton);}
setMotion(state.paused);
loadWeather();
