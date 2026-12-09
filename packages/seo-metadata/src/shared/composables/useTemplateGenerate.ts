import { useApi, useStores } from '@cairncms/extensions-sdk';
import { get, tokenize } from 'micromustache';
import type { Ref } from 'vue';
import { isPlainObject, renderTemplateWith } from '../utils';

type Values = Record<string, unknown>;

interface ManyToOneLookup {
	field: string;
	relatedCollection: string;
	primaryKeyField: string;
	subfields: string[];
}

/**
 * The REST path for a collection's items, matching `getEndpoint` in `@cairncms/utils`. That package's
 * entry point is not tree-shakeable, so importing it would add several hundred kilobytes to the bundle.
 */
function itemsEndpoint(collection: string): string {
	return collection.startsWith('directus_') ? `/${collection.substring(9)}` : `/items/${collection}`;
}

function templatePaths(template: string): string[] {
	try {
		return tokenize(template).varNames;
	} catch {
		return [];
	}
}

/**
 * Splits a placeholder path such as `product["title"]` into its property names with micromustache's
 * own parser, which the package does not export, by recording each property `get` reads. Returns an
 * empty list for a path micromustache cannot parse.
 */
function pathSegments(path: string): string[] {
	const segments: string[] = [];

	const recorder: object = new Proxy(
		{},
		{
			has: () => true,
			get: (_target, key) => {
				segments.push(String(key));
				return recorder;
			},
		}
	);

	try {
		get(recorder, path);
		return segments;
	} catch {
		return [];
	}
}

function isPlainValue(value: unknown): boolean {
	return value !== null && value !== undefined && typeof value !== 'object';
}

/**
 * A plain value renders as is, and a list of plain values as comma-separated text. Anything holding an
 * object renders empty.
 */
function renderable(value: unknown): unknown {
	if (isPlainValue(value)) return value;
	if (Array.isArray(value) && value.every((member) => member == null || isPlainValue(member))) return value;
	return undefined;
}

/**
 * Renders a field template against the item form's values. A `{{relation.field}}` path through a
 * many-to-one relation is resolved one hop, as the current user, so templates can read related values
 * that the form only holds as a key. Deeper relational paths, and objects, render empty.
 */
export function useTemplateGenerate(collection: Ref<string>, values: Ref<Values>) {
	const api = useApi();
	const { useRelationsStore, useFieldsStore } = useStores();

	let generation = 0;

	function invalidate() {
		generation += 1;
	}

	function manyToOneLookups(template: string): ManyToOneLookup[] {
		const relationsStore = useRelationsStore();
		const fieldsStore = useFieldsStore();
		const lookups = new Map<string, ManyToOneLookup>();

		for (const path of templatePaths(template)) {
			const [field, subfield, ...rest] = pathSegments(path);
			if (!field || !subfield) continue;

			const relation = relationsStore
				.getRelationsForField(collection.value, field)
				.find(
					(candidate: { collection: string; field: string; related_collection: string | null }) =>
						candidate.collection === collection.value && candidate.field === field && candidate.related_collection
				);

			if (!relation) continue;

			const relatedCollection: string = relation.related_collection;
			const primaryKeyField = fieldsStore.getPrimaryKeyFieldForCollection(relatedCollection)?.field;
			if (!primaryKeyField) continue;

			// Registered even with nothing to fetch, so a deeper path through the relation renders empty
			// instead of reading staged nested data.
			const lookup: ManyToOneLookup = lookups.get(field) ?? {
				field,
				relatedCollection,
				primaryKeyField,
				subfields: [],
			};

			lookups.set(field, lookup);

			const target = fieldsStore.getField(relatedCollection, subfield);
			const scalar = rest.length === 0 && target && target.type !== 'alias';

			if (scalar && !lookup.subfields.includes(subfield)) lookup.subfields.push(subfield);
		}

		return [...lookups.values()];
	}

	async function resolveLookup(lookup: ManyToOneLookup, formValue: unknown): Promise<Record<string, unknown>> {
		const staged = isPlainObject(formValue) ? formValue : {};
		const key = isPlainObject(formValue) ? formValue[lookup.primaryKeyField] : formValue;
		const resolved: Record<string, unknown> = {};

		for (const subfield of lookup.subfields) {
			if (subfield in staged) resolved[subfield] = staged[subfield];
		}

		const missing = lookup.subfields.filter((subfield) => !(subfield in resolved));
		const validKey = typeof key === 'string' || typeof key === 'number';

		if (missing.length === 0 || !validKey) return resolved;

		try {
			const response = await api.get(itemsEndpoint(lookup.relatedCollection), {
				params: {
					filter: { [lookup.primaryKeyField]: { _eq: key } },
					fields: missing,
					limit: 1,
				},
			});

			const data = response.data?.data;
			const row = Array.isArray(data) ? data[0] : data;

			if (isPlainObject(row)) {
				for (const subfield of missing) resolved[subfield] = row[subfield];
			}
		} catch {
			// An unreadable related item or field renders empty, like any missing value
		}

		return resolved;
	}

	/**
	 * Returns the rendered template, or null when the result went stale before it was ready.
	 */
	async function generate(template: string): Promise<string | null> {
		const current = ++generation;
		const lookups = manyToOneLookups(template);
		const snapshot = { ...values.value };

		const resolved = await Promise.all(lookups.map((lookup) => resolveLookup(lookup, snapshot[lookup.field])));

		if (current !== generation) return null;
		if (lookups.some((lookup) => values.value[lookup.field] !== snapshot[lookup.field])) return null;

		const relatedValues = new Map(lookups.map((lookup, index) => [lookup.field, resolved[index]!]));

		function resolvePath(path: string): unknown {
			const [field = '', ...rest] = pathSegments(path);
			const related = relatedValues.get(field);

			if (!related || rest.length === 0) return get(snapshot, path);
			return rest.length === 1 ? related[rest[0]!] : undefined;
		}

		return renderTemplateWith(template, (path) => renderable(resolvePath(path)));
	}

	return { generate, invalidate };
}
