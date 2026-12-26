# ContextLens AI Reader

Privacy-first **Bring Your Own Key (BYOK)** PDF reader featuring context-aware Arabic translation, word-level alignment, and an embedded Gemini study tutor.

## Live App
[contextlens-ai-reader.ai.studio](https://contextlens-ai-reader.ai.studio)

## Screenshots


<img width="1857" height="976" alt="image_2026-12-26_10-47-15" src="https://github.com/user-attachments/assets/61bc78af-a476-47cf-91b1-2460fdcca941" />

<!-- احذف هذا السطر واسحب صورة الواجهة الرئيسية هنا -->

<img width="488" height="717" alt="image_2026-12-26_10-48-38" src="https://github.com/user-attachments/assets/b0f64184-aa51-4958-8ff0-a47162c87037" />
<!-- احذف هذا السطر واسحب صورة بطاقة الترجمة هنا -->

<img width="1217" height="899" alt="image_2026-12-26_10-49-46" src="https://github.com/user-attachments/assets/2a0336be-5d6d-48fd-a987-b93536671ce5" />
<!-- احذف هذا السطر واسحب صورة مساعد توماس هنا -->

<img width="1217" height="899" alt="image_2026-12-26_10-49-46" src="https://github.com/user-attachments/assets/0da21fe7-b9f4-4937-83e8-7156e9b040fc" />
<!-- احذف هذا السطر واسحب صورة نافذة مفتاح API هنا -->

## Key Features
- **Full PDF Reading Without an API Key:** Open and read PDF documents immediately; an API key is only required when invoking AI features.
- **Context-Aware Arabic Translation:** Translate selected text with detailed linguistic explanations, pronunciation playback, and Arabic-to-English word alignment.
- **Embedded Study Tutor:** Interactive side-drawer tutor powered by Gemini for step-by-step derivations, mechanical engineering examples, and follow-up questions.
- **Multiple Themes:** Switch between Image (Mint), Black, Gray, and System themes.
- **Session Stability:** Preserves reading position and page focus while zooming in or out.

## Privacy & Security (BYOK Architecture)
- **Zero Server-Side Fallback Key:** The backend (`server.ts`) never falls back to a server `GEMINI_API_KEY`. Every `/api/ai/*` request reads the visitor's own key strictly from the `x-user-gemini-key` header.
- **Local Browser Storage Only:** Your Gemini API key is stored solely in your browser's `localStorage` (`contextlens_user_gemini_key`) and can be tested or cleared at any time inside the app.
- **Hardened API Layer:** Includes per-IP rate limiting (HTTP `429`), strict JSON body size limits, sanitized Arabic error messages, and no public `/api/ai/logs` endpoint.

## Tech Stack
- React + TypeScript + Vite (`vite.config.ts`, `tsconfig.json`)
- Express backend proxy (`server.ts`)
- Google Gemini API (BYOK via `x-user-gemini-key`)

## API Endpoints
- `POST /api/ai/verify-key` — Validate a user-supplied Gemini API key
- `POST /api/ai/doc-profile` — Analyze document context
- `POST /api/ai/translate` — Context-aware translation
- `POST /api/ai/explain-details` — Detailed explanation of selected text
- `POST /api/ai/align-word` — Arabic-to-English word alignment
- `POST /api/ai/tutor-chat` — Embedded study tutor chat
