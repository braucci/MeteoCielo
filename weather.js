/**
 * Weather data for Cielo. No API key or dependencies are required.
 * Forecast: https://open-meteo.com/en/docs
 * Places: https://open-meteo.com/en/docs/geocoding-api
 * Data: CC BY 4.0; free endpoints are for non-commercial use.
 */

export const DEFAULT_PLACE = Object.freeze({
  id: 3176560,
  name: 'Frattaminore',
  latitude: 40.9558,
  longitude: 14.27201,
  timezone: 'Europe/Rome',
  admin1: 'Campania',
  country: 'Italia',
  country_code: 'IT',
});

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const SEARCH_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const CACHE_PREFIX = 'cielo-weather:v1:';
const FRESH_MS = 10 * 60 * 1000;
const STALE_MS = 6 * 60 * 60 * 1000;
const TIMEOUT_MS = 15000;
const cache = new Map();
const formatters = new Map();

const CURRENT_FIELDS = [
  'temperature_2m', 'apparent_temperature', 'relative_humidity_2m',
  'is_day', 'weather_code', 'wind_speed_10m', 'wind_direction_10m',
  'cloud_cover',
];
const HOURLY_FIELDS = [...CURRENT_FIELDS, 'precipitation_probability', 'precipitation'];
const DAILY_FIELDS = [
  'weather_code', 'temperature_2m_max', 'temperature_2m_min',
  'sunrise', 'sunset', 'precipitation_probability_max', 'precipitation_sum',
];

function weatherError(message, code, cause) {
  const error = new Error(message);
  error.name = 'WeatherError';
  error.code = code;
  if (cause !== undefined) error.cause = cause;
  return error;
}

function abortError(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error('Richiesta annullata.');
  error.name = 'AbortError';
  return error;
}

function ensureNotAborted(signal) {
  if (signal?.aborted) throw abortError(signal);
}

async function fetchJSON(url, signal) {
  ensureNotAborted(signal);
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      credentials: 'omit',
    });
    ensureNotAborted(signal);
    if (!response.ok) {
      const error = weatherError(
        response.status === 429
          ? 'Il servizio meteo ha ricevuto troppe richieste. Riprova tra poco.'
          : 'Il servizio meteo non è disponibile. Riprova tra poco.',
        'HTTP_ERROR',
      );
      error.status = response.status;
      throw error;
    }
    const data = await response.json();
    ensureNotAborted(signal);
    if (timedOut) throw weatherError('Il servizio meteo non ha risposto in tempo.', 'TIMEOUT');
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.error) {
      throw weatherError('Il servizio meteo ha restituito una risposta non valida.', 'INVALID_RESPONSE');
    }
    return data;
  } catch (error) {
    if (signal?.aborted) throw abortError(signal);
    if (timedOut) throw weatherError('Il servizio meteo non ha risposto in tempo.', 'TIMEOUT', error);
    if (error?.name === 'WeatherError') throw error;
    throw weatherError(
      'Non riesco a raggiungere il servizio meteo. Controlla la connessione e riprova.',
      'NETWORK_ERROR',
      error,
    );
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}

function validCoordinate(value, maximum) {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= maximum;
}

/** Search is deliberately not biased toward any country. */
export async function searchPlaces(query, { signal } = {}) {
  ensureNotAborted(signal);
  const name = typeof query === 'string' ? query.trim() : '';
  if (name.length < 2) return [];
  const url = new URL(SEARCH_URL);
  url.search = new URLSearchParams({ name, count: '8', language: 'it', format: 'json' });
  const data = await fetchJSON(url, signal);
  if (data.results === undefined) return [];
  if (!Array.isArray(data.results)) {
    throw weatherError('La ricerca delle località ha restituito una risposta non valida.', 'INVALID_RESPONSE');
  }
  return data.results
    .filter((place) => place && typeof place.name === 'string'
      && validCoordinate(place.latitude, 90) && validCoordinate(place.longitude, 180))
    .map((place) => ({
      id: Number.isFinite(place.id) ? place.id : `${place.latitude},${place.longitude}`,
      name: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: typeof place.timezone === 'string' ? place.timezone : '',
      admin1: typeof place.admin1 === 'string' ? place.admin1 : '',
      country: typeof place.country === 'string' ? place.country : '',
      country_code: typeof place.country_code === 'string' ? place.country_code : '',
    }));
}

