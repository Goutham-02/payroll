# `// VERIFY-WITH-SAMPLE` Registry

Every uncertain statutory portal format, delimiter, column order, or code table is isolated in [`backend/src/generators/reportFormats.config.js`](file:///Users/user/Desktop/payroll/backend/src/generators/reportFormats.config.js) and marked with `// VERIFY-WITH-SAMPLE` for validation against accepted portal uploads.

| Item | Config Constant | What to Verify Against Accepted Portal Samples |
|---|---|---|
| **EPFO ECR 2.0 Field Order & Delimiter** | `ECR_CONFIG.delimiter`, `ECR_CONFIG.fields` | Verify exact 11-field order (`UAN#~#Member Name#~#Gross Wages#~#EPF Wages#~#EPS Wages#~#EDLI Wages#~#EE EPF#~#EPS#~#ER Diff#~#NCP Days#~#Refund of Advances`), integer rounding, and whether `Refund of Advances` should be `0` when unused. |
| **EPFO ECR Member Name Character Set** | `ECR_CONFIG.allowedNameRegex` | Verify allowed characters (`A-Z a-z space .`) and max length against EPFO Unified Portal upload validation. |
| **ESIC Monthly Contribution `.xls` Columns & Sheet Name** | `ESIC_XLS_CONFIG.sheetName`, `ESIC_XLS_CONFIG.columns` | Verify exact header spelling, column order (`IP Number`, `IP Name`, `No. of Days for which wages paid/payable during the month`, `Total Monthly Wages`, `Reason Code for Zero Working Days`, `Last Working Day`), and BIFF8 `.xls` acceptance on ESIC portal. |
| **ESIC Zero-Working-Days Reason Codes** | `ESIC_ZERO_WAGE_REASON_CODES` | Verify numeric reason code mapping (`0`–`13`) and `Last Working Day` (`dd/mm/yyyy`) population rules when reason code is `2` (Left Service) or `3` (Retired). |
