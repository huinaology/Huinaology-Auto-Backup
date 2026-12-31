// lib/korea-data.js - 공공데이터포털 키를 넣은 사람에게만 쓰는 국내 자료: 에어코리아 실측 미세먼지 · 기상청 특보 (api/weather.js)
//  * 키가 없으면 이 파일의 함수는 아무 요청도 보내지 않는다(api/weather.js 가 부르지 않는다).
//  * 보안: serviceKey 가 든 주소, 응답 원문, fetch 오류 문구는 로그·화면 어디에도 남기지 않는다(정해진 짧은 상태값만).
//  * 여기의 함수는 예외를 밖으로 던지지 않는다. 조회에 실패해도 기본 날씨 글은 그대로 입력돼야 한다.
const STATION_URL = 'https://apis.data.go.kr/B552584/MsrstnInfoInqireSvc/getMsrstnList';
const AIR_URL = 'https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty';
const WARN_URL = 'https://apis.data.go.kr/1360000/WthrWrnInfoService/getPwnStatus';
const REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';

const TOTAL_BUDGET_MS = 20000; // 이 파일의 요청을 모두 합친 시간 제한 (Vercel 함수 제한 60초 안)
const REQUEST_MS = 8000;       // 요청 1건 시간 제한
const MAX_STATIONS = 3;        // 가까운 측정소를 몇 곳까지 시도할지
const MAX_STATION_KM = 30;     // 이보다 먼 측정소 값은 그 지역 값으로 보지 않는다
const MIN_HOURS = 6;           // 오늘 실측이 이 시간 수보다 적으면 미세먼지를 생략한다

// Encoding 키(%XX)를 넣어도, Decoding 키를 넣어도 동작하도록 항상 디코딩된 값으로 맞춘다.
function normalizeKey(raw) {
    const k = String(raw || '').trim();
    if (!k) return null;
    if (k.includes('%')) {
        try { return decodeURIComponent(k); } catch (e) { return k; }
    }
    return k;
}

// 1차 판정(요청 전): 한국 좌표 범위 + 시간대 Asia/Seoul. 2차 판정은 좌표의 국가 코드(area.cc).
const looksKorean = (lat, lon, tz) => tz === 'Asia/Seoul' && lat >= 33 && lat <= 38.65 && lon >= 124.5 && lon <= 131.9;

class DataError extends Error {
    constructor(code) { super(code); this.code = code; } // code: 'apply' | 'limit' | 'fail'
}

async function request(url, deadline, headers) {
    const ms = Math.min(REQUEST_MS, deadline - Date.now());
    if (ms < 500) throw new DataError('fail');
    try {
        const r = await fetch(url, { headers, signal: AbortSignal.timeout(ms) });
        return { status: r.status, body: await r.text() };
    } catch (e) { throw new DataError('fail'); }
}

// 공공데이터포털 요청 1건. 정상 JSON 이면 response.body(자료 없음이면 {}), 아니면 DataError.
async function callData(base, key, params, deadline) {
    const url = `${base}?serviceKey=${encodeURIComponent(key)}&${new URLSearchParams(params).toString()}`;
    const { status, body } = await request(url, deadline);
    let json = null;
    try { json = JSON.parse(body); } catch (e) { json = null; }
    const head = json && json.response && json.response.header;
    const code = head ? String(head.resultCode) : ((body.match(/<returnReasonCode>\s*(\d+)\s*<\/returnReasonCode>/) || [])[1] || null);
    // 활용신청을 안 했거나 키가 틀리면: HTTP 401/403, 또는 오류 코드 20(접근 거부)·30(미등록 키)·31(기한 만료)
    if (status === 401 || status === 403 || ['20', '30', '31'].includes(code) || /SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_ACCESS_DENIED/.test(body)) throw new DataError('apply');
    if (status === 429 || code === '22' || /LIMITED_NUMBER_OF_SERVICE_REQUESTS/.test(body)) throw new DataError('limit');
    if (status !== 200 || !json) throw new DataError('fail');
    if (code === '03') return {}; // 자료 없음
    if (code !== '00' || !json.response.body) throw new DataError('fail');
    return json.response.body;
}