/**
 * Format a real Unix instant in the location's time zone, never the device's.
 * Null sunrise/sunset (polar day/night) produces an em dash rather than 1970.
 */
export function localParts(timestampSeconds, timezone = 'UTC') {
  if (typeof timestampSeconds !== 'number' || !Number.isFinite(timestampSeconds)) {
    return { date: '', hour: NaN, minute: NaN, time: '—' };
  }
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    formatters.set(timezone, formatter);
  }
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date(timestampSeconds * 1000))
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, value]),
  );
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour,
    minute,
    time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

/** Filter by local calendar date rather than assuming a day always has 24 hours. */
export function hoursForDay(data, dayIndex = 0) {
  const day = data?.daily?.time?.[dayIndex];
  const times = data?.hourly?.time;
  if (!Number.isFinite(day) || !Array.isArray(times)) return [];
  const timezone = data.timezone || 'UTC';
  const date = localParts(day, timezone).date;
  const fields = Object.keys(data.hourly).filter((key) => key !== 'time' && Array.isArray(data.hourly[key]));
  return times.flatMap((time, index) => {
    if (localParts(time, timezone).date !== date) return [];
    const hour = { index, time };
    for (const key of fields) hour[key] = data.hourly[key][index] ?? null;
    return [hour];
  });
}

function nullableNumber(value) {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function validSeries(series, fields) {
  if (!series || !Array.isArray(series.time) || series.time.length === 0) return false;
  if (!series.time.every((time, index) => typeof time === 'number' && Number.isFinite(time)
    && (index === 0 || time > series.time[index - 1]))) return false;
  return fields.every((field) => Array.isArray(series[field])
    && series[field].length === series.time.length
    && series[field].every(nullableNumber));
}

function validForecast(data) {
  if (!data || typeof data !== 'object' || data.error || typeof data.timezone !== 'string') return false;
  if (!data.current || !Number.isFinite(data.current.time)
    || !CURRENT_FIELDS.every((field) => nullableNumber(data.current[field]))) return false;
  if (!validSeries(data.hourly, HOURLY_FIELDS) || !validSeries(data.daily, DAILY_FIELDS)) return false;
  if (!data.hourly.temperature_2m.some((value) => typeof value === 'number' && Number.isFinite(value))) return false;
  try {
    localParts(data.current.time, data.timezone);
    return true;
  } catch {
    return false;
  }
}

function coversToday(data, now = Date.now()) {
  const date = localParts(now / 1000, data.timezone).date;
  return data.daily.time.some((time) => localParts(time, data.timezone).date === date)
    && data.hourly.time.some((time) => localParts(time, data.timezone).date === date);
}

function cacheKey(place) {
  return `${CACHE_PREFIX}${place.latitude.toFixed(5)},${place.longitude.toFixed(5)}`;
}

function readCache(key) {
  let entry = cache.get(key);
  if (!entry) {
    try {
      const text = globalThis.localStorage?.getItem(key);
      if (text) entry = JSON.parse(text);
    } catch { /* Storage may be disabled or full. Network remains usable. */ }
  }
  if (!entry || !Number.isFinite(entry.fetchedAt) || !validForecast(entry.data)) return null;
  const age = Date.now() - entry.fetchedAt;
  if (age < -60000 || age > STALE_MS || !coversToday(entry.data)) return null;
  cache.set(key, entry);
  return entry;
}

function writeCache(key, entry) {
  cache.delete(key);
  cache.set(key, entry);
  if (cache.size > 12) cache.delete(cache.keys().next().value);
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(entry));
  } catch { /* In-memory cache still works when browser storage is unavailable. */ }
}

