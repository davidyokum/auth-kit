import { describe, expect, it } from 'vitest';
import {
  INVITE_MANY_MAX_CHARS,
  parseInviteEntries,
  parseInviteList,
  predictNameFromEmail,
  splitFullName,
  titleCaseNamePart,
} from '../../src/admin/invite-list.js';

describe('parseInviteList ("Add several at once", ADR 0029)', () => {
  it('reads commas, semicolons, new lines, spaces, and Name <address>', () => {
    expect(parseInviteList('Ada <ada@x.org>, grace@x.org;\n\nkat@x.org  dot@x.org').addresses).toEqual(['ada@x.org', 'grace@x.org', 'kat@x.org', 'dot@x.org']);
  });

  it('keeps a plain address that shares a line with a later Name <address>', () => {
    expect(parseInviteList('alice@x.org, Bob <bob@x.org>').addresses).toEqual(['alice@x.org', 'bob@x.org']);
    expect(parseInviteList('A <a@x.org>, c@x.org, D <d@x.org>').addresses).toEqual(['a@x.org', 'c@x.org', 'd@x.org']);
  });

  it('keeps a comma inside a quoted name', () => {
    expect(parseInviteList('"Lovelace, Ada" <ada@x.org>, "Hopper, Grace" <grace@x.org>')).toEqual({ addresses: ['ada@x.org', 'grace@x.org'], unreadable: [], tooLong: false });
  });

  it('refuses what it would have to guess at', () => {
    // A name that is a different address; two addresses in one bracketed entry; text after the bracket; an empty bracket.
    for (const entry of ['boss@x.org <someone@y.example>', 'a@x.org <b@x.org> c@x.org <d@x.org>', 'Ada <ada@x.org> extra', 'Ada <>']) {
      expect(parseInviteList(entry).unreadable).toEqual([entry]);
    }
    // A name that is the same address is fine.
    expect(parseInviteList('ada@x.org <Ada@x.org>').addresses).toEqual(['Ada@x.org']);
  });

  it('refuses a paste over the cap without reading it, and reads a long one in linear time', () => {
    expect(parseInviteList('a'.repeat(INVITE_MANY_MAX_CHARS + 1))).toEqual({ addresses: [], unreadable: [], tooLong: true });
    const started = performance.now();
    parseInviteList(`${'x'.repeat(INVITE_MANY_MAX_CHARS - 20)} <a@x.org>`);
    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe('predictNameFromEmail & parseInviteEntries', () => {
  it('title-cases hyphenated, apostrophe, and Mc- name parts', () => {
    expect(titleCaseNamePart('smith-jones')).toBe('Smith-Jones');
    expect(titleCaseNamePart("o'connor")).toBe("O'Connor");
    expect(titleCaseNamePart("d'angelo")).toBe("D'Angelo");
    expect(titleCaseNamePart('mcdonald')).toBe('McDonald');
    expect(titleCaseNamePart('mcbride')).toBe('McBride');
    expect(titleCaseNamePart('mc')).toBe('Mc');
  });

  it('splits full names including "Last, First"', () => {
    expect(splitFullName('Ada Lovelace')).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
    expect(splitFullName('"Lovelace, Ada"'.replace(/"/g, ''))).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
    expect(splitFullName('Ada')).toEqual({ firstName: 'Ada', lastName: '' });
  });

  it('predicts first and last names from dot, underscore, hyphen, and camelCase local parts', () => {
    expect(predictNameFromEmail('ada.lovelace@example.org')).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
      fullName: 'Ada Lovelace',
      source: 'predicted',
    });
    expect(predictNameFromEmail('grace_hopper@example.org')).toEqual({
      firstName: 'Grace',
      lastName: 'Hopper',
      fullName: 'Grace Hopper',
      source: 'predicted',
    });
    expect(predictNameFromEmail('katherine-johnson@example.org')).toEqual({
      firstName: 'Katherine',
      lastName: 'Johnson',
      fullName: 'Katherine Johnson',
      source: 'predicted',
    });
    expect(predictNameFromEmail('mary.smith-jones@example.org')).toEqual({
      firstName: 'Mary',
      lastName: 'Smith-Jones',
      fullName: 'Mary Smith-Jones',
      source: 'predicted',
    });
    expect(predictNameFromEmail("pat.o'connor@example.org")).toEqual({
      firstName: 'Pat',
      lastName: "O'Connor",
      fullName: "Pat O'Connor",
      source: 'predicted',
    });
    expect(predictNameFromEmail('alex.mcbride@example.org')).toEqual({
      firstName: 'Alex',
      lastName: 'McBride',
      fullName: 'Alex McBride',
      source: 'predicted',
    });
    expect(predictNameFromEmail('jane.m.doe@example.org')).toEqual({
      firstName: 'Jane',
      lastName: 'Doe',
      fullName: 'Jane Doe',
      source: 'predicted',
    });
    expect(predictNameFromEmail('ada.lovelace2+team@example.org')).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
      fullName: 'Ada Lovelace',
      source: 'predicted',
    });
    expect(predictNameFromEmail('AdaLovelace@example.org')).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
      fullName: 'Ada Lovelace',
      source: 'predicted',
    });
  });

  it('prefers explicit names from Name <address> over email-string guessing', () => {
    expect(predictNameFromEmail('al123@example.org', 'Ada Lovelace')).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
      fullName: 'Ada Lovelace',
      source: 'explicit',
    });
    expect(predictNameFromEmail('ada@example.org', 'Lovelace, Ada')).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
      fullName: 'Ada Lovelace',
      source: 'explicit',
    });
  });

  it('returns source "none" for generic role mailboxes and unseparated single tokens', () => {
    for (const email of ['info@example.org', 'admin@example.org', 'noreply@example.org', 'no-reply@example.org', 'jsmith@example.org', 'ada@example.org']) {
      expect(predictNameFromEmail(email)).toEqual({ firstName: '', lastName: '', fullName: '', source: 'none' });
    }
  });

  it('parses and deduplicates entries in first-seen order with predictions', () => {
    const parsed = parseInviteEntries('"Lovelace, Ada" <Ada@Example.org>, grace.hopper@example.org; ada@example.org, info@example.org');
    expect(parsed.tooLong).toBe(false);
    expect(parsed.unreadable).toEqual([]);
    expect(parsed.entries.map((e) => [e.email, e.predicted.firstName, e.predicted.lastName, e.predicted.source])).toEqual([
      ['ada@example.org', 'Ada', 'Lovelace', 'explicit'],
      ['grace.hopper@example.org', 'Grace', 'Hopper', 'predicted'],
      ['info@example.org', '', '', 'none'],
    ]);
  });
});
