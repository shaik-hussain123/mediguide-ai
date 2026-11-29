import { describe, it, expect, vi } from 'vitest';

describe('Medicine catalog loading', () => {
  it('drops repeated catalog rows while keeping distinct medicines', async () => {
    vi.resetModules();
    const db = await import('../../js/data/medicineDB.js');
    const originalCount = db.getAll().length;
    const firstPack = {
      id: 9001, name: 'Catalog medicine', generic: 'Active ingredient', mg: 20,
      form: 'Tablet', mfg: 'Generic Manufacturer', dose: 'As directed', category: 'Test',
    };
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        firstPack,
        { ...firstPack, id: 9002 },
        { ...firstPack, id: 9003, name: 'Different catalog medicine' },
      ],
    });

    await expect(db.loadExtra('/catalog.json')).resolves.toBe(2);
    expect(db.getAll()).toHaveLength(originalCount + 2);
    expect(db.getAll().filter((medicine) => medicine.name === 'Catalog medicine')).toHaveLength(1);
  });
});
