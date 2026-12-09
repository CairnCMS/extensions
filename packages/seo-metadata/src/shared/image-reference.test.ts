import { describe, expect, it } from 'vitest';
import { parseImageReference, storedReferenceFor } from './image-reference';

const ID = '3f2a8c1e-4b6d-4e2f-9a1b-7c8d9e0f1a2b';

describe('parseImageReference', () => {
	it.each([null, undefined, ''])('treats %j as no image', (value) => {
		expect(parseImageReference(value)).toEqual({ kind: 'empty' });
	});

	it.each([
		[`${ID}.jpg`, 'filename_disk'],
		[`${ID}-k3j4h5g6f7.webp`, 'a replaced file'],
		[ID, 'a bare ID'],
		[ID.toUpperCase() + '.PNG', 'upper case'],
	])('takes the file ID from %s (%s)', (value) => {
		expect(parseImageReference(value)).toEqual({ kind: 'file', id: value.slice(0, 36) });
	});

	it('uses only the leading ID of a value with a crafted suffix', () => {
		expect(parseImageReference(`${ID}/../../flows/trigger/${ID}?x=1`)).toEqual({ kind: 'file', id: ID });
	});

	it.each(['https://example.com/og.jpg', 'http://example.com/og.jpg'])('recognizes the web address %s', (value) => {
		expect(parseImageReference(value)).toEqual({ kind: 'external', url: value });
	});

	it.each([
		['../users/me', 'a traversal path'],
		['/flows/trigger/123', 'an absolute path'],
		['not-a-file', 'free text'],
		['3f2a8c1e-4b6d-4e2f-9a1b', 'a truncated ID'],
		[' ' + ID, 'leading whitespace'],
	])('rejects %s (%s)', (value) => {
		expect(parseImageReference(value)).toEqual({ kind: 'invalid' });
	});

	it.each([
		[{ id: ID }, 'an object with an id'],
		[{ id: ID, type: 'image/png' }, 'an object that would override fetched details'],
		[42, 'a number'],
		[[ID], 'an array'],
		[true, 'a boolean'],
	] as [unknown, string][])('rejects %j (%s)', (value) => {
		expect(parseImageReference(value)).toEqual({ kind: 'invalid' });
	});
});

describe('storedReferenceFor', () => {
	it('stores filename_disk when it starts with the file ID', () => {
		expect(storedReferenceFor({ id: ID, filename_disk: `${ID}.jpg` })).toBe(`${ID}.jpg`);
		expect(storedReferenceFor({ id: ID, filename_disk: `${ID}-a1b2c3d4e5.jpg` })).toBe(`${ID}-a1b2c3d4e5.jpg`);
	});

	it('falls back to the bare ID when filename_disk is missing or unrelated', () => {
		expect(storedReferenceFor({ id: ID })).toBe(ID);
		expect(storedReferenceFor({ id: ID, filename_disk: null })).toBe(ID);
		expect(storedReferenceFor({ id: ID, filename_disk: 'legacy-name.jpg' })).toBe(ID);
	});
});
