# Security & Privacy Policy

## Reporting a Vulnerability

Please report security or privacy vulnerabilities privately by email to **[Ausuba3D@gmail.com](mailto:Ausuba3D@gmail.com)** rather than opening a public GitHub issue.

Include the TourClicks version, browser/OS details, and clear steps to reproduce the issue.

## Protecting Personal & Workplace Information

**Never** attach or post any of the following in public GitHub issues, pull requests, or discussions:

- Employee Identification Numbers (**EINs**) or Social Security Numbers
- FMLA case numbers, medical documentation, or health details
- Unredacted LiteBlue Virtual Timecard, ePayroll, PS Form 3971, or PS Form 1260 screenshots/PDFs
- Exported TourClicks `.json` backup files or private workplace photographs
- Keystores, private keys, or credentials

## Local-First Storage Model

- TourClicks stores all user records locally on the user's device inside `IndexedDB` (`janus-timebook-db`). No employee records or screenshots are transmitted to Ausuba3D or third-party servers.
- Screenshot OCR runs locally on-device in a browser WebAssembly worker.
- Users are responsible for protecting their devices, exporting regular `.json` backups, and safeguarding exported backup and PDF files.

## Build & Signing Integrity

- Automated CI checks (`tools/verify_release.py`) block `.jks`, `.keystore`, `.p12`, `.pem`, `.apk`, and `.aab` artifacts from being committed to this public repository.
- Legacy Android release signing material is maintained strictly offline outside source control.
