<p align="center"><img src="public/favicon.svg" alt="Doclio" width="76"></p>

# Doclio Community

**Keep your team in control of AI-assisted development.**

An agent can change the code in minutes. If the reason for a change stays in one developer’s chat, the next person may undo a deliberate decision.

Doclio is an open-source knowledge base you host on your own server. Keep architecture decisions, runbooks and service inventories in Markdown. Developers and coding agents can consult the same published documents, and people decide which updates to publish.

**English** · [Русский](README.ru.md) · [Roadmap](ROADMAP.md) · [Connect Codex](CODEX.md) · [REST & MCP reference (RU)](API.md) · [MPL-2.0](LICENSE)

![Doclio in dark mode with a service inventory, a pinned header, filters and XLSX export](media/service-catalog-en.png)

*Community preview with sample data. The interface and built-in help are available in English and Russian.*

## Keep the reasoning behind a change

Before editing code, ask the agent to read the relevant decisions through MCP and cite the pages it used. After the change, ask it to draft a note explaining what changed, why and which constraints still apply. Check the draft against the code and test results before publishing it for the next developer or agent.

For example, “Disable retries” leaves a future maintainer guessing. “Do not retry payment requests until the provider supports idempotency keys. A second request could charge the customer twice” explains both the risk and when to revisit the decision.

Doclio keeps that reasoning available across sessions. Use Git, code review and tests to verify the implementation. You can also use the knowledge base without an AI model.

## Try a documentation update after a release

Suppose you just shipped a new version of `billing-core`. Who owns the production service, and which page needs updating?

1. Open **Infrastructure → Operations → Service inventory** in a fresh installation. Filter the environment column to `PROD` or search for `billing-core`.
2. [Connect Codex over MCP](CODEX.md). Ask it to distinguish the architecture diagram from the service inventory and cite the inventory’s document ID, revision and owner. Read-only access is enough.
3. Grant draft access to that space. Ask Codex to change the version in just that row, show the difference and return the draft ID. Open **Drafts** to check the result before publishing.

Doclio’s own development team uses this workflow to draft technical documentation. The MCP server is built into Community and works even when Doclio AI is switched off.

## What you can do

| Task | How Doclio helps |
| --- | --- |
| Maintain a service inventory | Import Excel or CSV, edit cells, resize columns, pin headers, sort and filter. Export all rows or just the selection to XLSX. |
| Write and review runbooks | Switch between visual editing and Markdown. Use templates, Mermaid diagrams, links, comments and personal drafts. Compare revisions and restore earlier content. |
| Find an answer | Search published text and tables across permitted spaces. Optionally ask a model and follow citations back to the source. |
| Check a number | Inspect calculation filters and results. Doclio computes counts, sums and grouped values on the server across the published table. You can set conditions manually without a model. |
| Control agent access | Give each integration an expiring, revocable token. Choose read or draft access per space. Agents can edit only their own drafts. Publication stays with a person. |

## Run locally

Use Docker with Compose v2 or later and Node.js 24 for the setup command. From the root of a fresh Community checkout, run the first command **once**. It creates two random passwords and refuses to overwrite an existing `.env`.

```sh
node -e "const fs=require('node:fs'), key=()=>require('node:crypto').randomBytes(32).toString('hex'); fs.writeFileSync('.env','DB_PASSWORD='+key()+'\nDB_APP_PASSWORD='+key()+'\n',{flag:'wx',mode:0o600})"
docker compose --profile full up -d --build --wait
```

Open [Doclio](http://127.0.0.1:4176) and create the first administrator. Check [service health](http://127.0.0.1:4176/healthz) and the [OpenAPI schema](http://127.0.0.1:4176/api/v1/openapi.json). Stop the stack with `docker compose --profile full down`. Keep the data volumes and your private `.env`.

The default stack binds to loopback. Use a dedicated database, keep ports 4176 and 5487 free and review deployment settings before allowing network access. Use sample data for evaluation. Back up the database and configuration before upgrading. See [database operations and recovery (RU)](DATABASE.md).

## Data and AI

- AI is off by default. Editing, full-text search, table calculations and the MCP server work without model credentials.
- If you enable embeddings, the configured provider can process **all published pages, including restricted ones**, and search queries. Chat can send questions, conversation context and retrieved passages to its provider. Review [model settings (RU)](GUIDE.ru.md) before enabling processing.
- MCP clients can send the text they read to their own models. Start with read-only access to a test space. Keep secrets out of prompts and Git.
- Import Markdown, CSV, XLSX, DOCX and plain text extracted from legacy DOC. Files are limited to 8 MB each. Keep the original workbook if you need formulas, merged cells or exact formatting.

## Develop and test

For a host-based development server, use the same first-run `.env` command above and start only PostgreSQL in Docker. Stop the full stack first.

```sh
docker compose up -d --wait db
npm ci
npm run migrate
npm run build
npm start
```

Run the checks from a separate development checkout with a disposable PostgreSQL instance, Google Chrome and port 4177 available. Keep the test database separate from live deployments. The AI tests use a local fixture.

```sh
node --test tests/import-limits.mjs
node --env-file=.env tests/migrations.mjs
npm test
```

[Community CI](.github/workflows/ci.yml) checks the application and the full Docker Compose startup on pushes and pull requests.

## Language and feedback

Russian browsers start in Russian. All other browsers start in English. Switch languages at sign-in or in Settings. The preference stays in this browser. The language chosen during initial setup determines the sample content. Existing documents keep their original text.

Report bugs and suggest features in Issues. See [contributing](CONTRIBUTING.md), [private vulnerability reporting](SECURITY.md), [release notes and upgrades](CHANGELOG.md) and [third-party notices](THIRD_PARTY_NOTICES.txt).

## License

Doclio Community source code is licensed under [MPL-2.0](LICENSE). When distributing a build, make the corresponding source available under MPL-2.0 and tell recipients how to obtain it. Dependencies and fonts retain their own licenses. Brand and logo permissions are separate.
