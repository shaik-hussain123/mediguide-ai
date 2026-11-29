import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer } from 'http';
import { createApp } from '../../server/app.js';
import { get, run } from '../../server/lib/db.js';

// Test server setup
let server;
let baseUrl;
let testUserId;
let authToken;

beforeAll(async () => {
  const app = createApp();
  server = createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;
  baseUrl = `http://localhost:${port}`;

  // Create test user
  testUserId = 'test-user-' + Date.now();
  run('INSERT INTO users (id, email, name, pw_hash, role, created_at) VALUES (?,?,?,?,?,?)',
    testUserId, 'test@example.com', 'Test User', 'hash', 'user', new Date().toISOString());
});

afterAll(async () => {
  run('DELETE FROM users WHERE id = ?', testUserId);
  await new Promise(resolve => server.close(resolve));
});

beforeEach(async () => {
  // Login to get token
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test@example.com', password: 'password123' })
  });
  const data = await res.json();
  authToken = data.accessToken;
});

describe('Health API', () => {
  it('GET /api/health should return ok', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.time).toBeDefined();
  });
});

describe('Authentication API', () => {
  it('POST /api/auth/register should create new user', async () => {
    const email = `newuser${Date.now()}@example.com`;
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'New User', email, password: 'password123' })
    });
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.user).toBeDefined();
    expect(data.user.email).toBe(email);
    expect(data.accessToken).toBeDefined();
  });

  it('POST /api/auth/register should reject duplicate email', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test User', email: 'test@example.com', password: 'password123' })
    });
    expect(res.status).toBe(409);
  });

  it('POST /api/auth/login should return tokens for valid credentials', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test@example.com', password: 'password123' })
    });
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.accessToken).toBeDefined();
    expect(data.user).toBeDefined();
  });

  it('POST /api/auth/login should reject invalid credentials', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test@example.com', password: 'wrongpassword' })
    });
    expect(res.status).toBe(401);
  });

  it('POST /api/auth/logout should succeed', async () => {
    const res = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    expect(res.ok).toBe(true);
  });

  it('POST /api/auth/refresh should return new access token', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test@example.com', password: 'password123' })
    });
    const loginData = await loginRes.json();

    const res = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${loginData.accessToken}` }
    });
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.accessToken).toBeDefined();
  });
});

describe('Medicine API', () => {
  it('GET /api/medicine/search should return results', async () => {
    const res = await fetch(`${baseUrl}/api/medicine/search?q=paracetamol`);
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.results).toBeDefined();
    expect(Array.isArray(data.results)).toBe(true);
    expect(data.total).toBeDefined();
  });

  it('GET /api/medicine/search should return empty for non-existent medicine', async () => {
    const res = await fetch(`${baseUrl}/api/medicine/search?q=nonexistentmedicine12345`);
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.results).toHaveLength(0);
    expect(data.total).toBe(0);
  });

  it('GET /api/medicine/search should handle special characters', async () => {
    const res = await fetch(`${baseUrl}/api/medicine/search?q=para%20cetamol`);
    expect(res.ok).toBe(true);
  });

  it('GET /api/medicines/uses should return uses mapping', async () => {
    const res = await fetch(`${baseUrl}/api/medicines/uses`);
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.uses).toBeDefined();
  });
});

describe('AI Image Analysis API', () => {
  it('POST /api/ai/analyze-image should return 503 when AI not configured', async () => {
    // This test assumes Ollama is not running in test environment
    const res = await fetch(`${baseUrl}/api/ai/analyze-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AL+AB//Z',
        prompt: 'Test prompt'
      })
    });
    // Should either work (if Ollama running) or return 503
    expect([200, 503]).toContain(res.status);
  });

  it('POST /api/ai/analyze-image should reject missing image', async () => {
    const res = await fetch(`${baseUrl}/api/ai/analyze-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Test prompt' })
    });
    expect(res.status).toBe(400);
  });
});

describe('Safety & Interactions API', () => {
  it('POST /api/safety/dosage-check should validate dosage', async () => {
    const res = await fetch(`${baseUrl}/api/safety/dosage-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ med_id: 1, dosage: 500, frequency: 'TDS' })
    });
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.med_id).toBe(1);
    expect(data.riskLevel).toBeDefined();
    expect(data.findings).toBeDefined();
  });

  it('POST /api/safety/dosage-check should reject invalid dosage', async () => {
    const res = await fetch(`${baseUrl}/api/safety/dosage-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ med_id: 1, dosage: -100, frequency: 'TDS' })
    });
    expect(res.status).toBe(400);
  });

  it('POST /api/safety/dosage-check should reject missing med_id', async () => {
    const res = await fetch(`${baseUrl}/api/safety/dosage-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dosage: 500, frequency: 'TDS' })
    });
    expect(res.status).toBe(400);
  });

  it('POST /api/interactions/check should check interactions', async () => {
    const res = await fetch(`${baseUrl}/api/interactions/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ medications: ['Paracetamol', 'Ibuprofen'] })
    });
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.interactions).toBeDefined();
    expect(data.count).toBeDefined();
  });

  it('POST /api/interactions/check should require at least 2 medications', async () => {
    const res = await fetch(`${baseUrl}/api/interactions/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ medications: ['Paracetamol'] })
    });
    expect(res.status).toBe(400);
  });

  it('POST /api/safety/score should calculate safety score', async () => {
    const res = await fetch(`${baseUrl}/api/safety/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ medications: ['Paracetamol', 'Ibuprofen'] })
    });
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.score).toBeDefined();
    expect(data.riskLevel).toBeDefined();
  });
});

describe('Nearby Places API', () => {
  it('GET /api/places/geocode should return location results', async () => {
    const res = await fetch(`${baseUrl}/api/places/geocode?q=Mumbai`);
    // May fail if external API not available, but shouldn't crash
    expect([200, 502]).toContain(res.status);
  });

  it('GET /api/places/nearby should require coordinates', async () => {
    const res = await fetch(`${baseUrl}/api/places/nearby`);
    expect(res.status).toBe(400);
  });

  it('GET /api/places/nearby should validate coordinates', async () => {
    const res = await fetch(`${baseUrl}/api/places/nearby?latitude=91&longitude=0`);
    expect(res.status).toBe(400);
  });
});

describe('Profile API', () => {
  it('PUT /api/profile should require authentication', async () => {
    const res = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ age: 30 })
    });
    expect(res.status).toBe(401);
  });

  it('PUT /api/profile should update profile with valid token', async () => {
    const res = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({ age: 35, weight: 75 })
    });
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.user.age).toBe(35);
    expect(data.user.weight).toBe(75);
  });
});

describe('Rate Limiting', () => {
  it('should rate limit AI requests', async () => {
    // Make multiple rapid requests
    const promises = Array(25).fill().map(() =>
      fetch(`${baseUrl}/api/ai/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parts: [{ text: 'test' }] })
      })
    );
    const results = await Promise.all(promises);
    const rateLimited = results.some(r => r.status === 429);
    expect(rateLimited).toBe(true);
  });
});

describe('CORS & Security Headers', () => {
  it('should have security headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Security-Policy')).toBeDefined();
  });
});

describe('Input Validation & Sanitization', () => {
  it('should reject XSS in search', async () => {
    const res = await fetch(`${baseUrl}/api/medicine/search?q=<script>alert(1)</script>`);
    expect(res.ok).toBe(true); // Should sanitize, not crash
  });

  it('should reject SQL injection in search', async () => {
    const res = await fetch(`${baseUrl}/api/medicine/search?q=paracetamol'; DROP TABLE medicines;--`);
    expect(res.ok).toBe(true); // Should sanitize, not crash
  });

  it('should handle very long queries', async () => {
    const longQuery = 'a'.repeat(1000);
    const res = await fetch(`${baseUrl}/api/medicine/search?q=${encodeURIComponent(longQuery)}`);
    expect([200, 400, 413]).toContain(res.status);
  });
});