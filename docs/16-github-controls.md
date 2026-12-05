# 16. GitHub controls (story H1)

Only a repository admin can apply these, so none of them is switched on by the code. Tick each one and date it.

## Do first

- [ ] **Revoke every credential that was pasted into a chat** (risk R-12): GitHub token, Cloudflare API token, R2 access keys,
      email API key. Create replacements with the smallest scope and an expiry, and put them only in the host's secret store.
- [ ] Two-factor authentication on both founders' GitHub accounts, with recovery codes in a password manager.
- [ ] Add the co-founder as a collaborator, then add their handle to every line of `.github/CODEOWNERS`.

## Branch rules for `main`

Settings, Rules, Rulesets, **New ruleset, Import a ruleset**, and choose `.github/rulesets/main.json`. It requires a
pull request with a code owner's approval, signed commits, all checks green and up to date, and forbids force pushes
and deletion. Rulesets on a private repository need a paid plan; check what your plan offers.

- [ ] Import only after the co-founder has access: alone, you cannot approve your own pull request.
- [ ] Set up commit signing first (`git config commit.gpgsign true`, SSH or GPG key added to GitHub).
- [ ] Run one pull request and confirm the required check names match what GitHub shows.
- [ ] Confirm a direct `git push origin main` from a fresh clone is refused.

## Security settings

- [ ] Secret scanning and **push protection** (Settings, Code security).
- [ ] **Private vulnerability reporting** (same page). `SECURITY.md` already points to it.
- [ ] Dependabot alerts and security updates.
- [ ] Actions: allow only GitHub's actions and the ones named in `.github/workflows`; default workflow token **read-only**;
      require approval for workflows from first-time contributors.

## Public or private (founder decision)

CodeQL and dependency review run on public repositories, or on private ones with paid GitHub Advanced Security. Both
workflows skip themselves on a private repository today.

|                                         | Public                                                                                            | Private      |
| --------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------ |
| CodeQL, dependency review, attestations | Free                                                                                              | Paid add-ons |
| Source visible to anyone                | Yes                                                                                               | No           |
| Before switching                        | Scan full history for secrets (gitleaks passes in CI), remove anything personal, choose a licence | Nothing      |

- [ ] Decision and date: ______

## Repository variables that switch workflows on

| Variable                                   | Switches on     |
| ------------------------------------------ | --------------- |
| `PRODUCTION_API_URL`, `PRODUCTION_WEB_URL` | `uptime.yml`    |
| `STAGING_URL`                              | `zap.yml`       |
| `STAGING_API_URL`, `STAGING_URL`           | `load-test.yml` |
