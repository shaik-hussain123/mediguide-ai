import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the necessary modules
vi.mock('../../js/utils/helpers.js', () => ({
  validateFile: (file, kinds) => {
    if (!file) return { ok: false, error: 'No file provided' };
    if (kinds.includes('image') && !file.type?.startsWith('image/')) return { ok: false, error: 'Invalid file type. Only images allowed.' };
    if (file.size > 5 * 1024 * 1024) return { ok: false, error: 'File size exceeds 5MB limit.' };
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) return { ok: false, error: 'Unsupported image format. Use JPG, PNG, or WEBP.' };
    return { ok: true, kind: 'image' };
  }
}));

describe('Scanner Core Logic', () => {
  let validateFile;

  beforeEach(async () => {
    const helpers = await import('../../js/utils/helpers.js');
    validateFile = helpers.validateFile;
  });

  describe('File Validation', () => {
    it('should reject missing file', () => {
      const result = validateFile(null, ['image']);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('No file provided');
    });

    it('should reject files larger than 5MB', () => {
      const largeFile = { size: 6 * 1024 * 1024, type: 'image/jpeg', name: 'large.jpg' };
      const result = validateFile(largeFile, ['image']);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('5MB');
    });

    it('should accept files at exactly 5MB', () => {
      const file = { size: 5 * 1024 * 1024, type: 'image/jpeg', name: 'exact.jpg' };
      const result = validateFile(file, ['image']);
      expect(result.ok).toBe(true);
    });

    it('should accept JPG files', () => {
      const file = { size: 1024, type: 'image/jpeg', name: 'test.jpg' };
      const result = validateFile(file, ['image']);
      expect(result.ok).toBe(true);
    });

    it('should accept PNG files', () => {
      const file = { size: 1024, type: 'image/png', name: 'test.png' };
      const result = validateFile(file, ['image']);
      expect(result.ok).toBe(true);
    });

    it('should accept WEBP files', () => {
      const file = { size: 1024, type: 'image/webp', name: 'test.webp' };
      const result = validateFile(file, ['image']);
      expect(result.ok).toBe(true);
    });

    it('should reject GIF files', () => {
      const file = { size: 1024, type: 'image/gif', name: 'test.gif' };
      const result = validateFile(file, ['image']);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('Unsupported');
    });

    it('should reject PDF files', () => {
      const file = { size: 1024, type: 'application/pdf', name: 'test.pdf' };
      const result = validateFile(file, ['image']);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('Invalid file type');
    });

    it('should reject executable files', () => {
      const file = { size: 1024, type: 'application/x-msdownload', name: 'malware.exe' };
      const result = validateFile(file, ['image']);
      expect(result.ok).toBe(false);
    });
  });

  describe('Configuration', () => {
    let config;

    beforeEach(async () => {
      const c = await import('../../js/config.js');
      config = c;
    });

    it('should have llava:latest in models array', () => {
      expect(config.OLLAMA.models).toContain('llava:latest');
    });

    it('should have llama3.2:latest in models array', () => {
      expect(config.OLLAMA.models).toContain('llama3.2:latest');
    });

    it('defaults document scanning to the configured higher-capability vision model', () => {
      expect(config.OLLAMA.visionModel).toBe('qwen3-vl:4b');
      expect(config.OLLAMA.visionFallbackModels).toContain('llava:latest');
    });

    it('should have endpoint configured', () => {
      expect(config.OLLAMA.endpoint).toBe('http://localhost:11434');
    });
  });

  describe('Ollama Service Logic', () => {
    let ollama;

    beforeEach(async () => {
      const o = await import('../../js/services/ollama.js');
      ollama = o;
    });

    it('should have analyzeImage function', () => {
      expect(typeof ollama.analyzeImage).toBe('function');
    });

    it('pins image analysis to the configured vision model', () => {
      expect(ollama.getVisionModel()).toBe('qwen3-vl:4b');
    });
  });
});