const itemsOf = (body) => {
    const items = body && body.items;
    if (Array.isArray(items)) return items;
    const inner = items && items.item;
    return Array.isArray(inner) ? inner : inner ? [inner] : [];
};

// ---------------------------------------------------------------------
// 미세먼지: 가까운 측정소 고르기(측정소정보, 좌표는 WGS84) → 오늘 시간별 실측 평균
// ---------------------------------------------------------------------
function kmBetween(lat1, lon1, lat2, lon2) {
    const rad = Math.PI / 180;
    const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(a));
}

// 측정소 이름만으로 조회하므로 이름이 겹치는 측정소는 고르지 않는다(다른 지역 값이 섞일 수 있음). 도로변 측정망도 뺀다.
function nearestStations(items, lat, lon) {
    const seen = new Map();
    items.forEach(s => seen.set(s.stationName, (seen.get(s.stationName) || 0) + 1));
    const out = [];
    for (const s of items) {
        let la = Number(s.dmX), lo = Number(s.dmY); // 공식 표기: dmX·dmY = WGS84 (예시값은 X=위도, Y=경도)
        if (la > 90) [la, lo] = [lo, la];
        if (!s.stationName || !s.dmX || !s.dmY || !Number.isFinite(la) || !Number.isFinite(lo)) continue;
        if (seen.get(s.stationName) > 1 || String(s.mangName || '').includes('도로변')) continue;
        const km = kmBetween(lat, lon, la, lo);
        if (km <= MAX_STATION_KM) out.push({ name: s.stationName, km });
    }
    return out.sort((a, b) => a.km - b.km).slice(0, MAX_STATIONS).map(s => s.name);
}

// dataTime 은 "2026-10-03 24:00" 처럼 자정을 24시로 적으므로 날짜 부분만 비교한다.
function aggregateAirItems(items, dateStr) {
    const pm10 = [], pm25 = [];
    const num = (v) => ((typeof v === 'string' || typeof v === 'number') && /^\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) : null);
    items.forEach(it => {
        if (!String(it.dataTime || '').startsWith(dateStr)) return;
        const a = num(it.pm10Value), b = num(it.pm25Value);
        if (a !== null) pm10.push(a);
        if (b !== null) pm25.push(b);
    });
    const mean = (arr) => (arr.length >= MIN_HOURS ? arr.reduce((x, y) => x + y, 0) / arr.length : null);
    return { pm10: mean(pm10), pm25: mean(pm25) };
}

// 반환: { status: 'ok' | 'apply-station' | 'apply-air' | 'limit' | 'fail', air: {pm10, pm25} | null }
async function fetchDust(key, lat, lon, dateStr, deadline) {
    let names;
    try {
        const body = await callData(STATION_URL, key, { returnType: 'json', numOfRows: '1000', pageNo: '1' }, deadline);
        const items = itemsOf(body);
        if (!items.length) return { status: 'fail', air: null };
        names = nearestStations(items, lat, lon);
    } catch (e) { return { status: e.code === 'apply' ? 'apply-station' : e.code || 'fail', air: null }; }

    let answered = false, lastError = null;
    for (const stationName of names) {
        try {
            const body = await callData(AIR_URL, key, { returnType: 'json', numOfRows: '100', pageNo: '1', stationName, dataTerm: 'DAILY', ver: '1.3' }, deadline);
            answered = true;
            const air = aggregateAirItems(itemsOf(body), dateStr);
            if (air.pm10 !== null || air.pm25 !== null) return { status: 'ok', air };
        } catch (e) {
            if (e.code === 'apply') return { status: 'apply-air', air: null };
            lastError = e.code || 'fail';
            if (lastError === 'limit') break;
        }
    }
    // 가까운 측정소가 없거나 실측이 모자라면 정상(미세먼지만 생략), 응답을 한 번도 못 받았으면 조회 실패
    return { status: !answered && lastError ? lastError : 'ok', air: null };
}

