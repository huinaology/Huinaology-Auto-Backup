// lib/weather.js - 오늘 날씨 2줄 글 만들기 (MET Norway Locationforecast, API 키 없음)
//  * 서버에서만 호출한다(브라우저에서 직접 부르지 않음). 하루 2번 이하, 실행 1번에 요청 1번.
//  * 이용 조건(공식 TermsOfService·License 페이지, 2026-12-09 확인): 앱 이름·저장소 주소를 User-Agent 에 넣는다 / 좌표는 소수 4자리까지 /
//    데이터는 NLOD 2.0 과 CC BY 4.0 (출처 문구 "Based on data from MET Norway" 는 index.html 설정 탭·README) /
//    같은 요청은 Expires 전에, 그리고 Nordic 밖에서는 3시간 안에 반복하지 않는다 → 응답은 저장하지 않고, 입력이 성공하면 그날은 다시 요청하지 않는다(api/weather.js 의 "이미 값 있음" 검사).
//    실패한 요청은 이 함수 안에서 다시 보내지 않는다. 다시 시도는 다음 예약 실행(07:20 → 10:20)이 맡는다.
//  * 지난 날짜 자료는 이 서비스에 없다. 그래서 "지금부터 하루 끝까지"의 예보로 오늘 글만 만든다.
const { DateTime, IANAZone } = require('luxon');
const { moonInfo } = require('./moon');
const { describeDust } = require('./korea-data');

const MET_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const USER_AGENT = 'HuinaologyAutoBackup/1.1 github.com/huinaology/Huinaology-Auto-Backup';
const MIN_HOURS = 6; // 그날 시간별 자료가 이보다 적으면 "남은 시간 기준"이라고 글에 표시한다(0칸이면 글을 만들지 않는다)

const fail = (msg) => { const e = new Error(msg); e.friendly = msg; return e; };

// [이모지, 한글 이름, 종류, 세기] - 세기: 1 약함, 2 보통, 3 강함
const SYMBOLS = {
    clearsky: ['☀️', '맑음', 'clear', 0], fair: ['🌤️', '대체로 맑음', 'clear', 0],
    partlycloudy: ['⛅', '구름 많음', 'cloud', 0], cloudy: ['☁️', '흐림', 'cloud', 1], fog: ['🌫️', '안개', 'fog', 0],
    lightrain: ['🌦️', '약한 비', 'rain', 1], rain: ['🌧️', '비', 'rain', 2], heavyrain: ['🌧️', '강한 비', 'rain', 3],
    lightrainshowers: ['🌦️', '소나기', 'rain', 1], rainshowers: ['🌦️', '소나기', 'rain', 2], heavyrainshowers: ['🌧️', '강한 소나기', 'rain', 3],
    lightsleet: ['🌨️', '약한 진눈깨비', 'sleet', 1], sleet: ['🌨️', '진눈깨비', 'sleet', 2], heavysleet: ['🌨️', '강한 진눈깨비', 'sleet', 3],
    lightsleetshowers: ['🌨️', '진눈깨비', 'sleet', 1], sleetshowers: ['🌨️', '진눈깨비', 'sleet', 2], heavysleetshowers: ['🌨️', '강한 진눈깨비', 'sleet', 3],
    lightsnow: ['🌨️', '약한 눈', 'snow', 1], snow: ['❄️', '눈', 'snow', 2], heavysnow: ['❄️', '많은 눈', 'snow', 3],
    lightsnowshowers: ['🌨️', '소낙눈', 'snow', 1], snowshowers: ['❄️', '소낙눈', 'snow', 2], heavysnowshowers: ['❄️', '강한 소낙눈', 'snow', 3]
};
// MET 공식 기호 목록(metno/weathericons legend.csv)에 's' 가 하나 더 붙은 오타 코드가 실제로 있다 → 같은 뜻으로 처리한다.
SYMBOLS.lightssleetshowers = SYMBOLS.lightsleetshowers; // lightssleetshowersandthunder
SYMBOLS.lightssnowshowers = SYMBOLS.lightsnowshowers; // lightssnowshowersandthunder
const WET_KINDS = new Set(['rain', 'sleet', 'snow']);

// "lightrain_day", "rainandthunder_night" → { info, thunder }. 모르는 코드는 info=null.
function parseSymbol(code) {
    if (typeof code !== 'string') return { info: null, thunder: false };
    let base = code.replace(/_(day|night|polartwilight)$/, '');
    const thunder = base.endsWith('andthunder');
    if (thunder) base = base.slice(0, -'andthunder'.length);
    return { info: SYMBOLS[base] ? { key: base, ico: SYMBOLS[base][0], label: SYMBOLS[base][1], kind: SYMBOLS[base][2], level: SYMBOLS[base][3] } : null, thunder };
}

function isValidZone(tz) {
    return typeof tz === 'string' && tz.length > 0 && tz.length <= 64 && IANAZone.isValidZone(tz);
}

