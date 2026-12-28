"""Interface for dictionary on disk."""

from typing import Optional

from google.protobuf import json_format
from google.protobuf import text_format
import json
import io

import dictionary_pb2


RELEASE_PATH = './data/dictionary.textproto'


def entry_key(traditional: str, simplified: str, pinyin: str) -> tuple[str, str, str]:
  return (traditional, simplified, pinyin)


class DictClient:

  def __init__(self):
    with open(RELEASE_PATH, 'r', encoding='utf-8') as f:
      self.dict = text_format.Parse(
          f.read(), dictionary_pb2.Dictionary(),
      )

    print(f'Loaded dict at {RELEASE_PATH}')
    print(f'with {len(self.dict.entries)} entries.')
    print('Building index...')
    self._build_index()
    print('Index built.')

  def write(self):
    print(f'Writing {len(self.dict.entries)} to {RELEASE_PATH}.')

    print('Writing textproto.')
    with io.open(RELEASE_PATH, 'w', encoding='utf-8') as f:
      f.write(text_format.MessageToString(self.dict, as_utf8=True))

  def write_json(self, path):
    print(f'Writing JSON to {path}')
    # Ensure entries are sorted on write.
    entries = sorted(
        self.dict.entries,
        key=lambda entry: (entry.traditional, entry.simplified, entry.pinyin),
    )
    dict_entries = [json_format.MessageToDict(entry) for entry in entries]
    for entry in dict_entries:
      entry['pinyin'] = entry['pinyin'].split(' ') if entry.get('pinyin') else []
    with io.open(path, 'w', encoding='utf-8') as f:
      json.dump(dict_entries, f, ensure_ascii=False)

  def write_search_index_json(self, path):
    print(f'Writing search index JSON to {path}')
    # Ensure entries are sorted on write.
    entries = sorted(
        self.dict.entries,
        key=lambda entry: (entry.traditional, entry.simplified, entry.pinyin),
    )
    dict_entries = [
      {
        'traditional': entry.traditional,
        'simplified': entry.simplified,
        'pinyin': entry.pinyin.split(' ') if entry.pinyin else [],
        'definitions': [json_format.MessageToDict(definition) for definition in entry.definitions],
        'percentile': entry.percentile,
      }
      for entry in entries
      if entry.percentile > 1
    ]
    print(f'Writing {len(dict_entries)} search index entries to {path}')
    with io.open(path, 'w', encoding='utf-8') as f:
      json.dump(dict_entries, f, ensure_ascii=False)

  def _build_index(self):
    self._word_index: dict[str, list[int]] = {}
    self._entry_index: dict[tuple[str, str, str], int] = {}
    for index, entry in enumerate(self.dict.entries):
      self._entry_index[entry_key(entry.traditional, entry.simplified, entry.pinyin)] = index
      self._word_index.setdefault(entry.traditional, []).append(index)
      if entry.simplified != entry.traditional:
        self._word_index.setdefault(entry.simplified, []).append(index)

  def register_entry(self, entry, index: int):
    self._entry_index[entry_key(entry.traditional, entry.simplified, entry.pinyin)] = index
    self._word_index.setdefault(entry.traditional, []).append(index)
    if entry.simplified != entry.traditional:
      self._word_index.setdefault(entry.simplified, []).append(index)

  def entry_exists(self, traditional: str, simplified: str, pinyin: str) -> bool:
    return entry_key(traditional, simplified, pinyin) in self._entry_index

  def get_entry_index(self, traditional: str, simplified: str, pinyin: str) -> Optional[int]:
    return self._entry_index.get(entry_key(traditional, simplified, pinyin), None)

  def word_exists(self, word: str) -> bool:
    return word in self._word_index

  def word_indices(self, word: str) -> list[int]:
    return self._word_index.get(word, [])

  def word_index(self, word: str) -> Optional[int]:
    indices = self._word_index.get(word)
    return indices[0] if indices else None

