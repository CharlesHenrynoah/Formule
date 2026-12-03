import unittest

from formule_harness.parse import bindings_of, extract_object


class ParseTest(unittest.TestCase):
    def test_extrait_un_objet_entoure_de_prose(self):
        raw = 'voici\n{"bindings":[{"requirementId":"r1","queryId":"q","measure":"prix"}]}\nfin'
        self.assertEqual(bindings_of(extract_object(raw)), [{"requirementId": "r1", "queryId": "q", "measure": "prix"}])

    def test_ignore_une_liste_sans_id(self):
        self.assertEqual(bindings_of({"bindings": [{"queryId": "q"}, "non"]}), [])


if __name__ == "__main__":
    unittest.main()
