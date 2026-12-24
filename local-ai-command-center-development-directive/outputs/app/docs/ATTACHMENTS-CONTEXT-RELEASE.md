# Attachments, context and palette update

Implemented on the existing source, preserving native Goose/LM Studio configurations, recipes and model assignments.

- File/folder selection with exact content preview, remove controls, explicit Use these files confirmation, reviewed draft summary and separate Send.
- Real UTF-8 content snapshots in the local model request, rather than path-only references. Folder expansion is bounded and reports partial/omitted content.
- Backend validation of project, preview digest, review status, expiration, snapshot integrity and single consumption. Reviewed original content is preserved despite subsequent source-file changes.
- Persistent Context dashboard and `/dashboard context` / `/context` showing objectives, constraints, project knowledge, decisions and blockers. Context is included in model requests and preserved by checkpoints/handoffs.
- Blue/black/gold dark palette and a coordinated blue/gold light palette.
- SQLite migration 3, adding attachment batches without modifying existing native application storage.

## Verification

Build passed. Automated suite: **42 passed, 2 skipped**. The skips are Windows junction-creation acceptance cases denied by the OS sandbox. Fixture integration tests verify exact reviewed contents reach the provider request, review bypass/tampering/cross-project access are rejected, drafts do not resurrect after removal, and context survives checkpoint/handoff recovery.

Actual browser verification selected the `shared` folder and `package.json`: six text files totaling about 11.3 KB appeared in the review dialog, with actual source text, before any send action. Use these files produced the reviewed draft summary. The demonstration attachments were removed, and the existing user draft was preserved. No Send/model inference was performed. The Context dashboard and new color palette were also observed directly.

Limits: approved projects only, supported UTF-8 text/source files, 20 files, 32 KB/file, 64 KB total, bounded folder traversal, and a 30-minute review validity period. This release does not parse PDF/office/image/binary content or grant native agent tools.

Goose execution and Phase 5 remain locked. Production readiness remains unapproved. See the saved checkpoint reference for the durable application state associated with this update.
