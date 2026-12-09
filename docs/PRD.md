---
title: Image Enhancment WebApp
slug: image-enhancment-webapp
status: ready
archetype: web_app
mode: mvp_strict
tags:
  - prd
  - web_app
stack:
  - Next.js
  - React
  - TypeScript
  - CSS Modules
  - Browser Canvas API / ImageData
  - Vercel
refused_stack:
  - no db needed
related_projects:
  - simple-calculator-web-app
  - agents
created_at: 2026-12-04T10:48:53.404Z
updated_at: 2026-12-04T10:55:14.996Z
---

# Image Enhancment WebApp

> Archetype: `web_app` · Mode: `mvp_strict` · Status: `ready`

## 1. Problem & Goal

# Tugas Project: Perbaikan Citra Digital (Image Enhancement)

## A. Deskripsi Tugas

Pengolahan citra digital merupakan proses untuk meningkatkan kualitas suatu citra agar informasi yang terkandung di dalamnya dapat dimanfaatkan secara lebih optimal.

Perbaikan citra dapat dilakukan dengan berbagai tujuan, bergantung pada kebutuhan pengguna maupun proses lanjutan yang akan dilakukan terhadap citra tersebut.

Dalam project ini, Anda diminta merancang dan mengimplementasikan sebuah sistem perbaikan citra digital. Sistem menerima sebuah citra sebagai input, kemudian melakukan serangkaian proses pengolahan untuk meningkatkan kualitas citra sesuai dengan tujuan yang ditentukan.

## B. Spesifikasi Tujuan

Project harus mengimplementasikan perbaikan citra berdasarkan salah satu atau beberapa tujuan berikut:

1. **Meningkatkan kualitas visual bagi manusia**\
   Memperbaiki tampilan citra agar lebih jelas dan nyaman diamati, misalnya melalui peningkatan kontras, kecerahan, ketajaman, atau pengurangan noise.
2. **Meningkatkan kemampuan pengenalan komputer**\
   Memperbaiki citra agar objek, pola, atau karakteristik tertentu lebih mudah dikenali oleh sistem komputer, misalnya untuk pengenalan karakter (OCR), deteksi objek, atau klasifikasi citra.
3. **Mempermudah proses segmentasi**\
   Memperbaiki citra agar objek dan latar belakang dapat dipisahkan dengan lebih baik, misalnya dengan meningkatkan perbedaan intensitas atau memperjelas batas objek.
4. **Mempermudah pengukuran dan analisis**\
   Memperbaiki citra agar informasi geometris maupun karakteristik objek dapat dianalisis dan diukur secara lebih akurat, misalnya luas, panjang, diameter, jumlah objek, atau karakteristik tekstur.
5. **Memulihkan informasi citra yang rusak**\
   Memperbaiki citra yang mengalami degradasi, seperti noise, blur, goresan, atau distorsi, sehingga informasi citra dapat dipulihkan sedekat mungkin dengan kondisi aslinya.
6. **Membantu interpretasi dan pengambilan keputusan**\
   Memperbaiki citra agar informasi penting lebih mudah diinterpretasikan oleh manusia atau sistem pendukung keputusan, misalnya dalam pemeriksaan medis, inspeksi kualitas produk, atau analisis citra satelit.

## C. Ketentuan Project

Setiap kelompok (3 orang) diminta untuk:

* Menentukan bidang permasalahan yang akan diselesaikan.
* Menentukan salah satu atau beberapa tujuan perbaikan citra dari enam spesifikasi di atas.
* Menyediakan citra input yang sesuai dengan permasalahan tersebut.
* Mengidentifikasi permasalahan atau kekurangan pada citra input.
* Merancang metode dan tahapan pengolahan citra yang diperlukan.
* Mengimplementasikan sistem perbaikan citra menggunakan bahasa pemrograman atau perangkat lunak pengolahan citra.
* Menampilkan perbandingan citra sebelum dan sesudah proses perbaikan.
* Melakukan evaluasi untuk membuktikan bahwa proses perbaikan telah mencapai tujuan yang ditentukan.

## D. Hasil yang Harus Dikumpulkan

* Citra input (sebelum perbaikan).
* Citra output (setelah perbaikan).
* Source code atau program aplikasi. *(Lebih baik jika ada)*
* Diagram alir proses pengolahan citra.
* Laporan yang menjelaskan permasalahan, metode, implementasi, dan hasil evaluasi.

## E. Contoh Bidang Penerapan

| Bidang | Permasalahan Citra | Tujuan |
| :--- | :--- | :--- |
| Fotografi | Citra terlalu gelap | 1 |

