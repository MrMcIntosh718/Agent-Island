# Optional Windows deployment proposal — not applied

The local launch script is `start-local.cmd`; it runs the existing build and registers nothing with Windows. Ctrl+C or the authenticated shutdown endpoint closes only this application. The HTTP smoke report covers shutdown and lock cleanup.

Proposed dedicated data location: **`D:\LocalAICommandCenter\data`**. No directory on D: was created and no existing data was relocated.

Before migration, approve the exact source/destination, stop the app, and verify that no instance is using the data directory. Copy the complete closed application data directory, retain the original as a recovery copy, set `COMMAND_CENTER_DATA_DIR` only for this application's launcher, and verify project/approval/checkpoint/evidence persistence before using the relocated copy. Do not use global environment changes or delete the original as part of initial verification.

A desktop shortcut could point to the existing launch script with this app directory as its working directory. It has not been installed. Windows login/startup registration is a separate choice and has not been changed.

Tauri packaging remains optional. A concrete packaging change would require approval for the Rust/WebView/build dependencies, a reviewed sidecar/capability definition, Windows lifecycle tests, signing and installer review. No toolchain or system dependency has been installed for it.

These deployment choices do not authorize native Goose execution, model loading, settings changes, Phase 5, coder or fast-check work. Production approval still depends on the independent acceptance gates in the security report.
