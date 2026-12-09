# Perbaikan Citra Digital (Image Enhancement WebApp)

Aplikasi web untuk tugas **Perbaikan Citra Digital** dengan dua tujuan, dijalankan oleh satu pipeline gabungan:

- **Tujuan 1** – meningkatkan kualitas visual bagi manusia (kecerahan, kontras, ketajaman, pengurangan noise).
- **Tujuan 5** – memulihkan informasi citra yang rusak (noise, salt & pepper, blur), dievaluasi dengan citra referensi (PSNR/SSIM).

Seluruh pemrosesan berjalan **di browser** (Canvas/`ImageData` + Web Worker). Tidak ada API route, database, akun, maupun penyimpanan; citra tidak pernah meninggalkan browser. Stack: Next.js (App Router), React, TypeScript, CSS Modules.

## Menjalankan

```bash
npm i
npm run dev        # http://localhost:3000
```

Perintah lain: `npm run typecheck`, `npm run lint`, `npm run build`.

## Cara memakai
1. Unggah citra JPEG/JPG/PNG (maks 10 MB).
2. Pipeline **gabungan (Tujuan 1 + 5)** langsung berjalan pada **resolusi penuh**: Switching Median (impuls salt & pepper) → Noise Reduction (NLM) adaptif terhadap estimasi noise → Gamma → Contrast Stretching → Unsharp Mask. Noise dikurangi lebih dulu agar pencerahan tidak memperkuatnya.
3. Lihat perbandingan Before/After, tabel statistik (mean, std dev, entropy, min/max) dan **estimasi noise sebelum/sesudah** (bukti Tujuan 5 tanpa referensi). Tabel memetakan setiap metrik ke Tujuan 1.
4. Unduh hasil (PNG/JPG, resolusi asli) atau **Reset**.

## Metrik (`src/lib/imageStats.ts`)
PSNR/SSIM butuh citra referensi, sehingga tidak ditampilkan di UI; fungsinya (bersama `degradation.ts` dan `restoration.ts`) tetap tersedia untuk evaluasi di laporan.

- `computePSNR(a, b)` – PSNR pada luminance (puncak 255).
- `computeSSIM(a, b)` – SSIM pada luminance, jendela Gaussian 11×11 (σ 1,5), K1=0,01, K2=0,03.
- `estimateNoise(img)` – σ noise via MAD respons Laplacian (metode Immerkaer).

## Deploy ke Vercel
1. Push repositori ke GitHub/GitLab/Bitbucket.
2. Di Vercel: **Add New → Project**, impor repositori. Framework terdeteksi otomatis sebagai Next.js.
3. Biarkan pengaturan default (`npm run build`) lalu **Deploy**. Tidak perlu environment variable, database, atau fungsi serverless.

Atau lewat CLI: `npx vercel`.

## Struktur proyek

```
docs/
  PRD.md, AGENTS.md      spesifikasi & batasan (Tujuan 1 dan 5)
  flowchart.mmd          diagram alir Mermaid (alur Tujuan 1 dan Tujuan 5)
  sample/                citra uji lokal
src/
  app/                   halaman utama (page.tsx) dan gaya global
  components/            ImageUploader, ComparisonView, StatsPanel, ...
  lib/
    imageProcessing.ts   operasi piksel klasik (NLM, gamma, kontras, unsharp, ...)
    imageStats.ts        statistik + PSNR, SSIM, estimasi noise
    degradation.ts       generator degradasi ber-seed (noise, salt & pepper, blur)
    restoration.ts       pipeline gabungan + utilitas evaluasi (ablasi)
    methods.ts           registri metode & penyusun pipeline
    canvasHelpers.ts, validation.ts
  types/enhancement.ts   tipe bersama
  workers/imageProcessor.worker.ts   Web Worker: pipeline pemrosesan
```

Diagram alir: lihat [`docs/flowchart.mmd`](docs/flowchart.mmd).
