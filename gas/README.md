# Apps Script 서버 코드 (자동 배포)

Apps Script 편집기를 다시 열 필요 없이, 이 폴더만 GitHub에 올리면 서버 코드가 바뀝니다.

| 파일 | 설명 |
|---|---|
| `loader.gs` | Apps Script에 **딱 한 번만** 붙여넣는 로더 |
| `code.enc` | `../Code.gs` 를 암호화·서명한 것 |
| `code.ver` | 버전. 로더가 1분에 한 번 이것만 확인하고, 바뀌면 `code.enc` 를 다시 받음 |
| `build.js` | `node gas/build.js Code.gs gas gas/key.hex` 로 위 두 파일 생성 |

열쇠(`key.hex`)는 저장소에 올리지 않습니다. Apps Script 스크립트 속성 `CODE_KEY` 에만 둡니다.
서명이 맞지 않으면 로더가 실행을 거부하므로, 저장소가 변조돼도 임의 코드가 돌지 않습니다.

## 최초 1회 설정
1. `loader.gs` 전체를 Apps Script 편집기에 붙여넣기 (기존 내용은 삭제)
2. 프로젝트 설정 → 스크립트 속성 → `CODE_KEY` = 열쇠(hex 64자)
3. `appsscript.json` 의 `oauthScopes` 에 아래를 추가 (없으면 UrlFetchApp 호출이 거부됨)
   ```
   "https://www.googleapis.com/auth/script.external_request"
   ```
4. 편집기에서 `코드불러오기테스트` 실행 → 권한 승인 → 로그에 "서버 코드 로드 성공" 확인
5. 배포 → 배포 관리 → 연필 → 새 버전 → 배포

범위를 추가하면 구글이 재승인을 요구합니다. 승인 창이 뜨지 않으면
myaccount.google.com/permissions 에서 이 프로젝트 권한을 해제한 뒤 다시 실행하세요.

## 이후 서버 코드 수정
```
Code.gs 수정 → node gas/build.js Code.gs gas gas/key.hex → git push
```
1분 안에 반영됩니다. (즉시 반영하려면 Apps Script에서 `코드불러오기테스트` 실행)