const GRADES = ['좋음', '보통', '나쁨', '매우 나쁨'];
const gradeOf = (v, limits) => {
    const i = limits.findIndex(l => v <= l);
    return i === -1 ? limits.length : i;
};

// 글에 넣을 표현과 등급(0~3). 자료가 없으면 null
function describeDust(air) {
    if (!air || (!Number.isFinite(air.pm10) && !Number.isFinite(air.pm25))) return null;
    const r10 = Number.isFinite(air.pm10) ? gradeOf(air.pm10, [30, 80, 150]) : -1;
    const r25 = Number.isFinite(air.pm25) ? gradeOf(air.pm25, [15, 35, 75]) : -1;
    const rank = Math.max(r10, r25);
    let label;
    if (r10 < 0) label = `초미세먼지 ${GRADES[r25]}`;
    else label = r25 > r10 ? `미세먼지 ${GRADES[r10]} (초미세 ${GRADES[r25]})` : `미세먼지 ${GRADES[r10]}`;
    return { label, rank, grade: GRADES[rank] };
}

// ---------------------------------------------------------------------
// 저장한 좌표가 어느 시·도 / 시·군 / 구인지 (OpenStreetMap Nominatim, 좌표가 바뀔 때만 1번 → 설정 줄에 저장)
// ---------------------------------------------------------------------
// 특보문과 주소에서 쓰는 시·도 이름들
const SIDO = {
    '서울': ['서울특별시', '서울'], '부산': ['부산광역시', '부산'], '대구': ['대구광역시', '대구'], '인천': ['인천광역시', '인천'],
    '광주': ['광주광역시', '광주', '전남광주통합특별시', '전남광주통합시'], '전남': ['전라남도', '전남', '전남광주통합특별시', '전남광주통합시'],
    '대전': ['대전광역시', '대전'], '울산': ['울산광역시', '울산'], '세종': ['세종특별자치시', '세종특별자치도', '세종시', '세종'],
    '경기': ['경기도'], '강원': ['강원특별자치도', '강원자치도', '강원도'], '충북': ['충청북도', '충북'], '충남': ['충청남도', '충남'],
    '전북': ['전북특별자치도', '전북자치도', '전라북도', '전북'], '경북': ['경상북도', '경북'], '경남': ['경상남도', '경남'],
    '제주': ['제주특별자치도', '제주도', '제주']
};

// 광역시의 특보 권역(기상청 특보구역 표: https://www.weather.go.kr/w/forecast/guide/wrn-area.do, 2026-12-28 확인)
const ZONES = {
    '서울': {
        '동남권': '강동 송파 강남 서초', '동북권': '도봉 노원 강북 성북 동대문 중랑 성동 광진',
        '서남권': '강서 양천 구로 영등포 동작 관악 금천', '서북권': '은평 종로 마포 서대문 중 용산'
    },
    '부산': { '동부': '기장 해운대 수영 남', '중부': '금정 북 동래 연제 부산진 사상', '서부': '강서 사하 영도 서 동 중' },
    '대구': { '중부': '중 동 서 남 북 수성 달서', '달성': '달성', '군위': '군위' },
    '인천': { '남부': '동 미추홀 연수 남동', '북부': '서 부평 계양', '강화': '강화', '옹진': '옹진' }, // 중구는 영종/남부로 갈려 정하지 않는다
    '광주': { '서부': '광산', '동부': '동 서 남 북' },
    '울산': { '동부': '북 동 중 남', '서부': '울주' }
};
const CITY_METROS = ['대전', '세종']; // 시 전체가 특보 지역 하나
// 도의 특보 지역(시·군). "OO 제외" 표기를 읽을 때 제외된 곳이 내 지역이 아님을 확인하는 데 쓴다.
const CITIES = {
    '경기': '광명 과천 안산 시흥 부천 김포 강화 동두천 연천 포천 가평 고양 양주 의정부 수원 성남 안양 구리 남양주 오산 평택 군포 의왕 하남 이천 안성 화성 광주 옹진 파주 용인 여주 양평',
    '강원': '태백 영월 횡성 원주 철원 화천 춘천 동해 삼척 속초 고성 양양 평창 강릉 정선 홍천 양구 인제',
    '충북': '보은 괴산 옥천 영동 충주 제천 진천 음성 단양 증평 청주',
    '충남': '천안 공주 아산 논산 금산 부여 청양 예산 태안 당진 서산 서천 계룡 보령 홍성 대전 세종',
    '전북': '고창 김제 완주 진안 무주 장수 임실 순창 익산 정읍 전주 남원 부안 군산',
    '전남': '광주 담양 장성 화순 보성 여수 광양 순천 장흥 강진 영암 함평 목포 신안 진도 영광 나주 곡성 구례 고흥 해남 완도 무안',
    '경북': '구미 영천 경산 청도 고령 성주 칠곡 상주 문경 예천 영주 의성 청송 울릉 영덕 포항 김천 안동 영양 봉화 울진 경주 군위 대구',
    '경남': '양산 창원 김해 밀양 의령 함안 창녕 진주 통영 사천 거제 고성 남해 하동 산청 함양 거창 합천 부산 울산',
    '제주': '제주 서귀포'
};
// 이름에 시·군이 드러나지 않는 섬 구역 → 속한 시·군
const ISLANDS = { '흑산도.홍도': '신안', '거문도.초도': '여수', '추자도': '제주', '울릉도.독도': '울릉', '서해5도': '옹진', '백령도.대청도': '옹진', '연평도.우도': '옹진' };

