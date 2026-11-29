import { describe, expect, it } from 'vitest';
import { resolveMongoSettings } from '../../server/lib/config.js';

describe('MongoDB environment resolution', () => {
  it('prefers explicit MongoDB URI over the URL alias and legacy Atlas URI', () => {
    expect(resolveMongoSettings({
      MONGODB_URI: 'mongodb://127.0.0.1:27017',
      MONGODB_URL: 'mongodb://other-host:27017/other',
      MONGO_URI: 'mongodb+srv://atlas.example/atlas',
      DATABASE_NAME: 'mediguide_db',
    })).toEqual({ mongodbUrl: 'mongodb://127.0.0.1:27017/mediguide_db', databaseName: 'mediguide_db' });
  });

  it('uses MONGODB_URL when the primary key is absent', () => {
    expect(resolveMongoSettings({ MONGODB_URL: 'mongodb://localhost:27017/mediguide_db' }).mongodbUrl)
      .toBe('mongodb://localhost:27017/mediguide_db');
  });

  it('uses legacy MONGO_URI only in production and otherwise defaults to local MongoDB', () => {
    const legacy = 'mongodb+srv://atlas.example/analytics';
    expect(resolveMongoSettings({ NODE_ENV: 'production', MONGO_URI: legacy }).mongodbUrl).toBe(legacy);
    expect(resolveMongoSettings({ MONGO_URI: legacy })).toMatchObject({
      mongodbUrl: 'mongodb://localhost:27017/mediguide_db', databaseName: 'mediguide_db',
    });
  });
});
