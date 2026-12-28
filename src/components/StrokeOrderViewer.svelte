<script lang="ts">
	interface StrokeData {
		strokes: string[];
		medians: number[][][];
	}

	let { char }: { char: string } = $props();

	let open = $state(false);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let data = $state<StrokeData | null>(null);
	let visibleCount = $state(0);
	let playing = $state(false);
	let timer: ReturnType<typeof setInterval> | null = null;

	function stopTimer() {
		if (timer !== null) {
			clearInterval(timer);
			timer = null;
		}
		playing = false;
	}

	$effect(() => {
		// Reset state when navigating to a different character
		void char;
		stopTimer();
		open = false;
		loading = false;
		error = null;
		data = null;
		visibleCount = 0;

		return () => stopTimer();
	});

	function startAnimation(total: number) {
		stopTimer();
		if (total === 0) return;
		visibleCount = 1;
		playing = true;
		timer = setInterval(() => {
			if (visibleCount >= total) {
				stopTimer();
				return;
			}
			visibleCount += 1;
		}, 550);
	}

	async function toggleViewer() {
		if (open) {
			stopTimer();
			open = false;
			return;
		}
		open = true;
		if (data) {
			startAnimation(data.strokes.length);
			return;
		}

		const codepoint = char.codePointAt(0);
		if (codepoint === undefined) {
			error = 'Invalid character';
			return;
		}

		loading = true;
		error = null;
		try {
			const res = await fetch(`/strokes/${codepoint.toString(16)}.json`);
			if (!res.ok) {
				error = 'Stroke data unavailable for this character.';
				return;
			}
			const parsed = (await res.json()) as StrokeData;
			data = parsed;
			startAnimation(parsed.strokes.length);
		} catch {
			error = 'Could not load stroke order data.';
		} finally {
			loading = false;
		}
	}

	function showPrev() {
		stopTimer();
		visibleCount = Math.max(0, visibleCount - 1);
	}

	function showNext() {
		if (!data) return;
		stopTimer();
		visibleCount = Math.min(data.strokes.length, visibleCount + 1);
	}

	function showAll() {
		if (!data) return;
		stopTimer();
		visibleCount = data.strokes.length;
	}
</script>

<div class="mt-3">
	<button
		type="button"
		onclick={toggleViewer}
		class="text-xs font-medium px-2.5 py-1 rounded-md border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 transition-colors"
	>
		{open ? 'Hide stroke order' : 'Stroke order'}
	</button>

	{#if open}
		<div class="mt-3 flex flex-col items-start gap-2">
			{#if loading}
				<div class="w-32 h-32 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 flex items-center justify-center text-xs text-gray-500">
					Loading…
				</div>
			{:else if error}
				<p class="text-xs text-gray-500 mb-0">{error}</p>
			{:else if data}
				<svg
					viewBox="0 0 1024 1024"
					class="w-36 h-36 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
					role="img"
					aria-label="Stroke order diagram for {char}"
				>
					<!-- Subtle practice guide grid (tian zi ge) -->
					<line x1="512" y1="0" x2="512" y2="1024" stroke="currentColor" class="text-gray-200 dark:text-gray-700" stroke-width="8" stroke-dasharray="28 28" />
					<line x1="0" y1="512" x2="1024" y2="512" stroke="currentColor" class="text-gray-200 dark:text-gray-700" stroke-width="8" stroke-dasharray="28 28" />

					<!-- Make Me a Hanzi coordinate transform -->
					<g transform="scale(1, -1) translate(0, -900)">
						{#each data.strokes as d, idx}
							<path
								{d}
								fill="currentColor"
								class={idx < visibleCount - 1
									? 'text-gray-800 dark:text-gray-100'
									: idx === visibleCount - 1
										? 'text-blue-600 dark:text-blue-400'
										: 'text-gray-200 dark:text-gray-700'}
							/>
						{/each}
					</g>
				</svg>

				<div class="flex flex-wrap items-center gap-1.5 text-xs">
					<button
						type="button"
						onclick={() => startAnimation(data!.strokes.length)}
						class="px-2 py-0.5 rounded border border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200"
					>
						{playing ? 'Restart' : 'Replay'}
					</button>
					<button
						type="button"
						onclick={showPrev}
						disabled={visibleCount <= 0}
						class="px-2 py-0.5 rounded border border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 text-gray-700 dark:text-gray-200"
						aria-label="Previous stroke"
					>
						←
					</button>
					<span class="tabular-nums text-gray-500 dark:text-gray-400 min-w-[3rem] text-center">
						{visibleCount}/{data.strokes.length}
					</span>
					<button
						type="button"
						onclick={showNext}
						disabled={visibleCount >= data.strokes.length}
						class="px-2 py-0.5 rounded border border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 text-gray-700 dark:text-gray-200"
						aria-label="Next stroke"
					>
						→
					</button>
					<button
						type="button"
						onclick={showAll}
						class="px-2 py-0.5 rounded border border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200"
					>
						All
					</button>
				</div>
			{/if}
		</div>
	{/if}
</div>
