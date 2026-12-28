import { writable } from 'svelte/store';
import { browser } from '$app/environment';
import {
	decodeCompactSearchIndex,
	type CompactSearchTuple,
	type SearchEntry
} from '$lib/search';

export const searchIndex = writable<SearchEntry[]>([]);
export const searchIndexLoading = writable(true);

let pendingLoad: Promise<SearchEntry[]> | null = null;

export const getSearchIndex = async (): Promise<SearchEntry[]> => {
	if (!browser) {
		return [];
	}
	if (pendingLoad) return pendingLoad;

	pendingLoad = (async () => {
		const response = await fetch(new URL('/search_index_compact.json', window.location.origin));
		if (!response.ok) {
			throw new Error(`Failed to fetch search index: HTTP ${response.status}`);
		}
		const tuples: CompactSearchTuple[] = await response.json();
		const data = decodeCompactSearchIndex(tuples);
		searchIndex.set(data);
		searchIndexLoading.set(false);
		return data;
	})().catch((err) => {
		pendingLoad = null;
		throw err;
	});

	return pendingLoad;
};
