<script lang="ts">
    import type { PageData } from './$types';
    import { formatPinyin } from '$lib/pinyin';

    export let data: PageData;

    const HAN_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

    function buildRubyPairs(text: string, pinyin?: string[]): { char: string; rt: string }[] {
        if (!pinyin || pinyin.length === 0) return [];
        let pinyinIndex = 0;
        return text.split('').map((char) => ({
            char,
            rt: HAN_CHAR_RE.test(char) ? formatPinyin([pinyin[pinyinIndex++] ?? '']) : ''
        }));
    }

    function truncate(text: string, maxLen: number): string {
        if (text.length <= maxLen) return text;
        const cut = text.slice(0, maxLen - 1);
        const lastSpace = cut.lastIndexOf(' ');
        return (lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
    }

    $: primary = data.entries[0];
    $: allTags = [...new Set(data.entries.flatMap((e) => e.tags ?? []))];
    $: maxPercentile = data.entries.reduce((max, e) => Math.max(max, e.percentile ?? 0), 0);

    $: primaryPinyin = formatPinyin(primary.pinyin);
    $: allPinyin = [...new Set(data.entries.map((e) => formatPinyin(e.pinyin)))];
    $: headwordDisplay =
        primary.traditional !== primary.simplified
            ? `${primary.simplified} / ${primary.traditional}`
            : primary.simplified;
    $: shortGloss = truncate(
        primary.definitions
            .slice(0, 3)
            .map((d) => d.definition)
            .join('; '),
        70
    );
    $: pageTitle = `${headwordDisplay} (${primaryPinyin}) — ${shortGloss} | ChineseDict`;
    $: pageDescription = truncate(
        data.entries
            .map((e) => {
                const py = formatPinyin(e.pinyin);
                const defs = e.definitions
                    .slice(0, 4)
                    .map((d) => d.definition)
                    .join('; ');
                const trad =
                    e.traditional !== e.simplified ? ` (Trad: ${e.traditional})` : '';
                return `${e.simplified}${trad} [${py}]: ${defs}`;
            })
            .join(' | '),
        160
    );
    $: canonicalUrl = `https://chinesedict.fyi/word/${encodeURIComponent(primary.simplified)}`;
    $: structuredData = JSON.stringify({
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
    }).replace(/</g, '\\u003c');
</script>

<svelte:head>
    <title>{pageTitle}</title>
    <meta name="description" content={pageDescription} />
    <link rel="canonical" href={canonicalUrl} />
    <meta property="og:title" content={pageTitle} />
    <meta property="og:description" content={pageDescription} />
    <meta property="og:url" content={canonicalUrl} />
    {@html `<script type="application/ld+json">${structuredData}<\/script>`}
</svelte:head>

<style>
    rt {
        font-size: 0.5em;
        /* text-align: center; */
        user-select: none;  /* Make ruby text non-selectable */
        -webkit-user-select: none;  /* Safari support */
        -moz-user-select: none;     /* Firefox support */
        -ms-user-select: none;      /* IE/Edge support */
    }
    
    /* Optional: add some spacing between characters */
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
                class="px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 no-underline text-gray-900 dark:text-gray-100"
            >
                {formatPinyin(entry.pinyin)}{#if entry.traditional !== entry.simplified}
                    <span class="text-gray-500 dark:text-gray-400"> ({entry.traditional})</span>
                {/if}
            </a>
        {/each}
    </div>
{/if}

<div class="divide-y divide-gray-200 dark:divide-gray-700">
    {#each data.entries as entry, i}
        <article id="entry-{i}" class={i > 0 ? 'pt-8 mt-4' : ''}>
            <section class="flex flex-wrap text-5xl mb-6">
                {#each entry.simplified.split('') as char, charIndex}
                    <div class="flex flex-col items-center">
                        <ruby>
                            <a class="text-bold" href="/word/{char}">{char}</a>
                            <rt class="text-xs text-gray-400">{entry.pinyin[charIndex] ?? ''}</rt>
                        </ruby>
                        <span class="text-gray-600 dark:text-gray-400 text-3xl mt-1">{entry.traditional[charIndex] ?? ''}</span>
                        {#if entry.characters}
                            <span class="text-gray-600 text-sm mt-1">{entry.characters[charIndex] ?? ''}</span>
                        {/if}
                    </div>
                {/each}
            </section>

            <ol class="list-decimal list-inside">
                {#each entry.definitions as def}
                    <li class="pb-4">
                        <span class="text-lg font-bold">{def.definition}</span>
                        {#if def.example}
                            {@const rubyPairs = buildRubyPairs(def.example.example, def.example.pinyin)}
                            {@const english = def.example.english ?? def.example.translation}
                            <div class="px-4 py-2">
                                {#if rubyPairs.length > 0}
                                    <ruby>
                                        {#each rubyPairs as pair}
                                            <span>{pair.char}</span>{#if pair.rt}<rt class="text-xs text-gray-400">{pair.rt}</rt>{/if}
                                        {/each}
                                    </ruby>
                                {:else}
                                    <div class="text-lg">{def.example.example}</div>
                                {/if}
                                {#if english}
                                    <div class="text-gray-700 dark:text-gray-300">{english}</div>
                                {/if}
                            </div>
                        {/if}
                    </li>
                {/each}
            </ol>

            {#if entry.examples && entry.examples.length > 0}
                <div class="my-6">
                    <h3 class="text-2xl mb-4 font-bold">Examples</h3>
                    {#each entry.examples as example}
                        <div class="mb-4">
                            <div class="text-gray-700 dark:text-gray-300">{example.example}</div>
                        </div>
                    {/each}
                </div>
            {/if}
        </article>
    {/each}
</div>

<section class="my-8 text-base">
    <h3 class="text-2xl mb-6 font-bold">Info</h3>

    <ul class="list-disc list-inside space-y-2 ml-4">
        <li><a href="https://en.wiktionary.org/wiki/{primary.simplified}">Wiktionary: {primary.simplified}</a></li>
        <li><a href="https://www.mdbg.net/chinese/dictionary?wdqb={primary.simplified}">MDBG: {primary.simplified}</a></li>
        <li>Examples with {primary.simplified} on <a href="https://tatoeba.org/en/sentences/search?from=cmn&query={primary.simplified}&to=eng">Tatoeba</a></li>
        {#if maxPercentile > 0}
            <li>Percentile: {maxPercentile} <span class="text-gray-500 text-xs">(higher is more common)</span></li>
        {/if}
        {#if allTags.length > 0}
            <li>
                <span>Tags:</span>
                {#each allTags as tag}
                    <a href="/tag/{tag.toLowerCase()}" class="px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded mr-2">{tag}</a>
                {/each}
            </li>
        {/if}
    </ul>
</section>