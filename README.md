# 마을 앱 (주민 앱 + 마을 관리 앱)

주민은 공지·일정·연락처를 보고, 이장님과 읍사무소는 관리 앱에서 공지를 보냅니다. 데이터는 Firebase(무료 Spark 요금제)에 저장돼요.

## 파일 구성

| 파일 | 하는 일 |
|---|---|
| `index.html`, `app.js`, `store.js`, `styles.css` | 주민 앱 |
| `admin.html`, `admin.js`, `admin.css` | 마을 관리 앱 (전체 관리자·마을 관리자) |
| `firebase-config.js` | Firebase 연결 정보와 전체 관리자 UID |
| `config.js` | 주민 앱이 보여 줄 마을(영문 id)과 기본 연락처 |
| `api.js` | 서버와 주고받는 코드 (서버 관련 코드는 이 파일에만 있어요) |
| `api-mock.js`, `load-api.js` | 시험용 가짜 서버. 주소 끝에 `?mock=1`을 붙일 때만 쓰여요 |
| `firestore.rules` | 누가 무엇을 쓰고 읽을 수 있는지 정하는 권한 규칙 |
| `sw.js`, `manifest*.webmanifest`, `icons/` | 홈 화면 추가, 인터넷이 약할 때 열기 |

## 처음 한 번 해 둘 일 (Firebase 콘솔)

1. **Firestore 만들기**: 빌드 → Firestore Database → 데이터베이스 만들기 → 위치 `asia-northeast3 (서울)` → 프로덕션 모드로 시작
2. **권한 규칙 붙여 넣기**: Firestore → 규칙 탭 → 안의 내용을 모두 지우고 `firestore.rules` 내용을 붙여 넣음 → 게시
3. **로그인 방법 켜기**: Authentication → 로그인 방법 → `이메일/비밀번호`와 `익명`을 사용 설정
4. **도메인 허용**: Authentication → 설정 → 승인된 도메인 → `jejumong.github.io` 추가

## GitHub Pages에 올리기

1. GitHub에 새 저장소를 만들어요 (예: `maeul-app`).
2. 이 폴더의 파일을 **폴더째가 아니라 안의 파일 전부** 올립니다 (`icons` 폴더 포함).
3. 저장소 Settings → Pages → Branch `main` / `(root)` → Save
4. 1~2분 뒤 주소가 생겨요.
   - 주민 앱: `https://jejumong.github.io/maeul-app/`
   - 관리 앱: `https://jejumong.github.io/maeul-app/admin.html`

## 첫 마을 만들기

1. 관리 앱 주소를 열고 Firebase에 만든 **관리자 이메일·비밀번호**로 로그인해요.
2. "마을 추가" → 이름 `한동리`, 영문 이름 `handong` → 마을 만들기
3. 바로 초대 화면이 나와요. 이장님 이름을 넣고 "초대 링크 만들기"를 누르면 링크가 복사됩니다.
4. 링크를 이장님께 문자나 카카오톡으로 보내요. 이장님이 휴대폰에서 링크를 열고 "관리자로 등록하기"를 누르면 끝입니다.
5. 이장님께는 등록한 화면을 **홈 화면에 추가**해 두시라고 안내해 주세요. 인터넷 창의 기록을 지우면 다시 초대해야 해요.

## 다른 마을로 넓힐 때

- 관리 앱에서 마을을 추가하고, 그 마을 이장님을 초대합니다.
- 주민 앱은 같은 파일을 그대로 쓰고 주소 끝에 `?v=영문이름`을 붙여서 나눠 드려요. (예: `…/maeul-app/?v=pyeongdae`)
- 마을마다 따로 저장소를 만들 경우에는 `config.js`의 `villageId`만 바꾸면 돼요.

## 고쳐서 다시 올릴 때

`sw.js` 맨 위의 `handong-v7` 숫자를 하나 올려 주세요(`handong-v8`). 그래야 주민 휴대폰에 새 화면이 내려가요.

## 시험해 보기 (서버 없이)

주소 끝에 `?mock=1`을 붙이면 가짜 서버로 움직여요. 이 브라우저 안에만 저장되고 실제 서버에는 아무것도 가지 않습니다.
- 관리 앱 시험 로그인: `owner@test.kr` / `test1234` (가짜 서버에서만 되는 계정)

## 지켜야 할 것

- `firebase-config.js`의 apiKey는 웹앱에 원래 공개되는 값이라 올려도 괜찮아요. 데이터는 `firestore.rules`가 지킵니다.
- Firebase의 **서비스 계정 키(비공개 키 JSON 파일)**는 절대 저장소에 올리거나 다른 사람에게 보내지 마세요.
- 전체 관리자 비밀번호는 Gmail 비밀번호와 다르게 정해 두세요.

## 아직 없는 것 (Blaze 요금제로 바꾼 뒤 붙일 것)

- 공지를 보내면 주민 휴대폰에 **알림이 울리는 기능**(푸시 자동 발송)은 Cloud Functions가 필요해서 아직 없어요. 지금은 앱을 열면 새 공지가 바로 보입니다.
