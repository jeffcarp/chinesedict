<script lang="ts">
	import { onMount } from 'svelte';
	import { getSearchIndex, searchIndex, searchIndexLoading } from '$lib/stores';
	import { buildSearchEngine, buildWordLookupMap } from '$lib/search';
	import { formatPinyin } from '$lib/pinyin';
	import { annotateText, type ReaderToken } from '$lib/reader';
	import { speakChinese, stopSpeech, type SpeechLang } from '$lib/speech';

	const title = 'Chinese Reader — Paste & Annotate Text | ChineseDict';
	const description =
		'Paste any Chinese text to segment words, add tone-marked pinyin ruby annotations, hover for instant English definitions, and listen with Mandarin audio.';
	const canonical = 'https://chinesedict.fyi/reader';

	const SAMPLE_TEXT =
		'今天天气很好，我和朋友一起去公园散步。\n我们在湖边看樱花，还拍了很多照片。晚上一起吃晚饭，聊了很久。';

	let rawText = $state('');
	let annotated = $state<ReaderToken[][]>([]);
	let showPinyin = $state(true);
	let hoveredKey = $state<string | null>(null);
	let speechLang = $state<SpeechLang>('zh-CN');
	let speakingLang = $state<SpeechLang | null>(null);
	let playbackToken = 0;
	let hasAnnotated = $state(false);

	const engine = $derived($searchIndex.length > 0 ? buildSearchEngine($searchIndex) : null);
	const lookupMap = $derived(buildWordLookupMap($searchIndex));

	const hoveredMatches = $derived.by(() => {
		if (!hoveredKey) return [];
		const [pIdxStr, tIdxStr] = hoveredKey.split(':');
		const tok = annotated[Number(pIdxStr)]?.[Number(tIdxStr)];
		if (!tok || tok.kind !== 'word') return [];
		return (lookupMap.get(tok.token) ?? []).slice(0, 2);
	});

	const wordCount = $derived(
		annotated.reduce(
			(sum, line) => sum + line.filter((t) => t.kind === 'word').length,
			0
		)
	);

	onMount(() => {
		if ($searchIndex.length === 0) {
			getSearchIndex().catch((err) => {
				console.error('Failed to load search index for reader:', err);
			});
		}
		return () => {
			stopSpeech();
			speakingLang = null;
		};
	});

	function runAnnotate() {
		if (!engine) return;
		hoveredKey = null;
		annotated = annotateText(rawText, engine, lookupMap);
		hasAnnotated = true;
	}

	function loadSample() {
		rawText = SAMPLE_TEXT;
		if (engine) runAnnotate();
	}

	function clearAll() {
		stopSpeech();
		speakingLang = null;
		rawText = '';
		annotated = [];
		hoveredKey = null;
		hasAnnotated = false;
	}

	function handleKeydown(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
			event.preventDefault();
			runAnnotate();
		}
	}

	function togglePlayPassage(lang: SpeechLang) {
		if (speakingLang === lang) {
			playbackToken += 1;
			stopSpeech();
			speakingLang = null;
			return;
		}
		const token = ++playbackToken;
		speechLang = lang;
		speakingLang = lang;
		const started = speakChinese(rawText, lang, {
			onEnd: () => {
				if (playbackToken === token) speakingLang = null;
			}
		});
		if (!started && playbackToken === token) speakingLang = null;
	}
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={canonical} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={canonical} />
</svelte:head>

<div class="mb-6">
	<h1 class="text-3xl font-bold mb-2 text-gray-900 dark:text-gray-100">Reader</h1>
	<p class="text-sm text-gray-600 dark:text-gray-300 mb-0">
		Paste any Chinese text to segment words, add ruby pinyin, and hover for instant definitions. Runs 100% in your browser.
	</p>
</div>

