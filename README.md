# 🌸 Huinaology-Auto-Backup Widget
휘나올로지 게으른 맥시멀리스트를 위한 노션 템플릿 사용자를 위한 자동 백업 연결 시스템.
휘나올로지 노션 템플릿의 구조에 맞춰 설계되어 데이터를 안전하게 백업하고, 페이지를 자동으로 생성 및 연결해주는 위젯입니다.
All-in-One 템플릿 사용자는 물론, 단일 템플릿 구매자도 사용하실 수 있습니다.

📋 **[업데이트 내역 보기](CHANGELOG.md)** — 버전별 날짜, 바뀐 기능, 바꿀 파일

> ### ⚠️ 설치 전에 꼭 확인해 주세요
> **구매하신(무료 버전은 받으신) 노션 안에 포함된 설치 가이드**를 먼저 열고, 그 순서대로 설치해 주세요.
> 이 문서에는 설치에 필요한 내용이 모두 담겨 있지 않습니다.

2027년 이전 버전 사용자의 경우, 위젯이 올바르게 작동할 수 있도록 기존 속성의 이름을 정리해야 올바르게 작동합니다.
구매 링크에 포함된 업데이트에 따라 속성명을 정리하신 후, 위젯을 설정 해 주시기 바랍니다.
(속성명 점검 도구는 구매처 노션의 **구버전 사용자 가이드**에 별첨 파일로 제공됩니다. 정리 방법은 '**속성명 정리 가이드**'를 참고하세요.)

가입부터 막막하시다면 구매처 노션 가이드의 **'AI 설치 매뉴얼'** 전체를 평소 쓰시는 AI에게 붙여넣고 "이 문서대로 처음부터 한 단계씩 같이 설치해 주세요"라고 요청해 보세요.

