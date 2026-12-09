import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

const { api } = vi.hoisted(() => ({ api: { get: vi.fn() } }));

const RELATIONS = [
	{ collection: 'product_pages', field: 'product', related_collection: 'products', meta: { one_field: null } },
	{ collection: 'product_pages', field: 'editor', related_collection: 'directus_users', meta: { one_field: null } },
	{ collection: 'products', field: 'brand', related_collection: 'brands', meta: { one_field: null } },
];

const FIELDS: Record<string, Record<string, { type: string }>> = {
	products: {
		id: { type: 'integer' },
		title: { type: 'string' },
		sku: { type: 'string' },
		tags: { type: 'csv' },
		brand: { type: 'integer' },
		specs: { type: 'json' },
		variants: { type: 'alias' },
	},
	directus_users: { id: { type: 'uuid' }, first_name: { type: 'string' } },
	brands: { id: { type: 'integer' }, name: { type: 'string' } },
};

vi.mock('@cairncms/extensions-sdk', () => ({
	useApi: () => api,
	useStores: () => ({
		useRelationsStore: () => ({
			getRelationsForField: (collection: string, field: string) =>
				RELATIONS.filter((relation) => relation.collection === collection && relation.field === field),
		}),
		useFieldsStore: () => ({
			getPrimaryKeyFieldForCollection: (collection: string) => (FIELDS[collection] ? { field: 'id' } : null),
			getField: (collection: string, field: string) => FIELDS[collection]?.[field] ?? null,
		}),
	}),
}));

import { useTemplateGenerate } from './useTemplateGenerate';

function setup(values: Record<string, unknown>) {
	const formValues = ref<Record<string, unknown>>(values);
	return { formValues, ...useTemplateGenerate(ref('product_pages'), formValues) };
}

function respond(row: Record<string, unknown> | null) {
	api.get.mockResolvedValueOnce({ data: { data: row ? [row] : [] } });
}

beforeEach(() => {
	api.get.mockReset();
});

