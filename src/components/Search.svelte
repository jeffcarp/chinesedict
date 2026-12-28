<script lang="ts">
	import '../app.css';
	import { writable } from 'svelte/store';
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/stores';
	import { searchIndexLoading, getSearchIndex } from '$lib/stores';
	import { formatPinyin } from '$lib/pinyin';
	import {
		buildSearchEngine,
		highlightMatches,
		searchDictionary,
		segmentText,
		type SearchEngine,
		type SearchEntry,
		type SearchResult
	} from '$lib/search';

	const HAN_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

	let searchQuery = writable('');
	let activeSearchTerm = writable('');
	let searchResults = writable<SearchResult[]>([]);
	let showSearchResults = writable(false);
	let segmentedWords = writable<string[]>([]);
	let selectedWordIndex = writable(0);
	let isSegmentMode = writable(false);
	let engine: SearchEngine | null = null;

	onMount(async () => {
		try {
			const data: SearchEntry[] = await getSearchIndex();
			engine = buildSearchEngine(data);

			const queryParam = $page.url.searchParams.get('q');
			if (queryParam) {
				searchQuery.set(queryParam);
				await runSearchForInput(queryParam);
			}
		} catch (error) {
			console.error('Failed to load search index:', error);
		} finally {
			searchIndexLoading.set(false);
		}
	});

	async function waitForEngine(): Promise<SearchEngine | null> {
		if (engine) return engine;
		if (!$searchIndexLoading) return null;
		await new Promise<void>((resolve) => {
			const unsubscribe = searchIndexLoading.subscribe((loading) => {
				if (!loading) {
					unsubscribe();
					resolve();
				}
			});
		});
		return engine;
	}

	async function runSearchForInput(rawInput: string) {
		const trimmed = rawInput.trim();
		if (!trimmed) {
			showSearchResults.set(false);
			searchResults.set([]);
			isSegmentMode.set(false);
			segmentedWords.set([]);
			activeSearchTerm.set('');
			selectedWordIndex.set(0);
			return;
		}

		showSearchResults.set(true);
		const currentEngine = await waitForEngine();
		if (!currentEngine) return;

		let term = trimmed;
		if (HAN_RE.test(trimmed)) {
			const words = segmentText(currentEngine, trimmed);
			if (words.length > 1) {
				segmentedWords.set(words);
				isSegmentMode.set(true);
				selectedWordIndex.set(0);
				term = words[0];
			} else {
				isSegmentMode.set(false);
				segmentedWords.set([]);
				term = words[0] ?? trimmed;
			}
		} else {
			isSegmentMode.set(false);
			segmentedWords.set([]);
		}

		activeSearchTerm.set(term);
		searchResults.set(searchDictionary(currentEngine, term, 10));
	}

	function selectSegment(word: string, index: number) {
		selectedWordIndex.set(index);
		activeSearchTerm.set(word);
		if (engine) {
			searchResults.set(searchDictionary(engine, word, 10));
		}
	}

	function handleInputChange(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		searchQuery.set(value);
		runSearchForInput(value);
	}

	function handleFocus(event: FocusEvent) {
		(event.currentTarget as HTMLInputElement).select();
	}

	afterNavigate(() => {
		showSearchResults.set(false);
	});
</script>

<div class="w-full pb-4 mb-4">
	<div class="relative">
		<input
			type="search"
			placeholder={$searchIndexLoading ? 'Loading dictionary…' : 'Search for words...'}
			class="w-full px-4 py-3 text-gray-900 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
			value={$searchQuery}
			oninput={handleInputChange}
			onfocus={handleFocus}
			disabled={$searchIndexLoading}
		/>
		<button class="absolute right-3 top-1/2 -translate-y-1/2" aria-label="Search">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-gray-400" viewBox="0 0 20 20" fill="currentColor">
				<path fill-rule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clip-rule="evenodd" />
			</svg>
		</button>

		<div class="search-results {$showSearchResults ? 'show' : ''} bg-gray-100 bg-opacity-95 rounded-lg max-h-screen overscroll-auto overflow-hidden">
			{#if $isSegmentMode}
				<p class="text-sm text-gray-600 p-2">
					{#each $segmentedWords as word, index}
						<button
							class="mr-1 px-2 py-1 rounded-md {index === $selectedWordIndex ? 'bg-blue-500 text-white' : 'bg-white hover:bg-gray-100 text-gray-900 border border-gray-200'}"
							onclick={() => selectSegment(word, index)}
						>
							{word}
						</button>
					{/each}
				</p>
			{/if}
			{#if $searchResults.length > 0}
				<ul class="divide-y divide-gray-300">
					{#each $searchResults as result}
						<li class="block">
							<a href="/word/{result.simplified}" class="block py-2 px-2 hover:bg-gray-50/50">
								<p class="text-xs text-gray-400 float-right">{result.percentile}</p>
								<h2 class="text-2xl font-normal text-gray-900">
									{#each highlightMatches(result.simplified, $activeSearchTerm) as seg}{#if seg.match}<mark class="bg-yellow-200 text-inherit rounded-sm">{seg.text}</mark>{:else}{seg.text}{/if}{/each}{#if result.traditional !== result.simplified}<span class="text-lg text-gray-500 ml-2">{#each highlightMatches(result.traditional, $activeSearchTerm) as seg}{#if seg.match}<mark class="bg-yellow-200 text-inherit rounded-sm">{seg.text}</mark>{:else}{seg.text}{/if}{/each}</span>{/if}
								</h2>
								<p class="text-sm text-gray-600">{formatPinyin(result.pinyin)}</p>
								<p class="text-base text-gray-700">
									{#each highlightMatches(result.definitions.map((d) => d.definition).join('; '), $activeSearchTerm) as seg}{#if seg.match}<mark class="bg-yellow-200 text-inherit rounded-sm">{seg.text}</mark>{:else}{seg.text}{/if}{/each}
								</p>
							</a>
						</li>
					{/each}
				</ul>
			{:else if $searchQuery.trim() && !$searchIndexLoading}
				<p class="text-sm text-gray-600 p-3">No results found for “{$activeSearchTerm}”.</p>
			{/if}
		</div>
	</div>
</div>
