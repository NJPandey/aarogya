# Security policy

AarogyaOS handles clinical workflows and is designed for clinic-controlled
deployment. Please **do not open a public issue** for a vulnerability.

- Use GitHub's **Report a vulnerability** flow under the repository's Security
  tab (private security advisory), or contact the repository owner directly
  through their GitHub profile.
- Include affected version/commit, reproduction steps, and potential impact.
  Do not attach real patient data.
- We aim to acknowledge reports within 3 working days and coordinate a fix.

Supported: the latest `main` (v1.x). This is a synthetic-demo-first v1; a formal
third-party penetration test and compliance certification are not claimed.

Operational hardening is documented in
[docs/07-DELIVERY-AND-OPERATIONS.md](docs/07-DELIVERY-AND-OPERATIONS.md):
disable `DEMO_MODE`/`SEED_DEMO`, set a real bootstrap admin password, terminate
TLS with `COOKIE_SECURE=true`, keep the SQLite volume private, back it up
off-host, and rotate staff accounts promptly.
