# AeroMogul — Airline Management Simulator

A browser-based airline management and aviation simulation game. Build an airline from a two-turboprop
startup into a global group: plan routes, build weekly aircraft rotations, configure cabins, set fares,
manage crews, maintenance, finance and fuel risk, and compete against AI airlines that play by the same rules.

Runs fully offline in the browser. No accounts, API keys or external services.

## Quick start

Requirements: Node.js 20.19+ (22 recommended).

```bash
cd aeromogul
npm install
npm run dev          # http://localhost:5173
```

Production build:

```bash
npm run build        # type-check + build to dist/
npm run preview      # serve the built game at http://localhost:4173
```

Tests:

```bash
npm test             # 52 tests: time, geo, performance, scheduling, flights, demand, finance, fleet, crew, offline, save/load, advisor, AI, events, 120-day integrity run
npm run typecheck
npm run sim:report   # optional: 1-year multi-airline simulation report printed to the console (~40 s)
```

## How to play (first 10 minutes)

1. **Main menu → Start new game.** Pick a preset (Small startup, Regional, Medium, Large or Custom), then
   customise identity (name, IATA/ICAO, colours, logo), starting airport, cash/debt/reputation, starting fleet
   and staff, AI competitors, difficulty and time settings.
2. **Dashboard** shows cash, results, alerts, advisor recommendations and live operations.
3. **Routes → Plan new route.** Choose a destination; the AI evaluation shows demand, expected load factor,
   break-even, revenue/cost, competition, slots, traffic rights, risk, confidence and assumptions.
   Use *Compare aircraft* to find the best type and frequency.
4. **Create route & schedule…** picks an aircraft and builds a weekly rotation (with curfew-aware timings).
   Fine-tune it in the **Timetable** (Gantt view, manual multi-leg editing, validation).
5. Press **Space** (or ▶) and choose a speed. Watch aircraft fly great-circle paths on the **World Map**.
6. Check results in **Routes**, **Flight Operations**, **Finance** and follow (or reject) the **AI Advisor**.
7. Grow: lease/buy aircraft in the **Aircraft Market**, add hubs, hire staff, research technology, join an
   alliance, and later buy or build airports.

Keyboard: `Space` pause/resume, `1`–`8` simulation speed.

## Features

| Area | What is simulated |
|---|---|
| Time | 5-minute simulation steps, speeds from 1 min/s to 12 h/s, optional real-time mode, offline progression with capped, clock-safe catch-up and a "while you were away" report |
| World | 606 real airports (approximate coordinates, runways, traffic), 149 countries in 11 regions, generated (labelled) fees, slots, curfews, runway sets, weather; airport import (CSV/JSON) |
| Map | Canvas world map (Natural Earth outlines), pan/zoom, search, great-circle routes, moving aircraft, airport/flight/route panels, layers for competitor routes, demand, traffic, congestion, weather, hubs, cargo/passenger filter |
| Aircraft | 53 types (in service, production ended, under development, 1 clearly-labelled fictional concept) with range, speed, burn, MTOW, field lengths, code letter, noise, reliability, prices, lease rates; payload-range vs cabin density; jet-stream winds; hot/high runway penalty |
| Routes & rights | Range/runway/airport-code checks, cabotage, open skies, bilateral permits (cost, time, approval odds), sanctions & suspended country pairs, subsidiaries (AOCs) |
| Scheduling | Weekly UTC rotations shown in local time, auto-scheduler (daily or continuous), validation of continuity, turnaround, curfews, slots, crew augmentation, maintenance windows; aircraft never teleport (out-of-position flights cancel; optional automatic ferry flights) |
| Flights | Full status lifecycle (scheduled → boarding → taxiing → airborne/cruise/descent/approach → arriving → completed / delayed / cancelled / diverted / emergency), delay propagation, weather, ATC congestion, technical faults, AOG, spare-aircraft swaps, diversions, compensation |
| Passengers | Gravity-model O&D demand by segment (leisure, budget, business, premium) with seasonality, economy and events; multinomial-logit airline choice (price, reputation, frequency, punctuality, comfort, loyalty, awareness, alliances); background (non-simulated) carriers in large markets; hub connections incl. partner networks; spill; satisfaction, complaints, loyalty |
| Pricing & cabins | Y/J/F fares vs reference, manual / auto load-factor / competitor-matching modes, AI-assisted optimiser; configurable cabins (seats, pitch, catering, IFE, Wi-Fi, quality) affecting capacity, range, comfort, costs |
| Cargo & charter | Belly and freighter cargo demand/yields, weekly cargo contracts, charter/VIP/sports/government/humanitarian contracts with aircraft assignment and penalties |
| Fleet market | New orders (deposits, backlog, delivery slots, financing), leasing (terms, deposits, return conditions, penalties), used marketplace (inspection, hidden issues, negotiation), sale/return/scrap, dynamic price & lease indices |
| Maintenance | A/B/C/D checks with intervals, durations, costs, facility requirements; opportunistic A-checks; automatic heavy-check planning; condition, age-driven failure probability; maintenance history; leased hangars |
| Crew & staff | Pilot pools by type rating, cabin crew, mechanics, ground, admin, airport and R&D staff; requirements derived from block hours and augmented crews; morale, fatigue, turnover, hiring delays, type-rating conversion, salaries, labour negotiations & strikes, named executives with effects; optional auto-hiring |
| Finance | Full ledger, daily snapshots, monthly reports, income statement, balance sheet, depreciation, taxes with loss carry-forward, loans/bonds with amortisation, credit rating, overdraft, bankruptcy; insurance; distribution costs |
| Fuel | Mean-reverting fuel market with regional differentials, event shocks, forecast bands, hedging (premium + fees, settles per flight), carbon pricing |
| Reputation & marketing | Safety, service, reliability, punctuality, satisfaction, awareness, loyalty; global/regional/route campaigns and fare sales with diminishing returns; loyalty programme; brand identity & livery editor |
| AI competitors | Fictional airlines with personalities (low-cost, premium, regional, aggressive, conservative, cargo, leisure, national); real fleets/routes/schedules/finances; weekly strategy (open/close routes, lease/return aircraft, pricing, price wars, retire aircraft, hubs); bankruptcies and new entrants |
| Alliances | Three fictional alliances, join/leave/found/invite, codeshares, partner connecting traffic & commissions, fees |
| Events | Recessions, booms, fuel crises/gluts, pandemics, conflicts, unrest, strikes, cyclones, natural disasters, supply-chain delays, fleet groundings, tourism booms/slumps, regulation, airport expansions, sanctions — with player decisions |
| Research | 38 technologies across 15 categories with prerequisites, staffing, funding, measurable effects and unlocks |
| Airports | Hubs, leased maintenance bases, airport acquisition (eligibility, approval odds, financing), fee setting, construction (runways, terminals, cargo, hangars, lounges, aprons), new airport construction |
| Advisor | Rule-based, data-driven advisor across 10 departments: recommendation, reasoning, data, benefit, cost, risks, confidence, horizon, assumptions, preview; approve/reject/ignore; executes approved actions; follow-up outcome reports; configurable personality |
| Progression | Six tiers with unlocks, 32 achievements (incl. hidden), timed challenges, crisis missions |
| News | Generated from simulation events; filters, priorities, read/unread, notification toasts |
| Analytics & rankings | Interactive charts (ranges, moving averages, competitor comparison), route/aircraft/hub performance, regional market share, 13 ranking metrics |
| Sandbox | Money, debt, aircraft, condition, demand, fuel, economy, events, reputation, tiers, time skips, competitor cash, airport closures/weather, research, regulation — all logged |
| Saves | IndexedDB (localStorage fallback), 5 manual slots + 3 rotating autosaves, backups on overwrite, checksums with backup recovery, export/import files, versioned migrations and reference repair |

