import { describe, expect, it } from 'vitest';
import { LogParser } from '../helpers/log-parser.helper';

describe('LogParser.parseTimedLines', () => {
  it('keeps JSON lines with a numeric time, as { time, msg }', () => {
    const logs = [
      '{"level":30,"time":1700000000000,"msg":"started"}',
      'plain text line',
      '{"level":30,"msg":"no time"}',
      '{"time":"yesterday","msg":"string time"}',
      '{"time":1700000001000}',
      '',
    ].join('\n');

    expect(LogParser.parseTimedLines(logs)).toEqual([
      { time: 1700000000000, msg: 'started' },
      { time: 1700000001000, msg: '' },
    ]);
  });

  it('lets a test look only at recent lines', () => {
    const logs = ['{"time":1,"msg":"old heartbeat"}', '{"time":5,"msg":"new heartbeat"}'].join('\n');
    expect(LogParser.parseTimedLines(logs).filter(l => l.time > 3).map(l => l.msg)).toEqual(['new heartbeat']);
  });
});
