# TrueRoute

Compare **real door-to-door travel time**, **true out-of-pocket cost**, and **interactive dark map routes** for **Flight, Train, Bus, and Own Car** across India — zero login, zero API keys, and \$0/month hosting.

## Features

- **Real Door-to-Door Math:** Includes airport/station cab times, security/check-in buffers, baggage exit, rest stops, fuel, and highway tolls.
- **Party Scaling (1–5 Passengers):** Slide passengers from 1 to 5 to see cab splitting and watch Own Car / Train flip cheaper than flying.
- **Interactive Dark Map:** Leaflet + CartoDB Dark Matter tiles with free OSRM highway geometry (cached in `localStorage`), curved great-circle flight arcs, and train corridors.
- **35 Cities & 52 Curated Corridors:** Plus a smart Haversine + OSRM fallback estimator for any uncurated city pair.
- **Instant Shareable Links:** All trip options sync to URL query params (`?from=DEL&to=JAI&p=2&l=checkin&t=peak`).

## Tech Stack

- Vite + React 19 + TypeScript
- Tailwind CSS v4
- Leaflet + React-Leaflet + CartoDB Dark Matter + OSRM
- Vitest
- Vercel Analytics

## Local Development

```bash
npm install
npm run dev
```

## Verification

```bash
npx tsc --noEmit
npx vitest run
npm run build
```

*Note: Fares, tolls, and cab times are typical non-peak estimates — verify live fares before booking.*
