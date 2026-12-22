# Doclio Community roadmap

**English** · [Русский](ROADMAP.ru.md) · [Overview](README.md) · [Releases](https://github.com/amilskiy-web/doclio/releases)

Doclio helps a team answer three questions before changing code. What did we decide? Which systems depend on it? What documentation will need an update?

The table describes our intended order of work. Version numbers are targets and may change. Check the [release notes](https://github.com/amilskiy-web/doclio/releases) for features available in a published build.

| Target | What you will be able to do |
| --- | --- |
| alpha.1 · released | Host a bilingual Markdown knowledge base, search documents, compare revisions, work with tables and connect coding agents via REST and MCP. Agents can propose drafts for human publication. |
| alpha.2 · in development | Record architecture decisions (ADRs). Let the responsible architect decide independently or request a group review with a minimum of two approvals. Track your tasks in **My approvals**. Reuse systems and projects across spaces through a shared catalog. |
| alpha.3 | Connect projects, systems, documents and decisions. Find the affected systems and their owners without copying documents between spaces. |
| alpha.4 | Link a document revision to a Git repository, file, commit, pull request or release without granting Doclio access to the repository. |
| alpha.5 | Let MCP clients look up relevant decisions by repository and file, then propose an ADR or a documentation change linked to a commit. |
| alpha.6 | Map code paths to documents with an optional `.doclio.yaml`. Ask which documents to review for a list of changed files. |
| alpha.7 | Connect GitHub and GitLab repositories with read-only access to inspect file and commit information. |

## Before beta

We want to verify installation and upgrades on independent servers, test backup restoration, and check that revoking access removes documents from search, AI answers and agent tools. A shared catalog must never grant access to another space’s documents.

## Help shape the roadmap

[Open an issue](https://github.com/amilskiy-web/doclio/issues) with an example of a workflow you want to improve. For security reports, follow [SECURITY.md](SECURITY.md).