### Target Users

Primary: the 3-person project group and their lecturer evaluating the assignment deliverable (students demonstrating digital image processing concepts). Secondary: general users with dark, low-contrast, or soft photographs. Confirmed domain: **Photography** (sample test image in `docs/sample/DSC06507.JPG` for local testing only). ✓ user

### Success Metrics

- User can upload a supported input image (`JPEG`, `JPG`, `PNG`, up to `10 MB`), see validation errors for unsupported/oversized files, and view it rendered in the app as the 'before' image without errors. ✓ user
- User can select one or multiple classical `ImageData` enhancement methods mapped to Goal 1 (*Meningkatkan kualitas visual bagi manusia*) and run them in-session at original resolution. ✓ user
- User sees the enhanced output side by side with the original in the same view. ✓ user
- The selected enhancement visibly addresses dark/low-contrast photography issues for Goal 1. ✓ user
- An evaluation panel reports at least one qualitative note and quantitative statistics (`mean`, `stdDev`, `entropy`, `min`, `max`) before vs after. ✓ user
- The implemented processing pipeline steps are exposed in the UI so the method (`tahapan`) is demonstrable. ✓ user
- User can download the enhanced output at original resolution and reset the workspace (`input -> process -> output -> download -> reset`) with no saved history, no accounts, no authentication, no API routes, and no database. ✓ user

### Constraints

- Group project for 3 people. †
- Confirmed domain & goal: **Photography** targeting **Goals 1 AND 5** (*Meningkatkan kualitas visual bagi manusia* and *Memulihkan informasi citra yang rusak*). Goal 5 is evaluated with a reference-based test mode (PSNR/SSIM vs a clean reference, plus a no-reference noise estimate); same client-side architecture, no API routes, no DB. ✓ user
- Must follow the `input -> process -> output -> download -> reset` flow with no history or persistence. ✓ user
- Must preserve original pixel resolution in the output image (no destructive downscaling). ✓ user
- Accepted upload formats: `JPEG`, `JPG`, `PNG` up to `10 MB` (`docs/sample/DSC06507.JPG` is ~11 MB and reserved for local testing only). ✓ user
- Process flowchart is delivered as a separate document outside the app. ✓ user
- Stack is fixed to Next.js, React, TypeScript, and CSS Modules (user-stated, non-negotiable), hosted on Vercel. ✓ user
- Refused technology: 'no db needed' — no database, no ORM, no server-side storage layer of any kind. †
- No authentication and no persistent storage; uploaded images must never leave the browser session. †
- All pixel processing runs client-side via Browser Canvas / `ImageData` (classical pixel/spatial operations, offloaded to a Web Worker) so Vercel hosts the app statically without hitting serverless body-size or timeout limits. ✓ user

## 2. Related Projects & Prior Knowledge (Obsidian)

- 📖 [[simple-calculator-web-app]] — **simple calculator web-app** (archetype:web_app, stack:Next.js, stack:React, stack:TypeScript, stack:CSS Modules, terms:project,input,visual,output): people can't do math, so i want to help them using calculator app
- 📖 [[agents]] — **AGENTS.md — simple calculator web-app** (terms:project,input,next,js): # AGENTS.md — simple calculator web-app Generated deterministically by Specwright. Read `PRD.md` alongside this file before implementing changes. ## Project Identity - **Slug:** `simple-calculator-web-app` - **Archetype:** `web_app` - **Mode:** `mvp_strict` ## Hard Stack & Scope 

## 3. Scope & Features

