# SOVAMART website
Static, mobile-first site for Sova Mart, a gift & toy shop in Dhupguri, Jalpaiguri, West Bengal.
No build step: `index.html`, `404.html`, `assets/` (CSS, JS, favicon), `robots.txt`, `sitemap.xml`, `.htaccess`.

Before going live, replace the placeholders: `[Street address]`, `[PIN code]`, `[Email address]`, `[Opening hours]`.
Preview locally: `python3 -m http.server 8080`, then open http://localhost:8080

## Admin panel (`/admin/`)
Needs PHP (Hostinger shared hosting has it). Manage enquiries (mark done, delete, CSV export), shop details, product categories and the admin password.
- **First visit to `/admin/` creates the password** — open it right after the first deploy.
- Data is stored in `sovamart-data/` *next to* `public_html` (outside the web root and Git), so auto-deploys never overwrite it.
- Forgot password: delete `sovamart-data/auth.json` in Hostinger File Manager, then visit `/admin/` to set a new one.
- Local test: `php -S 127.0.0.1:8090` then open http://127.0.0.1:8090/admin/

## Claude Code: SkillSpector

This repo includes [NVIDIA SkillSpector](https://github.com/NVIDIA/SkillSpector) (pinned at `aadffa3`) for checking AI agent skills before you install them:

- `.claude/skills/skill-inspector/`: a skill that reviews whether an agent skill is safe to install (verdict `APPROVE` / `CAUTION` / `REJECT`).
- `.mcp.json`: registers the `skillspector` MCP server (`scan_skill` tool).

Install the CLI with:

```bash
uv tool install --python 3.13 'skillspector[mcp] @ git+https://github.com/NVIDIA/SkillSpector.git@aadffa3c4284877924df1b63e559ec3e8318281c'
```
