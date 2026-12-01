# Living fishtank

Day 1 of [Advent of AI Slop](https://advent-of-slop.quesma.com): a voxel aquarium in the browser.
Live at https://jakozaur.github.io/advent-of-slop-01-living-fishtank/

![Living fishtank](public/preview.png)

- Seven procedural voxel species (clownfish, blue tang, angelfish, neon tetra school, pufferfish, goldfish, reef
  shark) plus two jellyfish. Each fish is a body, a hinged tail and two pectoral fins.
- Tap the water to drop five pellets; each pellet is claimed by one fish, and fish grow a little as they eat.
- Tap a fish to spook it and its neighbours. The pufferfish puffs up.
- Tap the chest to open it. Drag to look around. "Night" dims the tank and lights the jellyfish.

Built with three.js, TypeScript and Vite. Details for agents: [AGENTS.md](AGENTS.md).

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build
```
