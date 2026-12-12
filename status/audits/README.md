# Audits

One file per public repository, written by the daily orchestrator check (`prompts/orchestrate.md`) after it read the code and ran the gate. The sweep copies each into `status.json` and marks it stale when the default branch has moved past `audited_sha`.

```json
{
  "audited_at": "2026-12-08T22:00:00Z",
  "audited_sha": "f2222dd",
  "overall": "B",
  "departments": {
    "cartography_ux":    { "grade": "A", "evidence": "one or two lines naming a file or a command" },
    "web_app":           { "grade": "B", "evidence": "…" },
    "platform_delivery": { "grade": "C", "evidence": "…" },
    "data_pipeline":     { "grade": "B", "evidence": "…" },
    "spatial_quality":   { "grade": "B", "evidence": "…" },
    "factory_adoption":  { "grade": "B", "evidence": "…" },
    "project_mgmt":      { "grade": "B", "evidence": "…" }
  },
  "release": { "verdict": "ready-with-fixes", "blockers": ["…"] },
  "next": ["the next ticket, one line", "…"]
}
```

Grades are `A` to `F`, with `+` or `-` on `A` to `D`, or `n/a`. `release` and `next` are optional. A file that does not have this shape is skipped by the sweep with a warning.

Private repositories have no file here: this repository is public. Their audits live only on the private dashboard.
