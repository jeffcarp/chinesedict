<script lang="ts">
	import { formatOrdinal } from '$lib/example';

	/**
	 * Precomputed log-scaled mean word occurrence across 40 percentile buckets
	 * from data/most_common_chinese_words_v7.csv (29,963 ranked words; 11 to 772,887 occurrences).
	 * Rises smoothly left-to-right following Zipf's law.
	 */
	const BINS = [
		0.12, 0.126, 0.131, 0.141, 0.146, 0.151, 0.159, 0.168, 0.175, 0.183, 0.192, 0.202, 0.211,
		0.219, 0.227, 0.236, 0.247, 0.257, 0.267, 0.279, 0.29, 0.301, 0.315, 0.327, 0.341, 0.355,
		0.371, 0.387, 0.405, 0.424, 0.443, 0.466, 0.491, 0.519, 0.55, 0.588, 0.633, 0.689, 0.772,
		0.96
	];

	const WIDTH = 240;
	const HEIGHT = 48;
	const BAR_TOP_PAD = 4;
	const CHART_HEIGHT = HEIGHT - BAR_TOP_PAD;
	const STEP = WIDTH / BINS.length;
	const GAP = 1.2;
	const BAR_WIDTH = STEP - GAP;

	const BARS = BINS.map((ratio, i) => {
		const height = Math.max(2, ratio * CHART_HEIGHT);
		return { x: i * STEP, y: HEIGHT - height, height };
	});

	let { percentile }: { percentile: number } = $props();

	const uid = $props.id();
	const gradId = $derived(`freq-grad-${uid}`);
	const leftClipId = $derived(`freq-left-${uid}`);
	const rightClipId = $derived(`freq-right-${uid}`);

	const clamped = $derived(Math.max(0, Math.min(100, percentile)));
	const markerX = $derived((clamped / 100) * WIDTH);
</script>

<svg
	viewBox="0 0 {WIDTH} {HEIGHT}"
	class="w-full h-12 overflow-visible"
	role="img"
	aria-label="Word frequency histogram showing {formatOrdinal(clamped)} percentile"
>
	<defs>
		<linearGradient id={gradId} x1="0" y1="0" x2={WIDTH} y2="0" gradientUnits="userSpaceOnUse">
			<stop offset="0%" stop-color="#ef4444" />
			<stop offset="40%" stop-color="#f59e0b" />
			<stop offset="68%" stop-color="#eab308" />
			<stop offset="100%" stop-color="#10b981" />
		</linearGradient>

		<clipPath id={leftClipId}>
			<rect x="0" y="0" width={markerX} height={HEIGHT} />
		</clipPath>
		<clipPath id={rightClipId}>
			<rect x={markerX} y="0" width={WIDTH - markerX} height={HEIGHT} />
		</clipPath>
	</defs>

	<!-- Full-saturation bars to the left of the word's percentile -->
	<g clip-path="url(#{leftClipId})">
		{#each BARS as bar}
			<rect x={bar.x} y={bar.y} width={BAR_WIDTH} height={bar.height} rx="1.2" fill="url(#{gradId})" />
		{/each}
	</g>

	<!-- Faded bars to the right showing the remaining higher-frequency tail -->
	<g clip-path="url(#{rightClipId})" opacity="0.22">
		{#each BARS as bar}
			<rect x={bar.x} y={bar.y} width={BAR_WIDTH} height={bar.height} rx="1.2" fill="url(#{gradId})" />
		{/each}
	</g>

	<!-- Exact percentile marker line -->
	<line
		x1={markerX}
		y1="1"
		x2={markerX}
		y2={HEIGHT}
		stroke="currentColor"
		class="text-gray-900 dark:text-white"
		stroke-width="1.75"
		stroke-linecap="round"
	/>
	<circle
		cx={markerX}
		cy="2"
		r="2.4"
		fill="currentColor"
		class="text-gray-900 dark:text-white"
	/>
</svg>
