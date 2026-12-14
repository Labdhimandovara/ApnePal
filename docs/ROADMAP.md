# Development Roadmap

## Phase 1: Foundation, Design System & Initial Flow (Current)
- Project structure, documentation, and shared adaptive template contract.
- FastAPI backend with `/health`, `/api/v1/categories`, and `/api/v1/templates` endpoints.
- Senior-friendly, editorial Next.js frontend with Warm Ivory & Deep Plum design system.
- Local-only photo selection, validation, reordering, preview, and session reset.
- Unit & integration tests for backend API and frontend state/components.

## Phase 2: Local Video Preview & Guided Capture
- In-browser canvas/WebCodecs/FFmpeg.wasm preview engine implementing adaptive photo count logic.
- Guided photography checklist mode with skip/replace support.
- Royalty-free built-in music tracks with mood matching.
- Quick Edit controls (duration, mood, title text, animation speed).

## Phase 3: Conversational AI Director
- Natural-language instruction parser (English + Hinglish/Hindi) via Gemini API producing structured timeline operations.
- Undo, redo, and scene locking.
- Browser speech recognition & spoken guidance.

## Phase 4: Smart Framing, Beat Sync & Trend Intelligence
- Face-aware cropping (MediaPipe) and beat-synced transitions (Librosa).
- Ethical Trend Intelligence pipeline for fresh, original reel templates.
- Full multi-language UI (Hindi & regional languages) and optional user-initiated local project export.
