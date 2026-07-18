import { describe, test, expect, beforeAll } from 'vitest';
import { MongoHelper } from '../../helpers/mongo.helper';
import { requireContainer } from '../../helpers';

/**
 * Example MongoDB state tests.
 *
 * Demonstrates asserting on application state stored in a database on the
 * device — the tests query the app's Mongo container directly via
 * `docker exec` + mongosh, so no driver or DB network access is needed.
 * The suite skips cleanly on devices without a Mongo container.
 */
describe.skipIf(requireContainer('mongo'))('Mongo Tests', () => {
  beforeAll(() => {
    // Verify Mongo is accessible
    const isConnected = MongoHelper.ping();
    if (!isConnected) {
      throw new Error('MongoDB is not accessible. Is the mongo container running?');
    }
  });

  describe('Basic Operations', () => {
    test('should connect to MongoDB', () => {
      const result = MongoHelper.ping();
      expect(result).toBe(true);
    });

    test('should list collections', () => {
      const collections = MongoHelper.getCollections();
      expect(Array.isArray(collections)).toBe(true);
      console.log(`Collections: ${collections.join(', ') || '(none)'}`);
    });
  });

  describe('Application State - Registered Endpoints', () => {
    test('should have registered endpoints', () => {
      const count = MongoHelper.count('endpoints');
      console.log(`Registered endpoints: ${count}`);
      expect(count).toBeGreaterThan(0);
    });

    test('should have well-formed endpoint documents', () => {
      const endpoints = MongoHelper.find('endpoints', {}, 5);

      endpoints.forEach((endpoint: any) => {
        // Verify endpoint has required fields
        expect(endpoint).toHaveProperty('_id');
        expect(endpoint).toHaveProperty('state');

        console.log(`Endpoint ${endpoint._id}: state=${endpoint.state}`);
        expect(['online', 'offline', 'unknown']).toContain(endpoint.state);
      });
    });

    test('should find a specific endpoint by state', () => {
      const online = MongoHelper.findOne('endpoints', { state: 'online' });

      if (online) {
        console.log(`Found online endpoint: ${online._id}`);
        expect(online.state).toBe('online');
      } else {
        console.log('Note: no online endpoints in current data');
      }
    });
  });
});
