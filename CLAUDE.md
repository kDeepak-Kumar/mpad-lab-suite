# MPAD Lab Suite – project handover (as of 2 Jan 2027)

Claude: read this before any work. Check it against the code and `git log`; where they differ, the code wins. Tell the owner what differs and update this file.

## Project
- All-in-one app for a civil testing laboratory: clients, quotations, work orders, samples, observation sheets, review, test reports, invoices, payments, ledgers, people, analytics, AI assistant, team chat.
- Repo: https://github.com/kDeepak-Kumar/mpad-lab-suite (default branch `main`)
- Live: https://app.mpadqclab.com
- Stack: `shared/` (formulas, templates, report formats, numbering, GST), `server/` (Express + Knex; SQLite, or MySQL), `web/` (React + Mantine). Details: README.md, DEPLOY.md.

## How a change goes live
1. Push to `main`.
2. GitHub Actions (`.github/workflows/deploy.yml`): `npm ci`, unit tests, build, `scripts/api-flow.mjs`. If all pass, it publishes the `deploy` branch.
3. On a VPS set up with `deploy-files/vps/setup.sh`, a timer checks `deploy` every 2 minutes, backs up, installs, and rolls back if the update fails.
Pull requests and other branches are NOT tested by CI. The UI and page checks are NOT in CI.

## Rules for every change
1. `git pull` first.
2. `npm ci && npm test && npm run build`
3. Start a throwaway server:
   `DATABASE_FILE=/tmp/t.sqlite SEED_DEMO=true SEED_FILE=/nonexistent PORT=4211 ALERTS=off node server/dist/server.cjs &`
4. Install the browser once: `npm i --no-save playwright && npx playwright install --with-deps chromium` (page-check may also need poppler-utils).
5. Run in order, all must pass:
   `node scripts/api-flow.mjs http://localhost:4211`
   `node scripts/ui-check.mjs http://localhost:4211 /tmp/ui`
   `node scripts/page-check.mjs http://localhost:4211 /tmp/pages`
6. Only then commit and push to `main` (or open a pull request if direct push is not possible). Confirm the GitHub Actions run is green.
7. If a check cannot run, say so and do not push.
8. The repo is public: never commit passwords, keys, client data, `private/`, logos, seals or signatures. Never test on the live app.
9. Explain results in plain language.

## Behaviour to keep
- Issued reports keep their stored layout; drafts change only on "Rebuild layout".
- Report style: concept A (7f9b03c), default font Arial; bold only for results outside limits.
- One NABL ULR per NABL test report, given at signing.
- One observation sheet = one set (3 cubes of one grade and age; one steel diameter and brand). Cubes: "Cube sets" at registration (also on quick reports) takes grade, sets, casting date, age, cubes per set, size and element per line, and prefills one sheet per set. Steel: "Sets" at registration (several diameters or brands). All other tests register as one set; "Add another set of this test" on the sheet still works.
- Tests & observations shows one line per test of a sample ("2 sets"); the sets are opened from the sheet.
- More than 3 cubes in one sheet: "Split into sets of 3" gives each set its own sheet and average, and adds them to the report draft the sheet is on (then "Rebuild layout" if the draft was edited by hand).
- Soil sieve analysis (GRADATION-SOIL v3): part 1 is the whole sample down to 4.75 mm; part 2 (2.00 mm to 75 µm) counts against the mass taken for washing (default 500 g, from the soil passing 4.75 mm).
- Core cutter (SOIL-FDD-CC v2): volume and mass per location; a blank cell uses the value above the table. Both print on the report.
- Changing a sheet: add a new template version, never edit an old one. Tests not started yet move to it at start-up; sheets with readings offer "Use the new sheet".
- Splitting reports: the customer's choice (one / per grade / per set) is taken at registration (`samples.data.reportSplit`), preselected on Prepare report, and can be changed there or later with "Split report" until signing. Parts go back to draft. A signed report is split through Amend: the first report replaces it and keeps its ULR, the others get their own (`data.replaces`).
- Cube reports leave out length, breadth, height and density unless "Hide length, breadth, height and density" is unticked on that report draft (`options.showCubeDims`).
- Sample material "Aggregate" matches coarse and fine aggregate tests.
- Environmental conditions print only for cement, fly ash, GGBS, construction and drinking water.
- Word export is a real .docx with letterhead/footer in Word's header/footer.
- Sign-in page: the rising building (`web/src/login/scene.ts`, three.js) loads after the form, so signing in never waits for it. It lowers its own quality on slow devices, shows a still picture with reduced motion, and takes the name, logo, tagline and accreditation from Company settings.

## Recent work (newest first)
- Issues reported by the lab: sets on one line, sieve analysis in two parts, core cutter per location, split six-cube sheets
- Split reports by grade, set or by hand, at registration, on Prepare report or on a draft
- Cube sets by grade at registration, set switcher on the observation sheet
- Cube reports: option to show length, breadth, height and density (hidden by default)
- Animated sign-in page (Sunrise building)
- 397d8b6 aggregate tests, several sets per sample, warnings
- bb82dc3 Word footer fix, sharp letterhead, scannable QR, "Tests performed" row
- ccc77a7 Word export rebuilt
- 4d2d103, 0d03c8c QR verification page
- 7f9b03c concept A reports
- b0ab56e report feedback changes
- a568b6f, fb92418 QA fixes
- Earlier: 12 CRM enhancements, report formats, UI redesign (see `git log`)

## Open items
Data fixes in the live app (owner; status unknown):
- MPAD/0010/2026 (cubes, draft #15): as System Administrator open the sheet, "Split into sets of 3", then "Rebuild layout" on the draft.
- MPAD/0011/2026 (steel): return the test, split into sets, prepare the report again.
- Check for invoices whose received amount exceeds the total (old allocation bug).

Waiting for the owner's decision:
- Word header/footer look faded on screen (normal Word behaviour). Keep real header/footer, or place pictures on each page?
- QA-020: should the registered Description print on the report?
- Amended reports' old QR: (a) clerical vs technical revision, (b) same number with Rev 1, or (c) signatory picks the wording.
- Letterhead concepts review.

To verify:
- QA-019 (text-based PDFs) was deferred until the report design was approved: check current state.
- NABL symbol placement, conformity statement wording, ULR layout against NABL's 15-06-2026 clarification.
- Whether the optional server text PDF was installed: `npx -y playwright install --with-deps chromium-headless-shell`, then restart.
- "Before go-live" list in README.md (GST/SAC, IS limits, rate card values).
