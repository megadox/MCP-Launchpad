# MCP Launchpad

**운영 가능한 MCP 서버, 오후 한나절이면 충분합니다.**
[Model Context Protocol](https://modelcontextprotocol.io) 서버를 위한 TypeScript·Python 템플릿입니다.
노트북 데모가 아니라 실제 환경에서 돌릴 것을 전제로 만들었습니다.

[English README](README.md) · [시작하기](docs/ko/getting-started.md) · [도구 추가하기](docs/ko/adding-tools.md) · [배포](docs/ko/deployment.md) · [UI 사용 매뉴얼 (PDF)](docs/ko/ui-manual.pdf)

---

## 포함 내용 (Lite, MIT)

| | TypeScript | Python |
| --- | --- | --- |
| 공식 SDK | `@modelcontextprotocol/server` v2 | `mcp` v2 (`MCPServer`) |
| 전송 방식 | stdio **와** Streamable HTTP(stateless)를 옵션 하나로 전환 | 동일 |
| 설정 | 환경변수 / `.env` 검증, 잘못되면 명확한 메시지와 함께 즉시 종료 | 동일 (pydantic-settings) |
| HTTP 보안 | Host/Origin 검사(DNS 리바인딩 방지), 선택적 Bearer 토큰, `/healthz` | 동일 |
| 로깅 | **stderr**로 JSON 라인 출력 (stdio 프로토콜을 깨뜨리지 않음) | 동일 |
| 예제 | `server_info`, `current_time` 도구, 리소스 1개, 프롬프트 1개 | 동일 |
| Postgres 커넥터 | `db_list_tables`, `db_describe_table`, `db_query` (읽기 전용) | 동일 (asyncpg) |
| 테스트 | Vitest, 인메모리 클라이언트 + 실제 HTTP | pytest, 인메모리 클라이언트 + 실제 HTTP |
| 배포 | Dockerfile, 샘플 DB 포함 docker-compose, GitHub Actions CI | 동일 |

두 템플릿은 **도구 이름과 입력값 이름이 같아서**, 어느 쪽을 쓰든 클라이언트 설정과 문서를 그대로 쓸 수 있습니다.

### 읽기 전용 DB 커넥터의 다중 방어

`db_query`는 실수 하나가 데이터 사고로 번지지 않도록 여러 겹으로 막습니다.

1. **SQL 검사** — 단일 문장만 허용, `SELECT` / `WITH` / `VALUES` / `TABLE`로 시작해야 함. 데이터를 바꾸는 CTE,
   `SELECT … INTO`, `FOR UPDATE`를 거부합니다. 주석과 문자열을 먼저 제거하므로 문자열 안의 `'drop table'`은 오탐하지 않습니다.
2. **`BEGIN READ ONLY`** — 모든 쿼리는 읽기 전용 트랜잭션에서 실행되고 항상 롤백됩니다.
3. **`statement_timeout`** — 오래 걸리는 쿼리는 자동 취소됩니다 (기본 5초).
4. **DB 단에서 행 수 제한** — `LIMIT max_rows + 1`로 가져오고, 잘렸는지 여부를 결과에 표시합니다.
5. **SELECT 전용 계정** — `deploy/docker/seed.sql`에 만드는 방법이 있습니다. 꼭 이 계정으로 연결하세요.

DB 오류(문법, 없는 컬럼, 타임아웃)는 모델이 쿼리를 고칠 수 있도록 그대로 전달하고, 예상 못 한 오류는 서버 로그에만
남기고 클라이언트에는 일반 메시지만 보냅니다.

## 빠른 시작

### TypeScript

```bash
cd templates/ts-server
npm install
npm run build
npm test

# stdio (Claude Desktop, VS Code, Cursor 등)
node dist/index.js

# Streamable HTTP: http://127.0.0.1:3000/mcp
node dist/index.js --transport http
```

### Python

```bash
cd templates/py-server
uv sync --extra postgres
uv run pytest

uv run mcp-launchpad                     # stdio
uv run mcp-launchpad --transport http    # Streamable HTTP
```

### 샘플 DB로 바로 체험

```bash
docker compose -f deploy/docker/docker-compose.yml up --build
# TypeScript → http://localhost:3001/mcp     Python → http://localhost:3002/mcp
npx @modelcontextprotocol/inspector        # 위 URL 중 하나로 접속
```

클라이언트 설정 예시는 [`examples/clients`](examples/clients)에 있습니다.

## 설정

| 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MCP_TRANSPORT` | `stdio` | `stdio` 또는 `http` (`--transport` 옵션도 가능) |
| `HOST` / `PORT` | `127.0.0.1` / `3000` | HTTP 전용 |
| `MCP_PATH` | `/mcp` | HTTP 엔드포인트 경로 |
| `ALLOWED_HOSTS` | — | `HOST`가 루프백이 아니면 **필수**. 쉼표로 구분한 호스트명 |
| `MCP_AUTH_TOKEN` | — | 16자 이상. 클라이언트는 `Authorization: Bearer <token>` 전송 |
| `LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |
| `DATABASE_URL` | — | 설정하면 `db_*` 도구를 사용할 수 있음 |
| `DB_MAX_ROWS` | `200` | `db_query` 최대 행 수 |
| `DB_STATEMENT_TIMEOUT_MS` | `5000` | 문장별 타임아웃 |

## Lite와 Pro

위 내용이 전부 무료·MIT인 Lite입니다. **Pro**는 보안 검토를 통과하고 팀 단위로 운영하는 데 필요한 것을 더합니다:
OAuth 연동, 도구별 역할 기반 권한, 민감정보 마스킹이 포함된 감사 로그, rate limit, REST·문서 커넥터,
Cloudflare Workers·사내(폐쇄망) 배포 가이드, 설치·운영 영상. *(출시 예정)*

## 라이선스

[MIT](LICENSE)
