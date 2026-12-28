import argparse
import csv
import re

import tqdm

import dict_client
import dictionary_pb2


CEDICT_PATH = './data/cedict_1_0_ts_utf-8_mdbg.txt'
CHENGYU_PATH = './data/chengyu.txt'
HSK_PATH = './data/hsk.tsv'
TATOEBA_PATH = './data/tatoeba_examples.txt'
PERCENTILE_PATH = './data/most_common_chinese_words_v7.csv'

CEDICT_LINE_RE = re.compile(r'^(\S+)\s+(\S+)\s+\[(.+)\]\s*$')


def is_surname_only(entry: dictionary_pb2.Entry) -> bool:
  first_pinyin = entry.pinyin.split(' ')[0] if entry.pinyin else ''
  starts_upper = bool(first_pinyin) and first_pinyin[0].isupper()
  defs = list(entry.definitions)
  return (
      starts_upper
      and bool(defs)
      and all(d.definition.strip().lower().startswith('surname') for d in defs)
  )


def update_cedict(client: dict_client.DictClient):
  print('Reading CC-CEDICT...')
  added = 0
  updated = 0
  skipped_lines = 0

  with open(CEDICT_PATH, 'r', encoding='utf-8') as f:
    lines = f.readlines()

  for raw_line in tqdm.tqdm(lines):
    line = raw_line.strip()
    if not line or line.startswith('#'):
      continue
    parts = line.rstrip('/').split('/')
    head = parts[0]
    definitions = [p for p in parts[1:] if p]
    match = CEDICT_LINE_RE.match(head)
    if not match:
      skipped_lines += 1
      print('No match for:', head)
      continue

    traditional, simplified, pinyin = match.groups()
    existing_idx = client.get_entry_index(traditional, simplified, pinyin)

    if existing_idx is None:
      entry = client.dict.entries.add()
      entry.traditional = traditional
      entry.simplified = simplified
      entry.pinyin = pinyin
      for definition in definitions:
        def_proto = entry.definitions.add()
        def_proto.definition = definition
      new_idx = len(client.dict.entries) - 1
      client.register_entry(entry, new_idx)
      added += 1
    else:
      entry = client.dict.entries[existing_idx]
      existing_defs = [d.definition for d in entry.definitions]
      if existing_defs == definitions:
        continue

      # Preserve any hand-written definition examples by definition text.
      preserved_examples = {
          d.definition: d.example
          for d in entry.definitions
          if d.HasField('example')
      }
      new_def_set = set(definitions)
      extra_defs_with_examples = [
          (text, ex)
          for text, ex in preserved_examples.items()
          if text not in new_def_set
      ]

      del entry.definitions[:]
      for definition in definitions:
        def_proto = entry.definitions.add()
        def_proto.definition = definition
        if definition in preserved_examples:
          def_proto.example.CopyFrom(preserved_examples[definition])
      for text, ex in extra_defs_with_examples:
        def_proto = entry.definitions.add()
        def_proto.definition = text
        def_proto.example.CopyFrom(ex)
      updated += 1

  print(
      f'CC-CEDICT sync complete: added={added}, updated={updated}, '
      f'skipped_lines={skipped_lines}.'
  )


def apply_chengyu_tags(client: dict_client.DictClient):
  print('Adding chengyu tags...')
  with open(CHENGYU_PATH, 'r', encoding='utf-8') as f:
    all_chengyu = {line.rstrip('\n') for line in f if line.strip()}

  tagged = 0
  for entry in client.dict.entries:
    if (
        (entry.traditional in all_chengyu or entry.simplified in all_chengyu)
        and 'chengyu' not in entry.tags
    ):
      entry.tags.append('chengyu')
      tagged += 1
  print(f'Added chengyu tag to {tagged} entries.')


def apply_hsk_tags(client: dict_client.DictClient):
  print('Adding HSK tags...')
  hsk_by_trad: dict[str, str] = {}
  hsk_by_simp: dict[str, str] = {}

  with open(HSK_PATH, 'r', encoding='utf-8') as f:
    tsv_file = csv.reader(f, delimiter='\t')
    for hsk_trad, hsk_simp, hsk_level in tsv_file:
      hsk_by_trad[hsk_trad] = hsk_level
      hsk_by_simp[hsk_simp] = hsk_level

  tagged = 0
  for entry in client.dict.entries:
    level = hsk_by_trad.get(entry.traditional) or hsk_by_simp.get(entry.simplified)
    if not level:
      continue
    tag = f'HSK{level}'
    if tag not in entry.tags:
      entry.tags.append(tag)
      tagged += 1
  print(f'Added HSK tags to {tagged} entries.')


def add_example_sentences(client: dict_client.DictClient):
  import jieba

  print('Adding example sentences...')
  with open(TATOEBA_PATH, 'r', encoding='utf-8') as f:
    for line in tqdm.tqdm(f.readlines()):
      text = line.strip()
      if not text:
        continue
      for word in jieba.lcut(text):
        entry_index = client.word_index(word)
        if entry_index is not None:
          entry = client.dict.entries[entry_index]
          if len(entry.examples) < 5:
            ex = entry.examples.add()
            ex.example = text


def update_percentile(client: dict_client.DictClient):
  print('Updating percentiles...')
  updated = 0
  with open(PERCENTILE_PATH, 'r', encoding='utf-8') as f:
    reader = csv.DictReader(f)
    for row in tqdm.tqdm(reader):
      word = row['word']
      pct = int(float(row['percentile']) * 100)
      for idx in client.word_indices(word):
        entry = client.dict.entries[idx]
        if entry.percentile == 0 and not is_surname_only(entry):
          entry.percentile = pct
          updated += 1
  print(f'Updated percentile on {updated} entries.')


def main(args: argparse.Namespace):
  client = dict_client.DictClient()

  print('UPDATE FLAGS:', args.update)
  if 'cedict' in args.update:
    update_cedict(client)
  if 'chengyu' in args.update:
    apply_chengyu_tags(client)
  if 'hsk' in args.update:
    apply_hsk_tags(client)
  if 'percentile' in args.update:
    update_percentile(client)
  if 'examples' in args.update:
    add_example_sentences(client)

  client.write()


if __name__ == '__main__':
  parser = argparse.ArgumentParser()
  parser.add_argument(
      '-u',
      '--update',
      nargs='+',
      choices=['cedict', 'chengyu', 'hsk', 'percentile', 'examples'],
      help='What to update',
      default=['cedict', 'chengyu', 'hsk', 'percentile'],
  )
  args = parser.parse_args()
  main(args)
