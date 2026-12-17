import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('medicine package OCR gate', () => {
  beforeEach(() => {
    vi.resetModules();
    globalThis.fetch = vi.fn(async (_url, options) => {
      const body = JSON.parse(options.body);
      const prompt = body.messages?.[0]?.content || body.prompt || '';
      const content = /medicineName/.test(prompt) ? '{"medicineName":"Dolo 650","dosage":"650 mg","confidence":99}'
        : /literal OCR transcription/i.test(prompt) ? 'Dolo 650 mg · Paracetamol' : 'Prescription image';
      return { ok: true, status: 200, json: async () => body.messages
        ? { message: { content } } : { response: content } };
    });
  });

  it('always obtains independent OCR even when AI confidence is high', async () => {
    const { analyzeImage } = await import('../../js/services/ollama.js');
    const image = new File([new Uint8Array([1, 2, 3])], 'medicine.jpg', { type: 'image/jpeg' });
    const result = await analyzeImage(image, 'Return medicineName and confidence as JSON.');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    expect(result.ocrText).toBe('Dolo 650 mg · Paracetamol');
    expect(console.log).toHaveBeenCalledWith('[Scanner] AI response received:', true);
    expect(console.log).toHaveBeenCalledWith('[Scanner] OCR transcription received:', true);
    expect(JSON.stringify(console.log.mock.calls)).not.toContain('Dolo 650');
  });

  it('uses OCR instructions that support both the shared prescription and package scan flow', async () => {
    const { analyzeImage } = await import('../../js/services/ollama.js');
    const image = new File([new Uint8Array([1, 2, 3])], 'medicine.jpg', { type: 'image/jpeg' });
    await analyzeImage(image, '{"documentType":"prescription","medicineName":"","medicines":[]}');

    const requestBody = JSON.parse(globalThis.fetch.mock.calls[1][1].body);
    const ocrPrompt = requestBody.messages[0].content;
    expect(ocrPrompt).toContain('literal OCR transcription');
    expect(ocrPrompt).toContain('medicine package or prescription');
    expect(ocrPrompt).toContain('do not expand abbreviations or guess');
  });

  it('reuses uploaded image bytes across separate scanner passes', async () => {
    const readImage = vi.spyOn(FileReader.prototype, 'readAsDataURL');
    const { analyzeImage, transcribePrescription } = await import('../../js/services/ollama.js');
    const image = new File([new Uint8Array([1, 2, 3])], 'prescription.jpg', { type: 'image/jpeg' });

    await analyzeImage(image, 'Classify this image.');
    await transcribePrescription(image);

    expect(readImage).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it('retries prescription OCR with a focused prompt when the first pass returns only unclear', async () => {
    vi.resetModules();
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ message: { content: '[unclear]' } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ message: { content: 'AMOXILIN 500MG\n1 CAP 6X A DAY' } }) });
    const { transcribePrescription } = await import('../../js/services/ollama.js');
    const image = new File([new Uint8Array([1, 2, 3])], 'prescription.jpg', { type: 'image/jpeg' });
    await expect(transcribePrescription(image)).resolves.toBe('AMOXILIN 500MG\n1 CAP 6X A DAY');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    expect(globalThis.fetch.mock.calls[0][1].body).not.toEqual(globalThis.fetch.mock.calls[1][1].body);
    expect(JSON.stringify(console.log.mock.calls)).not.toContain('AMOXILIN');
  });

  it('falls back to LLaVA when the configured vision model is not installed in local mode', async () => {
    vi.resetModules();
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce({ status: 404, ok: false, json: async () => ({ error: 'model not found' }) })
      .mockResolvedValueOnce({ status: 200, ok: true, json: async () => ({ response: '{"documentType":"prescription","medicines":[]}' }) });
    const { analyzeImage } = await import('../../js/services/ollama.js');
    const image = new File([new Uint8Array([1, 2, 3])], 'prescription.jpg', { type: 'image/jpeg' });
    const result = await analyzeImage(image, 'Classify this image.');
    expect(globalThis.fetch.mock.calls.map(([, options]) => JSON.parse(options.body).model)).toEqual(['qwen3-vl:4b', 'llava:latest']);
    expect(result.model).toBe('llava:latest');
  });
});

describe('scanner service readiness', () => {
  beforeEach(() => vi.resetModules());

  it('requires Ollama to answer and have a vision model installed', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ models: [{ name: 'qwen3-vl:4b' }] }),
    });
    const { checkAvailability } = await import('../../js/services/ollama.js');
    await expect(checkAvailability()).resolves.toEqual({ available: true, reason: '' });
  });

  it('reports the real endpoint failure instead of claiming AI is ready', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    const { checkAvailability } = await import('../../js/services/ollama.js');
    const status = await checkAvailability();
    expect(status.available).toBe(false);
    expect(status.reason).toMatch(/Ollama at .*could not be reached/);
  });
});
