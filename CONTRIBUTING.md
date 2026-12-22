# Contributing to Doclio Community

English and Russian are welcome. Use Issues for bugs and proposals. For suspected vulnerabilities follow [the private reporting policy](SECURITY.md).

1. Start with [local development and checks](README.md). Use an isolated PostgreSQL instance, synthetic documents and a fresh environment file.
2. Keep one change per branch. Add a regression check for behavior changes. Put interface text in the language catalog and check English and Russian. Never translate stored user content.
3. Run `npm run build`, `node --test tests/import-limits.mjs`, `node --env-file=.env tests/migrations.mjs` and `npm test`. For packaging changes also verify the [Compose setup](README.md) on a fresh database.
4. Explain the user impact, tests and any migration or rollback steps in the pull request. Include sanitized screenshots for UI changes. Update notices when dependencies change.

Submit only work you have the right to contribute under [MPL-2.0](LICENSE). Keep private documents, credentials, backups and local configuration out of patches.

## Как участвовать

Пишите по-русски или по-английски. Для ошибок и предложений используйте Issues, для уязвимостей — [закрытый канал](SECURITY.md). Подготовьте отдельную ветку и [проверьте изменения](README.ru.md) на тестовой базе. Опишите результат, проверки и порядок отката. Для интерфейса проверьте оба языка. Удалите реальные данные из примеров и снимков экрана.