async function fetchForecast(lat, lon) {
    const url = `${MET_URL}?lat=${Number(lat).toFixed(4)}&lon=${Number(lon).toFixed(4)}`;
    let lastErr;
    try { // 한 번만 보낸다 (같은 요청 반복 금지 규칙). 실패하면 다음 예약 때 비어 있으면 다시 시도한다.
        const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
        if (r.ok) return await r.json();
        lastErr = new Error(`MET Norway HTTP ${r.status}`);
    } catch (e) { lastErr = e; }
    console.error(`[weather.fetch] ${String((lastErr && lastErr.message) || lastErr).slice(0, 120)}`);
    throw fail('날씨 서비스(MET Norway)에서 자료를 받지 못했습니다. 잠시 후 다시 시도해 주세요.');
}

const fmtMm = (v) => (!(v >= 0.05) ? '0' : v < 10 ? String(Number(v.toFixed(1))) : String(Math.round(v)));
const rnd = (v) => Math.round(v) || 0;
const periodOf = (h) => (h < 6 ? '새벽' : h < 12 ? '오전' : h < 18 ? '오후' : '밤');

// hours: 현지 시각(0~23) 칸별 배열. 값이 없는 칸(이미 지난 시각)은 비어 있다.
function rainAlerts(hours) {
    const rainy = [];
    hours.forEach((x, h) => { if (x && x.precip >= 0.1) rainy.push(h); });
    if (rainy.length === 0) return [];
    const total = hours.reduce((a, x) => a + (x && Number.isFinite(x.precip) ? x.precip : 0), 0);
    const snowy = rainy.filter(h => hours[h].kind === 'snow' || hours[h].kind === 'sleet');
    const subject = snowy.length === 0 ? '비가' : snowy.length === rainy.length ? '눈이' : '비 또는 눈이';

    const first = rainy[0];
    const last = rainy[rainy.length - 1];
    const p0 = periodOf(first);
    const p1 = periodOf(last);
    let when;
    if (rainy.length >= 16) when = '하루 종일';
    else if (rainy.length <= 3 && last - first > rainy.length + 3) when = '간헐적으로';
    else if (last === 23) when = `${p0}부터`;
    else if (p0 === p1) when = `${p0}에`;
    else when = `${p0}부터 ${p1}까지`;

    const out = [`${when} ${subject} 내립니다${total >= 1 ? ` (총 ${fmtMm(total)}mm)` : ''}`];
    const peak = Math.max(...rainy.map(h => hours[h].precip));
    if (peak >= 15 && snowy.length === 0) out.push(`강한 비 주의 (시간당 최대 ${rnd(peak)}mm)`);
    return out;
}