describe('useTemplateGenerate', () => {
	it('renders plain form values without any request', async () => {
		const { generate } = setup({ display_name: 'Trail Pack' });

		await expect(generate('{{display_name}} | Shop')).resolves.toBe('Trail Pack | Shop');
		expect(api.get).not.toHaveBeenCalled();
	});

	it('resolves a many-to-one path with an exact primary-key filter and only the needed fields', async () => {
		const { generate } = setup({ product: 42 });
		respond({ title: 'Trail Pack' });

		await expect(generate('{{product.title}} | Shop')).resolves.toBe('Trail Pack | Shop');
		expect(api.get).toHaveBeenCalledTimes(1);

		expect(api.get).toHaveBeenCalledWith('/items/products', {
			params: { filter: { id: { _eq: 42 } }, fields: ['title'], limit: 1 },
		});
	});

	it('fetches several subfields of one relation in a single request', async () => {
		const { generate } = setup({ product: 42 });
		respond({ title: 'Trail Pack', sku: 'TP-1' });

		await expect(generate('{{product.title}} ({{product.sku}})')).resolves.toBe('Trail Pack (TP-1)');
		expect(api.get).toHaveBeenCalledTimes(1);
		expect(api.get.mock.calls[0]![1].params.fields).toEqual(['title', 'sku']);
	});

	it.each(['../users/me', 'a/b', '42?x=1', '../../flows/trigger/1'])(
		'never puts the key %s into the request path',
		async (key) => {
			const { generate } = setup({ product: key });
			respond(null);

			await generate('{{product.title}}');

			expect(api.get).toHaveBeenCalledWith('/items/products', {
				params: { filter: { id: { _eq: key } }, fields: ['title'], limit: 1 },
			});
		}
	);

	it('uses the system endpoint for a relation to a system collection', async () => {
		const { generate } = setup({ editor: 'd9bc8895-707d-4657-bee4-d7255ff7ccb8' });
		respond({ first_name: 'Ada' });

		await expect(generate('By {{editor.first_name}}')).resolves.toBe('By Ada');
		expect(api.get.mock.calls[0]![0]).toBe('/users');
	});

	it('uses staged values from an unsaved related item and fetches only what is missing', async () => {
		const { generate } = setup({ product: { id: 42, title: 'Renamed Pack' } });
		respond({ sku: 'TP-1', title: 'Old Name' });

		await expect(generate('{{product.title}} {{product.sku}}')).resolves.toBe('Renamed Pack TP-1');
		expect(api.get.mock.calls[0]![1].params.fields).toEqual(['sku']);
	});

	it('renders a new related item from its staged values without a request', async () => {
		const { generate } = setup({ product: { title: 'Brand New' } });

		await expect(generate('{{product.title}}|{{product.sku}}')).resolves.toBe('Brand New|');
		expect(api.get).not.toHaveBeenCalled();
	});

	it('renders deeper relational paths empty, even when the form holds staged nested data', async () => {
		const { generate } = setup({ product: { id: 42, brand: { name: 'Staged Brand' } } });

		await expect(generate('[{{product.brand.name}}]')).resolves.toBe('[]');
		expect(api.get).not.toHaveBeenCalled();
	});

	it('renders alias and non-scalar related fields empty', async () => {
		const { generate } = setup({ product: 42 });
		respond({ specs: { weight: 2 } });

		await expect(generate('[{{product.variants}}][{{product.specs}}]')).resolves.toBe('[][]');
		expect(api.get.mock.calls[0]![1].params.fields).toEqual(['specs']);
	});

	it('keeps the bare relation key next to a resolved path through it', async () => {
		const { generate } = setup({ product: 42 });
		respond({ title: 'Trail Pack' });

		await expect(generate('{{product}} | {{product.title}}')).resolves.toBe('42 | Trail Pack');
	});

	it('renders a staged non-scalar related field empty, the same as a fetched one', async () => {
		const { generate } = setup({ product: { id: 42, specs: { weight: 2 } } });

		await expect(generate('[{{product.specs}}]')).resolves.toBe('[]');
		expect(api.get).not.toHaveBeenCalled();
	});

	it('renders objects on the item empty and a list of plain values as comma-separated text', async () => {
		const { generate } = setup({
			metadata: { color: 'red' },
			keywords: ['packs', 'hiking'],
			blocks: [{ type: 'hero' }],
			product: { title: 'New' },
		});

		await expect(generate('[{{metadata}}][{{keywords}}][{{blocks}}][{{product}}][{{metadata.color}}]')).resolves.toBe(
			'[][packs,hiking][][][red]'
		);
	});

	it('renders a related list of plain values as comma-separated text', async () => {
		const { generate } = setup({ product: 42 });
		respond({ tags: ['light', 'waterproof'] });

		await expect(generate('{{product.tags}}')).resolves.toBe('light,waterproof');
	});

	it.each(['product["title"]', "product['title']", 'product[ "title" ]'])(
		'resolves the bracket form %s through the relation',
		async (path) => {
			const { generate } = setup({ product: 42 });
			respond({ title: 'Trail Pack' });

			await expect(generate(`{{${path}}}`)).resolves.toBe('Trail Pack');
			expect(api.get.mock.calls[0]![1].params.fields).toEqual(['title']);
		}
	);

	it('renders an unreadable related item empty instead of failing', async () => {
		const { generate } = setup({ product: 42 });
		api.get.mockRejectedValueOnce({ response: { status: 403 } });

		await expect(generate('[{{product.title}}]')).resolves.toBe('[]');
	});

	it('renders empty and skips the request when the relation is unset', async () => {
		const { generate } = setup({ product: null });

		await expect(generate('[{{product.title}}]')).resolves.toBe('[]');
		expect(api.get).not.toHaveBeenCalled();
	});

	it('discards a result that returns after the caller invalidated it', async () => {
		const { generate, invalidate } = setup({ product: 42 });
		respond({ title: 'Trail Pack' });

		const pending = generate('{{product.title}}');
		invalidate();

		await expect(pending).resolves.toBeNull();
	});

	it('discards a result when the relation changed while the request was pending', async () => {
		const { generate, formValues } = setup({ product: 42 });
		respond({ title: 'Trail Pack' });

		const pending = generate('{{product.title}}');
		formValues.value = { product: 43 };

		await expect(pending).resolves.toBeNull();
	});

	it('leaves a malformed template as typed', async () => {
		const { generate } = setup({});

		await expect(generate('{{unclosed')).resolves.toBe('{{unclosed');
	});
});
