# AGENTS.md — Image Enhancment WebApp

Generated deterministically by Specwright. Read `PRD.md` alongside this file before implementing changes.

## Project Identity
- **Slug:** `image-enhancment-webapp`
- **Archetype:** `web_app`
- **Mode:** `mvp_strict`

## Hard Stack & Scope Constraints
- **Selected Stack:** Next.js (App Router), React, TypeScript, CSS Modules, Browser Canvas API / ImageData (+ Web Worker), Vercel
- **Refused Technologies (DO NOT USE):** no db needed, no server/API-route image processing, no CNN/ML backend
- **Confirmed Domain & Goal:** Photography — Goals 1 AND 5 (*Meningkatkan kualitas visual bagi manusia*; *Memulihkan informasi citra yang rusak*). Goal 5 = reference-based "Mode Uji Pemulihan" (PSNR/SSIM/noise estimate, ablation CSV); still client-side only, Web Worker, no API routes, no DB

## Core MVP Features (In Scope)
- **Image Upload & Preview**: Upload a local image file (`JPEG`, `JPG`, `PNG`, max `10 MB`) and render it in the browser as the 'before' image at original resolution (`docs/sample/DSC06507.JPG` is for local testing only).
- **Enhancement Method Selector (Multi-Step Pipeline)**: Let the user pick and combine classical `ImageData` enhancement operations (e.g., brightness/gamma correction, contrast stretching, histogram equalization, unsharp masking/sharpening) mapped to Goal 1 (*Meningkatkan kualitas visual bagi manusia*).
- **Client-Side Processing Pipeline (Canvas + TypeScript)**: Run pixel-level processing in the browser at original resolution using Canvas/`ImageData` (offloaded to a Web Worker to keep UI responsive) with typed pipeline steps, so no server processing, database, or persistence is introduced.
- **Before/After Comparison View**: Side-by-side comparison of original vs enhanced image in the same view.
- **Evaluation Panel**: Show per-image quantitative statistics before and after (`mean`, `stdDev`, `entropy`, `min`, `max`) plus a short qualitative note evidencing that Goal 1 was met.
- **Download Output & Reset Flow**: Follow `user input -> process -> output -> user download -> reset` with full-resolution PNG/JPEG export via `canvas.toBlob` and an in-session Reset button (no saved history).

## Explicitly Cut (Do Not Implement)
- ~~Batch / Multi-Image Processing and History~~
- ~~User Accounts / Persistent Image Storage~~
- ~~In-App Flowchart Page (delivered as a separate document)~~
- ~~Next.js API Route / CNN Inference~~

## Prior Obsidian Context
- [[simple-calculator-web-app]] (project-knowledge/simple-calculator-web-app/PRD.md): people can't do math, so i want to help them using calculator app
- [[agents]] (project-knowledge/simple-calculator-web-app/AGENTS.md): # AGENTS.md — simple calculator web-app Generated deterministically by Specwright. Read `PRD.md` alongside this file before implementing changes. ## Project Identity - **Slug:** `simple-calculator-web-app` - **Archetype:** `web_app` - **Mode:** `mvp_strict` ## Hard Stack & Scope 