const sidoKeyOf = (name) => Object.keys(SIDO).find(k => SIDO[k].includes(name)) || null;

// Nominatim address → { cc, sido, city, gu } (모르는 값은 null)
function areaFromAddress(a) {
    const cc = String((a && a.country_code) || '').toLowerCase() || null;
    if (cc !== 'kr') return { cc, sido: null, city: null, gu: null };
    const top = [a.state, a.province, a.city].filter(Boolean);
    const gu = typeof a.borough === 'string' && a.borough.endsWith('구') ? a.borough : null;
    let sido = null;
    if (top.includes('전남광주통합특별시')) {
        sido = gu && /^광주/.test(String(a.city || '')) ? '광주' : '전남';
    } else {
        for (const v of top) { sido = sidoKeyOf(v); if (sido) break; }
    }
    const city = [a.city, a.county, a.town].find(v => typeof v === 'string' && /[시군]$/.test(v) && !sidoKeyOf(v)) || null;
    return { cc, sido, city, gu };
}

async function fetchArea(lat, lon, userAgent, deadline) {
    try {
        const url = `${REVERSE_URL}?lat=${lat}&lon=${lon}&format=jsonv2&zoom=12&addressdetails=1&accept-language=ko`;
        const { status, body } = await request(url, deadline, { 'User-Agent': userAgent });
        if (status !== 200) return null;
        const j = JSON.parse(body);
        return j && j.address ? { lat, lon, ...areaFromAddress(j.address) } : null;
    } catch (e) { return null; }
}

// 특보와 비교할 "내 지역". 지역을 시·도까지만 고른 경우(저장 이름이 시·도 하나)에는 시·군·구를 모르는 것으로 본다.
function userArea(area, label) {
    if (!area || area.cc !== 'kr' || !area.sido) return null;
    const parts = String(label || '').split(',').map(s => s.trim()).filter(s => s && s !== '대한민국');
    const coarse = parts.length === 1 && !!sidoKeyOf(parts[0]);
    const sido = area.sido;
    const city = !coarse && area.city ? area.city.replace(/[시군]$/, '') : null;
    let zone = null;
    if (CITY_METROS.includes(sido)) zone = sido;
    else if (ZONES[sido] && !coarse) {
        const unit = area.gu || area.city; // 구, 광역시 안의 군(기장·달성·울주·강화 등)
        const name = unit && unit.replace(/[구군]$/, '');
        zone = Object.keys(ZONES[sido]).find(z => ZONES[sido][z].split(' ').includes(name)) || null;
    }
    return { sido, city: ZONES[sido] || CITY_METROS.includes(sido) ? null : city, county: city, zone };
}

