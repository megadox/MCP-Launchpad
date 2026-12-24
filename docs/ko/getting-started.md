# 시작하기

## 준비물

- TypeScript 템플릿: Node.js 22.12 이상
- Python 템플릿: Python 3.11 이상, [uv](https://docs.astral.sh/uv/)
- 선택: Docker, PostgreSQL

## 1. 테스트 실행

```bash
cd templates/ts-server && npm install && npm test
cd templates/py-server && uv sync --extra postgres && uv run pytest
```

## 2. stdio로 클라이언트 연결

TypeScript 서버를 빌드(`npm run build`)한 뒤 클라이언트에 등록합니다.

**Claude Desktop** — `claude_desktop_config.json`을 수정합니다 ([`examples/clients`](../../examples/clients) 참고).
Windows 경로는 역슬래시를 두 번(`\\`) 씁니다.

```json
{
  "mcpServers": {
    "launchpad": { "command": "node", "args": ["E:\\Project\\MCP-Launchpad\\templates\\ts-server\\dist\\index.js"] }
  }
}
```

**VS Code** — [`examples/clients/vscode-mcp.json`](../../examples/clients/vscode-mcp.json)을 `.vscode/mcp.json`으로 복사합니다.

Python 서버는 `uv --directory <py-server 절대경로> run mcp-launchpad`로 실행합니다.

## 3. HTTP로 실행

```bash
node dist/index.js --transport http          # TypeScript
uv run mcp-launchpad --transport http        # Python
curl http://127.0.0.1:3000/healthz
```

`npx @modelcontextprotocol/inspector`를 실행하고 `http://127.0.0.1:3000/mcp`로 접속하면 도구를 직접 호출해 볼 수 있습니다.
Inspector·Claude Desktop·VS Code 화면별 사용법은 [UI 사용 매뉴얼 (PDF)](ui-manual.pdf)을 참고하세요.

## 4. DB 도구 켜기

```bash
cp .env.example .env
# DATABASE_URL=postgresql://mcp_reader:mcp_reader@localhost:5433/launchpad
```

DB가 없다면 `docker compose -f deploy/docker/docker-compose.yml up postgres`로 샘플 데이터와 SELECT 전용
`mcp_reader` 계정이 들어 있는 Postgres를 띄울 수 있습니다.

## 문제 해결

| 증상 | 원인 |
| --- | --- |
| 시작하자마자 클라이언트에 "connection closed" | 무언가가 **stdout**에 출력했습니다. 로그는 stderr로만 남기세요. |
| `Invalid configuration: ALLOWED_HOSTS` | HTTP를 루프백이 아닌 `HOST`에 바인딩했습니다. 클라이언트가 쓰는 호스트명을 지정하세요. |
| HTTP `403` / `421` | 요청의 `Host` 또는 `Origin`이 `ALLOWED_HOSTS`에 없습니다. |
| HTTP `401` | `MCP_AUTH_TOKEN`이 설정됐는데 클라이언트가 `Authorization: Bearer …`를 보내지 않았습니다. |
| `db_*` 도구가 안 보임 | `DATABASE_URL`이 비어 있습니다 (Python은 `uv sync --extra postgres`도 필요). |
