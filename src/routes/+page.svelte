<script>
	const title = 'ChineseDict — Fast Chinese-English Dictionary & Segmenter';
	const description =
		'A fast, clean Chinese-English dictionary inspired by Jisho. Instant search across simplified Chinese, traditional Chinese, pinyin, and English, plus real-time Chinese word segmentation and HSK lists.';
	const canonical = 'https://chinesedict.fyi/';
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={canonical} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={canonical} />
</svelte:head>

<p class="text-lg font-bold mb-8">
    <b class="text-lg bg-yellow-100 dark:bg-yellow-900/30 decoration-2 decoration-yellow-400 dark:decoration-yellow-600 underline-offset-4 underline decoration-dashed">ChineseDict</b>
    is a quick Chinese-English dictionary.
</p>

<p>To get started, enter any Chinese text or English word in the search box.</p>

<h4>Dictionary</h4>

<p>
  Words: <a href="/word/小狗">小狗</a>, <a href="/word/樱花">樱花</a> <br />
  English words: <a href="/?q=news" data-sveltekit-reload>news</a>
</p>

<h4>Segmentation</h4>

<p>Multiple Chinese words to segment in real-time: <a href="/?q=我们正在吃饭" data-sveltekit-reload>我们正在吃饭</a></p>

<h4>Lists</h4>

<p>
  <a href="/tag/hsk1">HSK1</a>,
  <a href="/tag/hsk2">HSK2</a>,
  <a href="/tag/hsk3">HSK3</a>,
  <a href="/tag/hsk4">HSK4</a>,
  <a href="/tag/hsk5">HSK5</a>,
  <a href="/tag/hsk6">HSK6</a>,
  <a href="/tag/chengyu">chengyu</a>,
  <a href="/tag/slang">slang</a>
</p>
