# SparkAE — public reference build

[sparkae.ai](https://sparkae.ai) serves the static pages in `website/` and
a small set of shared assets. The **interactive sample** presents four
fictional Lantern Cloud controls with three alternative records per control.
It accepts no uploads, runs no assessor
and provides two fixed sample downloads. The fit-call form on the homepage
is separate from the sample.

The remainder of this README describes the **Apache-2.0 reference engine**
in the repository root. It remains available here for local use. Open the
root `demo-standalone.html` to try that build. It is separate from the
hosted demo and the private commercial product.

**What it gets wrong is published, not only fixed.** On 2026-09-11 an outside
review uploaded two documents about account monitoring and multi-factor
authentication against AT-1_a.[01] — *an awareness and training policy is
developed and documented* — and the engine returned **Satisfied**. The words
“policy”, “developed” and “documented” were all present, and nothing required
the evidence to be about awareness or training. That is a **false pass**: it
tells an assessor nothing is wrong. It is fixed in engine 1.2.0, and the
reviewer's reproduction is now a case in `tests/benchmark/` that runs on every
push, alongside the determinations this engine still gets wrong today. See
*Accuracy* below — including what a score there does not mean — before quoting
a number from it.

## What is here, and what is not

| Ships in this repository (Apache-2.0) | Ships only in the SparkAE server product (commercial) |
|---|---|
| `demo-engine.js` — the deterministic assessor with seven recorded gates of text and date rules: BM25 retrieval, concept coverage, evidence strength, ODP resolution, refutation / contradiction / draft detection, temporal coherence, determination | Multi-tenant API (`/v1/documents`, `/v1/assessments`), Postgres row-level security, hash-chained audit log |
| `demo-standalone-catalog.js` — NIST SP 800-53A Rev 5 determination statements with FedRAMP baseline tags | PDF and XLSX text extraction; Nessus / ZAP scan ingestion into POA&M |
| `demo-exports.js` — six builders: OSCAL 1.1.2 Assessment Results (JSON), findings CSV, RET CSV, POA&M CSV, TCW CSV, executive summary (text) — plus the reproducibility receipt | SAR / SAP DOCX, SRTM / CIS / CRM XLSX, OSCAL POA&M and the other server-side export formats |
| `demo-standalone.html` — the local reference demo (§01 runs the engine above; §02–§09 are labelled walkthroughs), `demo-20x.html`, the site pages, self-hosted fonts, per-page CSP | Optional LLM modes, integrations, the assessor console, ten analytical services |
| `tests/` — the local reference conformance and browser tests | The product test suite and Postgres/RLS suites (private; not a published count) |

This repository is **not** the SparkAE server product. There is no package
to install: no `pyproject.toml`, no Docker image, no `/v1` API.
`pip install .` from this checkout will not yield PDF/XLSX parsers, LLM
modes, or the assessor console.

The root `index.html` and `demo-20x.html` are retained with the local
reference build. Product examples on those pages are historical. For the
current website, see `website/index.html` and `website/demo-standalone.html`.
Neither the hosted sample nor the local reference build includes the
commercial server.

## Run the local reference build

```text
open demo-standalone.html      # from disk (file://) or any static host
```

Choose the sample SSP or upload a package (`.zip`, `.docx`, `.txt`, `.md`,
`.csv`, `.json`, `.xml`, `.nessus` — PDF and XLSX are refused with a reason,
never guessed), pick the FedRAMP profile and the assessment date, and run.
The console reports only what was computed: files parsed and refused,
objectives adjudicated, gate tallies, verdicts, and the receipt below. It is
**automated EXAMINE preparation**; INTERVIEW and TEST are not performed and
remain with the assessor.

## The engine

Every determination statement is checked using seven recorded gates, in order:

| # | Gate | Sub-checks |
|---|------|-----------|
| 1 | Presence | a BM25-ranked chunk names at least 15% of the objective's distinct terms |
| 2 | Concepts | 2a concept coverage ≥ 40%, two terms per concept · 2b the control's subject is named beside the objective's own words |
| 3 | Strength | 3a traceable references in the control's own evidence · 3b no keyword stuffing |
| 4 | ODP | 4a typed parameters (frequency · time · role · threshold) have a value stated about the objective · selections and untyped placeholders are recorded as unverified, never as resolved |
| 5 | Contradiction | 5a no refutation, each attributed to the heading that precedes it · 5b no self-contradiction · 5c no draft / placeholder markers, homoglyphs folded in both cases |
| 6 | Temporal | 6a currency, decided by the review or update date when there is one; undated evidence is flagged for review, not called current · 6b scan cadence · 6c no future-dated claims · 6d open-finding SLA, every date format |
| 7 | Determination | Satisfied only if gates 1–6 all passed |

A result's `gates` array holds one record per gate reached and nothing else,
so a Satisfied verdict always carries exactly seven passing records. Every
result reports `assessment_method: EXAMINE`, the `assessment_date` it was
given, an evidence-support score (`confidence`), a defensibility score
(an internal finding-trace rubric — not a measure of assessor acceptance),
and `review_required` when a Satisfied verdict rests on thin support
(confidence or concept coverage below 60%, or evidence that carries no date).
A Satisfied result also lists the organization-defined parameters this build
could not verify (`odp_unverified`), so a pass says which of its parameters
were actually checked.

Retrieval is lexical BM25 (k1 1.5, b 0.75) — there are no embeddings and no
vector store in this build. Ranking is BM25; the `score` a hit reports, and
the number gate 1 thresholds, is the share of the objective's distinct terms
the chunk names, so a corpus of one chunk cannot clear the threshold by being
the best of one. Contradiction and draft detection are pattern-based
indicators. Every threshold, term list and matcher in `demo-engine.js` is
published in `RULESET` and hashed into the ruleset digest, so a pattern-only
edit moves the digest.

## Determinism, precisely

The engine reads no clock and uses no randomness: `assessDif` *requires* an
assessment date and throws without one, and the exporters derive every UUID
(RFC 4122 v5) and timestamp from the run rather than from `crypto` or the
wall clock. `CONTRIBUTING.md` forbids `Date.now()`, argument-less
`new Date()` and `Math.random()`, and `tests/check.mjs` fails if either
script contains them.

Two runs agree when this **reproducibility tuple** agrees:

```text
engine version · catalog digest · ruleset digest · evidence digest · assessment date
```

Every run emits a receipt naming all five and the resulting **verdict
digest**; every OSCAL document carries the same receipt in `metadata.props`.
Build the same run twice and the files are byte-identical — check with
`sha256sum`. What is *not* promised: two different assessment dates give
different temporal verdicts (that is the point of the date), and the
walkthrough animations' timing is decorative.

The bundled sample (`CloudVault-Federal-SSP.txt`, FedRAMP Low profile,
assessed as of 2026-06-01) is the golden fixture: `tests/golden/sample-ssp.expected.json`
pins its counts and digests, and CI fails on any drift.

## Accuracy

Determinism is not accuracy. A build can be perfectly reproducible and return
the same wrong determination every time, which is what the review above found.
`tests/check.mjs` asks whether the engine is reproducible; this asks whether it
is right.

`tests/benchmark/cases.json` pairs an objective with a fixed set of documents
and records the determination a competent assessor would reach from those
documents alone, with the reasoning written down. `node tests/benchmark.mjs .`
runs them and writes `tests/benchmark/results.json`; CI runs it on every pull
request and on every push to `main`, and fails the build on a wrong
determination that has no recorded reason.

```text
engine 1.6.7 · 16 cases · 15 correct · 0 false passes · 1 false fail
external-review 5 cases · 5 correct · engine-repo 11 cases · 10 correct
```

**What that is not.** It is a measurement against cases someone chose, not a
measurement of field accuracy on real authorization packages, and it supports
no claim of assessment readiness. Five cases come from an outside reviewer's
reproductions — the scenario and the determination they expected, reported
before the fix that addresses it. The document text in them is reconstructed
here to the review's description, because the reviewer's own files are not in
this repository: what is independent of this engine is the case, not the bytes.
The other eleven are ours in both halves and test what their author already
believed, which is weaker evidence. The two populations are scored separately
and never merged into one headline number.

It is also not a measurement of the engine as a whole, because the cases run
`chunkText` over embedded strings rather than `parsePackage` over a file: no ZIP,
DOCX, entity-decoding or archive-integrity path is exercised by any of the
sixteen, so a defect in one of those cannot move this figure. That is deliberate
— these sixteen are an accuracy record and widening what they measure would
blur it — and it is not where those defects are caught. `check.mjs` §28 assesses
the bundled sample a second time, delivered as a ZIP holding a DOCX, and
requires the same verdict digest as the embedded text; the package it builds
carries a control id written as a character reference, a `__MACOSX` member and a
member whose stored CRC does not match its bytes, so the DOCX reader, the entity
decoder, the skip list and the CRC check each move that digest if they break.
§25 and §26 hold the adversarial cases for the gates and the exports.
Known and uncased here: gate 4 does not compare a stated parameter value against
the FedRAMP value the catalog carries for it (see
`.github/REVIEW-FINDINGS.md` item 6).

The one current error is a false fail, and it is in the file rather than
excluded from it: AC-2_d.(2), where the document does answer the objective but
the retriever does not surface the paragraph that does. Eight objectives like
it were found when gate 2 was tightened in 1.2.0 — the previous rule had
concealed them by passing on generic vocabulary whatever passage it read.

A false pass and a false fail are not the same error and are never averaged:
the runner prints them as a 2×2 so the asymmetry stays visible. If a
determination in that file is wrong, the case is what you argue with — open an
issue with the documents and the determination you expected.

## Catalog

| Scope | Controls | Determination statements |
|---|---:|---:|
| Carried by this build | 447 | 1,513 |
| FedRAMP High profile | 410 | 1,429 |
| FedRAMP Moderate profile | 323 | 1,307 |
| FedRAMP Low profile | 156 | 981 |

**447 is what this build carries, not the size of Rev 5.** It is 215 base
controls and 232 enhancements, and it is exactly the FedRAMP High baseline (410)
plus the 37 PT and PM controls that sit in no baseline at all — every control
here is in one of those two groups. Controls outside the FedRAMP baselines are
absent, among them AC-16, AC-23, AC-24, AC-25, IA-13 and SC-16, so this is not
the complete 800-53A Rev 5 catalog and a run against it is scoped to FedRAMP.

The 37 PT and PM controls carry no baseline, so no profile selects them and they
never run; they are in the count and not in any assessment. `LI-SaaS` is tagged
through the catalog (156 controls, 789 objectives) and has no profile behind it —
the selector offers Low, Moderate and High — so those tags decide nothing in this
build either. Both are counted above because the table reports what the file
holds.

Catalog version `2026-07-21` · digest `91ad1b17138f`. Both travel in the
reproducibility receipt of every artifact the engine emits, and the digest is
the SHA-1 of the catalog object's canonical JSON, so a regenerated catalog is
visible in everything it produced. The golden fixture pins both, and CI fails
on either drifting.

OSCAL: the exporter emits **NIST OSCAL 1.1.2** and CI validates the output
against the official NIST 1.1.2 assessment-results schema vendored in
`tests/schema/`. SparkAE's own metadata props (the reproducibility receipt)
use the namespace `https://sparkae.ai/ns/oscal`. The package-validator
walkthrough (§07) applies FedRAMP constraint checks that accept OSCAL 1.0.4
or later.

## Verify it yourself

```bash
node tests/check.mjs .                 # node ≥ 18, no dependencies
node tests/benchmark.mjs .             # the accuracy cases above
pip install jsonschema regex && python tests/check_oscal_schema.py
```

There are also five browser-level checks — `node tests/browser.mjs .`,
`node tests/own-file-stress.mjs .`, `node tests/assessor.mjs .`,
`node tests/selections.mjs .` and `node tests/pages.mjs .`, after
`npm i playwright && npx playwright install chromium` (CI's `browser` job runs
all five). The first four drive the demo in headless Chromium with every
non-file request aborted. `own-file-stress.mjs` uploads a committed, wholly
fictional package (`tests/fixtures/own-file-stress/`) through the real input,
runs §01 on it, and holds that it was read and that no request, body, POST or
egress call left the page. `pages.mjs` serves the whole tree over a local HTTP
server and opens every local reference page, because a page that throws on load
would otherwise ship green: `check.mjs` only parses the inline scripts, and
until this existed no page but the demo was ever executed. It asks the least a
visitor is owed — the page renders, it does not throw, it reaches no other
origin, and every internal link resolves. `browser.mjs` compares what the
page shows and downloads with the golden fixture. `assessor.mjs` covers the
assessor layer: that each finding's examine statement is built from the run
rather than asserted, that revising a determination reaches the OSCAL, POA&M,
RET and summary, and that doing so leaves the reproducibility receipt
untouched. `selections.mjs` covers the controls themselves — the nine tabs, the
rail, and the filter chips — and asks of each selection whether it does what
its label says: that a tab switches the console to its own configuration, that
a rail entry §01 cannot assess says so before Run is pressed and names the
system when it stops, that the rail's control counts are the ones this catalog
yields, that every chip on offer matches rows of its own value and every value
in the run is on offer, that changing a filter mid-paint leaves none of the
previous selection's rows behind, that a selection matching nothing says
which selection emptied the table, and that a walkthrough names the exports
its step would produce without offering them as downloads it cannot make.

`check.mjs` checks: every script parses; the catalog counts above; no
reference file loads or calls a third-party origin and every page's CSP is
`connect-src 'self'`; no clock or randomness in the engine or exporters; the
gate model; determinism (same input twice → same verdict digest and
byte-identical OSCAL; a missing date throws; a different date changes the
temporal verdicts); the golden fixture; CSV formula-injection safety; the
OSCAL document's shape and receipt; that every page names one address in its
`canonical`, its `og:url` and `sitemap.xml`, that every page in `sitemap.xml`
can be reached by link from the homepage, and that Netlify's Pretty URLs
post-processing stays pinned off; and that the homepage hero labelled
“from the sample run” is a finding this engine actually emits for that
run, shown in the OSCAL shape the exporters write. The GitHub Actions
workflow in `.github/workflows/ci.yml` runs both on every pull request and on
every push to `main`.

## How this repository is maintained

The production website builds from `main` using `netlify.toml`.
Only files selected or generated by `website/build.mjs` enter `site-dist/`.
Keep customer material, private source code and secrets out of this public
repository, including its branches and pull requests.

The SparkAE server product is developed in a separate private repository and
is not published. That is a different codebase, not an upstream of this one —
the table at the top of this README says which capabilities live where.

`CHANGELOG.md` records what moved and, for each change, whether the sample's
verdict digest moved with it.

### Citing a state

The local reference build is maintained on `main`. **This
repository carries no release tags**, so what identifies a state worth citing is
the reproducibility tuple rather than a label:

```text
engine 1.6.7 · catalog 2026-07-21 / 91ad1b17138f · ruleset e8663a497127
  → verdict digest 20cd7ee2ae8e   (CloudVault sample, FedRAMP Low, 2026-06-01)
```

Those five parts are in every artifact the engine emits and in
`tests/golden/sample-ssp.expected.json`, and `check.mjs` §19 fails if the figures
quoted here and the ones in the fixture disagree. Rerun the bundled sample and
compare: a matching verdict digest means the determinations are the same ones,
byte for byte. A commit hash pins the tree; the tuple pins what the tree decided.

What none of that establishes is accuracy. The determinations are reproducible
and the suite is real; the accuracy evidence behind them is sixteen cases someone
chose, described under *Accuracy* above. That is the honest shape of something
you are invited to examine and argue with rather than to depend on.

### Build and verify the public website

Use Node.js 22 or newer from the repository root.

```sh
node website/build.mjs
node tests/check_published.mjs  # optionally add --site https://<preview-host>
```

The build stages a clean output directory, checks the sample and download
digests and generates the routing and security headers. Review the sample
files and update their pinned digests together for intentional revisions.
The published-site check compares the generated files with the host, allows
Netlify to process the fit-call form tag, and checks redirects, content
security policies and excluded routes. The remaining tests above exercise
the local reference build.

## Licence

**This repository** — the in-browser engine, the 800-53A catalog, the export
builders, the site pages and the tests — is licensed under the Apache License,
Version 2.0. See `LICENSE` and `NOTICE`. Contributions are inbound under that
same licence, by operation of Apache-2.0 section 5, unless a contributor states
otherwise in writing.

**The SparkAE server product** — the API, the multi-tenant service, the audit
chain, the integrations and the assessor console — is separate commercial
software. It is not in this repository, it is not covered by the Apache
licence, and it is licensed, not sold, under its own written agreement.

### U.S. Government users

Both are **commercial computer software** and **commercial computer software
documentation** as those terms are defined at FAR 2.101. Consistent with
FAR 12.212 (civilian agencies) and DFARS 227.7202-1 through 227.7202-4 (DoD),
the Government acquires each only under the licence customarily provided to the
public: for this repository, the Apache License 2.0 in `LICENSE`; for the server
product, its written commercial agreement. Use, duplication, disclosure,
modification and release are governed by those licences and no others.

Nothing in this README, on sparkae.ai, or in any SparkAE marketing material is
the licence or modifies it. Where this page and a licence differ, the licence
governs. A federal acquisition is made under the written agreement executed for
it, not under this section — read it with your counsel and your contracting
officer.

### Government and third-party material

NIST SP 800-53 Rev 5 and SP 800-53A Rev 5 catalog text, and the OSCAL 1.1.2
schema vendored in `tests/schema/`, are works of the United States Government
and are not subject to copyright in the United States (17 U.S.C. § 105). The
IBM Plex and Fraunces typefaces in `static/fonts/` are distributed under the SIL
Open Font License 1.1 — the licence texts travel with the files there.

SparkAE and the SparkAE marks are reserved. Contact:
[info@sparkae.ai](mailto:info@sparkae.ai).
