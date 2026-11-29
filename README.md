# 🌸 Huinaology-Auto-Backup Widget
휘나올로지 게으른 맥시멀리스트를 위한 노션 템플릿 사용자를 위한 자동 백업 연결 시스템.
휘나올로지 노션 템플릿의 구조에 맞춰 설계되어 데이터를 안전하게 백업하고, 페이지를 자동으로 생성 및 연결해주는 위젯입니다.
All-in-One 템플릿 사용자는 물론, 단일 템플릿 구매자도 사용하실 수 있습니다.

> ### ⚠️ 설치 전에 꼭 확인해 주세요
> **구매하신(무료 버전은 받으신) 노션 안에 포함된 설치 가이드**를 먼저 열고, 그 순서대로 설치해 주세요.
> 이 문서에는 설치에 필요한 내용이 모두 담겨 있지 않습니다.

2027년 이전 버전 사용자의 경우, 위젯이 올바르게 작동할 수 있도록 기존 속성의 이름을 정리해야 올바르게 작동합니다.
구매 링크에 포함된 업데이트에 따라 속성명을 정리하신 후, 위젯을 설정 해 주시기 바랍니다.
(속성명 점검 도구는 구매처 노션의 **구버전 사용자 가이드**에 별첨 파일로 제공됩니다. 정리 방법은 **'속성명 정리 가이드'**를 참고하세요.)

가입부터 막막하시다면 구매처 노션 가이드의 **'AI 설치 매뉴얼'** 전체를 평소 쓰시는 AI에게 붙여넣고 "이 문서대로 처음부터 한 단계씩 같이 설치해 주세요"라고 요청해 보세요.

## 🚀 준비
1. 노션 개발자 센터에서 노션 API 발급 (https://app.notion.com/developers/connections)
2. Github 계정 생성 (https://github.com/)
3. Vercel 계정 생성 (https://vercel.com/)

### 🛠️ 위젯 업데이트 방법 (Update Guide)
위젯 설정 탭에서 새로운 버전 알람이 뜰 경우, 아래 순서대로 간편하게 업데이트하실 수 있습니다.

1. 본 안내서 상단의 [깃허브 원본 저장소 링크]로 이동합니다.
2. 변경점이 생긴 파일을 클릭하여 들어간 뒤, 전체 코드를 복사(Ctrl+A 후 Ctrl+C)합니다.
3. 사용자 본인의 깃허브 저장소로 이동하여 동일한 파일을 엽니다.
4. 우측 상단의 **[Edit this file] (연필 아이콘)**을 누르고 기존 코드를 지운 뒤 새 코드를 붙여넣습니다.
5. 페이지 하단의 **[Commit changes...]** 버튼을 눌러 저장합니다.
6. [Vercel 대시보드](https://vercel.com/dashboard)로 이동해 해당 프로젝트의 **[Deployments] ➔ [...] ➔ [Redeploy]**를 누르면 끝납니다.

#### 🚀 1초 만에 내 노션과 연결하기
아래 버튼을 누르면 Vercel을 통해 위젯이 무료로 자동 배포됩니다.
(배포 과정에서 Notion API 토큰과 백업할 DB ID 입력창이 나타납니다.)

**버튼을 누르기 전에** 노션의 설치 가이드를 먼저 열고, 입력할 값은 가이드에서 확인해 주세요.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/huinaology/Huinaology-Auto-Backup&env=WIDGET_SECRET,NOTION_TOKEN,ANNUAL_DB_ID,MONTHLY_DB_ID,WEEKLY_DB_ID,DAILY_DB_ID,FIN_MONTHLY_DB_ID,FIN_WEEKLY_DB_ID,PERSONAL_MASTER_DB_ID,FINANCE_MASTER_DB_ID,MEDIA_MASTER_DB_ID,TIMELINE_DB_ID,POMODORO_DB_ID,SYNC_STATE_DB_ID)

## 📦 노션 블록 한도
이 위젯은 구매자 1인이 본인 워크스페이스 1개에서 쓰는 것을 기준으로 하며, 노션은 구성원이 1명뿐인 워크스페이스의 블록 수를 제한하지 않는다고 안내합니다. 자세한 내용은 [노션 공식 안내](https://www.notion.com/help/understanding-block-usage)를 참고하세요.

---
© 2026 Huinaology. 사용 조건은 [LICENSE](LICENSE) 파일을 확인하세요. 소스·문서·템플릿 구조의 재배포·재판매·유사 제품 제작을 금지합니다.
