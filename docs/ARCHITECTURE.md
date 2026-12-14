# Architecture Overview — Apne Pal (Phase 3)

## 1. High-Level Architecture
```text
Browser (Next.js + Canvas + WebCodecs)
  ├── Creation Pathways:
  │     ├── Choose a Template (/discover)
  │     ├── Tell Us What You Want (/create -> POST /api/v1/director/plan)
  │     └── Explore Curated Styles (/discover)
  ├── Unified ProjectState & Transactional Operations (operations.ts + APPLY_BATCH)
  ├── Conversational AI Editor (DirectorEditPanel -> POST /api/v1/director/interpret)
  └── Deterministic Multi-Layer Renderer (canvasRenderer.ts -> mp4Exporter.ts)

FastAPI Backend (127.0.0.1:8000)
  ├── GET  /api/v1/categories & /api/v1/templates
  ├── GET  /api/v1/director/status
  ├── POST /api/v1/director/plan       (Level 1 Local Multilingual -> Optional Level 2 Gemini)
  └── POST /api/v1/director/interpret  (Level 1 Local Multilingual -> Optional Level 2 Gemini)
```

## 2. Hybrid AI Architecture
- **Level 1 (Local Deterministic Multilingual Engine):** `backend/app/services/director_local.py` handles English, Hindi, and Hinglish creation prompts and editing instructions with zero external API calls, zero API cost, and full offline/no-key support.
- **Level 2 (Optional Gemini AI Director):** `backend/app/services/gemini_provider.py` uses `google-genai` strictly on the backend when `ENABLE_GEMINI=true` and `GEMINI_API_KEY` is configured in `backend/.env`. Returns strictly validated Pydantic JSON (`CreativePlan` / `DirectorResponse`), never executable code.

## 3. Privacy-First Boundary
- Personal photos, video clips, thumbnails, filenames, object URLs, and audio never leave the user's device and are never sent to FastAPI or Gemini.
- Only typed text instructions and sanitized project metadata (`template_id`, `occasion`, `duration_sec`, `photo_count`, `mood`, `filter_preset`) are sent to `/api/v1/director/*`.