## 🚀 준비
1. 노션 개발자 센터에서 노션 API 발급 (https://app.notion.com/developers/connections)
2. Github 계정 생성 (https://github.com/)
3. Vercel 계정 생성 (https://vercel.com/)

### 🛠️ 위젯 업데이트 방법 (Update Guide)
위젯 설정 탭에서 새로운 버전 알람이 뜰 경우, [업데이트 내역](CHANGELOG.md)에서 바뀐 기능을 확인한 뒤 필요하면 아래 방법으로 업데이트하실 수 있습니다.

#### ① 한 번 클릭 업데이트 (권장)
1. **처음 한 번만**: 내 GitHub 저장소에서 **[Add file] ➔ [Create new file]**을 누르고, 이름 칸에 `.github/workflows/update.yml`을 그대로 입력한 뒤 원본 저장소의 같은 파일 내용을 붙여넣고 저장합니다. (v1.1.0보다 이전 버전을 쓰고 계신 경우에만 필요합니다.)
2. 내 저장소의 **Actions** 탭 ➔ 왼쪽 **위젯 업데이트** ➔ **Run workflow**를 누르고, 나타나는 초록색 **Run workflow** 버튼을 한 번 더 누릅니다.
3. 잠시 뒤 Vercel이 자동으로 다시 배포합니다. 1~2분 안에 시작되지 않으면 Vercel의 **Deployments**에서 **Redeploy**를 눌러 주세요.

- 바뀌는 것은 위젯 코드와 안내 파일(`api`·`lib`·`index.html`·`vercel.json`·`package.json`·README·업데이트 내역·LICENSE)뿐입니다. 노션 토큰·비밀번호·환경변수와 `headers` 폴더는 그대로입니다.
- 위 파일을 직접 고쳐 쓰셨다면 원본 내용으로 바뀝니다. 되돌리려면 GitHub의 **Commits**에서 "위젯 업데이트" 커밋을 열고 **Revert**를 누르세요.
- 이미 최신이면 아무것도 저장하지 않고 끝납니다.

#### ② 직접 복사해서 업데이트 (대체 방법)
1. [깃허브 원본 저장소](https://github.com/huinaology/Huinaology-Auto-Backup)로 이동합니다.
2. 업데이트 내역의 **바꿀 파일**을 하나씩 클릭하여 들어간 뒤, 전체 코드를 복사(Ctrl+A 후 Ctrl+C)합니다.
3. 사용자 본인의 깃허브 저장소로 이동하여 동일한 파일을 엽니다.
4. 우측 상단의 **[Edit this file]** (연필 아이콘)을 누르고 기존 코드를 지운 뒤 새 코드를 붙여넣습니다.
5. 페이지 하단의 **[Commit changes...]** 버튼을 눌러 저장합니다.
6. 업데이트 내역에 **새로 만들 파일**이 있으면, 내 저장소에서 **[Add file] ➔ [Create new file]**을 누르고 이름 칸에 `lib/weather.js`처럼 폴더까지 그대로 입력한 뒤 원본 코드를 붙여넣고 저장합니다. (`vercel.json`도 바꿀 파일에 있으면 꼭 함께 바꿔 주세요. 자동 실행 일정이 들어 있습니다.)
7. [Vercel 대시보드](https://vercel.com/dashboard)로 이동해 해당 프로젝트의 [**Deployments] ➔ [...] ➔ [Redeploy**]를 누르면 끝납니다. 새 API 발급이나 환경변수 추가는 필요 없는 업데이트가 대부분이며, 필요하면 업데이트 내역에 적습니다.

#### 🚀 1초 만에 내 노션과 연결하기
아래 버튼을 누르면 Vercel을 통해 위젯이 무료로 자동 배포됩니다.
(배포 과정에서 Notion API 토큰과 백업할 DB ID 입력창이 나타납니다.)

**버튼을 누르기 전에** 노션의 설치 가이드를 먼저 열고, 입력할 값은 가이드에서 확인해 주세요.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/huinaology/Huinaology-Auto-Backup&env=WIDGET_SECRET,NOTION_TOKEN,ANNUAL_DB_ID,MONTHLY_DB_ID,WEEKLY_DB_ID,DAILY_DB_ID,FIN_MONTHLY_DB_ID,FIN_WEEKLY_DB_ID,PERSONAL_MASTER_DB_ID,FINANCE_MASTER_DB_ID,MEDIA_MASTER_DB_ID,TIMELINE_DB_ID,POMODORO_DB_ID,SYNC_STATE_DB_ID)

## 🌤️ 날씨 자동 입력
설정 탭에서 날씨 자동 입력을 켜고(기본은 꺼짐) 지역을 저장하면, 매일 그 지역의 오늘 날씨가 Daily DB의 텍스트 속성에 자동으로 입력됩니다. 새 API 키나 환경변수는 필요 없습니다(기존 `SYNC_STATE_DB_ID`로 지역을 저장). 이미 글이 있으면 덮어쓰지 않습니다. 자동 입력은 한국 시간 약 07:20·10:20(UTC 22:20·01:20, 최대 1시간 오차)에 실행되고 "그 지역의 현지 낮 1시 전"에만 쓰므로, 대략 UTC-1 ~ UTC+13(유럽·중동·아시아·오세아니아)에서 자동으로 들어갑니다. 미주 등 그 밖의 지역은 설정 탭의 **오늘 날씨 넣기** 버튼으로 넣어 주세요. 속성이 없으면 켤 때(또는 DB 연결 상태 확인에서) 허가를 받고 만들어 줍니다. 날씨 데이터: Based on data from [MET Norway](https://api.met.no/) ([NLOD 2.0](https://data.norge.no/nlod/en/2.0/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). 지역 검색: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

(선택) 공공데이터포털 인증키(`DATA_GO_KR_KEY`)를 넣으면 한국 지역의 날씨 글에 실측 미세먼지와 기상특보가 더해집니다. 키가 없으면 달라지는 것이 없습니다. [공공데이터포털](https://www.data.go.kr/)에서 아래 데이터 출처의 서비스 3개에 각각 활용신청을 하고, Vercel 환경변수(Production)에 키를 넣은 뒤 Redeploy 합니다. 공휴일용 `KASI_API_KEY`가 있으면 그 키를 같이 씁니다(활용신청 3개는 필요). 특보는 저장한 지역이 대상에 확실히 들어갈 때만 표시하므로, 중요한 특보는 기상청에서 직접 확인하세요. 데이터 출처: 환경부·한국환경공단([에어코리아 측정소정보](https://www.data.go.kr/data/15073877/openapi.do) · [대기오염정보](https://www.data.go.kr/data/15073861/openapi.do), 실시간 값은 확정 전 자료), 기상청([기상특보 조회서비스](https://www.data.go.kr/data/15000415/openapi.do)).

## 📦 노션 블록 한도 (무료 요금제는 꼭 확인)
- [노션 공식 안내](https://www.notion.com/help/understanding-block-usage)(2026-11-30 확인) 기준, 무료 워크스페이스의 블록 한도는 **1명이면 5,000개, 2명 이상이면 1,000개**입니다.
- 노션은 [2026년 11월 23일 이후에 만든 워크스페이스에는 무료 요금제 제한이 적용될 수 있다](https://www.notion.com/help/file-storage-limits-in-notion)고 안내합니다. 그 전에 만든 워크스페이스에 적용되는지는 분명하지 않으며, 정책은 언제든 바뀔 수 있습니다.
- 위젯이 만든 페이지와 내용도 한도에 포함되고, 삭제해도 사용한 블록 수는 줄지 않습니다.
- **1년치(365일) 페이지 생성, 1년치 24시간 타임라인(8,760페이지) 생성, Auto_fill 덮어쓰기 반복**은 한도를 빠르게 소모할 수 있습니다. 무료 사용자는 필요한 기간만 나눠 만들고, 노션 설정에서 사용량을 확인하세요.
- 유료 요금제에는 블록 한도가 없습니다.

---
© 2026 Huinaology. 사용 조건은 [LICENSE](LICENSE) 파일을 확인하세요. 소스·문서·템플릿 구조의 재배포·재판매·유사 제품 제작을 금지합니다.