## Architecture

**Stack:** React 19 + TypeScript + Vite, Canvas 2D for the map, SVG for charts/liveries, IndexedDB for saves,
Vitest for tests. The simulation is plain TypeScript with no UI dependencies, so it is unit-testable and can run
headless (tests simulate whole years). The simulation runs on the main thread in time-budgeted chunks (≤30 ms per
frame) instead of a Web Worker: the game state is large and the UI reads it every frame, so copying it between
threads would cost more than it saves. Offline catch-up runs in yielding chunks with a progress bar.

```
src/
  data/        reference data: airports, aircraft, countries, fictional names
  sim/         simulation engine (no React)
    types.ts        all state types
    engine.ts       time stepping; hourly/daily/weekly/monthly orchestration
    world.ts        airport registry + derived (estimated) airport values, search, import
    perf.ts         aircraft performance, cabins, feasibility
    demand.ts       O&D demand, choice model, connections, market cache
    flights.ts      flight generation, lifecycle, booking, accounting
    schedule.ts     rotations, validation, auto-scheduler
    routes.ts       routes, economics, route evaluation
    pricing.ts      auto/competitor pricing, optimiser
    market.ts       orders, leases, used market, disposals, deliveries
    maintenance.ts  checks, reliability, AOG
    crew.ts         staff pools, requirements, HR actions, executives
    finance.ts      ledger, statements, loans, credit, tax, bankruptcy
    economy.ts      economy & fuel, hedging
    reputation.ts   reputation & marketing
    events.ts       world events & decisions
    ai.ts           AI airlines
    advisor.ts      AI management advisor
    regulation.ts   traffic rights, permits, AOCs, emissions
    contracts.ts    cargo & charter contracts
    alliances.ts, infrastructure.ts, research.ts, researchActions.ts, progression.ts,
    analytics.ts, news.ts, sandbox.ts, offline.ts, weather.ts, newGame.ts, rng.ts, geo.ts, time.ts
  save/        IndexedDB wrapper, save manager, migrations
  ui/          React app: store (game loop/autosave), components, map renderer, 25 pages
tests/         Vitest suites
tools/         optional long-run balance report
```

Determinism: all randomness uses a seeded PRNG stored in the save, so a given seed and inputs reproduce the same game.

## Data honesty

- Airport coordinates, IATA/ICAO codes, longest runway and traffic figures are **approximate public figures,
  rounded for gameplay and not verified**. Fees, slot capacity, curfews, secondary runways, headings, surfaces and
  weather are **generated estimates** and labelled as such in the UI.
- The database currently holds 606 airports, not 2,500. The registry, search, rendering and save format are built
  to scale to thousands; more airports can be imported from CSV/JSON (Settings → Data) and are marked *custom*.
- Aircraft specifications are approximate typical values, not manufacturer data. Status is shown for every type
  (in service, production ended, under development, fictional). The single fictional type is labelled
  "FICTIONAL GAME AIRCRAFT" everywhere. Entry years for aircraft under development are game estimates.
- All AI airlines, alliances, clients and people are fictional. Demand, fares and costs are produced by the game
  model, not real statistics.

## Known limitations / next steps

- Airport database size (606) — the main expansion target; an import pipeline exists.
- Passengers are simulated as cohorts per market and day, not as individual agents; connecting itineraries use
  one-stop paths through hubs.
- Crew rostering is pool-based (coverage, fatigue) rather than individual crew pairings.
- Overflight restrictions are modelled as country/region closures, not by geometric airspace routing.
- Supersonic overland restrictions use a simple region heuristic.
- The UI targets desktop and tablet; phone layouts are not optimised.
- Balance has been tuned with automated year-long runs (`npm run sim:report`) but will benefit from playtesting.
