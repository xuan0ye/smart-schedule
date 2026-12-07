import { Capacitor, registerPlugin } from '@capacitor/core';
import { isStrongLocalCnCityMatch, searchLocalCnCities } from './cnCities';

export const WEATHER_SCENE_EMOJI = {
  night_clear: '🌙',
  sunny: '☀️',
  sunset: '🌇',
  rain: '🌧️',
  cloudy: '☁️',
  snow: '❄️',
} as const;

export type WeatherScene = keyof typeof WEATHER_SCENE_EMOJI;
export type WeatherSceneOverride = WeatherScene | 'auto';

interface Coordinates {
  lat: number;
  lon: number;
}

export interface WeatherCity extends Coordinates {
  name: string;
  admin1?: string;
  country?: string;
}

interface SolarDay {
  sunrise: number;
  sunset: number;
}

export interface LocalWeatherData extends Coordinates {
  city: string;
  temperatureC: number;
  weatherCode: number;
  isDay: boolean;
  label: string;
  scene: WeatherScene;
  updatedAt: string;
  customCity?: boolean;
  solarDays?: SolarDay[];
}

export interface WeatherPrefs {
  override: WeatherSceneOverride;
  customCity?: WeatherCity;
}

const WEATHER_CACHE_KEY = 'rhythmai_weather_cache_v1';
const WEATHER_PREFS_KEY = 'rhythmai_weather_prefs_v1';
export const WEATHER_REFRESH_INTERVAL_MS = 25 * 60 * 1000;
const TWILIGHT_BEFORE_MS = 30 * 60 * 1000;
const TWILIGHT_AFTER_MS = 25 * 60 * 1000;

const WeatherLocation = registerPlugin<{ getApproximateLocation(): Promise<Coordinates | null> }>('WeatherLocation');
let pendingPosition: Promise<Coordinates | null> | undefined;

function isWeatherScene(value: unknown): value is WeatherScene {
  return typeof value === 'string' && Object.hasOwn(WEATHER_SCENE_EMOJI, value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function hasCoordinates(value: Coordinates | null | undefined): value is Coordinates {
  return Boolean(value && isNumber(value.lat) && Math.abs(value.lat) <= 90 &&
    isNumber(value.lon) && Math.abs(value.lon) <= 180);
}

export function loadWeatherPrefs(): WeatherPrefs {
  try {
    const raw = localStorage.getItem(WEATHER_PREFS_KEY);
    const prefs = raw ? JSON.parse(raw) as Partial<WeatherPrefs> | null : null;
    const city = prefs?.customCity;
    return {
      override: isWeatherScene(prefs?.override) ? prefs.override : 'auto',
      customCity: city && typeof city.name === 'string' && city.name.trim() && hasCoordinates(city)
        ? city
        : undefined,
    };
  } catch {
    return { override: 'auto' };
  }
}

export function saveWeatherPrefs(prefs: WeatherPrefs): void {
  try {
    localStorage.setItem(WEATHER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Weather remains available when storage is disabled.
  }
}

export function loadCachedWeather(): LocalWeatherData | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    const data = raw ? JSON.parse(raw) as LocalWeatherData | null : null;
    if (!data || !hasCoordinates(data) || !isNumber(data.temperatureC) ||
        !isNumber(data.weatherCode) || typeof data.city !== 'string' ||
        !Number.isFinite(Date.parse(data.updatedAt))) return null;
    return data;
  } catch {
    return null;
  }
}

function saveCachedWeather(data: LocalWeatherData): void {
  try {
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Weather remains available when storage is disabled.
  }
}

export function weatherForCity(weather: LocalWeatherData | null, city?: WeatherCity): LocalWeatherData | null {
  if (!weather) return null;
  if (!city) return weather.customCity ? null : weather;
  return weather.city === city.name && weather.lat === city.lat && weather.lon === city.lon ? weather : null;
}

export function mapWmoToSceneAndLabel(
  code: number,
  isDay: boolean,
  hour: number,
  isTwilight = hour >= 17 && hour < 20
): { scene: WeatherScene; label: string } {
  if (code === 95 || code === 96 || code === 99) return { scene: 'rain', label: '雷阵雨' };
  if (code === 56 || code === 57 || code === 66 || code === 67) return { scene: 'rain', label: '冻雨' };
  if (code === 65 || code === 82) return { scene: 'rain', label: '大雨' };
  if (code === 63 || code === 81) return { scene: 'rain', label: '中雨' };
  if (code === 51 || code === 53 || code === 55 || code === 61 || code === 80) {
    return { scene: 'rain', label: '小雨' };
  }
  if (code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86) {
    return { scene: 'snow', label: '降雪' };
  }
  if (isTwilight && (code === 0 || code === 1 || code === 2)) return { scene: 'sunset', label: '晚霞' };
  if (code === 0 || code === 1) {
    return isDay ? { scene: 'sunny', label: '晴朗' } : { scene: 'night_clear', label: '晴夜' };
  }
  if (code === 45 || code === 48) return { scene: 'cloudy', label: '有雾' };
  return { scene: 'cloudy', label: code === 2 ? '多云' : '阴天' };
}

export function resolveFallbackSceneByClock(date = new Date()): { scene: WeatherScene; label: string } {
  const hour = date.getHours();
  if (hour >= 17 && hour < 20) return { scene: 'sunset', label: '傍晚' };
  if (hour >= 20 || hour < 6) return { scene: 'night_clear', label: '夜晚' };
  return { scene: 'sunny', label: '白天' };
}

const PREVIEW_LABELS: Record<WeatherScene, string> = {
  night_clear: '月夜',
  sunny: '晴日',
  sunset: '晚霞',
  rain: '下雨',
  cloudy: '多云',
  snow: '飘雪',
};

export function resolveDisplayedScene(
  weather: LocalWeatherData | null,
  override: WeatherSceneOverride,
  date = new Date()
): { scene: WeatherScene; label: string; tempText: string; city: string } {
  const fallback = resolveFallbackSceneByClock(date);
  const tempText = weather ? `${Math.round(weather.temperatureC)}°` : '';
  if (override !== 'auto') {
    return { scene: override, label: PREVIEW_LABELS[override], tempText, city: weather?.city ?? '特效预览' };
  }
  if (!weather) return { ...fallback, tempText, city: '本地时段' };

  const now = date.getTime();
  const solarDays = Array.isArray(weather.solarDays)
    ? weather.solarDays.filter((day) => day && isNumber(day.sunrise) && isNumber(day.sunset) && day.sunrise < day.sunset)
    : [];
  const first = solarDays[0];
  const last = solarDays[solarDays.length - 1];
  const hasSolarCoverage = first && last && now >= first.sunrise - 18 * 60 * 60 * 1000 &&
    now < last.sunset + 18 * 60 * 60 * 1000;
  const isDay = hasSolarCoverage
    ? solarDays.some(({ sunrise, sunset }) => now >= sunrise && now < sunset)
    : fallback.scene !== 'night_clear';
  const isTwilight = hasSolarCoverage
    ? solarDays.some(({ sunset }) => now >= sunset - TWILIGHT_BEFORE_MS && now < sunset + TWILIGHT_AFTER_MS)
    : fallback.scene === 'sunset';

  return {
    ...mapWmoToSceneAndLabel(weather.weatherCode, isDay, date.getHours(), isTwilight),
    city: weather.city,
    tempText,
  };
}

function getBrowserPosition(): Promise<Coordinates | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 5500, maximumAge: 10 * 60 * 1000 }
    );
  });
}