| Feature | Decision | Citable User Need | Provenance |
| --- | --- | --- | --- |
| Image Upload & Preview | ✓ Core | Assignment requires the group to 'Menyediakan citra input yang sesuai dengan permasalahan tersebut' and to display the input image as a deliverable. | † |
| Enhancement Method Selector | ✓ Core | Assignment requires implementing enhancement 'berdasarkan salah satu atau beberapa tujuan berikut' and 'Merancang metode dan tahapan pengolahan citra yang diperlukan'. | † |
| Client-Side Processing Pipeline (Canvas + TypeScript) | ✓ Core | Deliverable requires 'Source code atau program aplikasi' while the refused technology is 'no db needed', so processing must stay stateless and in-session. | † 📖 [[simple-calculator-web-app]] |
| Before/After Comparison View | ✓ Core | Assignment explicitly requires 'Menampilkan perbandingan citra sebelum dan sesudah proses perbaikan' and delivery of both 'Citra input (sebelum perbaikan)' and 'Citra output (setelah perbaikan)'. | † |
| Evaluation Panel | ✓ Core | Assignment requires 'Melakukan evaluasi untuk membuktikan bahwa proses perbaikan telah mencapai tujuan yang ditentukan'. | † |
| Process Flow Diagram Page | ⏭ Out of App (Separate Document) | Deliverable list explicitly includes 'Diagram alir proses pengolahan citra', confirmed to be delivered as a separate document outside the app. | ✓ user |
| Download Enhanced Output & Reset | ✓ Core | Line 181 flow (`user input > process > output > user download > reset`) and deliverable list include 'Citra output (setelah perbaikan)' at original resolution with no history. | ✓ user |
| Parameter Controls with Live Re-processing | ⏭ Deferred v2 | Assignment requires demonstrating tahapan pengolahan; tunable parameters make the method demonstrable and comparable, but this is an enhancement over the minimum requirement. | † |
| Noise Reduction / Denoising Filter | ⏭ Deferred v2 | Assignment lists restoration of degraded images as one optional goal; inclusion depends on the group's chosen domain, which is unconfirmed. | † |
| Computer-Vision-Oriented Enhancement (OCR/segmentation prep) | ⏭ Deferred v2 | Assignment goals 2 and 3 allow this direction, but the chosen goal set is still undecided, so it cannot be committed now. | † ⚑ |
| Batch / Multi-Image Processing and History | ✕ Cut | Not requested by the assignment; would require session state beyond the stated scope. | † |
| User Accounts / Persistent Image Storage | ✕ Cut | Directly conflicts with the refused technology 'no db needed' and the no-persistence constraint. | † |

## 4. Tech Stack & Architecture

| Category | Technology | Rationale | Provenance |
| --- | --- | --- | --- |
| other | Next.js | User stated preference | ✓ user |
| other | React | User stated preference | ✓ user |
| other | TypeScript | User stated preference | ✓ user |
| other | CSS Modules | User stated preference | ✓ user |
| frontend | Browser Canvas API / ImageData | Enables pixel-level enhancement entirely client-side, satisfying the 'no db needed' refusal and the no-server-persistence constraint. | † 📖 [[simple-calculator-web-app]] |
| infra | Vercel | Static deployment target for a no-backend Next.js app; consistent with the prior simple-calculator-web-app project. | † 📖 [[simple-calculator-web-app]] |

**Refused Technologies (Hard Rule):** no db needed

### Architecture Summary

Single Next.js application (App Router) deployed statically on Vercel with no backend data layer, no API routes, no authentication, and no database. One client-side 'enhancement workspace' page owns all state: the uploaded File (`JPEG`/`JPG`/`PNG`, max `10 MB`) is decoded into an HTMLCanvasElement at full original resolution, its ImageData is extracted, an ordered array of one or more PipelineStep objects is applied through pure TypeScript classical pixel/spatial functions in `lib/imageProcessing` (executed via a Web Worker so high-resolution images never freeze the UI), and the result is drawn to a second canvas for the 'after' view. `lib/imageStats` computes ImageStats for both canvases and feeds the evaluation panel. The method registry in `lib/methods` maps classical EnhancementMethod operations (gamma correction, contrast stretching, histogram equalization, unsharp masking/sharpening) to Goal 1 (`visual_quality`). UI is split into CSS Modules-styled components: `ImageUploader`, `MethodSelector` (supporting multi-step selection), `ComparisonView` (side-by-side), `StatsPanel`, `PipelineStepsList`, and `Download` / `Reset` controls (`canvas.toBlob`). All state lives in React memory for the session; Reset or page reload clears the workspace. ✓ user

### Core Data Model

- SourceImage: { fileName: string, mimeType: string, width: number, height: number, imageData: ImageData } — held in React state memory only; object URLs are revoked on replace/unmount; never persisted, never uploaded. †
- EnhancementMethod: { id: string, label: string, goal: 'visual_quality' | 'machine_recognition' | 'segmentation' | 'measurement' | 'restoration' | 'interpretation', parameters: Record<string, number>, description: string } — static in-code registry, one entry per implemented operation (e.g., gamma correction, contrast stretching, histogram equalization, sharpening). †
- PipelineStep: { order: number, methodId: string, parameters: Record<string, number>, description: string } — the ordered tahapan for the current run; also the source of truth for rendering the process flowchart. †
- EnhancementResult: { pipelineSteps: PipelineStep[], outputImageData: ImageData, appliedAt: string } — session-scoped; discarded on reload (no persistence by design). †
- ImageStats: { mean: number, stdDev: number, entropy: number, min: number, max: number, histogram: number[] } — computed for both the before and after ImageData to populate the evaluation panel. †
- No database schema, no tables, no server models: per the refused technology 'no db needed', there is deliberately no persistent entity in this system. †

