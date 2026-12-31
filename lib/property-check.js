// lib/property-check.js - 속성 점검·추가 (api/weather.js·api/check.js 가 부른다)
//  - 추가만 한다. 삭제·이름 변경·종류 변경은 하지 않는다.
//  - 대상은 정해진 항목 키(ADDABLE)와 그 항목의 DB(Daily DB)뿐이다. 화면에서 DB ID·속성 이름을 받지 않는다.
//  - 이름이 대소문자·공백만 다르거나 종류가 다르면 추가하지 않고 상태만 알려 준다(같은 이름이 둘이 되거나 노션이 거부할 수 있다).
//  - 속성 이름·종류의 원본은 lib/config.js 의 SCHEMA. 여기서 새로 정하지 않는다.
const Config = require('./config');

// 화면이 보낼 수 있는 항목 키 → 속성 정의. 이 목록에 없는 키는 거부한다.
const ADDABLE = Object.freeze({
    'weather-text': Config.SCHEMA.WEATHER_TEXT
});

const normalize = (s) => String(s).toLowerCase().replace(/[\s_-]/g, '');

// 속성 하나의 상태: { status: 'ok' | 'missing' | 'wrong-type' | 'wrong-name', key }
//   ok          이름이 정확히 같고 종류도 맞음
//   wrong-type  이름이 정확히 같은데 종류가 다름
//   wrong-name  이름이 대소문자·공백·_·- 만 다른 속성이 있음 (위젯은 정확한 이름만 읽고 쓴다)
//   missing     없음 → 추가할 수 있음
function checkProp(props, spec) {
    const all = props || {};
    if (Object.prototype.hasOwnProperty.call(all, spec.name)) {
        return all[spec.name].type === spec.type ? { status: 'ok', key: spec.name } : { status: 'wrong-type', key: spec.name };
    }
    const near = Object.keys(all).find(k => normalize(k) === normalize(spec.name));
    return near ? { status: 'wrong-name', key: near } : { status: 'missing', key: null };
}

// 없을 때만 추가한다. 지금 DB 를 다시 읽어 확인한 뒤 쓰므로, 이미 추가된 뒤 다시 눌러도 같은 속성이 두 개가 되지 않는다.
// 반환: { added: boolean, status }  (added 가 false 면 노션에 아무것도 쓰지 않은 것)
async function addIfMissing(notion, dbId, spec) {
    const db = await notion.databases.retrieve({ database_id: dbId });
    const now = checkProp(db.properties, spec);
    if (now.status !== 'missing') return { added: false, status: now.status };
    await notion.databases.update({ database_id: dbId, properties: { [spec.name]: { [spec.type]: {} } } });
    return { added: true, status: 'ok' };
}

// DAILY_DB_ID 가 비어 있으면 제목으로 찾는다 (같이 고칠 곳: api/cron.js getOrSearchDbId). api/weather.js·api/check.js 가 함께 쓴다.
async function getDailyDbId(notion) {
    const env = (Config.ENV.DAILY_DB_ID || '').trim();
    if (env) return env;
    try {
        const res = await notion.search({ filter: { property: 'object', value: 'database' } });
        const hit = res.results.find(db => (db.title || []).map(t => t.plain_text).join('').replace(/20\d\d_Store/gi, '').trim().toLowerCase().includes('daily archive'));
        return hit ? hit.id : null;
    } catch (e) { return null; }
}

// 추가 실패 때 화면에 보여 줄 고정 문구. 노션 원문은 싣지 않는다(상세는 호출한 쪽이 로그로 남긴다).
const PERMISSION_MESSAGE = '노션 연결에 수정 권한이 없어요. 연결 설정의 콘텐츠 수정·삽입 권한을 확인해 주세요.';
const isPermissionError = (e) => !!e && (e.code === 'restricted_resource' || e.status === 403);

module.exports = { ADDABLE, checkProp, addIfMissing, getDailyDbId, PERMISSION_MESSAGE, isPermissionError };
