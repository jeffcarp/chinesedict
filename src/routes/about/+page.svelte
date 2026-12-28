<script>
	const title = 'About — ChineseDict';
	const description =
		'About ChineseDict and the open datasets powering it: CC-CEDICT, HSK vocabulary lists, and Tatoeba example sentences.';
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

<p>ChineseDict relies on the following datasets:</p>

<ul class="list-disc list-inside ml-4">
  <li class="">English definitions from <a href="https://cc-cedict.org/wiki/">CC-CEDICT</a>.</li>
  <li class="">HSK levels from <a href="https://www.chinesetest.cn/ChangeLan.do">chinesetest.cn</a>, compiled by <a href="https://www.chinees-leren.nl/dictionary/">chinees-leren.nl</a>.</li>
  <li class="">Examples from <a href="https://tatoeba.org/">Tatoeba</a>.</li>
</ul>

<p>The above data sources are compiled along with manually updated information
into a downloadable merged Chinese dictionary dataset (around 50MB), which is available
<a href="https://github.com/jeffcarp/chinesedict/blob/main/data/dictionary.textproto">here</a>.
</p>
