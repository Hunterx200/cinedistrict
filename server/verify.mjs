import assert from 'node:assert/strict';

const BASE = process.env.TEST_BASE_URL || 'http://localhost:4000';

async function req(path, options = {}, token = null) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, headers: res.headers, data };
}

async function run() {
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(health.headers.get('ratelimit-limit'));

  const catalog = await req('/api/catalog/live');
  assert.equal(catalog.status, 200);
  assert.ok(catalog.data.movies.length >= 25);

  const testEmail = `autotest_${Date.now()}@gmail.com`;
  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Auto Tester', email: testEmail, password: 'password123' }),
  });
  assert.equal(reg.status, 201);
  const token = reg.data.token;

  const otpSend = await req('/api/auth/otp/send', {
    method: 'POST',
    body: JSON.stringify({ channel: 'email', identifier: testEmail }),
  });
  assert.equal(otpSend.status, 200);

  const theatres = await req('/api/theatres?city=Kolkata');
  assert.equal(theatres.status, 200);
  assert.ok(theatres.data.theatres.length >= 2);

  const showKey = `test-${Date.now()}|th-kol-1|s1|Fri, 18 Dec`;
  const lockA = await req(`/api/shows/${encodeURIComponent(showKey)}/lock`, {
    method: 'POST',
    body: JSON.stringify({ seats: ['E5'], holderId: 'holder-A' }),
  });
  assert.equal(lockA.status, 200);
  const lockB = await req(`/api/shows/${encodeURIComponent(showKey)}/lock`, {
    method: 'POST',
    body: JSON.stringify({ seats: ['E5'], holderId: 'holder-B' }),
  });
  assert.equal(lockB.status, 409);

  const unauthBooking = await req('/api/bookings', {
    method: 'POST',
    body: JSON.stringify({
      movieId: `test-${Date.now()}`,
      theatreId: 'th-kol-1',
      showtimeId: 's1',
      dateLabel: 'Fri, 18 Dec',
      seats: ['E5'],
    }),
  });
  assert.equal(unauthBooking.status, 401);

  const booking = await req(
    '/api/bookings',
    {
      method: 'POST',
      body: JSON.stringify({
        movieId: `test-${Date.now()}`,
        movieTitle: 'Auto Test Movie',
        movieLanguage: 'Hindi',
        movieCertification: 'UA',
        theatreId: 'th-kol-1',
        theatreName: 'INOX South City',
        theatreCity: 'Kolkata',
        showtimeId: 's1',
        showTime: '07:00 PM',
        showFormat: '2D',
        priceMultiplier: 1,
        dateLabel: 'Fri, 18 Dec',
        seats: ['E5'],
        holderId: 'holder-A',
      }),
    },
    token
  );
  assert.equal(booking.status, 201);

  const qr = await req(`/api/tickets/verify/${booking.data.booking.bookingId}`);
  assert.equal(qr.data.valid, true);

  const cancel = await req(`/api/bookings/${booking.data.booking.bookingId}`, { method: 'DELETE' }, token);
  assert.equal(cancel.status, 200);

  const revPost = await req(
    '/api/reviews/hin-0',
    { method: 'POST', body: JSON.stringify({ rating: 9, comment: 'Test delete review' }) },
    token
  );
  assert.equal(revPost.status, 201);
  const revDel = await req(`/api/reviews/hin-0/${revPost.data.review.id}`, { method: 'DELETE' }, token);
  assert.equal(revDel.status, 200);

  const prof = await req(
    '/api/auth/profile',
    { method: 'PATCH', body: JSON.stringify({ name: 'Updated Tester', preferredCity: 'Mumbai', preferredLanguage: 'Hindi' }) },
    token
  );
  assert.equal(prof.status, 200);
  assert.equal(prof.data.user.preferredCity, 'Mumbai');

  const intr = await req('/api/movies/hin-0/interest', { method: 'POST', body: JSON.stringify({}) }, token);
  assert.equal(intr.status, 200);
  assert.equal(typeof intr.data.count, 'number');

  console.log('ALL_TESTS_PASSED');
}

run().catch((err) => {
  console.error('TEST_FAILED:', err);
  process.exit(1);
});
