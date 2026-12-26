from ghessesaz_engine.speech import PhonemeFrontend


class FakeFrontend:
    """The language, then one number for each letter, as the frontend of Pokka gives them: without the spaces at both ends."""

    class tokenizer:
        token_to_id = staticmethod({"<en:k>": 900, "<fr:e>": 901, "Ġ": 32}.get)

    def encode(self, language, text, **_):
        return [1, *map(ord, text.strip())]


def encode(text):
    return PhonemeFrontend(FakeFrontend()).encode("fa", text)


def test_phonemes_become_tokens_between_the_words():
    assert encode("a<en:k><fr:e> b") == [1, ord("a"), 900, 901, ord(" "), ord("b")]
    assert encode("<en:k>") == [1, 900]


def test_words_beside_phonemes_keep_their_spaces():
    assert encode("a <en:k>، b") == [1, ord("a"), 32, 900, ord("،"), 32, ord("b")]
    assert encode("<en:k> <en:k>") == [1, 900, 32, 900]


def test_other_text_stays_text():
    assert encode("a<b>") == [1, *map(ord, "a<b>")]
    assert encode("<en:?>") == [1, *map(ord, "<en:?>")]
    assert encode("") == [1]
