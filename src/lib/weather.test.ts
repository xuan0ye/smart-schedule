import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchLocalCnCities } from './cnCities';
import {
  fetchLocalWeather,
  mapWmoToSceneAndLabel,
  resolveDisplayedScene,
  resolveFallbackSceneByClock,
  searchCityByName,
  type LocalWeatherData,
  type WeatherScene,
} from './weather';

const deviceTime = (hour: number, minute = 0) => new Date(2026, 11, 7, hour, minute);
const sunrise = Date.parse('2026-12-07T10:00:00Z');
const sunset = Date.parse('2026-12-07T21:12:00Z');
const sample: LocalWeatherData = {
  city: '测试城市',
  temperatureC: 13.6,
  weatherCode: 0,
  isDay: true,
  label: '晴朗',
  scene: 'sunny',
  lat: 20,
  lon: 110,
  updatedAt: '2026-12-07T16:00:00Z',
  solarDays: [{ sunrise, sunset }],
};

describe('mapWmoToSceneAndLabel', () => {
  it.each([
    [80, true, 19, 'rain', '小雨'],
    [82, false, 22, 'rain', '大雨'],
    [67, false, 17, 'rain', '冻雨'],
    [95, false, 19, 'rain', '雷阵雨'],
    [85, false, 19, 'snow', '降雪'],
    [2, true, 17, 'sunset', '晚霞'],
    [0, false, 3, 'night_clear', '晴夜'],
    [1, true, 12, 'sunny', '晴朗'],
    [3, false, 19, 'cloudy', '阴天'],
    [45, false, 22, 'cloudy', '有雾'],
  ] as const)('maps WMO %i (daylight %s, hour %i) to %s', (code, daylight, hour, scene, label) => {
    expect(mapWmoToSceneAndLabel(code, daylight, hour)).toEqual({ scene, label });
  });
});

describe('resolveFallbackSceneByClock', () => {
  it.each([
    [0, 0, 'night_clear', '夜晚'],
    [5, 59, 'night_clear', '夜晚'],
    [6, 0, 'sunny', '白天'],
    [16, 59, 'sunny', '白天'],
    [17, 0, 'sunset', '傍晚'],
    [19, 59, 'sunset', '傍晚'],
    [20, 0, 'night_clear', '夜晚'],
  ] as const)('uses the device clock at %i:%i', (hour, minute, scene, label) => {
    expect(resolveFallbackSceneByClock(deviceTime(hour, minute))).toEqual({ scene, label });
  });
});

describe('resolveDisplayedScene', () => {
  it.each([
    [sunrise - 1, 'night_clear'],
    [sunrise, 'sunny'],
    [sunset - 30 * 60_000 - 1, 'sunny'],
    [sunset - 30 * 60_000, 'sunset'],
    [sunset, 'sunset'],
    [sunset + 25 * 60_000, 'night_clear'],
  ] as const)('uses solar boundaries at %i even while the sample is unchanged', (time, scene) => {
    expect(resolveDisplayedScene(sample, 'auto', new Date(time))).toMatchObject({
      scene,
      city: sample.city,
      tempText: '14°',
    });
  });

  it.each([[61, 'rain'], [73, 'snow'], [3, 'cloudy']] as const)(
    'keeps weather code %i visible at sunset', (weatherCode, scene) => {
      expect(resolveDisplayedScene({ ...sample, weatherCode }, 'auto', new Date(sunset)).scene).toBe(scene);
    }
  );

  const previews: WeatherScene[] = ['rain', 'snow', 'sunset', 'night_clear', 'sunny', 'cloudy'];
  it.each(previews)('honors the %s preview with or without live data', (scene) => {
    expect(resolveDisplayedScene({ ...sample, weatherCode: 95 }, scene)).toMatchObject({
      scene, city: sample.city, tempText: '14°',
    });
    expect(resolveDisplayedScene(null, scene)).toMatchObject({ scene, city: '特效预览', tempText: '' });
  });

  it('falls back to the clock when weather is missing', () => {
    expect(resolveDisplayedScene(null, 'auto', deviceTime(18))).toEqual({
      scene: 'sunset', label: '傍晚', city: '本地时段', tempText: '',
    });
  });

  it('advances legacy night samples after sunrise without new solar data', () => {
    const legacy = { ...sample, solarDays: undefined, isDay: false };
    expect(resolveDisplayedScene(legacy, 'auto', deviceTime(6)).scene).toBe('sunny');
  });
});

