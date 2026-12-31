// api/weather.js - Daily DB 의 'Weather Text'(텍스트) 속성에 "오늘" 날씨 2줄을 자동 입력한다. 기본은 꺼짐이다(설정 탭에서 켠다).
//   action=run (기본, 예약 실행·"오늘 날씨 넣기" 버튼) : 켜져 있을 때만, 저장한 지역의 현지 오늘 날짜 Daily 페이지에 입력. 이미 값이 있으면 건드리지 않는다.
//   action=status : 켜짐 여부·저장된 지역·속성·기록용 DB 상태 (설정 탭 표시용, 읽기만 한다)
//   action=search&q=이름 : 지역 이름 검색 (OpenStreetMap Nominatim, 서버를 거침)
//   action=save&lat=&lon=&tz=&label= : 지역 저장 (자동백업 기록용 DB 에 고정 제목 한 줄. 켜짐 값은 그대로 둔다)
//   action=toggle&on=1|0 : 켜기·끄기 저장(같은 줄). 켤 때 Weather Text 속성 상태도 돌려준다.
//   action=add-property (POST, body {item:'weather-text'}) : Weather Text 속성이 없을 때만 Daily DB 에 그 속성 하나를 추가(lib/property-check.js)
// 예약 실행(vercel-cron)은 비밀번호가 없으므로 action=run 만 할 수 있다. 나머지는 WIDGET_SECRET(key) 필요.
// 공공데이터포털 키(DATA_GO_KR_KEY 또는 KASI_API_KEY)가 있으면 실측 미세먼지·기상특보를 더한다(lib/korea-data.js). 없으면 아무것도 달라지지 않는다.
// 동기화 계산(api/cron.js)과는 완전히 분리되어 있다.
const { Client } = require('@notionhq/client');
const Config = require('../lib/config');
const { DateTime } = require('luxon');
const { handleError, logError, friendlyError } = require('../lib/errors');
const { getWeatherText, isValidZone, USER_AGENT } = require('../lib/weather');
const Schema = require('../lib/property-check');
const Korea = require('../lib/korea-data');

const STATE_DB_ID = (process.env.SYNC_STATE_DB_ID || '').trim();
const SETTINGS_TITLE = 'weather-settings'; // api/cron.js 의 체크포인트 줄('YYYY-MM-DD-시간대')과 겹치지 않는 고정 제목
const LATEST_LOCAL_HOUR = 13;               // 예약 실행은 현지 13시 전에만 쓴다(자료가 "지금부터"라 늦으면 오늘 전체 글이 안 됨)
const CRON_MISS_MS = 30 * 3600 * 1000;      // 켠 때·마지막 예약 호출 뒤 이만큼 지나면 "예약 미도착"(정상 간격은 최대 약 22시간)
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const dataKey = () => Korea.normalizeKey(Config.ENV.DATA_GO_KR_KEY);

