<script lang="ts" module>
  import { bow, standing, synaptic } from '../lib/living/growth'
  import { PALETTES, type Palette } from '../lib/palettes'
  import { randomOf } from '../lib/random'

  /** The trees beside the note in small, each palette its own. */
  function plant(palette: Palette) {
    const random = randomOf(palette)
    const trees = [
      [11, 0.058],
      [133, 0.1],
    ].flatMap(([x, scale]) => standing(620, random, x!, 78, scale!))
    const line = (from: number, to: number) =>
      trees
        .filter((l) => l.twig.depth >= from && l.twig.depth <= to)
        .map((l) => `M${[l.fromX, l.fromY].map(round)}Q${bow(l).map(round)} ${[l.x, l.y].map(round)}`)
        .join('')
    return {
      trunk: line(0, 1),
      boughs: line(2, 2),
      twigs: line(3, 6),
      synapses: trees.filter((l) => synaptic(l.twig)).map((l) => [round(l.x), round(l.y)] as const),
    }
  }
  const round = (v: number) => Math.round(v * 10) / 10
  const PLANTS = Object.fromEntries(PALETTES.map((p) => [p, plant(p)])) as Record<Palette, ReturnType<typeof plant>>
</script>

<script lang="ts">
  // A palette in small: the note, the lists beside it and what grows behind
  // them, in the colors of the palette (data-palette scopes its tokens).
  let { palette }: { palette: Palette } = $props()

  const plants = $derived(PLANTS[palette])
</script>

<span class="design" data-palette={palette} aria-hidden="true">
  <svg viewBox="0 0 148 76">
    <path class="trunk" stroke-width="1.7" d={plants.trunk} />
    <path class="trunk" stroke-width="1" d={plants.boughs} />
    <path class="twigs" stroke-width="0.6" d={plants.twigs} />
    {#each plants.synapses as [x, y], i (i)}
      <circle class="synapse" cx={x} cy={y} r="1.3" />
    {/each}
    <rect class="sheet" x="38" width="72" height="76" />
    <rect class="faint" x="8" y="13" width="16" height="3" />
    <rect class="faint" x="8" y="25" width="12" height="3" />
    <rect class="ink" x="54" y="18" width="34" height="5" />
    <rect class="faint" x="54" y="30" width="46" height="3" />
    <rect class="faint" x="54" y="38" width="40" height="3" />
    <rect class="faint" x="54" y="46" width="44" height="3" />
    <rect class="faint" x="122" y="28" width="18" height="3" />
    <rect class="faint" x="122" y="42" width="14" height="3" />
    <path class="line" d="M27 14.5H40Q43 14.5 43 17.5T47 20.5" />
    <path class="line" d="M23 26.5H40Q43 26.5 43 23.5T47 20.5" />
    <path class="line" d="M100 39.5H102Q107 39.5 107 34.5T112 29.5H116" />
    <path class="line open" d="M100 47.5H105Q107 47.5 107 45.5T109 43.5H116" />
    <circle class="knob" cx="49" cy="20.5" r="2" />
    <circle class="knob" cx="117" cy="29.5" r="2" />
    <circle class="knob open" cx="117" cy="43.5" r="2" />
  </svg>
</span>

<style>
  .design {
    display: block;
    background: var(--bg);
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 7px;
  }
  svg {
    display: block;
    width: 100%;
    height: auto;
    fill: none;
    stroke-linecap: round;
  }
  .trunk {
    stroke: var(--live-b);
  }
  .twigs {
    stroke: var(--live-a);
  }
  .synapse {
    fill: var(--live-c);
  }
  .sheet {
    fill: var(--bg);
    fill-opacity: 0.8;
  }
  .ink {
    fill: var(--text);
  }
  .faint {
    fill: var(--line-strong);
  }
  .line {
    stroke: var(--accent);
    stroke-width: 1.1;
  }
  .knob {
    fill: var(--accent);
    stroke: var(--accent);
    stroke-width: 1;
  }
  .line.open {
    stroke: var(--accent-2);
    stroke-dasharray: 2 2;
  }
  .knob.open {
    fill: var(--bg-raised);
    stroke: var(--accent-2);
  }
</style>