describe('weather requests and location fallback', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('falls back to IP after location is denied and caches the forecast with solar times', async () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (_success: unknown, denied: () => void) => denied(),
      },
    });
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem });
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ city: '海口', latitude: '20', longitude: '110' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          current: { temperature_2m: 16, weather_code: 80, is_day: 1 },
          daily: { sunrise: [sunrise / 1000], sunset: [sunset / 1000] },
        }),
      });
    vi.stubGlobal('fetch', fetch);

    await expect(fetchLocalWeather({ override: 'auto' })).resolves.toMatchObject({
      city: '海口',
      temperatureC: 16,
      scene: 'rain',
      solarDays: [{ sunrise, sunset }],
    });
    expect(fetch).toHaveBeenNthCalledWith(1, 'https://get.geojs.io/v1/ip/geo.json', expect.anything());
    expect(fetch).toHaveBeenNthCalledWith(2, expect.stringContaining('latitude=20.0000&longitude=110.0000'), expect.anything());
    expect(setItem).toHaveBeenCalledOnce();
  });

  it('does not reuse data for a different city with the same name', async () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(sample) });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(fetchLocalWeather({
      override: 'auto',
      customCity: { name: sample.city, lat: sample.lat + 1, lon: sample.lon },
    })).resolves.toBeNull();
  });

  it('does not cache a forecast after the request is canceled', async () => {
    const setItem = vi.fn();
    const controller = new AbortController();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => ({
      ok: true,
      json: async () => {
        controller.abort();
        return { current: { temperature_2m: 10, weather_code: 0, is_day: 1 } };
      },
    })));
    await expect(fetchLocalWeather({
      override: 'auto',
      customCity: { name: sample.city, lat: sample.lat, lon: sample.lon },
    }, false, controller.signal)).resolves.toBeNull();
    expect(setItem).not.toHaveBeenCalled();
  });
});

describe('Chinese weather city search', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['南阳', '河南省', 32.9906, 112.5283],
    ['海口', '海南省', 20.0442, 110.1995],
    ['三亚', '海南省', 18.2528, 109.512],
    ['黄冈', '湖北省', 30.4537, 114.8724],
    ['儋州', '海南省', 19.5208, 109.5811],
  ] as const)('returns %s in %s first without using the geocoder', async (name, admin1, lat, lon) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);

    const local = searchLocalCnCities(name);
    const results = await searchCityByName(name);

    expect(results).toEqual(local);
    expect(results[0]).toMatchObject({ name, admin1, country: '中国' });
    expect(results[0].lat).toBeCloseTo(lat, 2);
    expect(results[0].lon).toBeCloseTo(lon, 2);
    expect(results.filter((city) => city.name === name)).toHaveLength(1);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['南阳市', '南阳', '河南省'],
    ['海口市', '海口', '海南省'],
    ['儋州市', '儋州', '海南省'],
    ['河南南阳', '南阳', '河南省'],
    ['河南 南阳', '南阳', '河南省'],
    ['河南省 南阳市', '南阳', '河南省'],
    ['海南 海口', '海口', '海南省'],
    ['nanyang', '南阳', '河南省'],
    ['HAIKOU', '海口', '海南省'],
    ['huanggang', '黄冈', '湖北省'],
    ['danzhou', '儋州', '海南省'],
    ['dan z', '儋州', '海南省'],
    ['湖北 恩施州', '恩施土家族苗族自治州', '湖北省'],
    ['内蒙古 锡林郭勒盟', '锡林郭勒盟', '内蒙古自治区'],
  ] as const)('matches %s to %s in %s', async (query, name, admin1) => {
    const [first] = searchLocalCnCities(query, 1);
    expect(first).toMatchObject({ name, admin1 });
    expect((await searchCityByName(query))[0]).toEqual(first);
  });

  it('lists Hainan cities for both forms of the province name', async () => {
    const results = await searchCityByName('海南');
    expect(results).toEqual(searchLocalCnCities('海南省'));
    expect(results.map(({ name }) => name)).toEqual(expect.arrayContaining(['海口', '三亚', '儋州', '琼海', '文昌', '万宁']));
    expect(new Set(results.map(({ admin1 }) => admin1))).toEqual(new Set(['海南省']));
  });

  it('ranks exact city names above prefixes and prefixes above other substring matches', () => {
    const results = searchLocalCnCities('吉林');
    expect(results[0]).toMatchObject({ name: '吉林', admin1: '吉林省' });

    const matches = searchLocalCnCities('安', 400).map(({ name }) => name);
    expect(matches).toContain('安阳');
    expect(matches).toContain('西安');
    expect(matches.lastIndexOf('安阳')).toBeLessThan(matches.indexOf('西安'));
  });
});

