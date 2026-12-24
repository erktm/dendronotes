<script lang="ts">
  // The months of the year the calendar shows.
  import { calendarView } from '../lib/state/calendarView.svelte'
  import { dateOf, step } from '../lib/calendar'
  import { strings } from '../lib/strings'

  const t = strings.calendar
  const year = $derived(Number(calendarView.day.slice(0, 4)))
  const month = $derived(Number(calendarView.day.slice(5, 7)))
  const name = new Intl.DateTimeFormat('en', { month: 'long' })
  const day = (m: number) => `${year}-${String(m).padStart(2, '0')}-01`

  function go(m: number) {
    let d = calendarView.day
    for (let i = month; i < m; i++) d = step(d, 'month', 1)
    for (let i = month; i > m; i--) d = step(d, 'month', -1)
    calendarView.day = d
  }
</script>

<section aria-label={t.monthsLabel}>
  <h2 class="io">{year}</h2>
  <div class="rows" data-wire-list>
    {#each Array.from({ length: 12 }, (_, i) => i + 1) as m (m)}
      <button type="button" class="r" class:picked={m === month} data-wire-in={m === month ? '' : undefined} aria-pressed={m === month} onclick={() => go(m)}>
        <span class="r-name" data-wire-end={m === month ? '' : undefined}>{name.format(dateOf(day(m)))}</span>
      </button>
    {/each}
  </div>
</section>