// ---------------------------------------------------------------------
// 기상특보 현황 (getPwnStatus 의 t6 = 특보발효현황. 예비특보 t7 은 읽지 않는다)
//   "o 대설주의보 : 경기도(연천, 포천), 강원도(철원, 홍천평지), 울릉도.독도" 처럼 온다.
//   원칙: 내 지역이 확실히 들어 있을 때만 표시한다. 애매하면 표시하지 않는다.
// ---------------------------------------------------------------------
// 괄호 밖의 쉼표로만 나눈다
function splitTop(text) {
    const out = [];
    let depth = 0, cur = '';
    for (const ch of text) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        if (ch === ',' && depth === 0) { out.push(cur); cur = ''; }
        else cur += ch;
    }
    out.push(cur);
    return out.map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

const isMetro = (sido) => !!ZONES[sido] || CITY_METROS.includes(sido);

// 그 토큰이 내 지역 전체를 가리키는가
function isMine(token, me, topIsOwn) {
    const t = token.replace(/ /g, '');
    if (isMetro(me.sido)) {
        if (CITY_METROS.includes(me.sido)) return t === me.sido;
        if (t === me.sido) return true; // 다른 시·도 괄호 안에 "광주"처럼 적힌 경우
        if (!me.zone) return false;
        if (t === me.sido + me.zone) return true;
        return topIsOwn && me.sido !== '광주' && t === me.zone; // 광주는 전남과 묶여 "동부"만으로는 알 수 없다
    }
    if (!me.city) return false;
    return t === me.city || t === `${me.city}시` || t === `${me.city}군` || (me.city === '울릉' && t === '울릉도.독도');
}

// "OO 제외" 목록의 토큰이 확실히 내 지역이 아닌 곳인가 (모르는 이름이면 false)
function isOtherArea(token, me) {
    const t = token.replace(/\([^()]*\)/g, '').replace(/제외\s*$/, '').replace(/ /g, '');
    if (!t) return false;
    if (ZONES[me.sido]) {
        const z = t.startsWith(me.sido) ? t.slice(me.sido.length) : t;
        return !!me.zone && z !== me.zone && Object.prototype.hasOwnProperty.call(ZONES[me.sido], z);
    }
    if (!me.city || CITY_METROS.includes(me.sido)) return false;
    if (t.startsWith('제주도')) return false; // "제주도산지"처럼 섬 전체에 걸친 구역은 내 지역이 아니라고 할 수 없다
    if (ISLANDS[t]) return ISLANDS[t] !== me.city;
    const found = (CITIES[me.sido] || '').split(' ').filter(c => t.startsWith(c)).sort((a, b) => b.length - a.length)[0];
    return !!found && found !== me.city && !t.startsWith(me.city);
}

// "경기도(연천, 포천)" 항목 하나에 내 지역이 들어 있는가
function entryApplies(entry, me) {
    const m = entry.replace(/\.$/, '').match(/^([^()]+?)\s*(?:\((.*)\))?$/);
    if (!m) return false;
    const name = m[1].replace(/ /g, ''), inner = m[2];
    if (name === '울릉도.독도') return me.city === '울릉';
    const own = SIDO[me.sido].includes(name);
    const tokens = inner === undefined ? null : splitTop(inner);
    if (!own) {
        // 광역시가 이웃 도의 괄호 안에 적히는 경우 (예: "충청남도(대전, 세종)", "경기도(강화)")
        if (!tokens) return false;
        const host = { '부산': '경남', '울산': '경남', '대구': '경북', '광주': '전남', '대전': '충남', '세종': '충남' }[me.sido];
        const nested = tokens.some(t => t.endsWith('제외'));
        if (host && SIDO[host].includes(name) && !nested) return tokens.includes(me.sido);
        if (me.sido === '인천' && name === '경기도' && !nested && ['강화', '옹진'].includes(me.county)) return tokens.includes(me.county);
        return false;
    }
    // 인천의 강화·옹진은 "인천광역시"만 적힌 특보에 들어가는지 알 수 없어 표시하지 않는다
    if (!tokens) return !(me.sido === '인천' && ['강화', '옹진'].includes(me.county));
    const excluding = tokens.some(t => /제외\s*$/.test(t.replace(/\([^()]*\)/g, '')));
    if (excluding) return tokens.every(t => isOtherArea(t, me));
    if (tokens.some(t => isMine(t, me, true))) return true;
    // 산지/평지로 나뉜 시·군은 둘 다 적혀 있으면 전체
    return !isMetro(me.sido) && !!me.city && tokens.includes(`${me.city}평지`) && tokens.includes(`${me.city}산지`);
}

