// lib/errors.js - 노션 오류를 화면·응답에 싣기 전에 "종류별 고정 문구"로 바꾸는 공통 함수 (원본 하나)
//  * 노션이 돌려주는 오류 원문(DB ID·속성명·요청 내용이 섞일 수 있음)은 화면/응답에 싣지 않는다.
//  * 상세는 서버 로그(console.error)에만 남긴다(길이 제한, 토큰·ID 가리기).
//  * 정상 진행 로그("N개 생성/건너뜀")와 속성명 점검 결과는 오류 원문이 아니므로 이 함수를 거치지 않는다.
const MESSAGES = {
    unauthorized: '노션 토큰이 올바르지 않습니다. Vercel의 NOTION_TOKEN을 확인해 주세요.',
    notFound: 'DB를 찾을 수 없습니다. DB ID와 노션 연결(Connections)을 확인해 주세요.',
    rateLimited: '노션 요청이 많아 잠시 제한됐습니다. 잠시 후 다시 시도해 주세요.',
    validation: '노션 속성 이름이나 형식이 템플릿과 다릅니다. 속성명 점검을 실행해 확인해 주세요.',
    other: '요청을 처리하지 못했습니다. 잠시 후 다시 시도하고, 계속되면 Vercel 로그를 확인해 주세요.',
};

function friendlyError(err) {
    // 위젯이 직접 만든 오류(예: 응답 지연)는 노션 원문이 아니므로 그 문구를 쓴다.
    if (err && typeof err.friendly === 'string') return err.friendly;
    const code = err && err.code;
    const status = err && err.status;
    if (code === 'unauthorized' || status === 401) return MESSAGES.unauthorized;
    if (code === 'object_not_found' || status === 404) return MESSAGES.notFound;
    if (code === 'rate_limited' || status === 429) return MESSAGES.rateLimited;
    if (code === 'validation_error' || status === 400) return MESSAGES.validation;
    return MESSAGES.other;
}

// 서버 로그용: 토큰(secret_·ntn_)과 32자리 ID는 가리고 200자까지만 남긴다.
function scrub(text) {
    return String(text)
        .replace(/\s+/g, ' ')
        .replace(/\b(secret_|ntn_)[A-Za-z0-9_]+/g, '$1***')
        .replace(/\b[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\b/gi, '***')
        .slice(0, 200);
}

function logError(where, err) {
    try {
        const code = err && (err.code || err.status) ? ` (${err.code || err.status})` : '';
        console.error(`[${where}]${code} ${scrub((err && err.message) || err)}`);
    } catch (e) { /* 로그 실패는 무시 */ }
}

// 로그를 남기고 화면에 보여 줄 고정 문구를 돌려준다.
function handleError(where, err) {
    logError(where, err);
    return friendlyError(err);
}

module.exports = { MESSAGES, friendlyError, logError, handleError };
