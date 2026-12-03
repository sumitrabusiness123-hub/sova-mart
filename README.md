# SOVAMART website
Static, mobile-first site for Sova Mart, a gift & toy shop in Dhupguri, Jalpaiguri, West Bengal.
No build step: `index.html`, `404.html`, `assets/` (CSS, JS, favicon), `robots.txt`, `sitemap.xml`, `.htaccess`.

Before going live, replace the placeholders: `[Street address]`, `[PIN code]`, `[Email address]`, `[Opening hours]`.
Preview locally: `python3 -m http.server 8080`, then open http://localhost:8080

## Claude Code: SkillSpector

This repo includes [NVIDIA SkillSpector](https://github.com/NVIDIA/SkillSpector) (pinned at `aadffa3`) for checking AI agent skills before you install them:

- `.claude/skills/skill-inspector/`: a skill that reviews whether an agent skill is safe to install (verdict `APPROVE` / `CAUTION` / `REJECT`).
- `.mcp.json`: registers the `skillspector` MCP server (`scan_skill` tool).

Install the CLI with:

```bash
uv tool install --python 3.13 'skillspector[mcp] @ git+https://github.com/NVIDIA/SkillSpector.git@aadffa3c4284877924df1b63e559ec3e8318281c'
```