// forecast: MET 응답, dateStr: 'YYYY-MM-DD'(현지 날짜), tz: IANA 시간대
// extra(선택, 공공데이터포털 키를 넣은 사람만): { air: {pm10, pm25}|null, warnings: ['건조주의보'] } - 없으면 글이 달라지지 않는다
function buildWeatherText(forecast, dateStr, tz, extra) {
    const series = forecast && forecast.properties && forecast.properties.timeseries;
    if (!Array.isArray(series)) throw fail('날씨 서비스 응답을 해석하지 못했습니다.');

    const hours = new Array(24).fill(null);
    for (const s of series) {
        const t = DateTime.fromISO(s.time, { zone: 'utc' }).setZone(tz);
        if (!t.isValid || t.toISODate() !== dateStr) continue;
        const d = (s.data && s.data.instant && s.data.instant.details) || {};
        const h1 = s.data && s.data.next_1_hours;
        if (!h1 || !Number.isFinite(d.air_temperature)) continue; // 시간별 자료만 쓴다(먼 미래는 6시간 단위라 제외)
        const sym = parseSymbol(h1.summary && h1.summary.symbol_code);
        hours[t.hour] = {
            temp: d.air_temperature, rh: d.relative_humidity, wind: d.wind_speed,
            precip: Number.isFinite(h1.details && h1.details.precipitation_amount) ? h1.details.precipitation_amount : 0,
            info: sym.info, thunder: sym.thunder, kind: sym.info ? sym.info.kind : null
        };
    }
    const have = hours.filter(Boolean);
    if (have.length === 0) throw fail(`${dateStr} 남은 시간의 날씨 자료가 없습니다.`);
    // 자료가 적으면(저녁 늦게 수동 실행 등) 있는 칸만으로 만들고, 하루 전체 값으로 오해하지 않게 글에 "남은 시간 기준"을 적는다.
    const partialFrom = have.length < MIN_HOURS ? hours.findIndex(Boolean) : -1;

    const temps = have.map(x => x.temp);
    const tmax = Math.max(...temps), tmin = Math.min(...temps);
    const precipSum = have.reduce((a, x) => a + x.precip, 0);

    // 대표 날씨: 뇌우 > (비·눈이 3시간 이상이면 그 중 가장 센 것) > 낮(06~21시) 하늘 상태 중 가장 많은 것
    let icon, label;
    const wetHours = hours.map((x, h) => (x && x.precip >= 0.1 && x.info && WET_KINDS.has(x.kind) ? h : -1)).filter(h => h >= 0);
    if (have.some(x => x.thunder)) { icon = '⛈️'; label = '뇌우'; }
    else if (wetHours.length >= 3 || (partialFrom >= 0 && wetHours.length > 0 && !hours.some(x => x && x.info && !WET_KINDS.has(x.kind)))) { // 남은 칸이 적고 전부 비·눈이면 1~2칸이어도 그 날씨로 쓴다
        const tally = new Map();
        wetHours.forEach(h => { const k = hours[h].info.key; tally.set(k, (tally.get(k) || 0) + 1); });
        const best = [...tally.entries()].sort((a, b) => (b[1] - a[1]) || (SYMBOLS[b[0]][3] - SYMBOLS[a[0]][3]))[0][0];
        [icon, label] = [SYMBOLS[best][0], SYMBOLS[best][1]];
    } else {
        const dayHours = hours.map((x, h) => (x && h >= 6 && h <= 21 && x.info && !WET_KINDS.has(x.kind) ? x : null)).filter(Boolean);
        const pool = dayHours.length ? dayHours : have.filter(x => x.info && !WET_KINDS.has(x.kind));
        const tally = new Map();
        pool.forEach(x => tally.set(x.info.key, (tally.get(x.info.key) || 0) + 1));
        if (tally.size) {
            const rank = (k) => ['clearsky', 'fair', 'partlycloudy', 'cloudy', 'fog'].indexOf(k);
            const best = [...tally.entries()].sort((a, b) => (b[1] - a[1]) || (rank(b[0]) - rank(a[0])))[0][0];
            [icon, label] = [SYMBOLS[best][0], SYMBOLS[best][1]];
        } else { icon = '🌡️'; label = '알 수 없음'; }
    }

    // 월령은 그 날 정오(현지 시각) 기준 - 같은 날짜는 언제 계산해도 같은 글이 나온다
    const noon = DateTime.fromISO(`${dateStr}T12:00:00`, { zone: tz }).toJSDate();
    const moon = moonInfo(noon);

    const dust = describeDust(extra && extra.air);
    const warnings = (extra && extra.warnings) || [];

    const line1 = [
        `${icon} ${label}`,
        `${rnd(tmin)}~${rnd(tmax)}°C`,
        `☔강수 ${fmtMm(precipSum)}mm`,
        ...(dust ? [`💨${dust.label}`] : []),
        `${moon.emoji}월령 ${moon.age.toFixed(1)} (${moon.name})`,
        ...(partialFrom >= 0 ? [`⏳${partialFrom}시~ 남은 시간 기준`] : [])
    ].join(' · ');

    const alerts = [...rainAlerts(hours)];
    if (have.some(x => x.thunder)) alerts.push('천둥·번개에 유의하세요');

    const wind = Math.max(...have.map(x => (Number.isFinite(x.wind) ? x.wind : 0)), 0);
    if (wind >= 8) alerts.push(`바람이 많이 붑니다 (최대 ${rnd(wind)}m/s)`);

    const rhs = have.map(x => x.rh).filter(Number.isFinite);
    if (rhs.length && Math.min(...rhs) <= 25) alerts.push(`공기가 매우 건조합니다. 화재에 유의하세요 (최저습도 ${rnd(Math.min(...rhs))}%)`);

    if (tmax >= 33) alerts.push(`무더위에 유의하세요 (최고 ${rnd(tmax)}°C)`);
    if (tmin <= -10) alerts.push(`강추위에 유의하세요 (최저 ${rnd(tmin)}°C)`);
    if (tmax - tmin >= 15) alerts.push(`일교차가 큽니다 (${rnd(tmax - tmin)}°C)`);

    if (dust && dust.rank >= 2) alerts.push(`미세먼지가 ${dust.grade} 수준입니다. 마스크 착용을 권장합니다`);

    // 특보가 있으면 맨 앞(🚨). 줄은 3개까지이고 특보는 자르지 않는다(개인용과 같은 규칙)
    const warnAlerts = warnings.map(t => `${t}가 발효 중입니다`);
    const all = [...warnAlerts, ...alerts].slice(0, Math.max(3, warnAlerts.length));
    const line2 = all.length ? `${warnAlerts.length ? '🚨' : '⚠️'} ${all.join(' / ')}` : '🍃 특이사항 없음';
    return { text: `${line1}\n${line2}`, line1, line2 };
}

// extraPromise(선택): 국내 자료(lib/korea-data.js collect). 날씨 예보와 동시에 받는다.
async function getWeatherText(lat, lon, tz, dateStr, extraPromise) {
    const [forecast, extra] = await Promise.all([fetchForecast(lat, lon), extraPromise]);
    return { ...buildWeatherText(forecast, dateStr, tz, extra), extra: extra || null };
}

module.exports = { getWeatherText, buildWeatherText, fetchForecast, parseSymbol, isValidZone, USER_AGENT };