const WARN_HEAD = /([가-힣]{2,10}(?:주의보|경보))\s*[:：]/g;

// t6 문장 → { found: ['대설주의보', ...], recognized }
function parseWarnings(text, me) {
    const src = String(text || '');
    const heads = [...src.matchAll(WARN_HEAD)];
    const found = [];
    heads.forEach((m, i) => {
        let body = src.slice(m.index + m[0].length, i + 1 < heads.length ? heads[i + 1].index : src.length);
        body = body.split(/※|<|\n\s*[oㅇ○]\s/)[0].replace(/\s+[oㅇ○]\s*$/, '');
        if (splitTop(body).some(e => entryApplies(e, me)) && !found.includes(m[1])) found.push(m[1]);
    });
    found.sort((a, b) => Number(b.endsWith('경보')) - Number(a.endsWith('경보')));
    return { found, recognized: heads.length > 0 || /없\s*음/.test(src) };
}

// 반환: { status: 'ok' | 'apply' | 'limit' | 'fail', warnings: [] }  (collect 에서는 지역을 알 수 없으면 'area')
async function fetchWarnings(key, me, deadline) {
    try {
        const get = (pageNo) => callData(WARN_URL, key, { dataType: 'JSON', numOfRows: '100', pageNo: String(pageNo) }, deadline);
        const first = await get(1);
        let items = itemsOf(first);
        // 최근 7일치가 올 수 있어, 100건이 넘으면 마지막 쪽도 읽고 발표 시각이 가장 늦은 것만 쓴다
        const last = Math.ceil((Number(first.totalCount) || 0) / 100);
        if (last > 1) items = items.concat(itemsOf(await get(last)));
        if (!items.length) return { status: 'ok', warnings: [] };
        const stamp = (x) => `${x.tmFc || ''}-${String(x.tmSeq || 0).padStart(4, '0')}`;
        const latest = items.reduce((a, b) => (stamp(b) > stamp(a) ? b : a));
        const parsed = parseWarnings(latest.t6, me);
        return parsed.recognized ? { status: 'ok', warnings: parsed.found } : { status: 'fail', warnings: [] };
    } catch (e) { return { status: e.code || 'fail', warnings: [] }; }
}

// 저장한 지역 한 곳의 국내 자료를 모은다.
// 반환: null(한국 밖 → 아무 요청 없음) 또는 { air, warnings, area, status: { dust, warn } }
async function collect({ key, region, dateStr, cachedArea, userAgent }) {
    const { lat, lon, tz, label } = region;
    if (!looksKorean(lat, lon, tz)) return null;
    const deadline = Date.now() + TOTAL_BUDGET_MS;
    const cached = cachedArea && cachedArea.lat === lat && cachedArea.lon === lon ? cachedArea : null;
    const area = cached || await fetchArea(lat, lon, userAgent, deadline);
    if (area && area.cc !== 'kr') return null;
    const me = userArea(area, label);
    const [dust, warn] = await Promise.all([
        fetchDust(key, lat, lon, dateStr, deadline),
        me ? fetchWarnings(key, me, deadline) : { status: 'area', warnings: [] }
    ]);
    return { air: dust.air, warnings: warn.warnings, area, status: { dust: dust.status, warn: warn.status } };
}

module.exports = {
    normalizeKey, looksKorean, collect, describeDust, aggregateAirItems, nearestStations,
    areaFromAddress, userArea, parseWarnings
};
