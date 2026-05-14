# Changelog

## [2.0.0] — 2025-05-13

### Major Rewrite

**New Features**
- ✏️ Resume Tailor tab — AI bullet rewrites with before/after + ATS score projection
- 🎯 Recruiter View — honest senior recruiter assessment per job
- 🎤 Interview Topics — likely interview questions based on JD
- 🔑 ATS Score — how well your resume beats applicant tracking systems
- 📋 Job Tracker with 5 status stages (Saved/Applied/Interview/Offer/Rejected)
- 🟢🔴 Keyword highlighting in job descriptions (green = have, red = missing)
- 📋 Paste Text input — 100% reliable resume ingestion (recommended over PDF)

**Improvements**
- Robust JSON parser with auto-fix for malformed AI responses
- Bundled PDF parser (no external CDN dependencies)
- Tech alias intelligence (k8s=Kubernetes, GCP=Google Cloud, etc.)
- PRO badge and polished UI throughout

**Bug Fixes**
- Fixed CORS error by routing all API calls through background service worker
- Fixed "0 years experience" from binary PDF extraction
- Fixed JSON parse failures on resume analysis

---

## [1.0.0] — 2025-05-13

### Initial Release
- Basic match score badge on LinkedIn job cards
- Sidebar with skills match / gap / partial matches
- Cover letter generator
- Simple job tracker
