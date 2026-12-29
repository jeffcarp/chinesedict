<script lang="ts">
	import { buildExampleChunks } from '$lib/example';
	import { formatPinyin } from '$lib/pinyin';
	import { speakChinese, type SpeechLang } from '$lib/speech';
	import type { SearchEntry } from '$lib/search';

	interface ExampleInput {
		id: number;
		zhSimplified: string;
		zhOriginal: string;
		pinyin: string[];
		english: string;
		tokens: string[];
		source: string;
		sourceId: string | null;
		sourceUrl: string | null;
	}

	let {
		example,
		headword,
		lookupMap,
		speechLang = 'zh-CN',
		compact = false
	}: {
		example: ExampleInput;
		headword: string;
		lookupMap: Map<string, SearchEntry[]>;
		speechLang?: SpeechLang;
		compact?: boolean;
	} = $props();

	let hoveredIndex = $state<number | null>(null);

	const chunks = $derived(
		buildExampleChunks(example.zhSimplified, example.tokens, example.pinyin)
	);
	const hoveredMatches = $derived.by(() => {
		if (hoveredIndex === null) return [];
		const chunk = chunks[hoveredIndex];
		if (!chunk || chunk.kind !== 'word') return [];
		return (lookupMap.get(chunk.token) ?? []).slice(0, 2);
	});
</script>

<div
	class={compact
		? 'mt-1.5 ml-1 pl-3 border-l-2 border-yellow-300/80 dark:border-yellow-700/70'
		: 'rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 px-4 py-3'}
>
	<div class="flex items-start gap-2">
		<button
			type="button"
			onclick={() => speakChinese(example.zhSimplified, speechLang)}
			title="Listen ({speechLang})"
			aria-label="Play example sentence"
			class="{compact ? 'mt-0.5 p-1' : 'mt-1 p-1.5'} shrink-0 rounded-full text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white hover:bg-gray-200/70 dark:hover:bg-gray-700 transition-colors"
		>
			<svg xmlns="http://www.w3.org/2000/svg" class={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
				<path fill-rule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414zm-2.829 2.828a1 1 0 011.415 0A5.983 5.983 0 0115 10a5.984 5.984 0 01-1.757 4.243 1 1 0 01-1.415-1.415A3.984 3.984 0 0013 10a3.983 3.983 0 00-1.172-2.828 1 1 0 010-1.415z" clip-rule="evenodd" />
			</svg>
		</button>

		<div class="min-w-0 flex-1">
			<div class="{compact ? 'text-lg leading-[2.15]' : 'text-xl leading-[2.3]'} flex flex-wrap items-end">
				{#each chunks as chunk, idx}
					{#if chunk.kind === 'punct'}
						<span class="select-text text-gray-600 dark:text-gray-300">{chunk.text}</span>
					{:else}
						<span
							class="relative inline-flex"
							role="presentation"
							onmouseenter={() => (hoveredIndex = idx)}
							onmouseleave={() => {
								if (hoveredIndex === idx) hoveredIndex = null;
							}}
						>
							<a
								href="/word/{encodeURIComponent(chunk.token)}"
								onfocus={() => (hoveredIndex = idx)}
								onblur={() => {
									if (hoveredIndex === idx) hoveredIndex = null;
								}}
								class="no-underline rounded px-0.5 transition-colors hover:bg-yellow-100 dark:hover:bg-yellow-900/40 {chunk.token === headword
									? 'bg-yellow-100/80 dark:bg-yellow-900/30 font-semibold text-gray-900 dark:text-white'
									: 'text-gray-900 dark:text-gray-100'}"
							>
								<ruby>
									{#each chunk.chars as pair}
										<span>{pair.char}</span>{#if pair.rt}<rt class="text-[0.52em] font-normal text-gray-400 dark:text-gray-500 select-none">{pair.rt}</rt>{/if}
									{/each}
								</ruby>
							</a>

							{#if hoveredIndex === idx}
								<div
									role="tooltip"
									class="absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 z-30 w-60 max-w-[80vw] rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 shadow-lg px-3 py-2 text-left text-xs leading-snug pointer-events-none"
								>
									{#if hoveredMatches.length > 0}
										<div class="space-y-1.5">
											{#each hoveredMatches as m}
												<div>
													<div class="font-semibold text-gray-900 dark:text-gray-100">
														{m.simplified}{#if m.traditional !== m.simplified}
															<span class="font-normal text-gray-500"> / {m.traditional}</span>
														{/if}
														<span class="font-normal text-gray-500 dark:text-gray-400 ml-1">
															{formatPinyin(m.pinyin)}
														</span>
													</div>
													<div class="text-gray-600 dark:text-gray-300 line-clamp-2">
														{m.definitions.map((d) => d.definition).join('; ')}
													</div>
												</div>
											{/each}
										</div>
									{:else}
										<div class="font-semibold text-gray-900 dark:text-gray-100">{chunk.token}</div>
										<div class="text-gray-500 dark:text-gray-400 mt-0.5">
											Click to open full dictionary entry
										</div>
									{/if}
								</div>
							{/if}
						</span>
					{/if}
				{/each}
			</div>

			<div class="{compact ? 'text-sm' : 'text-base'} text-gray-700 dark:text-gray-300 mt-0.5">
				{example.english}
			</div>

			{#if !compact}
				<div class="mt-1.5 flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500">
					{#if example.source === 'tatoeba' && example.sourceUrl}
						<span>
							Source:
							<a
								href={example.sourceUrl}
								target="_blank"
								rel="noopener noreferrer"
								class="text-gray-500 dark:text-gray-400 decoration-dotted underline underline-offset-2"
							>
								Tatoeba #{example.sourceId}
							</a>
						</span>
					{:else if example.source === 'manual'}
						<span class="px-1.5 py-0.5 rounded bg-gray-200/70 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
							Curated example
						</span>
					{:else}
						<span>Source: {example.source}</span>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</div>