describe('Open-Meteo city search', () => {
  afterEach(() => vi.unstubAllGlobals());

  function hit(name: string, admin1: string, [latitude, longitude]: [number, number], feature_code: string, population: number) {
    return { name, admin1, country: '中国', latitude, longitude, feature_code, population };
  }

  it('merges both Chinese queries, ranks by feature, population and exact name, then deduplicates', async () => {
    const fetch = vi.fn(async (url: string) => {
      const params = new URL(url).searchParams;
      expect(params.get('count')).toBe('15');
      expect(params.get('language')).toBe('zh');

      const results = params.get('name') === '义乌市'
        ? [
            hit('义乌 (Yiwu)', '浙江省', [29.31, 120.14], 'PPL', 200_000),
            hit('义乌新区', '浙江省', [29.7, 120.3], 'PPLA3', 1_200_000),
            hit('义乌省会', '安徽省', [31.8, 117.2], 'PPLA', 50_000),
            hit('义乌市', '浙江省', [29.30, 120.08], 'PPLA3', 1_200_000),
          ]
        : [
            hit(' 义乌 ', '浙江', [29.9, 120.2], 'PPL', 2_000_000),
            hit('义乌镇', '福建省', [25.5, 118.4], 'PPL', 10_000_000),
            hit('义乌驻地', '湖南省', [28.2, 113.0], 'PPLA2', 20_000),
            hit('义乌首都', '北京市', [39.9, 116.4], 'PPLC', 1),
            hit('义乌', '江西省', [28.72, 115.86], 'PPLA3', 200_000),
            hit('义乌', '福建省', [26.10, 119.30], 'PPLA3', 300_000),
          ];
      return { ok: true, json: async () => ({ results }) };
    });
    vi.stubGlobal('fetch', fetch);

    const results = await searchCityByName('义乌');
    expect(fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('name'))).toEqual(['义乌市', '义乌']);
    expect(results.map(({ name, admin1 }) => [name, admin1])).toEqual([
      ['义乌首都', '北京市'],
      ['义乌省会', '安徽省'],
      ['义乌驻地', '湖南省'],
      ['义乌市', '浙江省'],
      ['义乌新区', '浙江省'],
      ['义乌', '福建省'],
      ['义乌', '江西省'],
      ['义乌镇', '福建省'],
    ]);
    expect(results[3]).toMatchObject({ lat: 29.30, lon: 120.08 });
  });

  it.each(['昆山市', 'London'])('makes one request for %s', async (query) => {
    const fetch = vi.fn<(url: string) => Promise<unknown>>().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal('fetch', fetch);

    await expect(searchCityByName(query)).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('name')).toBe(query);
  });

  it('uses an overseas match if the suffixed query fails', async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({
        results: [{
          name: '东京', admin1: '东京都', country: '日本', latitude: 35.68, longitude: 139.76, feature_code: 'PPLC',
        }],
      }) });
    vi.stubGlobal('fetch', fetch);
    await expect(searchCityByName('东京')).resolves.toEqual([
      { name: '东京', admin1: '东京都', country: '日本', lat: 35.68, lon: 139.76 },
    ]);
  });

  it('lets the sheet distinguish an unavailable search service from no results', async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    vi.stubGlobal('fetch', fetch);
    await expect(searchCityByName('London')).rejects.toThrow('503');
    await expect(searchCityByName('London')).resolves.toEqual([]);
  });
});