async function getPosition(signal?: AbortSignal): Promise<Coordinates | null> {
  if (signal?.aborted) return null;
  // Share a pending permission prompt across refreshes and React effect restarts.
  pendingPosition ??= (async () => (
    Capacitor.getPlatform() === 'android' ? WeatherLocation.getApproximateLocation() : getBrowserPosition()
  ))().catch(() => null).finally(() => { pendingPosition = undefined; });

  const position = pendingPosition;
  return new Promise((resolve) => {
    const finish = (coords: Coordinates | null) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve(hasCoordinates(coords) ? coords : null);
    };
    const onAbort = () => finish(null);
    const timer = setTimeout(onAbort, 8500);
    signal?.addEventListener('abort', onAbort, { once: true });
    void position.then(finish);
  });
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, 8000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Weather service returned ${response.status}`);
    return await response.json() as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

async function fetchIpLocation(signal?: AbortSignal): Promise<WeatherCity | null> {
  const data = await fetchJson<{
    city?: string;
    region?: string;
    latitude?: string;
    longitude?: string;
  }>('https://get.geojs.io/v1/ip/geo.json', signal);
  const city = {
    name: data.city || data.region || '当地',
    lat: Number(data.latitude || NaN),
    lon: Number(data.longitude || NaN),
  };
  return hasCoordinates(city) ? city : null;
}

interface GeocodingResult {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  feature_code?: string;
  population?: number;
}

const GEOCODING_FEATURE_RANK: Readonly<Record<string, number>> = {
  PPLC: 6,
  PPLA: 5,
  PPLA2: 4,
  PPLA3: 3,
  PPLA4: 2,
  PPL: 1,
};

function normalizePlaceName(name = ''): string {
  return name.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, '');
}

function normalizeCityName(name: string): string {
  return normalizePlaceName(name).replace(/^(\p{Script=Han}+)市$/u, '$1');
}

function removeDuplicateCities(cities: WeatherCity[]): WeatherCity[] {
  const unique: WeatherCity[] = [];
  for (const city of cities) {
    const name = normalizeCityName(city.name);
    const admin1 = normalizePlaceName(city.admin1).replace(/(?:维吾尔|壮族|回族)?自治区$|特别行政区$|[省市]$/u, '');
    const country = normalizePlaceName(city.country);
    const duplicate = unique.some((other) => {
      const otherAdmin1 = normalizePlaceName(other.admin1).replace(/(?:维吾尔|壮族|回族)?自治区$|特别行政区$|[省市]$/u, '');
      const otherCountry = normalizePlaceName(other.country);
      if (admin1 === otherAdmin1 && country === otherCountry && name === normalizeCityName(other.name)) return true;
      if ((admin1 && otherAdmin1 && admin1 !== otherAdmin1) || (country && otherCountry && country !== otherCountry)) return false;
      return Math.abs(city.lat - other.lat) < 0.15 && Math.abs(city.lon - other.lon) < 0.15;
    });
    if (!duplicate) unique.push(city);
  }
  return unique;
}

export async function searchCityByName(query: string, signal?: AbortSignal): Promise<WeatherCity[]> {
  const name = query.normalize('NFKC').trim();
  if (!name || signal?.aborted) return [];

  const local = searchLocalCnCities(name, 8);
  if (isStrongLocalCnCityMatch(name, local[0])) return local;

  const variants = /^\p{Script=Han}+$/u.test(name) && !/[市县区州盟镇]$/u.test(name)
    ? [name + '市', name]
    : [name];
  const responses = await Promise.allSettled(variants.map((variant) => {
    const params = new URLSearchParams({ name: variant, count: '15', language: 'zh', format: 'json' });
    return fetchJson<{ results?: GeocodingResult[] }>('https://geocoding-api.open-meteo.com/v1/search?' + params, signal);
  }));
  if (signal?.aborted) return [];

  const normalizedQuery = normalizeCityName(name);
  const remote = responses
    .flatMap((response) => response.status === 'fulfilled' ? response.value.results ?? [] : [])
    .map(({ name, admin1, country, latitude, longitude, feature_code, population }) => ({
      city: { name, admin1, country, lat: latitude, lon: longitude },
      rank: feature_code ? GEOCODING_FEATURE_RANK[feature_code] ?? 0 : 0,
      population: isNumber(population) ? population : 0,
    }))
    .filter(({ city }) => typeof city.name === 'string' && city.name.trim() && hasCoordinates(city))
    .map((result) => ({ ...result, exact: Number(normalizeCityName(result.city.name) === normalizedQuery) }))
    .sort((a, b) => b.rank - a.rank || b.population - a.population || b.exact - a.exact)
    .map(({ city }) => city);
  const failure = responses.find((response) => response.status === 'rejected');
  if (!remote.length && !local.length && failure) throw failure.reason;
  return removeDuplicateCities([...remote, ...local]).slice(0, 8);
}

interface ForecastResponse {
  current?: { temperature_2m?: number; weather_code?: number; is_day?: number };
  daily?: { sunrise?: Array<number | null>; sunset?: Array<number | null> };
}

export async function fetchLocalWeather(
  prefs: WeatherPrefs,
  forceRefresh = false,
  signal?: AbortSignal
): Promise<LocalWeatherData | null> {
  const cached = weatherForCity(loadCachedWeather(), prefs.customCity);
  const age = cached ? Date.now() - Date.parse(cached.updatedAt) : Infinity;
  if (!forceRefresh && cached && age >= 0 && age < WEATHER_REFRESH_INTERVAL_MS) return cached;

  try {
    let location = prefs.customCity;
    if (!location) {
      const position = await getPosition(signal);
      if (signal?.aborted) return null;
      location = position ? { ...position, name: '当前位置' } : (await fetchIpLocation(signal)) ?? undefined;
    }
    if (!location || signal?.aborted) return cached;

    const { name: city, lat, lon } = location;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,weather_code,is_day&daily=sunrise,sunset&timezone=auto&timeformat=unixtime&past_days=1&forecast_days=2`;
    const { current, daily } = await fetchJson<ForecastResponse>(url, signal);
    if (!current || !isNumber(current.weather_code) || !isNumber(current.temperature_2m)) return cached;
    if (signal?.aborted) return null;
    const solarDays = (daily?.sunrise ?? []).flatMap((sunrise, index) => {
      const sunset = daily?.sunset?.[index];
      return isNumber(sunrise) && isNumber(sunset) ? [{ sunrise: sunrise * 1000, sunset: sunset * 1000 }] : [];
    });
    const now = new Date();
    const result: LocalWeatherData = {
      city,
      temperatureC: current.temperature_2m,
      weatherCode: current.weather_code,
      isDay: current.is_day === 1,
      ...mapWmoToSceneAndLabel(current.weather_code, current.is_day === 1, now.getHours(), false),
      lat,
      lon,
      updatedAt: now.toISOString(),
      customCity: Boolean(prefs.customCity),
      solarDays,
    };
    const { scene, label } = resolveDisplayedScene(result, 'auto', now);
    result.scene = scene;
    result.label = label;
    saveCachedWeather(result);
    return result;
  } catch {
    return cached;
  }
}
