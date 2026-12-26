import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MemoryStore,
  addRecentDoc,
  computeBufferFingerprint,
  computeDocId,
  normalizeTextKey,
  type StorageLike,
} from './memory.ts';

function makeMockStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

test('normalizeTextKey joins hyphenated line breaks and normalizes quotes/whitespace', () => {
  assert.equal(normalizeTextKey('differen-\ntiable   “function”'), 'differentiable "function"');
});

test('MemoryStore caches translations, learns glossary, and resolves Arabic terms', () => {
  const store = new MemoryStore(makeMockStorage());
  store.setCached('doc-1', 't', 'Chain Rule', { t: 'قاعدة السلسلة' });
  assert.deepEqual(store.getCached('doc-1', 't', '  chain   rule '), { t: 'قاعدة السلسلة' });

  store.learnGlossaryTerms('doc-1', [
    { term: 'Chain Rule', contextual_meaning: 'قاعدة السلسلة', reason: 'تفاضل الدوال المركبة' },
  ]);
  const relevant = store.findRelevantGlossary('doc-1', 'Apply the Chain Rule here');
  assert.equal(relevant.length, 1);
  assert.equal(relevant[0].term, 'Chain Rule');

  const hit = store.findGlossaryByArabic('doc-1', 'قاعدة السلسلة', 'Applying Chain Rule');
  assert.ok(hit);
  assert.equal(hit.term, 'Chain Rule');
});

test('MemoryStore keeps rolling continuity window capped at 2 entries', () => {
  const store = new MemoryStore(makeMockStorage());
  store.pushContinuity('doc-2', 'First', 'الأول');
  store.pushContinuity('doc-2', 'Second', 'الثاني');
  store.pushContinuity('doc-2', 'Third', 'الثالث');
  const cont = store.getContinuity('doc-2');
  assert.equal(cont.length, 2);
  assert.equal(cont[0].en, 'Second');
  assert.equal(cont[1].en, 'Third');
});

test('MemoryStore deduplicates pinned translations and clears book memory properly', () => {
  const store = new MemoryStore(makeMockStorage());
  store.addPinned({
    docId: 'doc-3',
    docTitle: 'Calculus',
    page: 1,
    english: 'Work is force times distance',
    arabic: 'الشغل يساوي القوة في المسافة',
  });
  store.addPinned({
    docId: 'doc-3',
    docTitle: 'Calculus',
    page: 1,
    english: 'work is force times distance',
    arabic: 'الشغل هو القوة ضرب الإزاحة',
  });
  assert.equal(store.getPinned().length, 1);
  assert.equal(store.getPinned()[0].arabic, 'الشغل هو القوة ضرب الإزاحة');

  store.setCached('doc-3', 't', 'Test', { t: 'اختبار' });
  const statsBefore = store.getStats('doc-3');
  assert.equal(statsBefore.totalTranslations, 1);
  store.clearBook('doc-3');
  const statsAfter = store.getStats('doc-3');
  assert.equal(statsAfter.totalTranslations, 0);
});

test('addRecentDoc moves latest doc to front and preserves lastPage', () => {
  const first = addRecentDoc([], {
    docId: 'a',
    fileName: 'a.pdf',
    docTitle: 'A',
    lastPage: 5,
  });
  const second = addRecentDoc(first, {
    docId: 'b',
    fileName: 'b.pdf',
    docTitle: 'B',
    lastPage: 1,
  });
  const third = addRecentDoc(second, {
    docId: 'a',
    fileName: 'a.pdf',
    docTitle: 'A',
    lastPage: 1,
  });
  assert.equal(third[0].docId, 'a');
  assert.equal(third[0].lastPage, 5);
});

test('computeDocId differentiates same-named PDFs with different bytes', () => {
  const fpA = computeBufferFingerprint(new TextEncoder().encode('%PDF-1.7 Alpha content'));
  const fpB = computeBufferFingerprint(new TextEncoder().encode('%PDF-1.7 Beta content!'));
  assert.notEqual(fpA, fpB);
  assert.notEqual(computeDocId('document.pdf', fpA), computeDocId('document.pdf', fpB));
  assert.equal(computeDocId('document.pdf', fpA), computeDocId('document.pdf', fpA));
});
