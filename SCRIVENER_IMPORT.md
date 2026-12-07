# Scrivener import

From the welcome screen, choose Import → Scrivener. On Windows and Linux select
the `.scrivx` file inside the saved project folder. On macOS select the `.scriv`
package or its `.scrivx`. Choose a new or empty destination folder. The imported
project opens in the workspace when conversion completes.

The importer supports the Scrivener 3 `Files/Data/<UUID>` layout and the older
`Files/Docs/<ID>` layout, including case variations when moving Windows projects
to Linux. It preserves binder titles, ordering, empty documents, research text,
folder text, synopsis, document notes, templates and trash. Research prose stays
editable rich text rather than becoming plain-text story bible notes. Duplicate
titles get separate backing files.

RTF conversion reads text directly into editor JSON, preserving Unicode, legacy
character encodings, nested bold/italic/underline/strike marks, fonts, sizes,
colors, paragraph alignment/indents/spacing, blank paragraphs, hard breaks,
external hyperlinks, basic tables and PNG/JPEG images. Imported versions use the
app's actual snapshot index format and preserve source titles and timestamps.
Both top-level `Snapshots/<ID>.snapshots` and per-document snapshot directories
are recognized.

The editor and binder do not implement every Scrivener feature. Documents that
contain other documents become a folder with their own text first, followed by
the original children. Inspector notes display as plain text, with their rich
JSON retained alongside it. Images are displayed in documents; other media get
a binder entry identifying their original file. Automatic list definitions,
superscript/subscript, page layout, compile settings, collections and other
Scrivener-only features are not reproduced as native app features. Detected RTF
adaptations are included in the import warnings.

Every import includes `.scrivener/source`, an unmodified copy of the source
package, and `.scrivener/import-report.json`, which maps every source binder item
to its imported item/content IDs and lists compatibility notes. Original item
metadata is also retained on tree items. Source-only data is preserved for later
recovery; this is not a full Scrivener round-trip editor.

Conversion runs in a temporary sibling folder and publishes the validated
project only after all document and snapshot writes succeed. Existing projects,
occupied destinations and destinations overlapping the source are rejected.
Errors are shown on the welcome screen. Failed imports remove their temporary
output and leave existing destination files intact.

Automated coverage:

```bash
node --test --test-isolation=none --test-reporter=tap test/scrivener-import.test.mjs
```

For a desktop check, import a saved disposable Scrivener project containing nested
documents, formatted research, folder text, inspector notes, images, a PDF and
named snapshots. Compare binder ordering and prose against Scrivener, open the
named versions, reopen the imported project and inspect the import report.
Automated fixtures cover conversion and store handoff; they do not verify native
file-picker behavior on Windows/macOS or fidelity against a user's real project.
