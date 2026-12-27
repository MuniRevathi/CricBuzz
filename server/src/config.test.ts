import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const LONG_SECRET = 'a-secret-that-is-comfortably-longer-than-32-chars';

const validEnv = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  JWT_SECRET: LONG_SECRET,
};

describe('loadConfig', () => {
  it('reads required values and defaults the port to 4000', () => {
    // arrange & act
    const config = loadConfig(validEnv);

    // assert
    expect(config).toEqual({
      port: 4000,
      databaseUrl: 'postgres://u:p@localhost:5432/db',
      jwtSecret: LONG_SECRET,
      matchOvers: 5,
      ballIntervalMs: 2500,
      llm: { provider: 'gemini' },
    });
  });

  it('reads the match length and ball interval when set', () => {
    // arrange & act
    const config = loadConfig({ ...validEnv, MATCH_OVERS: '8', BALL_INTERVAL_MS: '1000' });

    // assert
    expect(config).toMatchObject({ matchOvers: 8, ballIntervalMs: 1000 });
  });

  it('rejects a ball interval above 3000 ms, because the brief needs a ball every 3 seconds', () => {
    // arrange & act & assert
    expect(() => loadConfig({ ...validEnv, BALL_INTERVAL_MS: '3001' })).toThrow(/BALL_INTERVAL_MS/);
  });

  it.each(['0', '21', 'abc'])('rejects MATCH_OVERS=%s', (value) => {
    // arrange & act & assert
    expect(() => loadConfig({ ...validEnv, MATCH_OVERS: value })).toThrow(/MATCH_OVERS/);
  });

  it('uses PORT when set, as Railway does', () => {
    // arrange & act & assert
    expect(loadConfig({ ...validEnv, PORT: '8080' }).port).toBe(8080);
  });

  it('includes admin credentials only when both are provided', () => {
    // arrange & act
    const config = loadConfig({
      ...validEnv,
      ADMIN_EMAIL: 'admin@example.com',
      ADMIN_PASSWORD: 'a-strong-password',
    });

    // assert
    expect(config.admin).toEqual({ email: 'admin@example.com', password: 'a-strong-password' });
  });

  it('treats blank optional values as not set', () => {
    // arrange & act
    const config = loadConfig({ ...validEnv, ADMIN_EMAIL: '', ADMIN_PASSWORD: '', PORT: '' });

    // assert
    expect(config.admin).toBeUndefined();
    expect(config.port).toBe(4000);
  });

  it('fails when DATABASE_URL is missing and names the variable', () => {
    // arrange & act & assert
    expect(() => loadConfig({ JWT_SECRET: LONG_SECRET })).toThrow(/DATABASE_URL/);
  });

  it('fails when JWT_SECRET is too short and never prints its value', () => {
    // arrange
    const act = () => loadConfig({ ...validEnv, JWT_SECRET: 'short-secret' });

    // act & assert
    expect(act).toThrow(/JWT_SECRET/);
    expect(act).not.toThrow(/short-secret/);
  });

  it('fails when only one admin credential is set', () => {
    // arrange & act & assert
    expect(() => loadConfig({ ...validEnv, ADMIN_EMAIL: 'admin@example.com' })).toThrow(
      /ADMIN_EMAIL and ADMIN_PASSWORD/,
    );
  });

  it('fails on a port that is not a number', () => {
    // arrange & act & assert
    expect(() => loadConfig({ ...validEnv, PORT: 'abc' })).toThrow(/PORT/);
  });
});
