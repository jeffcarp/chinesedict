<script lang="ts">
	import type { PageData } from './$types';
	import { formatPinyin } from '$lib/pinyin';
	import { formatOrdinal, percentileLabel, sortExamples, type ExampleSortMode } from '$lib/example';
	import { buildWordLookupMap } from '$lib/search';
	import { searchIndex } from '$lib/stores';
	import { speakChinese, type SpeechLang } from '$lib/speech';
	import ExampleSentence from '../../../components/ExampleSentence.svelte';
	import FrequencyHistogram from '../../../components/FrequencyHistogram.svelte';
	import StrokeOrderViewer from '../../../components/StrokeOrderViewer.svelte';

	const HAN_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

	let { data }: { data: PageData } = $props();

	let speechLang = $state<SpeechLang>('zh-CN');
	let exampleSort = $state<ExampleSortMode>('default');
	let copiedText = $state<string | null>(null);
	let copyTimeout: ReturnType<typeof setTimeout> | null = null;

	function truncate(text: string, maxLen: number): string {
		if (text.length <= maxLen) return text;
		const cut = text.slice(0, maxLen - 1);
		const lastSpace = cut.lastIndexOf(' ');
		return (lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
	}

	function formatTagLabel(tag: string): string {
		if (/^hsk\d+$/i.test(tag)) return tag.toUpperCase();
		return tag;
	}

	function playWord(text: string, lang: SpeechLang) {
		speechLang = lang;
		speakChinese(text, lang);
	}

	async function copyWord(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			copiedText = text;
			if (copyTimeout) clearTimeout(copyTimeout);
			copyTimeout = setTimeout(() => {
				copiedText = null;
			}, 1500);
		} catch {
			// Clipboard API unavailable (e.g. non-HTTPS context)
		}
	}

	const primary = $derived(data.entries[0]);
	const allTags = $derived([...new Set(data.entries.flatMap((e) => e.tags))]);
	const maxPercentile = $derived(
		data.entries.reduce((max, e) => Math.max(max, e.percentile), 0)
	);
	const lookupMap = $derived(buildWordLookupMap($searchIndex));

	const sharedExamples = $derived.by(() => {
		const seen = new Set<number>();
		const list = [];
		for (const e of data.entries) {
			for (const ex of e.examples) {
				if (seen.has(ex.id)) continue;
				seen.add(ex.id);
				list.push(ex);
			}
		}
		return list;
	});

	const primaryChars = $derived.by(() => {
		const seen = new Set<string>();
		const list: string[] = [];
		for (const e of data.entries) {
			for (const ch of e.simplified) {
				if (HAN_CHAR_RE.test(ch) && !seen.has(ch) && data.characters[ch]) {
					seen.add(ch);
					list.push(ch);
				}
			}
		}
		for (const e of data.entries) {
			for (const ch of e.traditional) {
				if (HAN_CHAR_RE.test(ch) && !seen.has(ch) && data.characters[ch]) {
					seen.add(ch);
					list.push(ch);
				}
			}
		}
		return list.map((ch) => data.characters[ch]);
	});

	const primaryPinyin = $derived(primary.pinyinMarked || formatPinyin(primary.pinyin));
	const allPinyin = $derived([
		...new Set(data.entries.map((e) => e.pinyinMarked || formatPinyin(e.pinyin)))
	]);
	const headwordDisplay = $derived(
		primary.traditional !== primary.simplified
			? `${primary.simplified} / ${primary.traditional}`
			: primary.simplified
	);
	const shortGloss = $derived(
		truncate(primary.definitions.slice(0, 3).map((d) => d.text).join('; '), 70)
	);
	const pageTitle = $derived(`${headwordDisplay} (${primaryPinyin}) — ${shortGloss} | ChineseDict`);
	const pageDescription = $derived(
		truncate(
			data.entries
				.map((e) => {
					const py = e.pinyinMarked || formatPinyin(e.pinyin);
					const defs = e.definitions.slice(0, 4).map((d) => d.text).join('; ');
					const trad =
						e.traditional !== e.simplified ? ` (Trad: ${e.traditional})` : '';
					return `${e.simplified}${trad} [${py}]: ${defs}`;
				})
				.join(' | '),
			160
		)
	);
	const canonicalUrl = $derived(
		`https://chinesedict.fyi/word/${encodeURIComponent(primary.simplified)}`
	);
	const structuredData = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'DefinedTerm',
			name: primary.simplified,
			alternateName:
				primary.traditional !== primary.simplified
					? [primary.traditional, ...allPinyin]
					: allPinyin,
			description: pageDescription,
			url: canonicalUrl,
			inDefinedTermSet: 'https://chinesedict.fyi/'
		}).replace(/</g, '\\u003c')
	);
</script>

