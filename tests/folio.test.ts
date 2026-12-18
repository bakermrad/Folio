import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { calculateNextReview, gradeWrittenAnswer } from '../server/sm2.ts';
import { generateGuideLocally, parseBulkCards } from '../server/smartNotes.ts';
import { parseImportContent } from '../server/importParser.ts';
import { getDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';

test('SM-2 spaced repetition advances and resets accurately', () => {
  const start = new Date('2026-01-01T12:00:00Z');
  const s1 = calculateNextReview(
    { box: 0, easeFactor: 2.5, intervalDays: 0, streak: 0, correctCount: 0, wrongCount: 0 },
    2,
    start
  );
  assert.equal(s1.streak, 1);
  assert.equal(s1.intervalDays, 1);
  assert.equal(s1.box, 1);

  const s2 = calculateNextReview(s1, 3, start);
  assert.equal(s2.streak, 2);
  assert.equal(s2.box, 3);
  assert.equal(s2.intervalDays, 6);

  const reset = calculateNextReview(s2, 0, start);
  assert.equal(reset.streak, 0);
  assert.equal(reset.box, 1);
  assert.equal(reset.wrongCount, 1);
});

test('Smart grading handles accents, parentheticals, minor typos, and conceptual phrasing', () => {
  assert.equal(gradeWrittenAnswer('Buenos dias', 'Buenos días', true).correct, true);
  assert.equal(gradeWrittenAnswer('Mitocondria', 'Mitochondria (powerhouse)', true).correct, true);
  assert.equal(gradeWrittenAnswer('Mitocondria', 'Mitochondria', true).typoForgiven, true);
  assert.equal(gradeWrittenAnswer('Chloroplast', 'Mitochondria', true).correct, false);

  // User's real-world pretexting example (missing article + plural inflection)
  const pretextExpected = 'Using a fabricated scenario or identity to elicit sensitive information.';
  assert.equal(
    gradeWrittenAnswer('using fabricated scenarios or identity to elicit sensitive information', pretextExpected, true)
      .correct,
    true
  );
  // Conceptual paraphrase with synonyms & abbreviations
  assert.equal(
    gradeWrittenAnswer('fabricating fake story or persona to obtain sensitive info', pretextExpected, true).correct,
    true
  );
  // Guards: must reject opposite polarity, wrong numbers, short acronyms, and unrelated answers
  assert.equal(
    gradeWrittenAnswer('not using a fabricated scenario or identity to elicit sensitive information', pretextExpected, true)
      .correct,
    false
  );
  assert.equal(
    gradeWrittenAnswer('blocking malicious network traffic at the firewall', pretextExpected, true).correct,
    false
  );
  assert.equal(gradeWrittenAnswer('UDP', 'TCP', true).correct, false);
  assert.equal(gradeWrittenAnswer('HTTP 403 error', 'HTTP 404 error', true).correct, false);
});

test('Bulk parser and local Smart Notes generator extract cards', () => {
  const bulk = parseBulkCards('Atom\tSmallest unit of matter\r\nIon\tCharged atom', '\t', '\n');
  assert.equal(bulk.length, 2);
  assert.equal(bulk[0].term, 'Atom');

  // RFC 4180 CSV with header, quoted commas, and hints
  const csvRes = parseImportContent(
    'Term,Definition,Hint\r\n"Osmosis, Net","Movement of water across a membrane","Passive"\r\n"ATP","Cellular energy"',
    'auto',
    '\n',
    'biology.csv'
  );
  assert.equal(csvRes.detectedFormat, 'CSV');
  assert.equal(csvRes.cards.length, 2);
  assert.equal(csvRes.cards[0].term, 'Osmosis, Net');
  assert.equal(csvRes.cards[0].hint, 'Passive');

  // JSON export import
  const jsonRes = parseImportContent(
    JSON.stringify({
      title: 'Spanish Verbs',
      cards: [{ term: 'Hablar', definition: 'To speak' }],
    }),
    'auto',
    '\n',
    'spanish.json'
  );
  assert.equal(jsonRes.detectedFormat, 'JSON');
  assert.equal(jsonRes.title, 'Spanish Verbs');
  assert.equal(jsonRes.cards.length, 1);

  // Blank-line separated cards with CRLF and colon without leading space
  const colonRes = parseImportContent('DNS: Resolves domain names\r\n\r\nTLS: Encrypts transport traffic', ': ', '\n\n');
  assert.equal(colonRes.cards.length, 2);

  const guide = generateGuideLocally(
    '# Cell Notes\nNucleus: Houses genetic DNA.\nATP provides {{cellular energy}}.\nQ: What makes proteins?\nA: Ribosomes'
  );
  assert.equal(guide.title, 'Cell Notes');
  assert.equal(guide.cards.length, 3);
});

test('REST API endpoints CRUD, review, and smart notes work end-to-end', async () => {
  const db = getDb(':memory:');
  const tmpUploads = path.join(os.tmpdir(), `folio-test-${Date.now()}`);
  const app = createApp(db, tmpUploads);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const health = await fetch(`${base}/api/health`).then((r) => r.json() as Promise<{ status: string; sets: number }>);
    assert.equal(health.status, 'ok');
    assert.ok(health.sets >= 4);

    // Create a new study set
    const created = await fetch(`${base}/api/sets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'HTTP Status Codes',
        cards: [
          { term: '200 OK', definition: 'Standard success response' },
          { term: '404 Not Found', definition: 'Resource does not exist' },
        ],
      }),
    }).then((r) => r.json() as Promise<{ id: string }>);
    assert.ok(created.id);

    const fetched = await fetch(`${base}/api/sets/${created.id}`).then(
      (r) => r.json() as Promise<{ title: string; cards: Array<{ id: string }> }>
    );
    assert.equal(fetched.title, 'HTTP Status Codes');
    assert.equal(fetched.cards.length, 2);

    // Review a card
    const reviewRes = await fetch(`${base}/api/progress/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardId: fetched.cards[0].id, setId: created.id, quality: 3 }),
    });
    assert.equal(reviewRes.status, 200);

    // Generate smart guide + linked set
    const guideRes = await fetch(`${base}/api/guides/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Networking 101',
        text: 'TCP: Reliable connection-oriented transport protocol\nUDP: Fast connectionless datagram protocol',
        createSet: true,
      }),
    }).then((r) => r.json() as Promise<{ linkedSetId: string; cards: unknown[] }>);
    assert.ok(guideRes.linkedSetId);
    assert.equal(guideRes.cards.length, 2);

    // Quick-add card
    const quickRes = await fetch(`${base}/api/sets/${created.id}/cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ term: '500 Internal Server Error', definition: 'Unhandled server error' }),
    });
    assert.equal(quickRes.status, 201);

    // Global search across sets & cards
    const searchRes = await fetch(`${base}/api/search?q=Unhandled`).then(
      (r) => r.json() as Promise<{ sets: unknown[]; cards: Array<{ term: string }> }>
    );
    assert.equal(searchRes.cards.length, 1);
    assert.equal(searchRes.cards[0].term, '500 Internal Server Error');

    // Review wrong to populate weakCards on dashboard
    await fetch(`${base}/api/progress/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardId: fetched.cards[1].id, setId: created.id, quality: 0 }),
    });
    const dashRes = await fetch(`${base}/api/dashboard`).then(
      (r) => r.json() as Promise<{ weakCards: Array<{ id: string }> }>
    );
    assert.ok(dashRes.weakCards.some((c) => c.id === fetched.cards[1].id));

    // Full backup export & restore
    const backup = await fetch(`${base}/api/backup`).then((r) => r.json() as Promise<{ sets: unknown[] }>);
    assert.ok(backup.sets.length >= 1);
    const restoreRes = await fetch(`${base}/api/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(backup),
    }).then((r) => r.json() as Promise<{ restoredSets: number }>);
    assert.ok(restoreRes.restoredSets >= 1);

    // Search wildcard escaping (% should not match arbitrary cards)
    const wildcardSearch = await fetch(`${base}/api/search?q=%25`).then(
      (r) => r.json() as Promise<{ sets: unknown[]; cards: unknown[] }>
    );
    assert.equal(wildcardSearch.cards.length, 0);

    // Folder create, update, membership, and delete
    const createdFolder = await fetch(`${base}/api/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Networking', description: 'Protocols', color: '#2563EB' }),
    }).then((r) => r.json() as Promise<{ id: string }>);
    assert.ok(createdFolder.id);

    const updateFolderRes = await fetch(`${base}/api/folders/${createdFolder.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Web Protocols', description: 'HTTP & TLS', color: '#1F8A5B' }),
    });
    assert.equal(updateFolderRes.status, 200);

    const addFolderSet = await fetch(`${base}/api/folders/${createdFolder.id}/sets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ setId: created.id, action: 'add' }),
    });
    assert.equal(addFolderSet.status, 200);

    const setsWithFolders = await fetch(`${base}/api/sets`).then(
      (r) => r.json() as Promise<Array<{ id: string; folderIds?: string[] }>>
    );
    const httpSet = setsWithFolders.find((s) => s.id === created.id);
    assert.ok(httpSet?.folderIds?.includes(createdFolder.id));

    // Invalid settings URL returns 400 JSON
    const badSettingsRes = await fetch(`${base}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ai_api_url: 'file:///etc/passwd' }),
    });
    assert.equal(badSettingsRes.status, 400);

    // Non-existent card review returns 404 JSON instead of 500
    const badReviewRes = await fetch(`${base}/api/progress/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardId: 'nonexistent', setId: created.id, quality: 2 }),
    });
    assert.equal(badReviewRes.status, 404);
  } finally {
    server.close();
  }
});

test('Private set access isolation and SVG upload sanitization', async () => {
  const db = getDb(':memory:');
  const tmpUploads = path.join(os.tmpdir(), `folio-sec-${Date.now()}`);
  const app = createApp(db, tmpUploads);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // Register user A and create a private set
    const regA = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice_sec', password: 'password123' }),
    });
    assert.equal(regA.status, 200);
    const cookieA = regA.headers.get('set-cookie')?.split(';')[0] || '';

    const privSet = await fetch(`${base}/api/sets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        title: 'Alice Private Deck',
        isPublic: false,
        cards: [{ term: 'Secret', definition: 'Hidden value' }],
      }),
    }).then((r) => r.json() as Promise<{ id: string }>);

    // Register user B
    const regB = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'bob_sec', password: 'password123' }),
    });
    assert.equal(regB.status, 200);
    const cookieB = regB.headers.get('set-cookie')?.split(';')[0] || '';

    // User B must NOT be able to duplicate, export, or inspect leaderboard of Alice's private set
    const dupRes = await fetch(`${base}/api/sets/${privSet.id}/duplicate`, {
      method: 'POST',
      headers: { Cookie: cookieB },
    });
    assert.equal(dupRes.status, 404);

    const expRes = await fetch(`${base}/api/sets/${privSet.id}/export?format=json`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(expRes.status, 404);

    const lbRes = await fetch(`${base}/api/sets/${privSet.id}/leaderboard`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(lbRes.status, 404);

    // SVG upload strips scripts and returns CSP header when served
    const fd = new FormData();
    const evilSvg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><circle cx="10" cy="10" r="5"/></svg>';
    fd.append('file', new Blob([evilSvg], { type: 'image/svg+xml' }), 'diagram.svg');
    const uploadRes = await fetch(`${base}/api/upload`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: fd,
    });
    assert.equal(uploadRes.status, 200);
    const uploaded = (await uploadRes.json()) as { url: string };
    const served = await fetch(`${base}${uploaded.url}`);
    assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(served.headers.get('content-security-policy')?.includes("default-src 'none'"));
    const servedText = await served.text();
    assert.ok(!servedText.includes('<script'));
    assert.ok(!servedText.includes('onload='));

    // Unsupported upload returns JSON 400 (not HTML 500)
    const badFd = new FormData();
    badFd.append('file', new Blob(['hello'], { type: 'text/html' }), 'payload.html');
    const badUpload = await fetch(`${base}/api/upload`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: badFd,
    });
    assert.equal(badUpload.status, 400);
    const badJson = (await badUpload.json()) as { error: string };
    assert.equal(badJson.error, 'Unsupported media file type');
  } finally {
    server.close();
  }
});
