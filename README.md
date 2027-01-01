# MitiMara

MitiMara is a community-verified tree-planting app live on Pi Mainnet. Everyday planters log real trees on their phones, neighbors confirm nearby trees with fresh photos, and Pi donors fund open pools and local planting drives. Every tree pin, photo, verification, and payout balance is public.

Release 1 (three-stage verification and survival check-ins) and Release 2 (28-day Reward Epochs, open Revenue Pots, and Survival Escrow Local Bounties) are live on Pi Mainnet.

## What Is Live

- **Plant Trees:** Log a geolocated tree with a live photo and tree code, then confirm it through planting, 90-day, and one-year check-ins.
- **Verify Nearby:** Neighbors within 2 km walk to a tree, take a fresh photo from within 50 m (up to 100 m when GPS accuracy is worse than 25 m), and help confirm it. Rural and stalled cases escalate to a blind Steward Jury.
- **Fund Real Growth:** Inbound Pi splits 70/5/5/20 across the Planter / Verifier Rewards, Community Policing, Referral, and Platform Development Revenue Pots.
- **28-Day Reward Epochs:** Up to 25% of each active Revenue Pot funds verified work, policing, and referral shares each epoch, with caps, minimum claims, and rollover published in `/docs`.
- **Local Bounties & Survival Escrow:** Organizers fund geographically bounded tree drives. Deposits of 10 Pi or more split net escrow 30% / 35% / 35% across planting, 90-day, and 1-year survival tranches.
- **Open Books:** `/trees` and `/revenue-pots` expose live public telemetry without signing in.

## Stack

- Next.js 16 (App Router), TypeScript, Tailwind CSS
- Prisma with PostgreSQL (Neon)
- Inngest for background workflows
- AI SDK for Tree Recommendations and the Mara Assistant
- Vitest for tests
- Botanical Monograph design system (semantic HSL tokens documented in [DESIGN.md](DESIGN.md))

## Getting Started

Requirements: Node.js 22 LTS or newer, `pnpm` 10+, and a PostgreSQL database.

```bash
pnpm install
cp .env.example .env
pnpm dev
```

Fill in `.env` from `.env.example` before starting the app. Never commit `.env*` files. The dev server runs at `http://localhost:3000`.

For Pi Browser sandbox testing, run locally with your Pi Developer app's development URL (typically `http://localhost:3000`). Public staging and production deployments use HTTPS.

## Scripts

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the Next.js development server |
| `pnpm build` | Create a production build |
| `pnpm lint` | Run ESLint |
| `pnpm test` | Run the Vitest suite |
| `pnpm exec tsc --noEmit` | Type-check the project |

## Branches and Releases

- `develop` tracks testnet and staging work.
- `main` tracks Pi Mainnet releases.
- Branch features off `develop` (`git checkout -b <type>/<name>`) and never commit directly to `main`.
- Dependency changes, database migrations, and production deployments require explicit founder approval.

## Documentation

- [AGENTS.md](AGENTS.md) — contributor workflow, hard rules, and verification commands
- [DESIGN.md](DESIGN.md) — Botanical Monograph design system
- [GLOSSARY.md](GLOSSARY.md) — canonical domain terminology
- `/docs` — exact verification, economy, bounty, policing, and payment rules (source in `content/docs`)
- `/blog` — plain-English guides and updates

## License

MIT. See [LICENSE](LICENSE).