// ---------- 입력 검사 ----------
function validateRegion(raw) {
    const lat = Number(raw.lat), lon = Number(raw.lon);
    if (raw.lat === '' || raw.lon === '' || raw.lat == null || raw.lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return { error: '위도·경도는 숫자로 입력해 주세요.' };
    if (lat < -90 || lat > 90) return { error: '위도는 -90 ~ 90 사이여야 합니다.' };
    if (lon < -180 || lon > 180) return { error: '경도는 -180 ~ 180 사이여야 합니다.' };
    const tz = String(raw.tz || '').trim();
    if (!isValidZone(tz)) return { error: '시간대 이름이 올바르지 않습니다. (예: Asia/Seoul)' };
    let label = String(raw.label || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80);
    const la = Number(lat.toFixed(4)), lo = Number(lon.toFixed(4));
    if (!label) label = `${la}, ${lo}`;
    return { value: { lat: la, lon: lo, tz, label } };
}

// ---------- 설정 저장(자동백업 기록용 DB) ----------
// 한 줄(제목 'weather-settings')의 텍스트에 JSON { lat, lon, tz, label, enabled } 로 저장한다. enabled 가 true 일 때만 켜짐(없으면 꺼짐).
// 지역을 저장하기 전에 켤 수도 있어 그때는 { enabled: true } 만 있다.
// 공공데이터 키가 있는 사람은 area(좌표의 시·도/시·군·구)·data(마지막 조회 상태)가 더 붙는다. 지역을 다시 저장하면 지워진다.
// since(켠 시각)·cronAt(마지막 예약 호출 시각)은 "예약 미도착" 판정용이며 지역을 다시 저장해도 남는다.
// 반환: { state: 'no-state-db' | 'bad-state-db' | 'ok', enabled, region(없으면 null), keep, titleKey, textKey, pageId }
async function loadSettings(notion) {
    if (!STATE_DB_ID) return { state: 'no-state-db' };
    let db;
    try { db = await notion.databases.retrieve({ database_id: STATE_DB_ID }); }
    catch (e) { handleError('weather.stateDb', e); return { state: 'bad-state-db' }; }
    const titleKey = Object.keys(db.properties).find(k => db.properties[k].type === 'title');
    const textKey = Object.keys(db.properties).find(k => db.properties[k].type === 'rich_text'); // api/cron.js 와 같은 고르는 법
    if (!titleKey || !textKey) return { state: 'bad-state-db' };
    const q = await notion.databases.query({ database_id: STATE_DB_ID, filter: { property: titleKey, title: { equals: SETTINGS_TITLE } }, page_size: 1 });
    const page = q.results[0];
    const base = { state: 'ok', titleKey, textKey, pageId: page ? page.id : null, enabled: false, region: null, keep: {} };
    if (!page) return base; // 줄이 없으면 꺼짐·지역 없음
    const raw = (page.properties[textKey]?.rich_text || []).map(t => t.plain_text).join('');
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base; // 깨졌거나 비어 있으면 꺼짐·지역 없음으로 본다
    const v = validateRegion(parsed);
    const keep = {};
    for (const k of ['area', 'data']) if (parsed[k] && typeof parsed[k] === 'object') keep[k] = parsed[k];
    for (const k of ['since', 'cronAt']) if (typeof parsed[k] === 'string' && Number.isFinite(Date.parse(parsed[k]))) keep[k] = parsed[k];
    return { ...base, enabled: parsed.enabled === true, region: v.error ? null : v.value, keep };
}

// 켜짐 값과 지역을 한 줄에 같이 쓴다. 한쪽을 바꿀 때 다른 쪽은 읽어 둔 값 그대로 다시 쓴다.
async function saveSettings(notion, info, { enabled, region, keep }) {
    const value = { ...(region || {}), enabled: !!enabled, ...(keep || {}) };
    const properties = {
        [info.titleKey]: { title: [{ text: { content: SETTINGS_TITLE } }] },
        [info.textKey]: { rich_text: [{ text: { content: JSON.stringify(value) } }] }
    };
    if (info.pageId) await notion.pages.update({ page_id: info.pageId, properties });
    else await notion.pages.create({ parent: { database_id: STATE_DB_ID }, properties });
}

// ---------- 예약 실행 확인 ----------
// Vercel 의 Cron Jobs 가 꺼져 있으면 위젯은 "켜짐"인데 글이 안 들어간다. 켠 시각과 마지막 예약 호출 시각을 설정 줄에 남겨 그걸 알린다.
const nowIso = () => DateTime.now().toUTC().toISO();

// info 는 방금 읽은 값이어야 한다(나머지 값은 그대로 다시 쓴다). 저장에 실패해도 날씨 입력·상태 표시는 계속한다.
async function stampTime(notion, info, name) {
    try { await saveSettings(notion, info, { enabled: info.enabled, region: info.region, keep: { ...info.keep, [name]: nowIso() } }); }
    catch (e) { handleError('weather.cronState', e); }
}

// 켜짐 + 지역 저장됨인데 예약 호출이 오래 없으면 true, 아니면 undefined(응답에서 빠진다)
async function cronMissed(notion, info) {
    if (info.state !== 'ok' || !info.enabled || !info.region) return undefined;
    const times = [info.keep.since, info.keep.cronAt].filter(Boolean).map(t => Date.parse(t));
    if (!times.length) { await stampTime(notion, info, 'since'); return undefined; } // 이 기능 전에 켜 둔 사람: 지금을 기준으로 한 번만 남긴다
    return DateTime.now().toMillis() - Math.max(...times) > CRON_MISS_MS ? true : undefined;
}

// ---------- Daily DB ----------
// Daily DB ID 찾기는 lib/property-check.js 의 getDailyDbId (api/check.js 와 같이 쓴다)
const getDailyDbId = Schema.getDailyDbId;

// Weather Text 속성 상태: { dailyDbId, props, key, status: 'ok' | 'missing' | 'wrong-type' | 'wrong-name' | 'no-db' } (판정은 lib/property-check.js)
async function inspectDaily(notion) {
    const dailyDbId = await getDailyDbId(notion);
    if (!dailyDbId) return { status: 'no-db' };
    const db = await notion.databases.retrieve({ database_id: dailyDbId });
    const r = Schema.checkProp(db.properties, Config.SCHEMA.WEATHER_TEXT);
    return { status: r.status, dailyDbId, props: db.properties, key: r.key };
}

const stateDbLabel = (info) => info.state === 'no-state-db' ? 'missing' : info.state === 'bad-state-db' ? 'error' : 'ok';

// 설정 탭 표시용: Weather Text 속성 상태(읽기만). 읽지 못하면 'unknown'(원인은 로그에만)
async function propertyStatus(notion) {
    try { return (await inspectDaily(notion)).status; }
    catch (e) { handleError('weather.property', e); return 'unknown'; }
}

// ---------- 국내 자료 상태(공공데이터 키가 있는 사람만) ----------
// 조회한 좌표의 지역(area)과 상태(data)를 설정 줄에 남긴다. 값이 그대로면 쓰지 않고, 실패해도 날씨 입력에는 영향이 없다.
async function rememberData(notion, region, extra) {
    try {
        const info = await loadSettings(notion); // 그사이 바뀐 켜짐 값·지역을 덮어쓰지 않도록 다시 읽는다
        if (info.state !== 'ok' || !info.region || info.region.lat !== region.lat || info.region.lon !== region.lon) return;
        const keep = { ...info.keep, data: extra.status };
        if (extra.area) keep.area = extra.area; else delete keep.area;
        if (JSON.stringify(keep) === JSON.stringify(info.keep)) return;
        await saveSettings(notion, info, { enabled: info.enabled, region: info.region, keep });
    } catch (e) { handleError('weather.dataState', e); }
}

// ---------- 오늘 글 입력 ----------
async function fillToday(notion, { manual, cron }) {
    const info = await loadSettings(notion);
    if (info.state === 'no-state-db') return { status: 'no-state-db' };
    if (info.state === 'bad-state-db') return { status: 'bad-state-db' };
    // 꺼져 있으면 날씨 서비스도, Daily DB 도 건드리지 않고 여기서 끝낸다(기본값이 꺼짐)
    if (!info.enabled) return { status: 'disabled' };
    if (cron) await stampTime(notion, info, 'cronAt'); // 예약 호출이 왔다는 기록(지역·속성 상태와 상관없이)
    if (!info.region) return { status: 'no-region' };
    const { lat, lon, tz } = info.region;

    const daily = await inspectDaily(notion);
    if (daily.status === 'no-db') return { status: 'no-daily-db' };
    if (daily.status !== 'ok') return { status: daily.status === 'missing' ? 'no-property' : daily.status }; // wrong-type | wrong-name

    const local = DateTime.now().setZone(tz);
    const today = local.toISODate();
    if (!manual && local.hour >= LATEST_LOCAL_HOUR) return { status: 'too-late', date: today };

    const schedKey = Object.keys(daily.props).find(k => k.toLowerCase() === Config.SCHEMA.SCHEDULE.name.toLowerCase()) || Config.SCHEMA.SCHEDULE.name;
    const q = await notion.databases.query({ database_id: daily.dailyDbId, filter: { property: schedKey, date: { equals: today } }, page_size: 1 });
    const page = q.results[0];
    if (!page) return { status: 'no-daily-page', date: today };

    const current = (page.properties[daily.key]?.rich_text || []).map(t => t.plain_text).join('').trim();
    if (current) return { status: 'has-value', date: today };

    // 공공데이터 키가 있을 때만 국내 자료를 받는다(한국 밖이면 null). 빈 칸을 확인한 뒤라 이미 글이 있는 날에는 요청하지 않는다.
    const key = dataKey();
    const extraPromise = key ? Korea.collect({ key, region: info.region, dateStr: today, cachedArea: info.keep.area, userAgent: USER_AGENT }).catch(() => null) : null;
    const { text, extra } = await getWeatherText(lat, lon, tz, today, extraPromise); // 실패하면 예외 → 다음 예약 때 비어 있으면 다시 시도
    await notion.pages.update({ page_id: page.id, properties: { [daily.key]: { rich_text: [{ text: { content: text } }] } } });
    if (!extra) return { status: 'created', date: today, text };
    console.log(`[weather.data] dust=${extra.status.dust} warn=${extra.status.warn}`); // 상태값만 남긴다(주소·키·응답 없음)
    await rememberData(notion, info.region, extra);
    return { status: 'created', date: today, text, publicData: extra.status };
}

// ---------- 지역 이름 검색 ----------
let lastSearchAt = 0;
function shortLabel(displayName) {
    const parts = String(displayName).split(', ').map(s => s.trim()).filter(s => s && !/^\d+(-\d+)?$/.test(s));
    const picked = parts.length > 4 ? [parts[0], ...parts.slice(-3)] : parts;
    return picked.join(', ').slice(0, 80);
}

async function searchRegion(q) {
    const wait = 1100 - (Date.now() - lastSearchAt); // 이용 조건: 초당 1회 이하
    if (wait > 0) await delay(wait);
    lastSearchAt = Date.now();
    const url = `${NOMINATIM_URL}?q=${encodeURIComponent(q)}&format=jsonv2&limit=5&accept-language=ko`;
    const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`Nominatim HTTP ${r.status}`);
    const arr = await r.json();
    const seen = new Set();
    const out = [];
    for (const x of Array.isArray(arr) ? arr : []) {
        const lat = Number(x.lat), lon = Number(x.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const item = { label: shortLabel(x.display_name || x.name || ''), lat: Number(lat.toFixed(4)), lon: Number(lon.toFixed(4)) };
        const k = `${item.label}|${item.lat}|${item.lon}`;
        if (!item.label || seen.has(k)) continue;
        seen.add(k);
        out.push(item);
    }
    return out;
}

module.exports = async (req, res) => {
    const { key } = req.query;
    const hasKey = !!process.env.WIDGET_SECRET && key === process.env.WIDGET_SECRET;
    // Vercel 예약 실행은 사용자마다 다른 비밀번호를 붙일 수 없어 헤더로만 구분한다 → 이 경로는 '오늘 날씨 입력'만 할 수 있다.
    const isCron = req.headers['user-agent'] === 'vercel-cron/1.0';
    if (!hasKey && !isCron) {
        console.warn(`[weather.auth] 거절: 비밀번호·예약 표시 없음 vercel-cron=false authorization헤더=${!!req.headers.authorization}`); // 진단용(값은 남기지 않음)
        return res.status(401).json({ success: false, error: '⛔ 접근 권한이 없습니다.' });
    }

    const action = hasKey ? String(req.query.action || 'run') : 'run';
    const { NOTION_TOKEN } = Config.ENV;

    try {
        if (action === 'search') {
            const q = String(req.query.q || '').trim();
            if (q.length < 2 || q.length > 60) return res.status(400).json({ success: false, error: '검색어는 2~60자로 입력해 주세요.' });
            try { return res.status(200).json({ success: true, results: await searchRegion(q) }); }
            catch (e) {
                console.error(`[weather.search] ${String(e.message).slice(0, 100)}`);
                return res.status(502).json({ success: false, error: '지역 검색 서비스가 응답하지 않습니다. 좌표 직접 입력을 쓰거나 잠시 후 다시 시도해 주세요.' });
            }
        }

        if (!NOTION_TOKEN) return res.status(500).json({ success: false, error: '필수 환경변수(NOTION_TOKEN)가 누락되었습니다.' });
        const notion = new Client({ auth: NOTION_TOKEN, timeoutMs: 30000, notionVersion: '2022-06-28' });

        if (action === 'status') {
            const info = await loadSettings(notion);
            const publicData = dataKey() ? (info.keep && info.keep.data) || {} : undefined; // 키가 없으면 응답에 넣지 않는다
            const missed = await cronMissed(notion, info); // 기준을 남길 수 있어 읽은 직후에 한다
            return res.status(200).json({ success: true, stateDb: stateDbLabel(info), enabled: !!info.enabled, region: info.region || null, property: await propertyStatus(notion), publicData, cronMissed: missed });
        }

        if (action === 'save') {
            const v = validateRegion(req.query);
            if (v.error) return res.status(400).json({ success: false, error: v.error });
            const info = await loadSettings(notion);
            if (info.state === 'no-state-db') return res.status(400).json({ success: false, error: 'Vercel 환경변수 SYNC_STATE_DB_ID(자동백업 기록용 DB)가 필요합니다.' });
            if (info.state === 'bad-state-db') return res.status(400).json({ success: false, error: '자동백업 기록용 DB를 열 수 없거나 제목·텍스트 속성이 없습니다.' });
            const { since, cronAt } = info.keep; // 지역 정보·조회 상태만 지우고 예약 확인용 시각은 남긴다
            await saveSettings(notion, info, { enabled: info.enabled, region: v.value, keep: { since, cronAt } }); // 켜짐 값은 그대로 둔다
            return res.status(200).json({ success: true, region: v.value, enabled: !!info.enabled });
        }

        if (action === 'toggle') {
            const on = String(req.query.on);
            if (on !== '1' && on !== '0') return res.status(400).json({ success: false, error: '켜기·끄기 값이 올바르지 않습니다.' });
            const info = await loadSettings(notion);
            if (info.state === 'no-state-db') return res.status(400).json({ success: false, error: 'Vercel 환경변수 SYNC_STATE_DB_ID(자동백업 기록용 DB)가 필요합니다.' });
            if (info.state === 'bad-state-db') return res.status(400).json({ success: false, error: '자동백업 기록용 DB를 열 수 없거나 제목·텍스트 속성이 없습니다.' });
            const enabled = on === '1';
            const keep = enabled ? { ...info.keep, since: nowIso() } : info.keep; // 켠 시각부터 예약 호출을 기다린다
            await saveSettings(notion, info, { enabled, region: info.region, keep }); // 지역은 그대로 둔다
            // 켤 때 Weather Text 속성 상태를 같이 알려 준다(없으면 화면이 허가를 물어본다). 점검만 하고 쓰지 않는다.
            const publicData = dataKey() ? info.keep.data || {} : undefined;
            return res.status(200).json({ success: true, enabled, region: info.region || null, property: enabled ? await propertyStatus(notion) : undefined, publicData });
        }

        if (action === 'add-property') {
            // 상태를 바꾸는 요청이라 POST 만 받는다. 화면은 정해진 항목 키만 보낸다(DB ID·속성 이름은 받지 않는다).
            if (req.method !== 'POST') return res.status(405).json({ success: false, error: '허용되지 않는 요청입니다.' });
            let body = req.body;
            if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
            const item = body && typeof body === 'object' ? body.item : undefined;
            if (typeof item !== 'string' || !Object.prototype.hasOwnProperty.call(Schema.ADDABLE, item)) return res.status(400).json({ success: false, error: '추가할 항목이 올바르지 않습니다.' });
            const dailyDbId = await getDailyDbId(notion);
            if (!dailyDbId) return res.status(400).json({ success: false, error: 'Daily DB를 찾지 못했어요. DAILY_DB_ID를 확인해 주세요.' });
            try {
                const r = await Schema.addIfMissing(notion, dailyDbId, Schema.ADDABLE[item]);
                return res.status(200).json({ success: true, added: r.added, property: r.status });
            } catch (e) {
                logError('weather.addProperty', e);
                return res.status(Schema.isPermissionError(e) ? 403 : 500).json({ success: false, error: Schema.isPermissionError(e) ? Schema.PERMISSION_MESSAGE : friendlyError(e) });
            }
        }

        if (action === 'run') {
            const result = await fillToday(notion, { manual: hasKey, cron: isCron });
            console.log(`[weather.run] ${hasKey ? '수동' : '예약'} status=${result.status}${result.date ? ' date=' + result.date : ''}`); // 진단용(날씨 글·지역·키·헤더 값은 남기지 않음)
            return res.status(200).json({ success: true, result });
        }

        return res.status(400).json({ success: false, error: '유효하지 않은 action 입니다.' });
    } catch (err) {
        // 예약 실행이 실패해도 다음 예약에서 비어 있으면 다시 시도한다
        return res.status(500).json({ success: false, error: handleError('weather', err) });
    }
};