<div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50 p-4 mb-6">
	<label for="reader-input" class="sr-only">Chinese text to annotate</label>
	<textarea
		id="reader-input"
		bind:value={rawText}
		onkeydown={handleKeydown}
		rows="4"
		placeholder="Paste Chinese text here… (e.g. 我们正在吃饭)"
		class="w-full rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 px-3 py-2.5 text-base text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
	></textarea>

	<div class="mt-3 flex flex-wrap items-center justify-between gap-3">
		<div class="flex flex-wrap items-center gap-2">
			<button
				type="button"
				onclick={runAnnotate}
				disabled={$searchIndexLoading || !rawText.trim()}
				class="px-4 py-1.5 rounded-lg bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-sm font-medium hover:opacity-90 disabled:opacity-40 transition-opacity"
			>
				{$searchIndexLoading ? 'Loading dictionary…' : 'Annotate'}
			</button>
			<button
				type="button"
				onclick={loadSample}
				class="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-600 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
			>
				Load sample
			</button>
			{#if rawText || hasAnnotated}
				<button
					type="button"
					onclick={clearAll}
					class="px-3 py-1.5 rounded-lg text-sm text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100 transition-colors"
				>
					Clear
				</button>
			{/if}
		</div>

		<span class="text-xs text-gray-400 dark:text-gray-500 hidden sm:inline">
			Tip: press ⌘/Ctrl + Enter
		</span>
	</div>
</div>

{#if hasAnnotated && annotated.length > 0}
	<section class="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 p-5">
		<div class="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-gray-200 dark:border-gray-700 text-xs">
			<div class="flex flex-wrap items-center gap-3">
				<label class="inline-flex items-center gap-1.5 text-gray-700 dark:text-gray-200 cursor-pointer select-none">
					<input type="checkbox" bind:checked={showPinyin} class="rounded border-gray-300" />
					<span>Show pinyin</span>
				</label>
				<span class="text-gray-400 dark:text-gray-500">
					{wordCount} words · hover any word for definition
				</span>
			</div>

			<div class="flex items-center gap-1.5">
				<button
					type="button"
					onclick={() => togglePlayPassage('zh-CN')}
					aria-label={speakingLang === 'zh-CN' ? 'Stop Mandarin audio' : 'Play passage in Mainland Mandarin'}
					class="px-2.5 py-1 rounded-md border transition-colors {speakingLang === 'zh-CN'
						? 'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 font-medium'
						: 'border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200'} {speechLang === 'zh-CN' ? 'font-medium' : ''}"
				>
					{speakingLang === 'zh-CN' ? '⏹ Stop' : '🔊 zh-CN'}
				</button>
				<button
					type="button"
					onclick={() => togglePlayPassage('zh-TW')}
					aria-label={speakingLang === 'zh-TW' ? 'Stop Taiwan Mandarin audio' : 'Play passage in Taiwan Mandarin'}
					class="px-2.5 py-1 rounded-md border transition-colors {speakingLang === 'zh-TW'
						? 'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 font-medium'
						: 'border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200'} {speechLang === 'zh-TW' ? 'font-medium' : ''}"
				>
					{speakingLang === 'zh-TW' ? '⏹ Stop' : '🔊 zh-TW'}
				</button>
			</div>
		</div>

		<div class="space-y-4 text-2xl {showPinyin ? 'leading-[2.6]' : 'leading-relaxed'}">
			{#each annotated as line, pIdx}
				{#if line.length === 0}
					<div class="h-2"></div>
				{:else}
					<div class="flex flex-wrap items-end">
						{#each line as tok, tIdx}
							{#if tok.kind === 'text'}
								<span class="text-gray-600 dark:text-gray-300 whitespace-pre-wrap">{tok.text}</span>
							{:else}
								<span
									class="relative inline-flex"
									role="presentation"
									onmouseenter={() => (hoveredKey = `${pIdx}:${tIdx}`)}
									onmouseleave={() => {
										if (hoveredKey === `${pIdx}:${tIdx}`) hoveredKey = null;
									}}
								>
									<a
										href="/word/{encodeURIComponent(tok.token)}"
										onfocus={() => (hoveredKey = `${pIdx}:${tIdx}`)}
										onblur={() => {
											if (hoveredKey === `${pIdx}:${tIdx}`) hoveredKey = null;
										}}
										class="no-underline rounded px-0.5 text-gray-900 dark:text-gray-100 hover:bg-yellow-100 dark:hover:bg-yellow-900/40 transition-colors"
									>
										{#if showPinyin}
											<ruby>
												{#each tok.chars as pair}
													<span>{pair.char}</span>{#if pair.rt}<rt class="text-[0.46em] font-normal text-gray-400 dark:text-gray-500 select-none">{pair.rt}</rt>{/if}
												{/each}
											</ruby>
										{:else}
											{tok.token}
										{/if}
									</a>

									{#if hoveredKey === `${pIdx}:${tIdx}`}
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
												<div class="font-semibold text-gray-900 dark:text-gray-100">{tok.token}</div>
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
				{/if}
			{/each}
		</div>
	</section>
{:else if hasAnnotated}
	<p class="text-sm text-gray-500 dark:text-gray-400">Enter some Chinese text above and click Annotate.</p>
{/if}
