<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { get } from 'svelte/store';
	import { getSearchIndex, searchIndex } from '$lib/stores';

	let failed = $state(false);

	onMount(async () => {
		try {
			let data = get(searchIndex);
			if (data.length === 0) {
				data = await getSearchIndex();
			}
			if (data.length === 0) {
				failed = true;
				return;
			}
			const randomIndex = Math.floor(Math.random() * data.length);
			const randomWord = data[randomIndex].simplified;
			await goto(`/word/${encodeURIComponent(randomWord)}`, { replaceState: true });
		} catch (e) {
			console.error('Failed to pick random word:', e);
			failed = true;
		}
	});
</script>

<svelte:head>
	<title>Random Word — ChineseDict</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if failed}
	<p class="text-gray-600 dark:text-gray-300">Could not load dictionary to pick a random word. Try refreshing.</p>
{:else}
	<p class="text-gray-600 dark:text-gray-300">Picking a random word…</p>
{/if}
