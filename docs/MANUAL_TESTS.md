# Manual verification

Use a disposable copy of a project and a test account. Automated checks cover local transaction behavior; the project owner will check these real application and service workflows.

1. **Launch and persistence:** launch the packaged desktop, create/open a project, edit text and its title, then immediately switch projects and close/reopen. Confirm the last changes survive. Repeat with split editors, chat history and story bible notes. A denied save should show an error and prevent a successful close.
2. **Authentication:** test Google and email login, cancellation, logout, relaunch and refresh. Verify invalid/expired/revoked sessions fail clearly. Confirm an authentication callback does not expose token query strings in server/proxy logs.
3. **AI:** test Auto routing, selected text, chapter context, new chat and project switching while a request runs. Cancel streaming and verify it stops. Retry malformed/failed output and confirm no empty success or unintended canon update appears. Edit canon in two clients and verify the stale save gets a reload/conflict message.
4. **Story context:** follow [the build and summary checks](STORY_CONTEXT.md#manual-checks), including eight/thirteen chapters, independent controls and edits to earlier chapters.
5. **Analysis:** run continuity across several chapters, re-analyze an earlier chapter and check dependent later state. Cancel or fail midway and verify previous completed results remain. Run critique on selected long chapters and verify coverage and failure messages.
6. **Backup and recovery:** export the recovery key, back up, import the key on a second device and restore manuscript, chats, approved canon and analysis. Interrupt an upload and confirm the previous committed backup restores. Edit the same project on both devices and confirm upload conflicts are explicit. Restore into a nonempty folder and verify collision handling. Test corrupted backup rejection.
7. **Editor tools:** check search/replace during snapshot viewing, snapshot restoration, grammar/spelling ignores, comment and outline updates, image resizing followed by tab close, toolbar state, and reopening creation/link/search/statistics modals. Verify old selections and values do not leak between documents.
8. **Export and scale:** export DOCX/PDF with local images and special characters. Open a realistic large manuscript; observe typing, scrolling, tab switching, memory and analysis cancellation. The synthetic benchmark excludes interactive rendering.
9. **Distribution:** check launch and OS key storage on each supported platform. The Linux unpacked build is unsigned; Windows/macOS installers, signing and notarization require their target environments and distribution credentials.

Report the action, expected result, actual result and relevant error text. Do not include passwords, tokens, API keys or recovery exports.
