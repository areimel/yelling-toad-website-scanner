# Rulesets

The repository's branch rules, kept here so they can be read and applied again. GitHub holds the live copies
(Settings > Rules > Rulesets); these files are what they were created from.

- `main.json`: `main` changes only through a pull request, merged with a merge commit, once `source-is-staging`
  (`.github/workflows/staging-gate.yml`), `check` and `e2e` (`ci.yml`) have passed. No deletion or force push.
  Repository admins may bypass only inside a pull request (merge without waiting for checks); nobody pushes to `main`
  directly. No approvals are required, since an owner cannot approve their own pull request.
- `staging.json`: `staging` cannot be deleted or force pushed. Anything may merge into it.

Apply (creates a new ruleset; to change an existing one, use `PUT .../rulesets/<id>` with the same file):

```bash
gh api -X POST repos/areimel/yelling-toad-website-scanner/rulesets --input .github/rulesets/main.json
gh api -X POST repos/areimel/yelling-toad-website-scanner/rulesets --input .github/rulesets/staging.json
gh api repos/areimel/yelling-toad-website-scanner/rulesets   # list them, with their ids
```
