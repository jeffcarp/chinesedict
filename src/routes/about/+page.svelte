<script>
	const title = 'About — ChineseDict';
	const description =
		'About ChineseDict and the open datasets powering it: CC-CEDICT, HSK vocabulary lists, Tatoeba example sentences, and Make Me a Hanzi character data.';
	const canonical = 'https://chinesedict.fyi/about';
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
