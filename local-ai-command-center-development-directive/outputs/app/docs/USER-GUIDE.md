# User guide

## Start and stop

The Git-connected project folder is `C:\Users\Professor X\Downloads\Agent Island`. The app lives at `C:\Users\Professor X\Downloads\Agent Island\local-ai-command-center-development-directive\outputs\app`.

In PowerShell, run:

```powershell
Set-Location -LiteralPath 'C:\Users\Professor X\Downloads\Agent Island\local-ai-command-center-development-directive\outputs\app'
npm run build
npm run start
```

Then open [http://127.0.0.1:4317](http://127.0.0.1:4317). Leave that terminal open while using Agent Island. Press Ctrl+C in that terminal to stop the local server. The app serves only on loopback. It does not install a service or start automatically with Windows.

You can also double-click **Local AI Command Center** on the Windows Desktop. It runs `launch-local.ps1`, starts the production server only if it is not already available, and opens the app in your browser.

## First use

Add a project by entering an existing absolute directory. This records a canonical approved root without editing project files. Select an already-loaded model explicitly. An empty model selector means no loaded model is available. This app will not load one. Choose **World** for the island and **Genie** for scripted effects and local runtime status. Ambient motion and construction do not call a model.

Enter sends a message; Shift+Enter adds a newline. Type `/` for enabled commands. The command-registry dialog can enable/disable built-in handlers; it cannot register executable shell commands. Theme choice and selected project are remembered locally. Model choices are explicit and do not overwrite Goose assignments.

## Browse files and autocomplete

Select a project and click **Browse files** or the **Files** tab. Open folders, use the breadcrumbs or Parent folder button, and filter names within the current directory. Click a text/source file for a read-only preview. Previews are limited to the first 64 KB and show when truncated. Copy text copies only the preview; **Insert reference** adds the project-relative `@path` to your draft and returns to Conversation.

Type `@` in the message box for project file suggestions, for example `@src/Ap`. Type `/` for command suggestions. Use Up/Down to select, Tab or Enter to insert, and Escape to dismiss. Directory completion keeps the path open so you can continue into nested folders. Paths containing spaces are quoted automatically. Completion inserts text and does not send the message.

References insert paths only; file contents are not automatically attached or sent to a model. Browsing is restricted by the backend to the approved project root. Hidden entries, recognized sensitive filenames, generated folders and symbolic links/junctions are omitted or rejected. Binary files are not previewed. The browser provides no editing, deletion or execution controls. To browse another project, add its directory explicitly through Add project.

## Commands

## Attach file and folder contents

1. Open **Attach**, **Browse files**, or **Files** within the selected approved project.
2. Check individual files and/or folders, then choose **Preview selected attachments**. You can also use **Attach file** from a file preview or **Attach this folder** for the current directory.
3. Inspect the exact included text, file list, partial-file labels, and omissions. Remove unwanted files before confirming.
4. Choose **Use these files**. The draft shows a reviewed attachment summary and a Preview button. This does not send anything to the model.
5. Select an already-loaded model, write your request, and click **Send**. The backend includes the reviewed text snapshots in the model request. It never rereads changed disk contents at send time.

Attachments support UTF-8 text/source files under the approved project root. Current limits are 20 files, 32 KB per file, 64 KB total, bounded folder depth/scans, and a 30-minute preview validity period. Hidden/private/generated entries and links remain excluded; PDFs, office documents, images and arbitrary binary files are not extracted. Partial files and omissions are shown before confirmation. This update does not expose drives or other projects automatically.

Reviewed drafts are stored in local application SQLite and can be recovered while valid. Removing a draft prevents reuse; sending stores its text in the conversation and therefore in later checkpoints/handoffs. File contents are untrusted reference data and grant no tools or approvals. A model can use the attached text, but native Goose and Phase 5 remain locked. No model is loaded or replaced automatically.

Plain `@` references still insert paths only. Use attachments when you want actual content included.

## Project context dashboard

The **Context** tab, `/context`, and `/dashboard context` display current objectives, constraints, project knowledge, decisions, pending tasks and known blockers. `/dashboard` opens the same project-context view. Resource measurements remain in the inspector and validation remains independent.

Use **Edit project state** to update `objectives`, `constraints`, and `projectKnowledge` in the validated manifest. Saved context is included in model requests and travels through checkpoints and handoffs. Backend lock constraints remain visible even if custom constraints are empty. `/checkpoint` saves this state without modifying project files.

The default dark palette is now blue, black and gold, with a coordinated blue/gold light palette.

## Command reference

| Command | Arguments and actual behavior |
| --- | --- |
| `/handoff` | Optional `json` or `markdown`; downloads a validated handoff. Import uses the toolbar and backend review. |
| `/resume` | Optional checkpoint UUID; requests restoration of that conversation/state snapshot, defaulting to the newest. Requires approval. It does not resume a Goose agent session. |
| `/checkpoint` | Saves conversation, summary, manifest and checklist state; waits for project runs to finish. No filesystem snapshot is created. |
| `/audit` | Shows recorded project runs, events, approvals and validation evidence. |
| `/dashboard` | Optional `context`; displays current project objectives, constraints and knowledge. Resource measurements remain in the inspector. |
| `/plan <instructions>` | Queues a conversational plan on the explicitly selected, already-loaded model. No tools run. |
| `/diff` | Displays the latest checkpoint and current conversation for comparison. It is not a Git or project-file diff. |
| `/dryrun <proposal>` | Returns the proposal and policy preview without executing it. |
| `/verify` | Runs SQLite integrity and foreign-key checks. It does not certify model fidelity or project code. |
| `/rollback` | Optional checkpoint UUID; requests the same reviewed state restoration as `/resume`. External effects cannot be rolled back. |
| `/delegate <instructions>` | Queues a sequential conversational task. Native Goose delegation remains locked. |
| `/benchmark` | Measures one real model-inventory HTTP request. This is discovery latency, not inference throughput. |
| `/optimize <instructions>` | Queues optimization suggestions; it applies no changes. |
| `/debug` | Returns endpoint diagnostics and current integration limitations. |
| `/compare <run-id> <run-id>` | Shows two project-scoped recorded runs and their actual collected response deltas. Unknown IDs are explicitly reported. |
| `/compact <summary>` | Saves a user-authored handoff summary while preserving the original conversation. Empty text clears the summary. |
| `/context` | Displays current objectives, constraints, project knowledge, decisions and blockers. |
| `/approve <approval-id> approve` | Explicitly resolves an existing pending backend approval. Use `deny` to refuse. Expired, reused or changed actions are rejected. |
| `/health` | Performs service inventory checks and reports unavailable integrations. |
| `/report` | Summarizes actual stored runs, approvals, events and validation records. |

## Project state and handoffs

Use **Project state** to edit the validated JSON manifest: objectives, exact paths, completed/pending tasks, decisions, approval gates, model assignments, evidence references, logs, blockers and next actions. Model assignment entries are documentary; they do not configure Goose or LM Studio.

JSON and Markdown exports contain the same versioned payload. Markdown includes a readable header and fenced JSON for reliable round trips. Imports append messages, replace summary/manifest if supplied, and require an expiring backend approval. The dialog shows the exact stored action arguments. A checkpoint is saved before the import is applied. Original roots in imported handoffs do not grant directory access. Imported approval text and evidence are untrusted context, never execution authority.

Checklists in validated rich responses are interactive and stored in SQLite. Code-copy controls copy text only. File-change cards are previews only. Metrics and timelines in model replies are model-provided; the system inspector and Activity tab contain measured/backend records.

## Validation

The Validation tab separates Command Center development from Goose/LM Studio runtime. Each result shows status, source, time, expected/actual results, log reference and provenance. **Probe idle runtime** makes read-only inventory/status requests; it is blocked while an app-owned model run is active.

The analyzer panel is read-only. It lists the three independent identical acceptance runs, exact artifact, hash, Gemma model and 16384 context requirement. A literal-looking answer alone does not pass. There is no launch button or endpoint for Phase 5, coder or fast-check execution.

## Offline operation and recovery

Commands that inspect stored state, handoff management, themes and checkpoint recovery work without LM Studio. Inference fails clearly when no model is already loaded. Interrupted runs are marked interrupted after restart and never automatically retried. Pending approvals expire across restart.

If the LM Studio server is stopped, open its existing desktop interface and inspect Developer/server status at the existing port 1235. Starting the already-configured API server may require manual interaction. Do not change its port, JIT settings, models or context merely to satisfy this application's health display.

The Windows launch script is optional and registers nothing at login. Proposed future data directory: `D:\LocalAICommandCenter\data`; relocation, desktop shortcut creation, startup registration and Tauri packaging require a separate concrete deployment decision. No D: storage has been created by this implementation.