## 5. Risks & Mitigations

| Risk | Mitigation | Provenance |
| --- | --- | --- |
| Enhancement goal and application domain remain unchosen, so the method set may not match the lecturer's expectations | Before writing processing code, the group records a one-line decision in the PRD naming the domain (e.g., photography) and the chosen goal number(s) from the six specifications, then trims the method registry in lib/methods to only methods that serve that goal. | † |
| Pixel processing on full-resolution images blocks the main thread and freezes the UI | Keep original resolution per requirement and run the `lib/imageProcessing` pipeline inside a browser Web Worker with a `'processing'` state in the UI; pure `ImageData` functions stay decoupled from React components. | ✓ user |
| Canvas tainting and file decoding failures break the before/after view | Load images via FileReader/blob URL into an Image element, draw to canvas, and wrap decode + getImageData in try/catch with a user-facing error message; revoke object URLs on replace and unmount so repeated uploads do not leak memory. | † |
| Numeric evaluation stats are computed but do not actually prove the stated goal was met | Tie each method to a specific expected metric direction (e.g., histogram equalization should raise stdDev and entropy) and display the delta with a pass/note label, so the evaluation panel argues the case rather than dumping raw numbers. | † |
| Scope creep toward the deferred flowchart page, download, and live parameter sliders delays the 5 core features | Ship the 5 core features first with fixed default parameters per method; only then add Download Output and the static flowchart page as v2, since both fit the existing architecture without new state. | † 📖 [[simple-calculator-web-app]] |
| Team of three collides on the same files with no module boundaries | Split ownership along the existing seams: one member on lib/imageProcessing + lib/imageStats, one on the workspace page state and pipeline orchestration, one on CSS Modules components and the report/flowchart artifact; agree on the EnhancementMethod and PipelineStep types up front as the contract. | † |
| Attempts to add persistence or accounts creep in to 'save' results, violating the refused technology 'no db needed' | Treat session-only state as a hard constraint: exports happen through canvas.toBlob download only, and any storage request is rejected in review against the stated refusal. | † 📖 [[simple-calculator-web-app]] |
| Quantitative results differ across browsers due to color management and canvas rounding | Compute stats from the same ImageData used for rendering, round consistently to fixed decimals, and note the browser used in the report so before/after numbers are reproducible by the lecturer. | † |

## 6. Resolved Decisions (Previously `⚠️ UNKNOWN`)

- ✓ **Domain & Goal**: **Photography**, targeting **Goals 1 AND 5** (*Meningkatkan kualitas visual bagi manusia*; *Memulihkan informasi citra yang rusak*). Goal 5 adds a "Mode Uji Pemulihan": uploaded image = clean reference, deterministic seeded degradation (Gaussian noise, salt-and-pepper, optional blur), restoration, then PSNR/SSIM/noise-estimate table and an ablation CSV export.
- ✓ **Processing Method**: Classical client-side `ImageData` pixel/spatial operations (e.g., gamma/brightness correction, contrast stretching, histogram equalization, unsharp masking/sharpening) supporting multiple chained methods per run, offloaded to a Web Worker for full-resolution responsiveness (chosen over CNN for course explainability, zero backend/weight overhead, and full-resolution safety).
- ✓ **Execution & Hosting**: Deployed on **Vercel**; 100% client-side browser processing (no Next.js API routes, avoiding Vercel's 4.5 MB default serverless payload limit while running without a local laptop).
- ✓ **User Flow & Output**: `input -> process -> output -> download -> reset` in v1 (Download Output via `canvas.toBlob` + Reset included; no history, no persistence).
- ✓ **Formats, Size Limit & Resolution**: Accepts `JPEG`, `JPG`, `PNG` up to `10 MB`; retains original pixel resolution in the output. `docs/sample/DSC06507.JPG` (~11 MB, `6000 × 4000`) is reserved for local testing only.
- ✓ **Evaluation Metrics**: Before/after `mean`, `stdDev`, `entropy`, `min`, `max`, histogram distribution, and qualitative goal note (no ground-truth reference required).
- ✓ **Flowchart Deliverable**: Delivered as a separate document outside the web app.

## Post-Mortem & Lessons Learned

<!-- Fill after implementation so future PRDs can learn from this project. -->
- 
