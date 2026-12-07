import { describe, expect, it } from 'vitest';
import { parseVoiceCommand } from './voiceInput';

describe('parseVoiceCommand', () => {
  it.each([
    ['喝了300毫升水', 300],
    ['喝水', 250],
    ['刚喝了一杯水', 250],
    ['记录我刚喝了三百毫升温水。', 300],
    ['喝了０.５升水', 500],
  ])('logs %s as %i ml', (text, ml) => {
    expect(parseVoiceCommand(text, 600)).toEqual({ kind: 'water', ml, rawText: text });
  });

  it.each([
    ['下午三点半开组会一个小时', '15:30', '开组会', 60, 'research'],
    ['晚上8点去跑步30分钟', '20:00', '去跑步', 30, 'exercise'],
    ['15:30 交论文', '15:30', '交论文', 30, 'research'],
    ['背半小时单词', '10:05', '背单词', 30, 'study'],
    ['上午九点一刻复习一小时二十分钟', '09:15', '复习', 80, 'study'],
    ['晚上差点忘了写报告', '10:05', '晚上差点忘了写报告', 30, 'custom'],
    ['十五点三十分散步一个半小时', '15:30', '散步', 90, 'exercise'],
    ['下午三点喝水', '15:00', '喝水', 30, 'custom'],
    ['喝茶', '10:05', '喝茶', 30, 'custom'],
    ['取快递', '10:05', '取快递', 30, 'custom'],
  ])('parses %s', (text, startTime, title, durationMinutes, category) => {
    expect(parseVoiceCommand(text, 600)).toEqual({
      kind: 'task', title, startTime, durationMinutes, category, rawText: text,
    });
  });

  it('resolves relative dates without writing into today', () => {
    expect(parseVoiceCommand('明天15:30 交论文', 600)).toMatchObject({
      kind: 'task', dayOffset: 1, title: '交论文', startTime: '15:30',
    });
    expect(parseVoiceCommand('明天', 600)).toMatchObject({
      kind: 'task', dayOffset: 1, title: '新事项', startTime: '09:00',
    });
  });

  it('keeps a usable title when the utterance has only a clock time', () => {
    expect(parseVoiceCommand('15:30', 600)).toMatchObject({
      title: '15:30', startTime: '15:30', durationMinutes: 30, category: 'custom',
    });
  });
});
