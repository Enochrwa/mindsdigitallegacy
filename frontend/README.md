# MDL frontend

Website and learner portal. TanStack Start (React 19), Vite, Tailwind 4, shadcn/ui, Vitest. Package manager: Bun.

```sh
cd frontend
bun install --ignore-scripts
bun run dev      # http://localhost:3000
bun run test
bun run build    # Nitro, Cloudflare module preset, output in .output/
```

CI: `.github/workflows/frontend-ci.yml` (typecheck, lint, test, build) runs only when `frontend/**` changes.
Only `VITE_*` variables reach the browser; see `.env.example`. Never put secrets in them.

## Brand assets

The logo comes from `design/mdl-logo-source.jpeg` (the original, white background). The files in use are trimmed with a
transparent background: `src/assets/mdl-wordmark.png` (header and footer), `src/assets/mdl-logo-full.png` (with the
tagline, on the sign-in screens), and `public/favicon.png` / `public/apple-touch-icon.png` (the MDL letters on white).
The navy "L" is not visible on dark backgrounds, so on dark the logo always sits on a white plate.
