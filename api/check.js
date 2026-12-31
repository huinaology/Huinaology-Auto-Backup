const { Client } = require('@notionhq/client');
const { handleError } = require('../lib/errors');
const Schema = require('../lib/property-check');

// DB 연결 테스트: 환경변수에 등록된 DB 들이 열리는지(ID·연결 허용)만 확인한다. 속성 이름은 보지 않는다.
// (속성명 점검은 이 파일과 분리된 별도 애드온 — 구버전 사용자 가이드의 별첨 파일)
export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

    // 접근 키 검사: Notion 호출보다 먼저 하고, 거절할 때는 DB 이름·상태를 싣지 않는다.
    // 키는 x-widget-key 머리글(데스크탑 프로그램) 또는 ?key=(위젯 화면, ASCII 가 아닌 키)로 온다.
    const secret = process.env.WIDGET_SECRET;
    if (!secret) {
        return reject(res, 500, '🚨 [설정 오류] Vercel에 WIDGET_SECRET 환경 변수가 입력되지 않았습니다.');
    }
    if (req.headers['x-widget-key'] !== secret && req.query.key !== secret) {
        return reject(res, 401, '⛔ 접근 권한이 없습니다. 위젯 주소의 ?key= 값(비밀번호)을 확인해 주세요.');
    }

    const token = process.env.NOTION_TOKEN;

    if (!token) {
        return res.status(200).json({
            success: false,
            message: '🚨 [설정 오류] Vercel에 NOTION_TOKEN 환경 변수가 입력되지 않았습니다.'
        });
    }

    const notion = new Client({ auth: token, notionVersion: '2022-06-28' });

    const dbKeys = [
        'ANNUAL_DB_ID', 'DAILY_DB_ID', 'FIN_MONTHLY_DB_ID', 'FIN_WEEKLY_DB_ID',
        'FINANCE_MASTER_DB_ID', 'MEDIA_MASTER_DB_ID', 'MONTHLY_DB_ID',
        'PERSONAL_MASTER_DB_ID', 'WEEKLY_DB_ID', 'TIMELINE_DB_ID', 'POMODORO_DB_ID', 'SYNC_STATE_DB_ID'
    ];

    let results = [];
    let hasError = false;
    let checkedCount = 0;

    for (const key of dbKeys) {
        const dbId = process.env[key];
        
        if (!dbId || dbId.trim() === '') {
            results.push({ 
                name: key, 
                status: 'missing', 
                message: '➖ 미사용 (ID 비어있음 - 스킵됨)' 
            });
            continue;
        }

        checkedCount++;
        try {
            await notion.databases.retrieve({ database_id: dbId });
            results.push({ name: key, status: 'ok', message: '✅ 연결 정상' });
        } catch (error) {
            hasError = true;
            // 노션 오류 원문은 싣지 않는다(고정 문구만, 상세는 서버 로그)
            const rawMsg = String(error.message || '');
            let errorDesc = handleError('check.connection', error);

            if (error.code === 'unauthorized' || rawMsg.includes('API token is invalid')) {
                errorDesc = '토큰 값이 잘못되었거나 형식이 올바르지 않습니다.';
            } else if (error.code === 'object_not_found' || rawMsg.includes('Could not find database')) {
                errorDesc = 'DB ID가 틀렸거나, 노션 페이지 우측 상단 [...]에서 [연결(Connections)]이 누락되었습니다.';
            }
            results.push({ name: key, status: 'error', message: `❌ 실패 (${errorDesc})` });
        }
    }

    // 검사한 DB가 하나도 없으면 에러로 간주
    if (checkedCount === 0) {
        return res.status(200).json({ 
            success: false, 
            details: results,
            message: '⚠️ 하나 이상의 DB ID를 입력해야 합니다.' 
        });
    }

    // 선택 속성(Weather Text) 점검: 읽기만 한다. 없다고 연결 실패로 보지 않는다(success 에 영향 없음).
    // 추가는 화면의 "추가" 버튼(허가) → api/weather.js action=add-property 가 한다.
    res.status(200).json({ success: !hasError, details: results, properties: [{ key: 'weather-text', status: await weatherTextStatus(notion) }] });
}

// 화면은 message 를, 다른 api 파일과 같은 모양을 기대하는 쪽은 error 를 읽는다.
function reject(res, status, message) {
    return res.status(status).json({ success: false, message, error: message });
}

// 상태: 'ok' | 'missing' | 'wrong-type' | 'wrong-name' | 'no-db' | 'unknown'(읽지 못함, 원인은 로그에만). 판정은 lib/property-check.js
async function weatherTextStatus(notion) {
    try {
        const dailyDbId = await Schema.getDailyDbId(notion);
        if (!dailyDbId) return 'no-db';
        const db = await notion.databases.retrieve({ database_id: dailyDbId });
        return Schema.checkProp(db.properties, Schema.ADDABLE['weather-text']).status;
    } catch (e) {
        handleError('check.weatherText', e);
        return 'unknown';
    }
}