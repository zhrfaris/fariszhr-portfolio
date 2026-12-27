# Portfolio engineering

- Read [the content workflow](docs/content-workflow.md) before editing the portfolio. The code-based site has no CMS, dashboard, database, ORM or user login. Do not run legacy database setup or static preview scripts.
- Preserve approved composition and motion. Do not change the Index, Studio, Professional Experience or editorial designs, fonts, breakpoints or interactions without explicit design instructions.
- Edit public content under `content/`. Keep private articles, mockups, player bundles, credentials and visual QA files outside this repository. Never include private material in public thumbnails, generated pages, logs, commits or client imports.
- Use the existing reader and case-art gate. Publication and authorization must run on the server before reading any private package. Unconfigured access must fail closed.
- Follow [the run instructions](README.md). Run the checks relevant to your edits. Keep review servers on loopback. No remote changes or production deployments without explicit approval.
