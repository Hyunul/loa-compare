# Next.js 전환 설계 (2026-12-24 승인)

목적: 서버와 화면의 언어를 TypeScript로 통일하고 Vercel에 한 프로젝트로 올린다.

## 결정
- 같은 폴더에서 Next.js(App Router)로 바꾸고, 결과가 Python과 같다고 확인되면 Python 서버와 Dockerfile을 지운다.
- 제외한 안: FastAPI 유지(두 언어를 계속 관리), Vite(API와 공유 링크를 따로 구성).
- 통계와 `SAVE_SNAPSHOTS`는 뺀다. DB와 Redis는 첫 배포에 넣지 않는다.
- API 키는 서버에만 둔다. `/api/character|siblings|prices|status`의 주소와 응답 모양은 유지한다.
- 캐릭터 3분, 시세 10분을 CDN에 캐시한다. 오류 응답은 캐시하지 않는다. 분당 90회 제한은 인스턴스별이다.
- 계산식과 계수는 바꾸지 않는다. 디자인은 기존 CSS를 그대로 쓴다.
- `/lookup/이름`, `/compare/A/B`, `/simulate/이름`은 공유할 수 있는 주소다. 시뮬레이터에서 바꾼 값은 넣지 않는다.
- `tools/fit.py`는 Python 개발 도구로 남긴다.
- 배포와 원격 푸시는 이 작업에 포함하지 않는다.

## 순서와 확인 방법
1. Python 파서 출력을 `tests/fixtures`에 저장한다.
2. `src/lib` 파서·엔진·API 클라이언트: 기준 파일과 모든 값이 같아야 한다.
3. `src/app/api`: 상태 코드, 캐시 헤더, 이름 검사를 테스트한다.
4. `src/components`: 기존 화면과 같은 입력에서 글자와 수치가 같아야 한다.
5. 테스트·타입 검사·프로덕션 빌드가 통과하면 Python 서버를 지운다.
