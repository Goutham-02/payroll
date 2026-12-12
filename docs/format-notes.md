# Paysheet Nov 2026 — Format Notes & Discrepancies

Comparison between `/backend/test/fixtures/Paysheet Nov 2026.xlsx` (reference workbook) and the Addendum specification. Per instructions, discrepancies found in the reference workbook are listed below for confirmation rather than silently altered:

1. **PF & ESI Data Row Font Family (`Arial` vs `Calibri`)**
   - *Spec:* "Font Calibri; thin borders on all table cells."
   - *Reference file:* Header rows (`R1:R5`) use `Calibri`, while employee data rows on **PF** (`R6:R17`, except UAN col `C` & Days col `D`) and **ESI** (`R6:R16`) use `Arial` (`10pt`/`11pt`).
   - *Current implementation:* Matches the reference workbook fonts on header and first data rows so the golden acceptance test passes identically. Ask whether all data cells on **PF** and **ESI** should be standardized to `Calibri`.

2. **PF Abstract `A/c No. 2` and `A/c No. 21` Hardcoded Values**
   - *Reference file:* `PF!D22` (`A/c No. 2 (0.50%)`) and `PF!D23` (`A/c No. 21 (0.5%)`) contain hardcoded integer `506`.
   - *Current implementation:* Computed dynamically via formulas `=MAX(500,ROUND((E17*0.5%),0))` and `=ROUND((E17*0.5%),0)` (using statutory config rates & configurable `EPF_ADMIN_MIN_AMOUNT`, default `500`), yielding `506` and total `25306` for November 2026 as required by the addendum.

3. **PF Sheet Unused Merges & `NCP Days` Borders**
   - *Reference file:* Contains leftover blank merged ranges (`F19:I19`, `F20:H20`–`F24:H24`, `B26:C26`), unbordered `I6:I16` (`NCP Days`), and incomplete edges on `A3` / `C3:E3`.
   - *Current implementation:* Applies clean thin borders to all table cells (`A3:I17`) and retains semantic header/abstract merges only.

4. **Paysheet Row 20 Text Spacing (`amountToIndianWords`)**
   - *Reference file:* `Paysheet!A20` reads `"Rupees One Lakh Thirty One Thousand Four Hundred   and Twenty Four only."` (three spaces before `and`).
   - *Current implementation:* Outputs clean single-spaced Indian numbering text (`"Rupees One Lakh Thirty One Thousand Four Hundred and Twenty Four only."`).

5. **Headcount Block Label Month (`Left employees Oct 26` vs `Add New Nov 26`)**
   - *Reference file:* In the November 2026 paysheet, row 24 reads `"Left employees Oct 26"` (previous month) whereas row 25 reads `"Add New Nov 26"` (current payroll month).
   - *Current implementation:* Preserves this pattern (`Left employees <PrevMon YY>`, `Add New <CurrMon YY>`). Confirm whether `Left employees` is intentionally the prior month or should also display `<CurrMon YY>`.

6. **Paysheet Header Company Name Comma Spacing & ESI Number Cell Type**
   - *Reference file:* `Paysheet!A3` has a space before the comma (`"NANDI MARKETING , TUMKUR"`), whereas `PF!A1` and `ESI!A1` do not (`"NANDI MARKETING, TUMKUR"`). Also `Paysheet!C7` stores ESI No. as text `"4939030995"` while `C8:C17` store numeric values.
   - *Current implementation:* Standardizes company title formatting (`"<NAME>, <PLACE>"`) across all three sheets and stores pure numeric ESI IP numbers consistently.

7. **Recent Left Employees Lookback Window (`recentLeftMonths`)**
   - *Default configured:* `3` months in `company.payrollPolicy.recentLeftMonths` (showing `VARUN G` and `GIRISHA A R`, who exited `31.08.2026`, on the November 2026 paysheet).
   - *Open question:* Confirm whether `3` months is the desired default for all client companies.

8. **Excel Sheet Preview Generation Environment**
   - `soffice` / `libreoffice` and `pdftoppm` are not installed on this macOS host (`which soffice` returned not found), so `/docs/report-previews/` renders were produced via HTML + headless Chrome (`--print-to-pdf` & `--screenshot`) directly from the generated ExcelJS workbook sheets.
