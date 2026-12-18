# ADR-0008: Export Report

## Status
Accepted

## Context
Users may want to review health or duplicate reports outside the extension, share them, or archive them before a reorganization.

## Decision
- Add "Export" buttons to the Health and Duplicates tabs.
- Export as JSON (structured, machine-readable) or CSV (spreadsheet-friendly).
- Use `URL.createObjectURL()` + `browser.downloads.download()` to trigger a file save.
- Requires adding the `downloads` permission to the manifest.

## Alternatives Considered
- **Copy to clipboard**: place the report content on the clipboard as text, requiring no extra permissions. Rejected because it is awkward for large reports and doesn't produce a file the user can archive.
- **Print-friendly view**: render a printer-friendly HTML page the user can print or save as PDF. Rejected because it doesn't support archival or programmatic use (e.g., importing into a spreadsheet).
- **Cloud export (Google Sheets, Notion)**: push reports directly to a cloud service for collaborative review. Rejected because it adds external dependencies and auth flows — out of scope for a privacy-first extension.

## Consequences
- **Positive**: users can archive bookmark health state before major reorganizations. CSV opens directly in any spreadsheet app.
- **Negative**: one additional permission (`downloads`) in the manifest, which some users may question during install.
- **Neutral**: export captures a point-in-time snapshot; it is not kept in sync.

## Who Is Impacted
- **Users managing large collections**: primary beneficiaries — reviewing 500 broken links is easier in a spreadsheet.
- **Teams**: exported reports can be shared with others who don't have the extension installed.
