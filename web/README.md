# Web app (Next.js + MapLibre GL JS)

Click-to-check flood risk map. Built last (Weeks 5 to 6), after the 2022 hold-out validation is done.

When you are ready, create the app inside this folder:

```bash
npx create-next-app@latest . --typescript --tailwind --app
npm install maplibre-gl
```

It reads precomputed map tiles and a lookup grid exported by `src/hydrovision/export.py`. No backend and no GPU needed. Deploy on Vercel.
