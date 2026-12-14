# अपने Pal — From Memories to Movies in Minutes

**अपने Pal** is a privacy-first, voice-first personal video creation web application designed so parents, grandparents, children, and first-time creators can turn everyday photos and short video clips into emotional, cinematic videos in minutes—without timelines or editing jargon.

## Key Features

- **Voice-First Creation & Editing:** Speak or type naturally in English, Hindi, or Hinglish using the browser Web Speech API and optional Speech Synthesis replies.
- **12 Flagship Programmable Styles:** *Beyond the Frame*, *Press Play*, *Counting Memories*, *A Letter for You*, *Heart Full of Memories*, *Fast Film Roll*, *Digital Camera*, *Torn Memories*, *Breaking News*, *Memory Carousel*, *Polaroid Memories*, and *Editorial Collage*.
- **On-Device Media Intelligence:** Local face-aware framing, blur/exposure metrics, dHash duplicate grouping, smart photo selection, and Web Audio beat detection—without uploading personal photos or audio.
- **Reference Reel Recreation:** Attach a local reference video, screen recording, or screenshots to extract scene timing, motion trajectories, mask progressions, and compile a personalized multi-layer composition.
- **On-Device MP4 Export:** Deterministic Canvas + WebCodecs (`mp4-muxer`) rendering directly in the browser.

## Architecture

- **Frontend (`frontend/`):** Next.js 15 (App Router), TypeScript, Tailwind CSS, Lucide icons, Canvas 2D + WebCodecs MP4 export, Web Speech API, Web Audio API.
- **Backend (`backend/`):** Python FastAPI, Pydantic, Uvicorn, template/occasion metadata API, deterministic local multilingual AI Director + optional Gemini (`google-genai`) text interpretation.
- **Shared Templates (`shared/templates/`):** JSON template definitions consumed by both frontend and backend.

## Privacy Model

- Personal photos, video clips, audio files, and rendered MP4s remain on the user's device and are never uploaded to FastAPI or Gemini.
- Browser speech recognition (Web Speech API) may use the browser vendor's speech service when the microphone is activated.
- Optional Gemini AI text interpretation receives only typed instructions and sanitized metadata (never personal media).
- External multimodal reference analysis is disabled by default in public beta (`ENABLE_MULTIMODAL_REFERENCE_ANALYSIS=false`).

## Local Setup

### Backend (FastAPI)

```bash
cd backend
python -m venv venv
# Windows: .\venv\Scripts\activate  |  macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Frontend (Next.js)

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

## Deployment

- **Backend (Render):** Defined in `render.yaml` (`rootDir: backend`, `GET /health`). Set `ALLOWED_ORIGINS` and optional `GEMINI_API_KEY` in Render's environment settings.
- **Frontend (Vercel):** Root directory `frontend`, set `NEXT_PUBLIC_API_BASE_URL` to the deployed Render HTTPS URL.

## Known Limitations

- Web Speech API voice recognition and WebCodecs hardware MP4 export are best supported in Chromium-based desktop/Android browsers (Chrome, Edge); Safari/iOS compatibility requires manual device testing.
- Complex 3D motion graphics or particle effects in reference videos are approximated using supported 2D layer/mask primitives.
