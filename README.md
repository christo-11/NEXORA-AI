# NEXORA AI

**Local-First Multimodal Desktop AI Workspace for Windows**

NEXORA AI unifies personal memory retrieval, local LLM reasoning, real-time computer vision, bilingual voice recognition, sketch-to-wireframe tracing, and approval-gated workflow automation inside a native Windows desktop application—keeping all files, embeddings, indexes, and conversations strictly on your machine.

---

## Screenshots

| Recall & Multimodal Memory | DeskPilot Workflow Automation |
| :---: | :---: |
| ![Recall Workspace](docs/screenshots/01-recall-workspace.png) | ![DeskPilot Workflow](docs/screenshots/03-deskpilot-workflow.png) |

| Sketch-to-Editable-Wireframe Studio | Local AI Models & Hardware Telemetry |
| :---: | :---: |
| ![Wireframe Studio](docs/screenshots/04-wireframe-studio.png) | ![AI Models & Hardware](docs/screenshots/05-ai-models-hardware.png) |

---

## Key Features

1. **Local Ollama LLM Integration (Qwen)**
   - Streams grounded responses from local Ollama (`qwen2.5:0.5b` / `qwen2.5:1.5b`) via `127.0.0.1:11434` using selected memory excerpts and recent conversation turns.
2. **AI-Powered Memory Retrieval & RAG**
   - Combines SQLite FTS5 BM25 ranking, date/source/time-window filtering (including English and Malayalam date cues), and `evidence()` / `passages()` windowing.
3. **Real-Time Webcam Object Detection**
   - Runs NanoDet Plus (`nanodet.onnx`, 80 COCO classes) locally via OpenCV DNN (`cv2.dnn`) with live bounding boxes and frame capture.
4. **Visual Semantic Search (CLIP)**
   - Memory-mapped CPU CLIP ViT-B/32 (`backend/app/clip_cpu.py`) indexes images on import and supports natural-language image search and visual similarity matching (`/api/visual`).
5. **Malayalam & English Voice Recognition + OCR**
   - Local speech-to-text powered by `faster-whisper-tiny` (`en`, `ml`, and auto-detect) and bilingual image OCR via `tesserocr` (`eng+mal`) or Windows Media OCR.
6. **DeskPilot Intelligent Workflow Automation**
   - Interactive React Flow pipeline builder with approval-gated execution for Excel (`.xlsx`) reports, categorized ZIP archives, extractive summaries, and PDF text extraction.
7. **Combined Recall & DeskPilot AI Agent**
   - Intent-matched tool planning (`/api/plan`) with one-time approval tickets and scoped execution (`/api/execute`) in `backend/app/agent.py`.
8. **Handwritten Sketch-to-Editable-Wireframe Studio**
   - Traces high-contrast closed sketch contours into editable `rect`, `ellipse`, and `line` layers with interactive labeling, repositioning, and clean SVG export.
9. **Native Windows Desktop Shell (Tauri 2)**
   - Built with Tauri 2 (`src-tauri/src/main.rs`), featuring a system tray menu, `Ctrl+Shift+Space` global shortcut, native notifications, and a bundled local Python/FastAPI runtime.
10. **Privacy & Security Controls**
    - Ephemeral launch-token authentication, host/origin enforcement, Windows DPAPI-sealed preferences (`privacy.py`), sensitive-content exclusions, and configurable retention cleanup.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Desktop Shell** | Tauri 2 (`tauri`, `tauri-plugin-global-shortcut`, `tauri-plugin-notification`), Rust (2021 edition) |
| **Frontend** | React 19, TypeScript 5.9, Vite 7, Zustand 5, React Flow (`@xyflow/react`), Lucide Icons, `react-markdown`, Inter Variable |
| **Backend API** | Python 3.11, FastAPI, Uvicorn, SQLAlchemy 2, SQLite (FTS5), Pydantic, `httpx`, `psutil` |
| **Local AI & Vision** | Ollama (`qwen2.5:0.5b` / `1.5b`), CLIP ViT-B/32 (NumPy + `tokenizers`), NanoDet Plus (OpenCV DNN), `faster-whisper`, `tesserocr`, Windows Media OCR |
| **Document & Export** | Pillow, `pypdf`, `openpyxl` |

---

## Architecture

- **Desktop & Runtime**: `nexora.exe` (Tauri 2) spawns the local Python backend (`backend/start.py`) on `127.0.0.1:8765`, exchanges a one-time launch token for a session bearer token, and loads the bundled React UI inside WebView2.
- **Storage (`%LOCALAPPDATA%\Nexora\library.db`)**: Stores imported files/notes, FTS5 search index (`idx`), CLIP embeddings and detected objects (`visuals`), activity logs, chat history, saved workflows, and DPAPI-sealed preferences (`options`). Override the data directory with `NEXORA_HOME`.
- **Single-Worker Inference Queue**: `backend/app/engine.py` serializes CPU/RAM-intensive inference (`CLIP`, `Vision`, `Speech`, `Executing`) through a single-worker `ThreadPoolExecutor` with memory-pressure cache eviction.

See [docs/architecture.md](docs/architecture.md) for detailed process and privacy boundaries.

---

## Installation & Launch

### Prerequisites (Windows)
- Python 3.11, Node.js 24+, Rust/Cargo (for native Tauri builds), and [Ollama](https://ollama.com) (optional, for local Qwen chat).

### Fresh Setup
```powershell
Set-Location D:\nexora
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1
```

### Launch
- **Native Desktop App (Tauri)**:
  ```powershell
  .\Nexora-Native.cmd
  ```
- **Edge App Mode Launcher**:
  ```powershell
  .\Nexora.cmd
  ```

### Optional Local Models
Install local models on-demand from the **AI Models** tab inside the app, or pull Qwen in Ollama:
```powershell
ollama pull qwen2.5:0.5b
```

---

## Verified Test Results

All checks below were executed and verified on Windows:

| Check | Command | Result |
| :--- | :--- | :--- |
| **Python Dependencies** | `.\.venv\Scripts\python.exe -m pip check` | **Passed** (`No broken requirements found.`) |
| **Backend Test Suite** | `.\.venv\Scripts\python.exe -m pytest -q -rs` (in `backend/`) | **14 passed** in `37.04s` (Ollama Qwen chat, RAG/BM25, CLIP, NanoDet, Faster-Whisper, OCR, Sketch-to-Wireframe, PDF extract, DPAPI preferences, session auth) |
| **Frontend Build** | `npm.cmd run build` (in `frontend/`) | **Passed** (`tsc --noEmit` + `vite build` in `5.74s`) |
| **Playwright E2E — Voice & OCR** | `node voice-test.mjs` | **Passed** (preferences, voice recognition, Escape-stop, local Qwen answer, Malayalam OCR) |
| **Playwright E2E — Smoke** | `node smoke.mjs` | **Passed** (`Pass 1` and `Pass 2` persistence & UI flows) |
| **Playwright E2E — Journey** | `node journey.mjs` | **Passed** (sketch-to-wireframe SVG export, detector, capture, shutdown) |
| **Native Tauri WebView Probe** | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-native.ps1` | **Passed** (`Native WebView authenticated and loaded the library`) |

---

## License

See repository settings and [docs/architecture.md](docs/architecture.md) for usage and privacy notes.
