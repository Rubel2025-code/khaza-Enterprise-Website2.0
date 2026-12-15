from django.test import TestCase

from .models import FAQ


class FAQTests(TestCase):
    def test_ordering_by_sort_order(self):
        FAQ.objects.create(question="Second", answer="b", sort_order=2)
        FAQ.objects.create(question="First", answer="a", sort_order=1)
        self.assertEqual([f.question for f in FAQ.objects.all()], ["First", "Second"])

    def test_active_by_default(self):
        self.assertTrue(FAQ.objects.create(question="Q", answer="A").is_active)
