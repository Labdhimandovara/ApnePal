# Recreate This Reel — Architectural Foundation

## 1. Purpose
Enable users to upload an authorized reference video (or link a permitted public reference) and automatically extract its editing blueprint—pacing, scene boundaries, colour palette, transitions, and beat markers—into an **original, reusable Apne Pal template** without copying protected footage or audio.

## 2. Schema Extension (Implemented in Phase 2.2)
Both `backend/app/schemas/template.py` and `frontend/types/template.ts` now support `reference_blueprint` (`ReferenceAnalysisBlueprint`):
- `source_type`: `"authorized_upload" | "permitted_link" | "original_studio"`
- `detected_bpm`: Optional tempo in BPM
- `scene_boundaries_sec`: Ordered timestamps for scene cuts
- `dominant_palette`: Extracted hex colour palette
- `pacing_profile`: `"slow" | "moderate" | "energetic"`
- `transitions_detected`: List of transition primitives (`fade`, `cross-dissolve`, `slide`, `hard-cut`, etc.)

## 3. Planned Pipeline (Phase 3/4)
1. **Authorized Input:** User selects a local reference `.mp4` or permitted URL.
2. **Boundary & Beat Analysis:** Python service (OpenCV/PySceneDetect + Librosa) detects cut timestamps and beat markers on temporary buffers, deleting the reference immediately after analysis.
3. **Original Template Synthesis:** Generates a fresh `Template` JSON + `guided_photo_instructions` using Apne Pal's own music and typography.
4. **Ethical Guardrails:** No unauthorized scraping of Instagram/Pinterest and no redistribution of third-party footage or copyrighted audio.