/**
 * Network-first when forced; otherwise use a fresh, ten-minute cache.
 * A failed request may fall back to <=6h-old data covering today, explicitly stale.
 * User-requested cancellation never silently falls back to cached data.
 */
export async function fetchWeather(place, { signal, force = false } = {}) {
  ensureNotAborted(signal);
  if (!place || !validCoordinate(place.latitude, 90) || !validCoordinate(place.longitude, 180)) {
    throw weatherError('Le coordinate della località non sono valide.', 'INVALID_PLACE');
  }
  const key = cacheKey(place);
  const cached = readCache(key);
  if (!force && cached && Date.now() - cached.fetchedAt < FRESH_MS) {
    return { ...cached, fromCache: true, stale: false };
  }
  const url = new URL(FORECAST_URL);
  url.search = new URLSearchParams({
    latitude: String(place.latitude), longitude: String(place.longitude),
    current: CURRENT_FIELDS.join(','), hourly: HOURLY_FIELDS.join(','),
    daily: DAILY_FIELDS.join(','), forecast_days: '2',
    timeformat: 'unixtime', timezone: 'auto',
    temperature_unit: 'celsius', wind_speed_unit: 'kmh', precipitation_unit: 'mm',
  });
  try {
    const data = await fetchJSON(url, signal);
    if (!validForecast(data) || !coversToday(data)) {
      throw weatherError('Le previsioni ricevute non contengono i dati della giornata.', 'INVALID_RESPONSE');
    }
    ensureNotAborted(signal);
    const entry = { data, fetchedAt: Date.now() };
    writeCache(key, entry);
    return { ...entry, fromCache: false, stale: false };
  } catch (error) {
    ensureNotAborted(signal);
    if (cached && Date.now() - cached.fetchedAt <= STALE_MS && coversToday(cached.data)) {
      return { ...cached, fromCache: true, stale: true };
    }
    throw error;
  }
}

const CONDITIONS = {
  0: ['Sereno', 'clear'],
  1: ['Poco nuvoloso', 'clear'],
  2: ['Parzialmente nuvoloso', 'partly'],
  3: ['Coperto', 'cloudy'],
  45: ['Nebbia', 'fog'],
  48: ['Nebbia con brina', 'fog'],
  51: ['Pioviggine debole', 'drizzle'],
  53: ['Pioviggine moderata', 'drizzle'],
  55: ['Pioviggine intensa', 'drizzle'],
  56: ['Pioviggine gelata debole', 'drizzle'],
  57: ['Pioviggine gelata intensa', 'drizzle'],
  61: ['Pioggia debole', 'rain'],
  63: ['Pioggia moderata', 'rain'],
  65: ['Pioggia intensa', 'rain'],
  66: ['Pioggia gelata debole', 'rain'],
  67: ['Pioggia gelata intensa', 'rain'],
  71: ['Neve debole', 'snow'],
  73: ['Neve moderata', 'snow'],
  75: ['Neve intensa', 'snow'],
  77: ['Nevischio', 'snow'],
  80: ['Rovesci deboli', 'rain'],
  81: ['Rovesci moderati', 'rain'],
  82: ['Rovesci intensi', 'rain'],
  85: ['Rovesci di neve deboli', 'snow'],
  86: ['Rovesci di neve intensi', 'snow'],
  95: ['Temporale', 'storm'],
  96: ['Temporale con grandine', 'storm'],
  97: ['Temporale forte', 'storm'],
  99: ['Temporale con grandine forte', 'storm'],
};

export function weatherInfo(code, isDay = true) {
  const condition = typeof code === 'number' ? CONDITIONS[code] : undefined;
  if (!condition) return { label: 'Dati non disponibili', kind: 'unknown', icon: 'unknown' };
  const [label, kind] = condition;
  const icon = kind === 'clear' ? (isDay ? 'sun' : 'moon')
    : kind === 'partly' ? (isDay ? 'cloud-sun' : 'cloud-moon')
      : { cloudy: 'cloud', fog: 'fog', drizzle: 'drizzle', rain: 'rain', snow: 'snow', storm: 'storm' }[kind];
  return { label, kind, icon };
}