<svelte:head>
	<title>{pageTitle}</title>
	<meta name="description" content={pageDescription} />
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:title" content={pageTitle} />
	<meta property="og:description" content={pageDescription} />
	<meta property="og:url" content={canonicalUrl} />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html '<script type="application/ld+json">' + structuredData + '<' + '/script>'}
</svelte:head>

<style>
	rt {
		font-size: 0.48em;
		user-select: none;
		-webkit-user-select: none;
		-moz-user-select: none;
		-ms-user-select: none;
	}

	ruby a {
		text-decoration: none;
	}
</style>

{#if data.entries.length > 1}
	<div class="mb-6 flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
		<span>{data.entries.length} readings:</span>
		{#each data.entries as entry, i}
			<a
				href="#entry-{i}"
				class="px-2.5 py-0.5 rounded-full bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 no-underline text-gray-900 dark:text-gray-100 transition-colors"
			>
				{entry.pinyinMarked || formatPinyin(entry.pinyin)}{#if entry.traditional !== entry.simplified}
					<span class="text-gray-500 dark:text-gray-400"> ({entry.traditional})</span>
				{/if}
			</a>
		{/each}
	</div>
{/if}

<div class="divide-y divide-gray-200 dark:divide-gray-700">
	{#each data.entries as entry, i}
		<article id="entry-{i}" class={i > 0 ? 'pt-8 mt-6' : ''}>
			<section class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
				<div class="flex flex-wrap items-start gap-1 text-5xl">
					{#each entry.simplified.split('') as char, charIndex}
						<div class="flex flex-col items-center">
							<ruby>
								<a class="font-medium hover:text-blue-600 dark:hover:text-blue-400 transition-colors" href="/word/{encodeURIComponent(char)}">{char}</a>
								<rt class="text-gray-500 dark:text-gray-400">{formatPinyin([entry.pinyin[charIndex] ?? ''])}</rt>
							</ruby>
							{#if entry.traditional[charIndex] && entry.traditional[charIndex] !== char}
								<span class="text-gray-500 dark:text-gray-400 text-2xl mt-1" title="Traditional form">
									{entry.traditional[charIndex]}
								</span>
							{/if}
						</div>
					{/each}
				</div>

				<div class="flex flex-wrap items-center gap-2 text-xs">
					<button
						type="button"
						onclick={() => playWord(entry.simplified, 'zh-CN')}
						class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 transition-colors"
						aria-label="Pronounce {entry.simplified} in Mainland Mandarin"
					>
						<svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
							<path fill-rule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414z" clip-rule="evenodd" />
						</svg>
						<span>zh-CN</span>
					</button>
					<button
						type="button"
						onclick={() => playWord(entry.traditional, 'zh-TW')}
						class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 transition-colors"
						aria-label="Pronounce {entry.traditional} in Taiwan Mandarin"
					>
						<svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
							<path fill-rule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414z" clip-rule="evenodd" />
						</svg>
						<span>zh-TW</span>
					</button>
					<button
						type="button"
						onclick={() => copyWord(entry.simplified)}
						class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 transition-colors"
					>
						{copiedText === entry.simplified ? 'Copied!' : 'Copy'}
					</button>
				</div>
			</section>

			<ol class="list-decimal list-inside space-y-3 mb-6">
				{#each entry.definitions as def (def.id)}
					<li class="text-gray-900 dark:text-gray-100">
						<span class="text-lg font-medium">{def.text}</span>
						{#if def.examples.length > 0}
							<div class="space-y-1.5 mt-1">
								{#each def.examples as ex (ex.id)}
									<ExampleSentence
										example={ex}
										headword={entry.simplified}
										{lookupMap}
										{speechLang}
										compact={true}
									/>
								{/each}
							</div>
						{/if}
					</li>
				{/each}
			</ol>
		</article>
	{/each}
</div>

{#if sharedExamples.length > 0}
	<section class="my-10">
		<div class="flex flex-wrap items-center justify-between gap-2 mb-3">
			<h3 class="text-xl font-bold text-gray-900 dark:text-gray-100">
				Examples
				<span class="text-xs font-normal text-gray-500 dark:text-gray-400 ml-1">
					hover any word for quick definition
				</span>
			</h3>
			{#if sharedExamples.length > 1}
				<label class="inline-flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
					<span>Sort</span>
					<select
						bind:value={exampleSort}
						class="rounded-md border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-xs text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
					>
						<option value="default">Default</option>
						<option value="easiest">Easiest</option>
						<option value="shortest">Shortest</option>
					</select>
				</label>
			{/if}
		</div>
		<div class="space-y-3">
			{#each sortExamples(sharedExamples, exampleSort, lookupMap) as example (example.id)}
				<ExampleSentence
					{example}
					headword={primary.simplified}
					{lookupMap}
					{speechLang}
				/>
			{/each}
		</div>
	</section>
{/if}

{#if primaryChars.length > 0}
	<section class="my-10">
		<h3 class="text-xl font-bold mb-4 text-gray-900 dark:text-gray-100">Characters</h3>
		<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
			{#each primaryChars as info (info.char)}
				<div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50 p-4">
					<div class="flex items-start gap-4">
						<a
							href="/word/{encodeURIComponent(info.char)}"
							class="shrink-0 w-16 h-16 rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 flex items-center justify-center text-4xl font-normal no-underline text-gray-900 dark:text-gray-100 hover:border-blue-400 dark:hover:border-blue-500 transition-colors"
						>
							{info.char}
						</a>
						<div class="min-w-0 flex-1 text-sm">
							<div class="flex flex-wrap items-center gap-1.5 mb-1.5">
								{#if info.strokeCount}
									<span class="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-xs text-gray-700 dark:text-gray-200">
										{info.strokeCount} strokes
									</span>
								{/if}
								{#if info.radical}
									<span class="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-xs text-gray-700 dark:text-gray-200">
										Radical {info.radical}
									</span>
								{/if}
								{#if info.decomposition}
									<span class="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-xs text-gray-700 dark:text-gray-200" title="Component decomposition">
										{info.decomposition}
									</span>
								{/if}
							</div>

							{#if info.definition}
								<p class="text-gray-800 dark:text-gray-200 mb-1 leading-snug">
									{info.definition}
								</p>
							{/if}

							{#if info.etymologyHint || info.semantic || info.phonetic}
								<p class="text-xs text-gray-500 dark:text-gray-400 mb-0 leading-snug">
									{#if info.etymologyType}
										<span class="capitalize font-medium">{info.etymologyType}</span>:
									{/if}
									{#if info.etymologyHint}
										{info.etymologyHint}
									{/if}
									{#if info.semantic || info.phonetic}
										<span class="ml-1">
											{#if info.semantic}semantic {info.semantic}{/if}{#if info.semantic && info.phonetic}, {/if}{#if info.phonetic}phonetic {info.phonetic}{/if}
										</span>
									{/if}
								</p>
							{/if}
						</div>
					</div>

					<StrokeOrderViewer char={info.char} />
				</div>
			{/each}
		</div>
	</section>
{/if}

<section class="my-10 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 p-5">
	<h3 class="text-xl font-bold mb-4 text-gray-900 dark:text-gray-100">Info &amp; Links</h3>

	<div class="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
		{#if maxPercentile > 0}
			<div>
				<div class="flex items-baseline justify-between mb-1.5">
					<span class="font-medium text-gray-700 dark:text-gray-200">Frequency</span>
					<span class="text-xs text-gray-500 dark:text-gray-400">
						{percentileLabel(maxPercentile)} · {formatOrdinal(maxPercentile)} percentile
					</span>
				</div>
				<FrequencyHistogram percentile={maxPercentile} />
				<p class="text-xs text-gray-500 dark:text-gray-400 mt-1.5 mb-0">
					Word usage frequency (log scale) across ranked Chinese words; right is more common.
				</p>
			</div>
		{/if}

		{#if allTags.length > 0}
			<div>
				<div class="font-medium text-gray-700 dark:text-gray-200 mb-2">Tags</div>
				<div class="flex flex-wrap gap-1.5">
					{#each allTags as tag}
						<a
							href="/tag/{encodeURIComponent(tag.toLowerCase())}"
							class="px-2.5 py-1 rounded-full bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-xs font-medium text-gray-700 dark:text-gray-200 no-underline hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
						>
							{formatTagLabel(tag)}
						</a>
					{/each}
				</div>
			</div>
		{/if}
	</div>

	<div class="mt-5 pt-4 border-t border-gray-200 dark:border-gray-700">
		<div class="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">
			Look up elsewhere
		</div>
		<div class="flex flex-wrap gap-2 text-xs">
			<a
				href="https://en.wiktionary.org/wiki/{encodeURIComponent(primary.simplified)}"
				target="_blank"
				rel="noopener noreferrer"
				class="px-3 py-1.5 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 no-underline hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
			>
				Wiktionary ↗
			</a>
			<a
				href="https://www.mdbg.net/chinese/dictionary?wdqb={encodeURIComponent(primary.simplified)}"
				target="_blank"
				rel="noopener noreferrer"
				class="px-3 py-1.5 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 no-underline hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
			>
				MDBG ↗
			</a>
			<a
				href="https://tatoeba.org/en/sentences/search?from=cmn&query={encodeURIComponent(primary.simplified)}&to=eng"
				target="_blank"
				rel="noopener noreferrer"
				class="px-3 py-1.5 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 no-underline hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
			>
				Tatoeba sentences ↗
			</a>
		</div>
	</div>
</section>
