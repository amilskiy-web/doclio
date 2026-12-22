# Changelog

## 1.0.0-alpha.1 · first Community preview

This is a source preview for evaluation. The first beta has not been tagged.

- Organize Markdown documents in spaces with access roles, drafts, revision comparison and restoration.
- Import Markdown, DOCX, CSV and XLSX. Resize columns, pin headers, sort, filter and export tables to XLSX.
- Search across permitted documents. Use Ask Doclio with built-in help or connect an optional model.
- Give Codex and other MCP clients per-space read or draft access. People review and publish changes.
- Choose English or Russian on the sign-in screen or in settings.

### Known limits

Keep original spreadsheets for formatting, formulas and complex layouts. Existing content stays in its original language. Some diagnostics, system events and technical guides are in Russian. Load targets and production recovery are still being validated.

### Testing an upgrade

Start with an isolated copy. Stop writes and save the previous source, configuration and a verified database backup. Keep the database credentials and Compose project name unchanged. In the new source directory run `docker compose --profile full up -d --build --wait`. Check migration logs, `/healthz`, sign-in, document history and a draft before allowing writes. If verification fails, stop the new app and restore the matching previous database, configuration and source together. See [backup and recovery commands (RU)](DATABASE.md).
