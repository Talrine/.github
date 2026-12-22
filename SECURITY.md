# Talrine Security Policy

## Supported Code

Security fixes are made on each repository's current `main` branch. Talrine does not promise fixes for arbitrary historical commits or for environments that are no longer active.

## Reporting a Vulnerability

- **Repository members & security researchers**: please submit a private report via GitHub **Security → Advisories → Report a vulnerability** (or **New draft advisory**) on the affected repository.
- **Public security inquiries**: see [talrine.com/security](https://talrine.com/security) for official contact channels.

Do not place vulnerability details, credentials, customer data, payment evidence, production payloads, or private logs in a normal Issue or Pull Request.

Please include in your private report:

- the affected repository, component, version, commit SHA, and environment;
- the minimum reproduction steps;
- the potential impact and whether exploitation was observed;
- sanitized evidence;
- any known workaround.

## Credential Exposure

A committed or logged credential is treated as exposed even if the repository is private or the commit is later deleted. Rotate or revoke it first, preserve a sanitized incident timeline, then remove it from current code and Git history as a separately reviewed operation.

Do not test a suspected production vulnerability by modifying customer data, sending messages, placing orders, or exercising external write APIs without explicit authorization.

## Response Model

For non-sensitive coordination after private evidence has been secured:

- **Critical**: active compromise, credential exposure, or uncontrolled production write — respond immediately;
- **High**: practical unauthorized access or material data exposure — confirm scope the same day;
- **Medium / Low**: triage into the nearest delivery iteration.

A fix is not complete until the relevant automated checks pass and the intended environment has been verified. Production deployment always requires separate explicit authorization.
