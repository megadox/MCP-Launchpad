# 배포

두 템플릿 모두 **stateless Streamable HTTP**로 동작합니다. 요청마다 새 서버 인스턴스를 만들기 때문에 로드밸런서 뒤에
복제본을 몇 개든 둘 수 있고, 세션 고정(sticky session)이 필요 없습니다.

## Docker

```bash
docker build -t mcp-launchpad-ts templates/ts-server
docker run --rm -p 3000:3000 \
  -e ALLOWED_HOSTS=mcp.example.com,localhost,127.0.0.1 \
  -e MCP_AUTH_TOKEN="$(openssl rand -hex 32)" \
  -e DATABASE_URL=postgresql://mcp_reader:…@db:5432/app \
  mcp-launchpad-ts
```

이미지는 root가 아닌 사용자로 실행되고, `0.0.0.0:3000`에서 대기하며, `/healthz`로 `HEALTHCHECK`를 수행합니다.

## 외부에 공개하기 전 체크리스트

- [ ] `MCP_AUTH_TOKEN` 설정 (또는 인증 게이트웨이 뒤에 배치)
- [ ] `ALLOWED_HOSTS`에 클라이언트가 쓰는 호스트명만 정확히 등록
- [ ] 서버 앞단에서 TLS 종료 (리버스 프록시, 로드밸런서, 플랫폼)
- [ ] DB 접속 계정은 **SELECT 전용**
- [ ] 데이터 규모에 맞게 `DB_STATEMENT_TIMEOUT_MS`, `DB_MAX_ROWS` 조정
- [ ] 로그(stderr, JSON)를 로그 플랫폼으로 수집

nginx 설정 예시는 [영문 가이드](../en/deployment.md)를 참고하세요.

팀 공용 도구라면 공유 토큰 하나로 충분합니다. 사용자별 접근 제어(OAuth, 도구별 권한)는 MCP Launchpad Pro에 포함됩니다.
