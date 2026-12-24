# File browser and autocomplete update

The running local preview now has a **Browse files** toolbar button and **Files** tab for the selected approved project. It supports directory navigation, breadcrumbs, per-folder prefix filtering, bounded UTF-8 text/source previews, copy text and project-relative reference insertion.

The composer now has caret-aware `/` command completion and `@` file/directory completion. Up/Down selects a suggestion; Tab or Enter inserts it; Escape dismisses. Completing a directory continues the path; paths containing spaces receive quotes. Selecting a suggestion never submits the message.

References insert paths only. File contents are not automatically included in model requests. Previews render as escaped plain text, including HTML and JavaScript source. No editing, deletion, shell execution, native Goose execution or Phase 5 capability was added.

## Verification

- TypeScript and Vite build: passed.
- Application suite: **34 passed, 2 skipped** across six test files; [individual results](test-results.json).
- Added coverage: directory ordering/filtering, private/generated entry omission, traversal/absolute/alternate-stream rejection, exact read-only content, bounded/truncated previews, binary refusal, API authentication, project confinement and caret-aware insertion with quoted paths.
- Both skipped cases require creating a temporary junction. The OS sandbox denies that operation; native junction acceptance is still unverified.
- Actual browser checks: Files opened successfully, `package.json` previewed, Insert reference appended `@package.json`, `/he` + Tab completed `/health`, and `@src/Ap` + Tab completed `@src/App.tsx`. No message or inference was sent during these checks.
- The pre-existing user draft was restored and the Files panel left open for review.
- Real API inspection confirmed file listing/preview responses and `GooseEnabled=false` after restart.

## Scope and limitations

Browsing stays beneath the canonical root approved for the selected project. Known hidden/private/generated entries and link components are unavailable. A folder scan examines at most 2000 entries and returns at most 200 matches; previews read at most 65536 bytes and explicitly report truncation. UTF-16 and binary previews are unavailable. The file picker does not grant access to arbitrary drives or unrelated projects.

The application was restarted through its authenticated shutdown mechanism after confirming no active app-owned jobs. Existing Goose / LM Studio configurations, recipes and model assignments were not edited. Production readiness remains unapproved; earlier reports and development handoffs describe their own timestamped checkpoints.
