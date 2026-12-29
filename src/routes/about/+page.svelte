<script lang="ts">
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const title = 'About — ChineseDict';
	const description =
		'About ChineseDict, live dictionary statistics, and the open datasets powering it: CC-CEDICT, HSK vocabulary lists, Tatoeba example sentences, and Make Me a Hanzi.';
	const canonical = 'https://chinesedict.fyi/about';

	function formatTagLabel(tag: string): string {
		if (/^hsk\d+$/i.test(tag)) return tag.toUpperCase();
		return tag;
	}

	function formatSourceLabel(source: string): string {
		if (source === 'tatoeba') return 'Tatoeba (CC-BY 2.0 FR)';
		if (source === 'manual') return 'Curated overrides';
		return source;
	}

	const maxTagCount = $derived(
		data.stats.tags.reduce((max, t) => Math.max(max, t.count), 1)
	);
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={canonical} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={canonical} />
</svelte:head>

<p>ChineseDict relies on the following open datasets:</p>

<ul class="list-disc list-inside ml-4 space-y-2">
	<li>
		English definitions from <a href="https://cc-cedict.org/wiki/">CC-CEDICT</a>.
	</li>
	<li>
		HSK levels from <a href="https://www.chinesetest.cn/ChangeLan.do">chinesetest.cn</a>, compiled by <a href="https://www.chinees-leren.nl/dictionary/">chinees-leren.nl</a>.
	</li>
	<li>
		Example sentences from <a href="https://tatoeba.org/">Tatoeba</a> (<a href="https://creativecommons.org/licenses/by/2.0/fr/">CC-BY 2.0 FR</a>).
	</li>
	<li>
		Character decompositions, etymologies, and stroke-order data from <a href="https://github.com/skishore/makemeahanzi">Make Me a Hanzi</a> (derived from Arphic PL KaitiM GB / Arphic Public License and LGPL).
	</li>
	<li>
		Chengyu list from the <a href="https://github.com/chujiezheng/ChID-Dataset/">ChID Dataset</a>.
	</li>
</ul>

<p>
	Dictionary data is compiled with our TypeScript ingestion pipeline and curated overrides in the
	<a href="https://github.com/jeffcarp/chinesedict">ChineseDict GitHub repository</a>.
</p>

<section class="mt-10 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 p-5">
	<h2 class="text-2xl font-bold mb-4 text-gray-900 dark:text-gray-100">Dictionary Stats</h2>

	<div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
		<div class="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/60 p-3">
			<div class="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
				{data.stats.entries.toLocaleString()}
			</div>
			<div class="text-xs text-gray-500 dark:text-gray-400">Entries</div>
		</div>
		<div class="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/60 p-3">
			<div class="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
				{data.stats.uniqueWords.toLocaleString()}
			</div>
			<div class="text-xs text-gray-500 dark:text-gray-400">Unique words</div>
		</div>
		<div class="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/60 p-3">
			<div class="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
				{data.stats.characters.toLocaleString()}
			</div>
			<div class="text-xs text-gray-500 dark:text-gray-400">Characters</div>
		</div>
		<div class="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/60 p-3">
			<div class="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
				{data.stats.examples.toLocaleString()}
			</div>
			<div class="text-xs text-gray-500 dark:text-gray-400">Examples</div>
		</div>
	</div>

	<div class="mb-6">
		<h3 class="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-3">
			Entries by tag
		</h3>
		<div class="space-y-2">
			{#each data.stats.tags as item (item.tag)}
				<div class="flex items-center gap-3 text-sm">
					<a
						href="/tag/{encodeURIComponent(item.tag)}"
						class="w-24 shrink-0 font-medium text-gray-800 dark:text-gray-200 no-underline hover:underline"
					>
						{formatTagLabel(item.tag)}
					</a>
					<div class="flex-1 h-2 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
						<div
							class="h-full rounded-full bg-blue-500/80 dark:bg-blue-400/80"
							style="width: {Math.max(1, (item.count / maxTagCount) * 100)}%"
						></div>
					</div>
					<span class="w-14 shrink-0 text-right tabular-nums text-xs text-gray-500 dark:text-gray-400">
						{item.count.toLocaleString()}
					</span>
				</div>
			{/each}
		</div>
	</div>

	<div class="pt-4 border-t border-gray-200 dark:border-gray-700 text-xs text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-6 gap-y-1">
		<span>Definitions: <strong class="tabular-nums text-gray-700 dark:text-gray-200">{data.stats.definitions.toLocaleString()}</strong></span>
		{#each data.stats.exampleSources as src (src.source)}
			<span>{formatSourceLabel(src.source)}: <strong class="tabular-nums text-gray-700 dark:text-gray-200">{src.count.toLocaleString()}</strong></span>
		{/each}
	</div>
</section>
