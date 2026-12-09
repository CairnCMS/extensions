// The API's own UUID shape, anchored at the start of the stored value
const FILE_ID_PREFIX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const EXTERNAL_URL = /^https?:\/\//i;

export type ImageReference =
	| { kind: 'empty' }
	| { kind: 'file'; id: string }
	| { kind: 'external'; url: string }
	| { kind: 'invalid' };

/**
 * Classifies a stored `og_image` value. Only the leading file ID of a `file` reference may ever be used
 * to build a request. The rest of the stored string is kept as is but never read.
 */
export function parseImageReference(value: unknown): ImageReference {
	if (value === null || value === undefined || value === '') return { kind: 'empty' };
	if (typeof value !== 'string') return { kind: 'invalid' };

	const match = FILE_ID_PREFIX.exec(value);
	if (match) return { kind: 'file', id: match[0] };

	if (EXTERNAL_URL.test(value)) return { kind: 'external', url: value };

	return { kind: 'invalid' };
}

/**
 * The value to store for a selected file: its `filename_disk` when that starts with the file ID,
 * otherwise the bare ID. Both are references the assets route and `parseImageReference` accept.
 */
export function storedReferenceFor(file: { id: string; filename_disk?: unknown }): string {
	const disk = file.filename_disk;
	return typeof disk === 'string' && disk.startsWith(file.id) ? disk : file.id;
}
